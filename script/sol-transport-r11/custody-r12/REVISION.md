# Custody source revision 12

This revision changes only the route-text grammar and adds three pure guard tests. The actual generated known_hosts line has one ssh-keygen comment, `runner@ip-10-0-131-24`; its existing pinned raw SHA-256 is `6eaffcd18cfc8abc2768392459403f6b740e4396f446d0d915bd53b8bc0eca11`.

The accepted grammar is the original three fields, or exactly four fields with one comment matching `runner@[A-Za-z0-9._-]+`. It continues to require the exact hostname and ssh-ed25519 type. The raw known_hosts bytes must still match the existing binding SHA-256 before this grammar check. Wrong host/type, a different pinned key, invalid comments and extra fields remain rejected.

The qualified watcher SHA319f3cfadb9c57b9e1926b287f5cdc2ef3a29fab81f00fcc94b9767dbbed2afd, watcher wrapper, SSH adapter/arguments, keepalive15/3, interval180, lifetime18000, max failures3 and native freshness900 are unchanged. No SSH authentication check is removed.

The previous source package remains intact in custody-source; its manifest is retained here as previous-source-manifest-r11.json. File names and schemas retain r11 for compatibility; this source manifest records revision12 and its parent.

No tests, SSH, API, watcher launch or native operation were performed by the author. Root must run the20 synthetic tests in Linux GitHub Actions:
`python3 script/sol-transport-r11/custody/test_custody_r11.py -v`.

Operational root must use this new package path and manifest digest in a new binding/launch record, preserving the failed prelaunch evidence. Do not overwrite the old binding or claim that a watcher had started. The recorded baseline, prestart and route raw bytes are unchanged sources; actual validation still runs before any launch.
