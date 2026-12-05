"""Builds the price index the app compares lists against.

Israeli supermarket chains publish every store's full price list under the Price Transparency Law
(Food Act, 2014). This script samples recent "PriceFull" files from the largest chains, takes each
product's median price across the sampled branches ("typical chain price"), and writes one compact
JSON file:

  {"v": 1, "updated": "<ISO time>", "chains": [{"id", "name", "stores"}...],
   "products": [[code, name, size, sizeUnit, weighted, price_chain0, price_chain1, ...], ...]}

A price is null where that chain doesn't sell the product. Chain-internal codes (short codes, such as
loose produce) are prefixed with the chain id so they never match across chains.

Usage: python scripts/prices/build_index.py <out_dir> [--stores N] [--chains id,id]
Standard library only, so it runs on a bare CI runner.
"""
from __future__ import annotations

import argparse
import gzip
import http.cookiejar
import io
import json
import re
import statistics
import sys
import time
import urllib.parse
import urllib.request
import zipfile
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

UA = 'SuperMarkIt price index (+https://github.com/HorizonRL/supermarkit)'
CERBERUS = 'https://url.publishedprices.co.il'


def http_get(opener, url, data=None, timeout=90, tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers={'User-Agent': UA})
            return opener.open(req, timeout=timeout).read()
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(2 * (i + 1))


PLAIN = urllib.request.build_opener()


# ---------- File name helpers ----------
# PriceFull<chainId>-<subChain>-<store>-<yyyymmdd>-<hhmmss>.gz
NAME_RE = re.compile(r'PriceFull(\d+)-(\d+)-(\d+)-(\d{8})-?(\d{4,6})', re.I)


def latest_per_store(names):
    """Most recent PriceFull file of each store, as {storeKey: name}."""
    best = {}
    for n in names:
        m = NAME_RE.search(n)
        if not m:
            continue
        key = f'{m.group(2)}-{m.group(3)}'
        stamp = m.group(4) + m.group(5).ljust(6, '0')
        if key not in best or stamp > best[key][0]:
            best[key] = (stamp, n)
    return {k: v[1] for k, v in best.items()}


def sample(store_files: dict, n: int):
    """An even spread of up to n stores (deterministic, so daily runs are comparable)."""
    keys = sorted(store_files)
    if len(keys) <= n:
        return [store_files[k] for k in keys]
    step = len(keys) / n
    return [store_files[keys[int(i * step)]] for i in range(n)]


# ---------- Chain sources ----------
def shufersal_files(n):
    links = []
    for page in range(1, 60):
        html = http_get(PLAIN, f'https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=2&storeId=0&page={page}').decode('utf-8', 'replace')
        found = [l.replace('&amp;', '&') for l in re.findall(r'href="(https://[^"]+PriceFull[^"]+)"', html)]
        if not found:
            break
        links += found
    by_name = {re.search(r'(PriceFull[^/?]+)', l).group(1): l for l in links}
    return [(PLAIN, by_name[f]) for f in sample(latest_per_store(by_name), n)]


def carrefour_files(n):
    html = http_get(PLAIN, 'https://prices.carrefour.co.il/').decode('utf-8', 'replace')
    path = re.search(r"const path = '(\d+)'", html).group(1)
    names = [f['name'] for f in json.loads(re.search(r'const files = (\[.*?\]);', html, re.S).group(1))]
    return [(PLAIN, f'https://prices.carrefour.co.il/{path}/{f}') for f in sample(latest_per_store(names), n)]


def cerberus_files(user):
    """Chains on publishedprices.co.il: log in with the chain's public username (published under the law)."""
    def fetch(n):
        jar = http.cookiejar.CookieJar()
        op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
        token = lambda html: re.search(r'name="csrftoken" content="([^"]+)"', html).group(1)
        t = token(http_get(op, CERBERUS + '/login').decode())
        http_get(op, CERBERUS + '/login/user', urllib.parse.urlencode({'username': user, 'password': '', 'csrftoken': t, 'r': ''}).encode())
        t2 = token(http_get(op, CERBERUS + '/file').decode())
        form = {'sEcho': 1, 'iColumns': 5, 'sColumns': ',,,,', 'iDisplayStart': 0, 'iDisplayLength': 100000,
                'mDataProp_0': 'fname', 'mDataProp_1': 'typeLabel', 'mDataProp_2': 'size', 'mDataProp_3': 'ftime',
                'mDataProp_4': '', 'sSearch': '', 'bRegex': 'false', 'iSortingCols': 0, 'cd': '/', 'csrftoken': t2}
        rows = json.loads(http_get(op, CERBERUS + '/file/json/dir', urllib.parse.urlencode(form).encode()))['aaData']
        names = [r['fname'] for r in rows if r.get('fname', '').startswith('PriceFull')]
        return [(op, f'{CERBERUS}/file/d/{f}') for f in sample(latest_per_store(names), n)]
    return fetch


