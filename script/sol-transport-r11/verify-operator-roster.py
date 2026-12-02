#!/usr/bin/env python3
import os,platform,pathlib,json,hashlib
assert platform.system()=="Linux" and os.environ.get("GITHUB_ACTIONS")=="true"
root=pathlib.Path(__file__).resolve().parents[2]
p=pathlib.Path(__file__).with_name("operator-source-roster.json")
raw=p.read_bytes();m=json.loads(raw)
assert m["schema"]=="sol-r11-resumed-operator-source-roster"
for row in m["files"]:
 q=pathlib.PurePosixPath(row["path"]);assert not q.is_absolute() and ".." not in q.parts
 f=root/str(q);assert f.is_file() and not f.is_symlink()
 b=f.read_bytes();assert len(b)==row["bytes"] and hashlib.sha256(b).hexdigest()==row["sha256"],str(q)
out=pathlib.Path(os.environ["RUNNER_TEMP"])/"operator-guards";out.mkdir(parents=True,exist_ok=True)
proof={"schema":"sol-r11-resumed-operator-source-readback","sourceRosterSHA256":hashlib.sha256(raw).hexdigest(),"files":m["files"],"commit":os.environ["GITHUB_SHA"],"runID":int(os.environ["GITHUB_RUN_ID"]),"nativeInputsCreated":False}
(out/"source-readback.json").write_text(json.dumps(proof,indent=2)+"\n")
print(json.dumps({"filesVerified":len(m["files"]),"commit":proof["commit"]}))
