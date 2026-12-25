#!/usr/bin/env python3
"""Turn a code shared from the app into a subscriber: add_phone.py SURF1.xxxx [name]

The list is kept in ~/.config/surf-web/phones.json and copied to the repo secret PUSH_SUBS
(secrets cannot be read back)."""
import base64
import json
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlparse

PUSH_HOSTS = ("push.apple.com", "fcm.googleapis.com", "push.services.mozilla.com", "notify.windows.com")
FILE = Path.home() / ".config/surf-web/phones.json"

code = sys.argv[1].strip().split()[-1]
if not code.startswith("SURF1."):
    sys.exit("that is not an alert code (it starts with SURF1.)")
raw = code[6:]
sub = json.loads(base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4)))
url = urlparse(sub["endpoint"])
if url.scheme != "https" or not any(url.hostname == h or url.hostname.endswith("." + h) for h in PUSH_HOSTS):
    sys.exit(f"refusing: {url.hostname} is not a known push service")
sub = {"endpoint": sub["endpoint"], "keys": {k: sub["keys"][k] for k in ("p256dh", "auth")}}

phones = json.loads(FILE.read_text()) if FILE.exists() else {}
name = sys.argv[2] if len(sys.argv) > 2 else "phone"
phones[name] = sub
FILE.parent.mkdir(parents=True, exist_ok=True)
FILE.touch(mode=0o600)
FILE.write_text(json.dumps(phones, indent=1))
subprocess.run(["gh", "secret", "set", "PUSH_SUBS", "-R", "StormfWhite/surf"], input=json.dumps(list(phones.values())), text=True, check=True)
print(f"added {name}; {len(phones)} subscriber(s). Test: gh workflow run alerts.yml -R StormfWhite/surf -f test=true")