CHAINS = [
    ('shufersal', 'שופרסל', shufersal_files),
    ('ramilevy', 'רמי לוי', cerberus_files('RamiLevi')),
    ('yochananof', 'יוחננוף', cerberus_files('yohananof')),
    ('osherad', 'אושר עד', cerberus_files('osherad')),
    ('carrefour', 'קרפור / יינות ביתן', carrefour_files),
    ('tivtaam', 'טיב טעם', cerberus_files('TivTaam')),
]


# ---------- Parsing ----------
ITEM_RE = re.compile(r'<Item>(.*?)</Item>', re.S | re.I)


def tag(block, name):
    m = re.search(rf'<{name}>(.*?)</{name}>', block, re.S | re.I)
    return m.group(1).strip() if m else ''


def unescape(s):
    return (s.replace('&quot;', '"').replace('&apos;', "'").replace('&lt;', '<').replace('&gt;', '>')
            .replace('&amp;', '&').replace(' ', ' '))


def decode(raw: bytes) -> str:
    if raw[:2] == b'\x1f\x8b':
        raw = gzip.decompress(raw)
    elif raw[:2] == b'PK':
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            raw = z.read(z.namelist()[0])
    for enc in ('utf-8-sig', 'utf-16', 'cp1255'):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode('utf-8', 'replace')


def parse_items(xml: str):
    """Yields (code, name, size, sizeUnit, weighted, price) for each sellable item."""
    for block in ITEM_RE.findall(xml):
        code = re.sub(r'\D', '', tag(block, 'ItemCode')).lstrip('0')
        name = re.sub(r'\s+', ' ', unescape(tag(block, 'ItemName'))).strip()
        try:
            price = float(tag(block, 'ItemPrice') or 0)
        except ValueError:
            continue
        if not code or not name or not (0 < price < 5000):
            continue
        try:
            size = float(tag(block, 'Quantity') or 0)
        except ValueError:
            size = 0.0
        unit = unescape(tag(block, 'UnitQty') or tag(block, 'UnitOfMeasure'))
        weighted = tag(block, 'bIsWeighted') in ('1', 'true', 'True')
        yield code, name, round(size, 3), unit.strip(), weighted, price


def chain_prices(chain_id, files, workers=6):
    """Median price per product across the sampled stores of one chain."""
    prices = defaultdict(list)
    meta = {}
    names = defaultdict(Counter)

    def load(src):
        opener, url = src
        return parse_items(decode(http_get(opener, url, timeout=180)))

    ok = 0
    with ThreadPoolExecutor(workers) as pool:
        for items in pool.map(lambda s: list(_safe(load, s)), files):
            if items:
                ok += 1
            for code, name, size, unit, weighted, price in items:
                key = code if len(code) >= 8 else f'{chain_id}:{code}'
                prices[key].append(price)
                names[key][name] += 1
                meta.setdefault(key, (size, unit, weighted))
    out = {k: (names[k].most_common(1)[0][0], *meta[k], round(statistics.median(v), 2)) for k, v in prices.items()}
    return out, ok


def _safe(fn, arg):
    try:
        yield from fn(arg)
    except Exception as e:  # one bad store file shouldn't fail the whole index
        print(f'  ! {arg[1][:90]}: {e}', file=sys.stderr)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('out_dir')
    ap.add_argument('--stores', type=int, default=15, help='branches sampled per chain')
    ap.add_argument('--chains', default='', help='comma-separated chain ids (default: all)')
    args = ap.parse_args()

    wanted = [c for c in CHAINS if not args.chains or c[0] in args.chains.split(',')]
    chains, per_chain = [], []
    for cid, cname, lister in wanted:
        t0 = time.time()
        try:
            files = lister(args.stores)
            data, ok = chain_prices(cid, files)
        except Exception as e:
            print(f'{cid}: skipped ({e})', file=sys.stderr)
            continue
        if not data:
            print(f'{cid}: no data', file=sys.stderr)
            continue
        print(f'{cid}: {ok}/{len(files)} stores, {len(data)} products, {time.time() - t0:.0f}s')
        chains.append({'id': cid, 'name': cname, 'stores': ok})
        per_chain.append(data)

    if not chains:
        sys.exit('No chain data at all')

    products = []
    for code in sorted(set().union(*per_chain)):
        entries = [d.get(code) for d in per_chain]
        first = next(e for e in entries if e)
        name = Counter(e[0] for e in entries if e).most_common(1)[0][0]
        sold_in = sum(1 for e in entries if e)
        # Keep what can be compared (sold in 2+ chains), plus loose produce sold by weight, which every
        # chain codes differently and the app matches by name instead. This keeps the download small.
        if sold_in < 2 and not first[3] and ':' not in code:
            continue
        products.append([code, name, first[1], first[2], 1 if first[3] else 0, *[e[4] if e else None for e in entries]])

    import os
    os.makedirs(args.out_dir, exist_ok=True)
    out = {'v': 1, 'updated': datetime.now(timezone.utc).isoformat(timespec='minutes'), 'chains': chains, 'products': products}
    path = os.path.join(args.out_dir, 'index.json')
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print(f'wrote {path}: {len(products)} products, {os.path.getsize(path) / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
