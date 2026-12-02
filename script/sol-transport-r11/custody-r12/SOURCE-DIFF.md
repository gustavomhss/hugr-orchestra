# Exact operational source delta

```diff
--- custody-source/custody_common_r11.py
+++ custody-source-r12/custody_common_r11.py
@@ -197,8 +197,11 @@
 def validate_route_text(hostname, username, known_hosts):
     need(re.fullmatch(r'[a-z0-9-]+\.trycloudflare\.com', hostname) is not None and username == 'runner', 'Route identity differs')
     rows = known_hosts.strip().splitlines()
-    need(len(rows) == 1 and rows[0].split()[:2] == [hostname, 'ssh-ed25519']
-         and len(rows[0].split()) == 3, 'Exact pinned host-key line required')
+    fields = rows[0].split() if len(rows) == 1 else []
+    need(len(rows) == 1 and fields[:2] == [hostname, 'ssh-ed25519']
+         and len(fields) in (3, 4)
+         and (len(fields) == 3 or re.fullmatch(r'runner@[A-Za-z0-9._-]+', fields[3]) is not None),
+         'Exact pinned host-key line required')
 
 
 def route(binding):
```
