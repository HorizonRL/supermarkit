"""SuperMarkIt Keep bridge.

Google Home / Assistant can only add "shopping list" items to Google Keep. This bridge polls your
Keep shopping list and moves new items into the SuperMarkIt list you picked in the app under
Settings > Google Home > Voice list. The app parses each entry (amount, unit, type) when it's open.

It uses the unofficial gkeepapi library (personal Google accounts have no official Keep API),
so it may break if Google changes Keep.

    python bridge.py           # keep running, checking every poll_seconds
    python bridge.py --once    # a single pass
"""
from __future__ import annotations

import argparse
import json
import logging
import os
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Protocol

log = logging.getLogger("keep-bridge")
HERE = Path(__file__).resolve().parent


# ---------------------------------------------------------------- Keep side

@dataclass
class KeepItem:
    id: str
    text: str


class KeepSource(Protocol):
    def pending(self) -> list[KeepItem]: ...
    def mark_imported(self, ids: Iterable[str]) -> None: ...


class GKeepSource:
    """Reads the Assistant's shopping list note in Google Keep."""

    def __init__(self, email: str, master_token: str, titles: list[str], after_import: str = "delete",
                 cache_path: Path | None = None):
        import gkeepapi  # imported lazily so the tests don't need it

        self.keep = gkeepapi.Keep()
        self.titles = [t.strip().lower() for t in titles]
        self.after_import = after_import
        self.cache_path = cache_path
        state = None
        if cache_path and cache_path.exists():
            try:
                state = json.loads(cache_path.read_text(encoding="utf-8"))
            except ValueError:
                state = None
        self.keep.authenticate(email, master_token, state=state)
        self._save_cache()

    def _save_cache(self) -> None:
        if self.cache_path:
            self.cache_path.write_text(json.dumps(self.keep.dump()), encoding="utf-8")

    def _list(self):
        import gkeepapi

        lists = [n for n in self.keep.all()
                 if isinstance(n, gkeepapi.node.List) and not n.trashed
                 and n.title.strip().lower() in self.titles]
        if not lists:
            return None
        return max(lists, key=lambda n: n.timestamps.updated)  # the most recently edited one

    def pending(self) -> list[KeepItem]:
        self.keep.sync()
        lst = self._list()
        if lst is None:
            log.warning("No Keep list titled %s yet. Say 'Hey Google, add milk to my shopping list' once.",
                        self.titles)
            return []
        return [KeepItem(i.id, i.text.strip()) for i in lst.unchecked if i.text.strip()]

    def mark_imported(self, ids: Iterable[str]) -> None:
        ids = set(ids)
        lst = self._list()
        if lst is None or not ids:
            return
        for item in list(lst.items):
            if item.id in ids:
                if self.after_import == "check":
                    item.checked = True
                else:
                    item.delete()
        self.keep.sync()
        self._save_cache()


# ---------------------------------------------------------------- SuperMarkIt side

def normalize_email(email: str) -> str:
    return email.strip().lower()


class FirestoreSink:
    """Writes entries into lists/{listId}/inbox, where the app turns them into items."""

    def __init__(self, db, app_user_email: str):
        self.db = db
        self.email = normalize_email(app_user_email)

    def target_list(self) -> str | None:
        voice = self.db.collection("voiceSettings").document(self.email).get()
        list_id = (voice.to_dict() or {}).get("listId") if voice.exists else None
        if not list_id:
            log.info("No voice list chosen in the app (Settings > Google Home > Voice list); leaving Keep as is.")
            return None
        lst = self.db.collection("lists").document(list_id).get()
        if not lst.exists or self.email not in (lst.to_dict() or {}).get("memberEmails", []):
            log.warning("Voice list %s is gone, or %s is no longer a member; leaving Keep as is.", list_id, self.email)
            return None
        return list_id

    def push(self, list_id: str, item: KeepItem) -> None:
        ref = self.db.collection("lists").document(list_id).collection("inbox").document(f"keep_{item.id}")
        ref.set({"text": item.text, "source": "google_home", "createdAt": int(time.time() * 1000)})


# ---------------------------------------------------------------- the loop

class State:
    """Remembers imported Keep item ids, so a failed Keep update never adds an item twice."""

    def __init__(self, path: Path | None):
        self.path = path
        self.imported: list[str] = []
        if path and path.exists():
            self.imported = json.loads(path.read_text(encoding="utf-8")).get("imported", [])

    def __contains__(self, item_id: str) -> bool:
        return item_id in self.imported

    def add(self, item_id: str) -> None:
        self.imported.append(item_id)
        self.imported = self.imported[-2000:]
        if self.path:
            self.path.write_text(json.dumps({"imported": self.imported}), encoding="utf-8")


def run_once(source: KeepSource, sink: FirestoreSink, state: State) -> list[str]:
    """One pass. Returns the texts moved into SuperMarkIt."""
    list_id = sink.target_list()
    if list_id is None:
        return []
    moved, done = [], []
    for item in source.pending():
        if item.id not in state:
            sink.push(list_id, item)
            state.add(item.id)
            moved.append(item.text)
        done.append(item.id)
    if done:
        source.mark_imported(done)
    if moved:
        log.info("Moved %d item(s) to SuperMarkIt: %s", len(moved), ", ".join(moved))
    return moved


def firestore_client(config: dict):
    """The real project via a service-account key, or the local emulator when FIRESTORE_EMULATOR_HOST is set."""
    if os.environ.get("FIRESTORE_EMULATOR_HOST"):
        from google.auth.credentials import AnonymousCredentials
        from google.cloud import firestore

        return firestore.Client(project=config.get("project_id", "demo-supermarkit"),
                                credentials=AnonymousCredentials())
    import firebase_admin
    from firebase_admin import credentials, firestore as admin_firestore

    key = Path(config.get("service_account", "service-account.json"))
    if not key.is_absolute():
        key = HERE / key
    if not firebase_admin._apps:
        firebase_admin.initialize_app(credentials.Certificate(str(key)))
    return admin_firestore.client()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--config", default=str(HERE / "config.json"))
    parser.add_argument("--once", action="store_true", help="run a single pass and exit")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

    config = json.loads(Path(args.config).read_text(encoding="utf-8"))
    if not config.get("master_token"):
        raise SystemExit("No master_token in config.json. Run: python get_token.py")
    source = GKeepSource(config["keep_email"], config["master_token"], config["keep_list_titles"],
                         config.get("after_import", "delete"), HERE / "keep-cache.json")
    sink = FirestoreSink(firestore_client(config), config.get("app_user_email") or config["keep_email"])
    state = State(HERE / "state.json")

    while True:
        try:
            run_once(source, sink, state)
        except Exception:  # keep looping through network hiccups
            log.exception("Pass failed; will retry")
        if args.once:
            break
        time.sleep(max(15, int(config.get("poll_seconds", 60))))


if __name__ == "__main__":
    main()
