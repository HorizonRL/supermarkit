"""Creates the Keep master token the bridge needs and saves it in config.json.

Do this once, yourself. The token works like a password for your Google account's Keep data,
so keep config.json private (it is gitignored).

1. In a desktop browser, open https://accounts.google.com/EmbeddedSetup and sign in.
   (If the page keeps loading after "I agree", that's expected.)
2. Open developer tools > Application (Chrome) or Storage (Firefox) > Cookies > accounts.google.com,
   and copy the value of the cookie named  oauth_token  (it starts with "oauth2_4/").
3. Paste it below. The cookie works once, for a few minutes.
"""
import getpass
import json
import secrets
from pathlib import Path

import gpsoauth

HERE = Path(__file__).resolve().parent


def main() -> None:
    print(__doc__)
    path = HERE / "config.json"
    source = path if path.exists() else HERE / "config.example.json"
    config = json.loads(source.read_text(encoding="utf-8"))
    default_email = config.get("keep_email", "")
    email = input(f"Google account email [{default_email}]: ").strip() or default_email
    oauth_token = getpass.getpass("oauth_token cookie value (hidden): ").strip()
    result = gpsoauth.exchange_token(email, oauth_token, secrets.token_hex(8))
    token = result.get("Token")
    if not token:
        raise SystemExit(f"Google refused the exchange: {result.get('Error', result)}. Get a fresh cookie and retry.")
    config.update({"keep_email": email, "master_token": token})
    if not config.get("app_user_email") or config["app_user_email"] == "you@gmail.com":
        config["app_user_email"] = email
    path.write_text(json.dumps(config, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Saved the master token to {path}. Next: python bridge.py --once")


if __name__ == "__main__":
    main()
