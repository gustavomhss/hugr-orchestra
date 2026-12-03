"""Shared transport for private v5 operator helpers; no work occurs on import."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shlex
import subprocess

from historical_evidence_v9 import remote_historical_readable_preflight
from v11_plan_support import REMOTE_RUNTIME_DELTA, REMOTE_GUARD, guard_payload, HOST
from c6_readable_v11 import REMOTE_C6_READABLE

SID = "ses_ddcdd167effe1eV28PIu3oGtEJ"
PROJECT = "6d2de99a197af9c167f4291bc31321b4dd341c0c"
RUNTIME = '541ca9da4779a96a11eb6e0df36ec3c9aaf14127'
HEAD = "3c199f8ba92a808da542b387ef869dacf73cf9a2"
CARD_ID = 'sol-native-scope-recovery-v11'
METHOD = 'sol-recovery-20261202-v11'
INTENT_SHA = 'd3cffe03e03c30a171fdfbdcd2c3ee740c334ac47eadcf02c279f44b2a13ff80'
HOSTED_DIGEST = "ee6907dbc7a64d4562443c5d571571a395ecf24fe58cb647cde121d2a40f8699"
REPORT_NAME = "sol-qualification-write-edit-46543377598.md"
REPORT_SHA = "292e036afefcb155ec705939417ecfe5008dd47edd1fadb854285b89fc58af34"
BASELINE = 7494
DEFAULT_BASE = "/Users/gustavoschneiter/Documents/HuGR/orchestra-sol-native-return/operator-state"


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def read_json(path):
    return json.loads(Path(path).read_bytes())


def parser(description):
    result = argparse.ArgumentParser(description=description)
    result.add_argument("--run", required=True, type=int)
    result.add_argument("--job", required=True, type=int)
    result.add_argument("--attempt", required=True, type=int)
    result.add_argument("--out", required=True)
    result.add_argument("--host-root", default="/home/runner/work/_temp/sol-native-recovery")
    result.add_argument("--case-directory", default="/home/runner/work/hugr-orchestra/hugr-orchestra")
    result.add_argument("--ssh-helper", default=DEFAULT_BASE + "/sol-ratified-ssh")
    result.add_argument("--after-seq", type=int, required=True)
    result.add_argument("--watcher-log")
    return result


def prepare_args(args):
    os.umask(0o077)
    require((args.run, args.job, args.attempt) == (HOST["runID"], HOST["jobID"], HOST["attempt"]), "Use the actual reviewed V11 host")
    require(args.after_seq >= BASELINE, "Observation boundary precedes the actual v10 pre-plan boundary")
    for name in ("out", "host_root", "case_directory", "ssh_helper"):
        value = getattr(args, name)
        require(Path(value).is_absolute() and not any(ord(c) < 32 for c in value), "Use absolute " + name)
    args.out = Path(args.out)
    args.out.mkdir(parents=True, exist_ok=True, mode=0o700)
    return args


def load_state(args):
    state = read_json(args.out / "preparation-state.json")
    require(state.get("sessionID") == SID and state.get("projectID") == PROJECT, "Wrong original Session/project")
    require(state.get("runtimeRevision") == RUNTIME and state.get("workCardID") == CARD_ID
            and state.get("methodVersion") == METHOD, "Prepared state is not v5/final runtime")
    require(tuple(str(state.get(k)) for k in ("hostRun", "hostJob", "hostAttempt")) ==
            tuple(str(v) for v in (args.run, args.job, args.attempt)), "Prepared state belongs to another host")
    require(state.get("intentSHA256") == INTENT_SHA, "Frozen execution intent changed")
    require(sha((args.out / "work-card.txt").read_bytes()) == state.get("workCardHash"), "Prepared card bytes changed")
    evidence = state.get("qualificationEvidence", {})
    require(evidence.get("qualificationReportSHA256") == REPORT_SHA and
            evidence.get("qualificationReportReadbackSHA256") == REPORT_SHA, "Wrong qualification evidence binding")
    require(evidence.get("qualificationReportPath") == state.get("qualificationReportPath"), "Report path differs in state")
    return state


def save(args, name, value):
    (args.out / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def save_exact(args, name, value):
    path = args.out / name
    raw = (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()
    if path.exists():
        require(read_json(path) == value, "Refusing to overwrite different native record: " + name)
        return
    with path.open("xb") as target:
        target.write(raw)


def watcher_tail(args):
    if not args.watcher_log or not Path(args.watcher_log).is_file():
        return []
    result = []
    for line in Path(args.watcher_log).read_text().splitlines()[-3:]:
        try:
            item = json.loads(line)
        except ValueError:
            result.append({"unparsedLine": True})
            continue
        result.append({k: item[k] for k in ("status", "checkpointID") if k in item})
    return result


def brief(event):
    data = event["data"]
    result = {"id": event["id"], "seq": event["seq"], "type": event["type"]}
    for key in ("tool", "finish", "outcome", "verdict"):
        if key in data:
            result[key] = data[key]
    if "error" in data:
        error = data["error"]
        result["errorType"] = error.get("type", error.get("_tag")) if isinstance(error, dict) else type(error).__name__
    if isinstance(data.get("input"), dict):
        result["inputKeys"] = list(data["input"])
    # Full event bodies stay in the private snapshot, never stdout.
    return result


REMOTE_COMMON = "\nimport base64, datetime, hashlib, json, os, pathlib, re, sqlite3, subprocess, sys, urllib.request\nos.umask(0o077)\npayload = json.load(sys.stdin)\nroot = pathlib.Path(payload['hostRoot'])\nsid = payload['sessionID']\nruntime = payload['runtimeRevision']\nactual_runtime = subprocess.check_output(['git', '-C', str(root/'runtime'), 'rev-parse', 'HEAD'], text=True).strip()\nif actual_runtime != runtime:\n    raise SystemExit('Installed runtime pin differs')\njob_file = root/'operator/actions-job-id'\njob_checked = job_file.is_file()\nif job_checked and job_file.read_text().strip() != str(payload['jobID']):\n    raise SystemExit('Installed Actions job ID differs')\ndef need(ok, message):\n    if not ok:\n        raise SystemExit(message)\ndef observed_at():\n    return datetime.datetime.now(datetime.timezone.utc).isoformat()\ndef database():\n    connection = sqlite3.connect((root/'orchestra.sqlite').as_uri()+'?mode=ro', uri=True)\n    connection.execute('PRAGMA query_only=ON')\n    connection.execute('BEGIN')\n    return connection\ndef events_after(db, session, after):\n    return [{'id': i, 'seq': s, 'type': t, 'data': json.loads(d)}\n            for i, s, t, d in db.execute('SELECT id,seq,type,data FROM event WHERE aggregate_id=? AND seq>? ORDER BY seq', (session, after))]\ndef get_api(path):\n    password = (root/'server-password').read_text().strip()\n    auth = base64.b64encode(('orchestra:'+password).encode()).decode()\n    request = urllib.request.Request('http://127.0.0.1:1456'+path, headers={'Authorization': 'Basic '+auth})\n    with urllib.request.urlopen(request, timeout=20) as response:\n        return json.load(response)\ndef active_sessions():\n    value = get_api('/api/session/active')\n    return value.get('data', value)\ndef host_identity():\n    return {'runID': payload['runID'], 'jobID': payload['jobID'], 'attempt': payload['attempt'],\n            'runtimeRevision': actual_runtime, 'jobFileMatched': job_checked}\ndef glob_match(value, pattern):\n    def units(text):\n        raw = text.encode('utf-16-le', errors='surrogatepass')\n        return ''.join(chr(raw[i] + 256 * raw[i+1]) for i in range(0, len(raw), 2))\n    value, pattern = (units(text.replace('\\\\', '/')) for text in (value, pattern))\n    def match(candidate):\n        expression = ''.join('.*' if c == '*' else '.' if c == '?' else re.escape(c) for c in candidate)\n        return re.fullmatch(expression, value, flags=re.DOTALL) is not None\n    return match(pattern) or (pattern.endswith(' *') and match(pattern[:-2]))\n\ndef effect(rules, action, resource):\n    for rule in reversed(rules):\n        if glob_match(action, rule['action']) and glob_match(resource, rule['resource']):\n            return rule['effect']\n    return 'ask'\n\n\ndef authority_readback(evidence):\n    import stat\n    import urllib.parse\n    expected = {'schema': 'sol-runtime-authority-evidence-v1', 'sourceCommit': '4d894f13441691e4c058cfc7cdd3d1249a3523bd', 'runtimeRevision': 'c88a2cab724a337e0327987816639622d3ad3b04', 'caseHead': '3c199f8ba92a808da542b387ef869dacf73cf9a2', 'caseTree': 'e31ac27d009ee9112a62ebce499f7f0b12225614', 'directory': '/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output', 'authorityPath': '/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/sol-operational-runtime-authority-v5.json', 'authoritySHA256': 'b263954b2ce87cdc6740a7e2ba5dcb17b9ad5e3f8278c9c36a5c80d853a3735a', 'files': [{'file': 'sol-operational-runtime-authority-v5.json', 'path': '/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/sol-operational-runtime-authority-v5.json', 'sha256': 'b263954b2ce87cdc6740a7e2ba5dcb17b9ad5e3f8278c9c36a5c80d853a3735a', 'bytes': 13157, 'mode': '0400', 'regular': True}, {'file': 'runtime-lineage-evidence.json', 'path': '/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/runtime-lineage-evidence.json', 'sha256': '8cdd3349c6dd47b3017f6f982932d213f3c51103e85070a2d071013a713c87d2', 'bytes': 18709, 'mode': '0400', 'regular': True}, {'file': 'runtime-gate-runs.json', 'path': '/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/runtime-gate-runs.json', 'sha256': '1d67c6c6d604f854ce8dbd85bd5d150a81d90da1c666ff945495e54ec68e4992', 'bytes': 5366, 'mode': '0400', 'regular': True}]}\n    need(isinstance(evidence, dict), 'Missing explicit runtime authority binding')\n    for key in ('schema','sourceCommit','runtimeRevision','caseHead','caseTree','directory','authorityPath','authoritySHA256','files'):\n        need(evidence.get(key) == expected[key], 'Runtime authority binding differs: '+key)\n    directory = root/'data/orchestra/tool-output'\n    need(str(directory) == expected['directory'] and directory.resolve(strict=True) == directory, 'Runtime authority directory is not canonical')\n    case = pathlib.Path(payload['caseDirectory'])\n    need(case.is_absolute() and case.resolve(strict=True) == case, 'Case directory is not canonical')\n    permissions = get_api('/api/agent?'+urllib.parse.urlencode({'location[directory]':str(case)}))\n    need(pathlib.Path(permissions['location']['directory']).resolve(strict=True) == case, 'Agent permissions location differs')\n    lucy = [item for item in permissions['data'] if item.get('id') == 'lucy']\n    need(len(lucy) == 1 and isinstance(lucy[0].get('permissions'), list), 'Missing actual Lucy permission rules')\n    rules = lucy[0]['permissions']\n    need(all(isinstance(rule, dict) and all(isinstance(rule.get(key), str) for key in ('action','resource','effect')) for rule in rules), 'Malformed Lucy permission rules')\n    for item in expected['files']:\n        path = pathlib.Path(item['path'])\n        need(path.parent == directory and path.name == item['file'] and path.resolve(strict=True) == path, 'Authority file is not canonical and flat')\n        need(effect(rules, 'read', str(path)) == 'allow' and effect(rules, 'external_directory', str(path)) == 'allow', 'Authority file is not currently readable under Lucy permissions')\n        descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)\n        with os.fdopen(descriptor, 'rb') as source:\n            info = os.fstat(source.fileno())\n            need(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == 0o400, 'Authority file is not an owner regular single-link readonly file')\n            raw = source.read()\n        need(len(raw) == item['bytes'] and hashlib.sha256(raw).hexdigest() == item['sha256'], 'Actual committed authority bytes differ')\n    return {'sourceCommit':expected['sourceCommit'], 'authorityPath':expected['authorityPath'], 'authoritySHA256':expected['authoritySHA256'], 'filesVerified':3, 'effectiveLucyReadPermissionVerified':True}\n\ndef report_readback(state):\n    authority = authority_readback(state.get('runtimeAuthorityEvidence'))\n    current_readable = current_c6_readable_readback(state['c6ReadableEvidence'], state)\n    evidence = state['qualificationEvidence']\n    report = pathlib.Path(evidence['qualificationReportPath'])\n    directory = pathlib.Path(evidence['reviewerReadableOutputDirectory'])\n    need(report.is_absolute() and report.parent == directory and directory.name == 'tool-output', 'Report path differs')\n    need(report.name == payload['reportName'] and report.is_file() and not report.is_symlink(), 'Report is not a regular flat file')\n    need(report.resolve() == report and directory.resolve() == directory, 'Report path is not canonical')\n    digest = hashlib.sha256(report.read_bytes()).hexdigest()\n    need(digest == payload['reportSHA256'], 'Actual host report hash differs')\n    # Re-read all delivered C6 bytes before each validation/review/presentation admission.\n    # The existing caller invokes this preflight twice; no new native input is created here.\n    import stat\n    delivery = state.get('c6EvidenceDelivery')\n    need(isinstance(delivery, dict), 'C6 documentary delivery is absent')\n    manifest, manifest_file = delivery['manifest'], delivery['manifestFile']\n    need(manifest.get('schema') == 'sol-c6-evidence-stage-v1' and\n         manifest['readbackSHA256'] == state['c6ReadbackSHA256'] and\n         manifest['readbackPath'] == state['c6ReviewerReadbackPath'] and\n         manifest_file['path'] == state['c6StageManifestPath'] and\n         manifest_file['sha256'] == state['c6StageManifestSHA256'], 'Prepared C6 delivery binding differs')\n    for key in ('runtimeRevision', 'hostRun', 'hostJob', 'hostAttempt', 'sessionID', 'projectID',\n                'planRevisionID', 'contextRecordID', 'catalogAfterSeq', 'catalogCallEventID'):\n        need(manifest.get(key) == state[key], 'C6 delivery differs from prepared state: '+key)\n    items = manifest['files'] + [manifest_file]\n    need(len(items) == 7 and len({item['path'] for item in items}) == 7, 'C6 file roster differs')\n    for item in items:\n        path = pathlib.Path(item['path'])\n        need(path.is_absolute() and path.parent == directory and path.name == item['file'] and\n             path.resolve(strict=True) == path, 'C6 evidence path is not a canonical flat file')\n        descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)\n        with os.fdopen(descriptor, 'rb') as source:\n            info = os.fstat(source.fileno())\n            need(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and\n                 stat.S_IMODE(info.st_mode) == 0o400, 'C6 evidence is not a regular readonly file')\n            raw = source.read()\n        need(len(raw) == item['bytes'] and hashlib.sha256(raw).hexdigest() == item['sha256'],\n             'Actual staged C6 evidence bytes differ')\n    return {'path': str(report), 'directory': str(directory), 'sha256': digest, 'regular': True, 'historicalRuntimeAuthority': authority, 'readableEvidence': readable_evidence_observation,\n            'runtimeDelta': runtime_delta_observation, 'currentC6Readable': current_readable,\n            'c6FilesVerified': len(items), 'c6ReadbackPath': manifest['readbackPath'],\n            'c6ReadbackSHA256': manifest['readbackSHA256']}\n\n# Current configuration comes from the actual v10 bootstrap; historical config hashes stay historical.\n_v10_configuration = {'paths': ['/home/runner/work/_temp/sol-native-recovery/operator/orchestra.json', '/home/runner/work/_temp/sol-native-recovery/config/orchestra/orchestra.json'], 'sha256': 'a06c7f0f010baf6609b475724ae1e9e2840e0d02e2309a8cef7dcb53293a3ede'}\nimport stat as _v10_stat\nfor _v10_value in _v10_configuration['paths']:\n    _v10_path = pathlib.Path(_v10_value)\n    need(_v10_path.is_absolute() and _v10_path.resolve(strict=True) == _v10_path, 'Current configuration path differs')\n    _v10_descriptor = os.open(_v10_path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)\n    with os.fdopen(_v10_descriptor, 'rb') as _v10_stream:\n        _v10_info = os.fstat(_v10_stream.fileno())\n        need(_v10_stat.S_ISREG(_v10_info.st_mode) and _v10_info.st_uid == os.getuid() and _v10_info.st_nlink == 1, 'Current configuration is not a regular owner file')\n        need(hashlib.sha256(_v10_stream.read()).hexdigest() == _v10_configuration['sha256'], 'Actual current bootstrap configuration bytes changed')\n"


def remote(args, code, extra=None, label="readback", timeout=100):
    payload = {"hostRoot": args.host_root, "caseDirectory": args.case_directory,
               "sessionID": SID, "projectID": PROJECT, "runtimeRevision": RUNTIME,
               "workCardID": CARD_ID, "runID": args.run, "jobID": args.job, "attempt": args.attempt,
               "afterSequence": args.after_seq, "reportName": REPORT_NAME, "reportSHA256": REPORT_SHA}
    if extra:
        payload.update(extra)
    guard_source = ""
    binding = (extra or {}).get("state") or (extra or {}).get("v11Bindings")
    if binding is not None:
        payload.update(guard_payload(binding))
        guard_source = REMOTE_GUARD
        if (extra or {}).get("phase") in ("plan", "validation", "review", "presentation"):
            guard_source += "\nv11_preflight()\nv11_stage_historical_maps()\n"
    readable_source = ""
    delta_source = ""
    if extra:
        state = extra.get("state")
        delta = state.get("runtimeDeltaEvidence") if state is not None else extra.get("runtimeDeltaEvidence")
        historical = state.get("readableEvidence") if state is not None else extra.get("historicalReadableEvidence")
        if delta is not None:
            delta_source = (REMOTE_RUNTIME_DELTA + "\nruntime_delta_observation = runtime_delta_readback(" + repr(delta) + ")\n")
        if historical is not None:
            readable_source = remote_historical_readable_preflight(historical)
    operation = REMOTE_COMMON + "\n" + guard_source + "\n" + delta_source + "\n" + readable_source + "\n" + REMOTE_C6_READABLE + "\n" + code
    operation_sha = sha(operation.encode())
    bootstrap = (
        "import hashlib, io, json, sys\n"
        "_sol_native_bundle = json.load(sys.stdin)\n"
        "_sol_native_program = _sol_native_bundle['operation']\n"
        "if hashlib.sha256(_sol_native_program.encode()).hexdigest() != " + repr(operation_sha) + ":\n"
        "    raise SystemExit('Native operation transport hash differs')\n"
        "sys.stdin = io.StringIO(_sol_native_bundle['input'])\n"
        "exec(compile(_sol_native_program, '<sol-native-operation>', 'exec'), globals())\n"
    )
    envelope = {"operation": operation, "input": json.dumps(payload)}
    command = shlex.join(["python3", "-c", bootstrap])
    try:
        result = subprocess.run([args.ssh_helper, str(args.run), command], input=json.dumps(envelope).encode(),
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout)
    except subprocess.TimeoutExpired as error:
        (args.out / (label + "-transport-error.private.txt")).write_bytes(error.stderr or b"")
        raise SystemExit("Transport timed out; reconcile native state before any admission retry") from None
    if result.returncode:
        (args.out / (label + "-transport-error.private.txt")).write_bytes(result.stderr)
        raise SystemExit("Remote preflight/readback failed; inspect the private error file. No automatic retry.")
    try:
        return json.loads(result.stdout)
    except ValueError:
        (args.out / (label + "-unexpected-output.private.txt")).write_bytes(result.stdout)
        raise SystemExit("Unexpected transport response; reconcile native state before any admission retry") from None
