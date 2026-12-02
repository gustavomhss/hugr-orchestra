#!/usr/bin/env python3
"""Explicit r11 transport for qualified candidate C; original native state and qualification body stay unchanged."""
import argparse
import base64
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import shlex
import stat
import subprocess
import sys
sys.dont_write_bytecode = True

BASE = Path("/Users/gustavoschneiter/Documents/HuGR/orchestra-sol-native-return/operator-state")
REC = BASE / "recovery-20261130"
NEW = REC / "tutubom-recovery-v10-20261202/transport-recovery-r11"
HERE = Path(__file__).resolve().parent
SID = "ses_ddcdd167effe1eV28PIu3oGtEJ"
PROJECT = "6d2de99a197af9c167f4291bc31321b4dd341c0c"
CASE = "3c199f8ba92a808da542b387ef869dacf73cf9a2"
RUNTIME = "541ca9da4779a96a11eb6e0df36ec3c9aaf14127"
CARD = "sol-native-scope-recovery-v10"
METHOD = "sol-recovery-20261202-v10"
BRANCH = "sol-v10-transport"
SOURCE_HOST = {"runID":46811122274,"jobID":143221740085,"attempt":1,"runtimeRevision":RUNTIME}
CUSTODY_SHA256 = "43189047799fe57c744a6eeb5cdc0d43a535e0807128f5f71215d07fc7675c0f"
SSH_SHA256 = "6afad101f34cbe593e6b15f5a447b6cbd59cdfa1f75404e1bcb6979d48eccad2"
QUALIFIED = {
    "candidate-c-v10.py":"b76b04f5f1ebbaef458fbfce2af47b7ed2c9369a42e3eda252f9d87787a478dd",
    "candidate_c_v10.py":"d2e428206d1e4665e2598dd67b6ba55f10d43528ccfc44793aef34bc9bdfe6cd",
    "candidate_c_remote.py":"418e04a7855e1c07ec5d4deef72dcf43c49dd92018a577c190a22924775cc3a6",
}
PUBLIC_CONFIG = None
REMOTE_CAPTURE = None

def need(ok, reason):
    if not ok:
        raise SystemExit(reason)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def regular_bytes(path):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, "Canonical physical source path required")
    info = path.lstat()
    need(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and info.st_uid == os.getuid()
         and not stat.S_IMODE(info.st_mode) & 0o022, "Owned regular source with protected permissions required")
    return path.read_bytes()

def json_file(path):
    return json.loads(regular_bytes(path))

def save_exact(path, value, *, raw=False):
    data = value if raw else (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()
    if path.exists() or path.is_symlink():
        need(regular_bytes(path) == data, "Refusing to overwrite different observed C evidence: " + path.name)
    else:
        descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(descriptor, "wb") as output:
            output.write(data)
            output.flush()
            os.fsync(output.fileno())

def validate_source_package(directory, expected, schema, required):
    need(re.fullmatch(r"[a-f0-9]{64}", expected) is not None, "Exact source manifest SHA-256 required")
    raw = regular_bytes(directory / "source-manifest.json")
    need(sha(raw) == expected, "Reviewed source package differs")
    manifest = json.loads(raw)
    need(manifest.get("schema") == schema and isinstance(manifest.get("files"), list), "Source package schema differs")
    seen = set()
    for entry in manifest["files"]:
        name = entry.get("path", entry.get("file"))
        need(isinstance(name, str), "Source package entry path required")
        relative = Path(name)
        need(not relative.is_absolute() and ".." not in relative.parts and relative.as_posix() == name
             and name not in seen, "Unsafe or duplicate source package path")
        seen.add(name)
        value = regular_bytes(directory / name)
        need(type(entry.get("bytes")) is int and len(value) == entry["bytes"] and sha(value) == entry.get("sha256"),
             "Reviewed package source bytes differ: " + name)
    need(set(required).issubset(seen), "Required source module is absent")
    return manifest

def load_module(path, name):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module

def current_host(args, ctx):
    actual = {"runID":args.run, "jobID":args.job, "attempt":args.attempt,
              "workflowSource":args.workflow_source, "branch":args.branch}
    need(all(type(actual[key]) is int and actual[key] > 0 for key in ("runID","jobID","attempt"))
         and re.fullmatch(r"[a-f0-9]{40}", actual["workflowSource"]) is not None
         and actual["branch"] == BRANCH, "Actual positive execution coordinates and agreed branch required")
    need(actual == ctx.execution_host, "Requested current host/source differs from verified transport bundle")
    host = {key:actual[key] for key in ("runID","jobID","attempt")}
    host["runtimeRevision"] = RUNTIME
    need(host == ctx.host and host["runID"] != SOURCE_HOST["runID"] and host["jobID"] != SOURCE_HOST["jobID"],
         "Current C host is not the distinct verified runtime host")
    return host

def current_mapping(path, expected, ctx):
    raw = regular_bytes(path)
    descriptor = ctx.mapping_descriptor
    need(sha(raw) == expected == descriptor["sha256"] and len(raw) == descriptor["bytes"]
         and raw == ctx.mapping_raw == base64.b64decode(descriptor["base64"], validate=True),
         "Explicit current map bytes differ from verified first-dispatch bundle")
    value = json.loads(raw)
    need(value == ctx.mapping and value.get("schema") == "sol-transport-recovery-map-r11"
         and value.get("executionHost") == ctx.execution_host, "Explicit current map host/source differs")
    return raw

def candidate_identity(held, tree, host):
    need(re.fullmatch(r"[a-f0-9]{40}", tree) is not None, "Explicit actual candidate tree is required")
    need(all(held.get("host", {}).get(key) == value for key,value in host.items()), "Held observation belongs to another current host")
    artifact = held.get("artifact", {})
    hold = held.get("hold", {})
    need(artifact.get("baseSHA") == CASE and artifact.get("headSHA") == tree
         and artifact.get("worktree") == "/home/runner/work/hugr-orchestra/hugr-orchestra",
         "Explicit candidate differs from actual held artifact")
    data = hold.get("data", {})
    need(hold.get("type") == "maestro.task.workflow_review_held.3" and isinstance(hold.get("id"), str)
         and data.get("target", {}).get("resultTree") == tree
         and re.fullmatch(r"[a-f0-9]{32}", data.get("challenge", "")) is not None,
         "Actual strict workflow hold is required")
    return tree

def compose_operation(prefix, capture, remote, candidate_tree):
    needle = "payload = json.load(sys.stdin)"
    need(prefix.count(needle) == 1, "Reviewed framing input anchor changed")
    need(sha(remote.encode()) == QUALIFIED["candidate_c_remote.py"], "Qualified C remote body changed")
    need(re.fullmatch(r"[a-f0-9]{40}", candidate_tree) is not None, "Actual candidate tree required")
    source = prefix.replace(needle, "payload = _sol_payload", 1)
    target_guard = ("\nneed(payload['candidateTree'] == " + repr(candidate_tree) +
                    " and payload['held']['artifact']['headSHA'] == payload['candidateTree'], "
                    "'Explicit candidate changed at remote boundary')\n")
    return source + "\n" + capture + target_guard + remote

def owner_token():
    # Called only during an explicitly invoked phase after a genuine held
    # observation has passed local checks. No token is logged or written.
    found = subprocess.run(["gh", "auth", "token", "--hostname", "github.com", "--user", "gustavomhss"],
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    need(found.returncode == 0, "Existing owner gh authentication is unavailable; no C operation started")
    token = found.stdout.decode().strip()
    need(token and "\n" not in token and "\r" not in token, "Invalid owner authentication response")
    env = {**os.environ, "GH_TOKEN": token, "GH_HOST": "github.com"}
    env.pop("GITHUB_TOKEN", None)
    identity = subprocess.run(["gh", "api", "user"], env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    need(identity.returncode == 0, "Owner credential identity cannot be verified")
    user = json.loads(identity.stdout)
    need(user.get("login") == "gustavomhss" and user.get("type") == "User",
         "Use the existing owner user credential, never the Actions GITHUB_TOKEN")
    repo = subprocess.run(["gh", "api", "repos/gustavomhss/hugr-orchestra"], env=env,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    need(repo.returncode == 0 and json.loads(repo.stdout).get("permissions", {}).get("push") is True,
         "Existing owner credential cannot publish the official test-ci snapshot")
    return token


def sign_request(message, args, held, held_sha):
    need(message.get("kind") == "sol-c-signing-request-v1" and message.get("host") == args.current_host and
         message.get("heldObservationSHA256") == held_sha and message.get("holdEventID") == held["hold"]["id"] and
         message.get("holdChallenge") == held["hold"]["data"]["challenge"], "Remote signing request is not the actual bound hold")
    raw = base64.b64decode(message["receipt"], validate=True)
    need(sha(raw) == message.get("payloadDigest"), "Requested C payload digest differs")
    receipt = json.loads(raw)
    artifact = held["artifact"]
    need(set(receipt) == {"version", "platform", "repository", "worktree", "base", "head", "tree",
                          "holdChallenge", "expectedPackageCases", "checks"} and
         receipt["version"] == 1 and receipt["platform"] == "linux" and receipt["repository"] == "gustavomhss/hugr-orchestra" and
         receipt["worktree"] == artifact["worktree"] and receipt["base"] == artifact["baseSHA"] == CASE and
         receipt["head"] == receipt["tree"] == artifact["headSHA"] and
         receipt["holdChallenge"] == held["hold"]["data"]["challenge"], "Signing request payload bindings differ")
    official = json_file(args.out / "candidate-c-official-run-readback.json")
    gates = json_file(args.out / "candidate-hosted-gates-readback.json")
    for observed in (official, gates):
        need(observed.get("heldObservationSHA256") == held_sha and observed.get("status") == "PASS",
             "No actual retained C/hosted-gate evidence for this signature")
    columns = ("id", "invocation", "workflow", "status", "snapshot", "run", "job", "attempt")
    expected = [{key: item[key] for key in columns} for item in gates["checks"]]
    expected.append({"id": "repo:bun run test:ci", "invocation": official["invocation"],
                     "workflow": official["workflow"], "status": "pass", "snapshot": official["snapshot"],
                     "run": official["run"], "job": official["job"], "attempt": official["attempt"],
                     "testCases": official["testCases"]})
    need(receipt["checks"] == expected and len(receipt["expectedPackageCases"]) == 5 and
         sorted((x["file"], x["name"]) for x in receipt["expectedPackageCases"]) ==
         sorted((x["file"], x["name"]) for x in official["testCases"]), "C signature would not bind the actual three gates/five tests")
    key = BASE / "next-hosted-signing/private.pem"
    public = BASE / "next-hosted-signing/public.spki.b64"
    info = key.lstat()
    need(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and stat.S_IMODE(info.st_mode) == 0o600 and
         key.resolve(strict=True) == key, "Existing private signing path is not an intact owner regular key")
    need(sha(public.read_bytes()) == PUBLIC_CONFIG["publicKeySHA256"], "Existing public signer differs from deployed public key")
    # Derive only its public half, in memory, at actual signing time.
    derived = subprocess.run(["openssl", "pkey", "-in", str(key), "-pubout", "-outform", "DER"],
                             stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    need(derived.returncode == 0 and derived.stdout == base64.b64decode(public.read_bytes(), validate=True),
         "Existing private signer does not match the deployed public key")
    payload_path = args.out / "candidate-c-payload-to-sign.json"
    save_exact(payload_path, raw, raw=True)
    signed = subprocess.run(["openssl", "pkeyutl", "-sign", "-inkey", str(key), "-rawin", "-in", str(payload_path)],
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    need(signed.returncode == 0 and len(signed.stdout) == 64, "Existing Ed25519 signer did not produce a signature")
    envelope = (json.dumps({"receipt": base64.b64encode(raw).decode(),
                            "signature": base64.b64encode(signed.stdout).decode()}, separators=(",", ":")) + "\n").encode()
    save_exact(args.out / "candidate-c-signed-envelope.json", envelope, raw=True)
    return {"kind": "sol-c-signed-envelope-v1", "envelope": base64.b64encode(envelope).decode()}


def main():
    global PUBLIC_CONFIG, REMOTE_CAPTURE
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("phase", choices=("attest", "gates", "official", "official-readback", "publish"))
    for name in ("held", "out", "native-state", "active-review", "first-bundle", "post-hold-directory", "mapping"):
        parser.add_argument("--" + name, required=True, type=Path)
    for name in ("source-manifest-sha256", "post-hold-manifest-sha256", "first-bundle-sha256",
                 "held-sha256", "candidate-tree", "workflow-source", "branch", "mapping-sha256"):
        parser.add_argument("--" + name, required=True)
    for name in ("run", "job", "attempt"):
        parser.add_argument("--" + name, type=int, required=True)
    parser.add_argument("--ssh-helper", type=Path, default=BASE / "sol-ratified-ssh")
    parser.add_argument("--official-run", type=int)
    parser.add_argument("--official-job", type=int)
    parser.add_argument("--official-attempt", type=int)
    args = parser.parse_args()
    os.umask(0o077)
    for name in ("held", "out", "native_state", "active_review", "first_bundle", "post_hold_directory", "ssh_helper", "mapping"):
        value = getattr(args, name)
        need(value.is_absolute() and not any(ord(c) < 32 for c in str(value)), "Use an absolute safe " + name)
    validate_source_package(HERE, args.source_manifest_sha256, "sol-candidate-qualification-source-r11",
                            {"candidate-c-r11.py", "qualified/candidate_c_v10.py", "qualified/candidate_c_remote.py"})
    validate_source_package(args.post_hold_directory, args.post_hold_manifest_sha256, "sol-post-hold-source-r11",
                            {"r11_later_transport.py"})
    for name, expected in QUALIFIED.items():
        need(sha(regular_bytes(HERE / "qualified" / name)) == expected, "Qualified candidate source changed: " + name)
    need(args.ssh_helper == BASE / "sol-ratified-ssh" and sha(regular_bytes(args.ssh_helper)) == SSH_SHA256
         and os.access(args.ssh_helper, os.X_OK), "Existing ratified SSH helper changed")
    sys.path.insert(0, str(args.post_hold_directory))
    shared = load_module(args.post_hold_directory / "r11_later_transport.py", "sol_r11_post_hold_transport")
    shared.validate_package(args.post_hold_directory, args.post_hold_manifest_sha256)
    ctx = shared.load_context(args.first_bundle, args.first_bundle_sha256, args.native_state, args.active_review)
    current_mapping(args.mapping, args.mapping_sha256, ctx)
    args.current_host = current_host(args, ctx)
    state = ctx.state
    card = regular_bytes(args.native_state.parent / "work-card.txt")
    need(state.get("sessionID") == SID and state.get("projectID") == PROJECT and state.get("workCardID") == CARD
         and state.get("runtimeRevision") == RUNTIME and state.get("methodVersion") == METHOD
         and sha(card) == state.get("workCardHash"), "Historical native VALID/card preparation differs")
    need([str(state.get(key)) for key in ("hostRun", "hostJob", "hostAttempt")] ==
         [str(SOURCE_HOST[key]) for key in ("runID", "jobID", "attempt")],
         "Historical native preparation host was rewritten")
    held_raw = regular_bytes(args.held)
    need(sha(held_raw) == args.held_sha256, "Exact actual held observation SHA-256 required")
    held = shared.checked_held(held_raw, ctx)
    candidate_identity(held, args.candidate_tree, args.current_host)
    if args.phase == "official-readback":
        need(all(type(x) is int and x > 0 for x in (args.official_run, args.official_job, args.official_attempt)),
             "Official readback needs actual positive --official-run/--official-job/--official-attempt")
    else:
        need(all(x is None for x in (args.official_run, args.official_job, args.official_attempt)),
             "Official coordinates belong only to the explicit readback phase")
    need(NEW in args.out.parents and args.out.parent.resolve(strict=True) == args.out.parent
         and not args.out.is_symlink() and not args.out.is_relative_to(HERE)
         and not args.out.is_relative_to(args.post_hold_directory), "New isolated qualification output required")
    args.out.mkdir(mode=0o700, exist_ok=True)
    info = args.out.lstat()
    need(stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid() and not stat.S_IMODE(info.st_mode) & 0o077,
         "Private owner qualification output required")
    held_sha = sha(held_raw)
    save_exact(args.out / "held-candidate-observation.json", held_raw, raw=True)
    config_module = load_module(HERE / "qualified/candidate_c_v10.py", "sol_qualified_candidate_config")
    PUBLIC_CONFIG, REMOTE_CAPTURE = config_module.PUBLIC_CONFIG, config_module.REMOTE_CAPTURE
    need(PUBLIC_CONFIG["runtimeRevision"] == RUNTIME, "Qualified C runtime differs")
    payload = shared.transport_payload(ctx)
    need(payload["state"] == state and
         [payload[key] for key in ("runID", "jobID", "attempt")] ==
         [args.current_host[key] for key in ("runID", "jobID", "attempt")] and
         payload["runtimeRevision"] == RUNTIME, "Current C transport payload differs")
    payload.update({"publicConfig": PUBLIC_CONFIG, "phase": args.phase, "held": held,
                    "heldRaw": base64.b64encode(held_raw).decode(), "candidateTree": args.candidate_tree,
                    "officialRun": args.official_run, "officialJob": args.official_job,
                    "officialAttempt": args.official_attempt})
    prefix = shared.remote_prefix(ctx, held, require_no_code_review=True)
    operation = compose_operation(prefix, REMOTE_CAPTURE,
                                  regular_bytes(HERE / "qualified/candidate_c_remote.py").decode(), args.candidate_tree)
    operation_sha = sha(operation.encode())
    save_exact(args.out / (args.phase + "-transport-attempt-r11.json"),
               {"schema":"sol-candidate-transport-attempt-r11", "phase":args.phase,
                "executionHost":ctx.execution_host, "sourceHost":SOURCE_HOST,
                "candidateTree":args.candidate_tree, "heldObservationSHA256":held_sha,
                "firstBundleSHA256":args.first_bundle_sha256, "sourceManifestSHA256":args.source_manifest_sha256,
                "mappingSHA256":args.mapping_sha256, "mappingLocalPath":str(args.mapping),
                "mappingRemotePath":ctx.mapping_descriptor["path"],
                "postHoldManifestSHA256":args.post_hold_manifest_sha256, "operationSHA256":operation_sha,
                "nativeEventsCreated":False})
    payload["ownerGithubToken"] = owner_token()
    bootstrap = (
        "import hashlib,json,os,sys\n"
        "os.umask(0o077)\n"
        "os.environ['PATH']='/home/runner/.bun/bin:'+os.environ.get('PATH','')\n"
        "_sol_frame=json.loads(sys.stdin.readline())\n"
        "_sol_operation=_sol_frame['operation']\n"
        "if hashlib.sha256(_sol_operation.encode()).hexdigest()!=" + repr(operation_sha) + ":\n"
        " raise SystemExit('C operation stdin transport digest differs')\n"
        "_sol_payload=_sol_frame.pop('payload')\n"
        "exec(compile(_sol_operation,'<sol-c-operator>','exec'),globals())\n"
    )
    custody = Path(PUBLIC_CONFIG["hostRoot"]) / "runtime/docs/handoffs/sol-native-review/with-hosted-custody.sh"
    custody_bootstrap = (
        "import hashlib,os,pathlib,sys\n"
        "p=pathlib.Path(" + repr(str(custody)) + ")\n"
        "if p.resolve(strict=True)!=p or hashlib.sha256(p.read_bytes()).hexdigest()!=" + repr(CUSTODY_SHA256) + ":\n"
        " raise SystemExit('Existing custody helper source differs')\n"
        "os.execv('/bin/bash',['bash',str(p)," + repr(PUBLIC_CONFIG["receiptDirectory"]) + "," +
        repr(PUBLIC_CONFIG["worktree"]) + ",'--','python3','-c'," + repr(bootstrap) + "])\n"
    )
    command = [str(args.ssh_helper), str(args.current_host["runID"]), shlex.join(["python3", "-c", custody_bootstrap])]
    frame = (json.dumps({"operation": operation, "payload": payload}, separators=(",", ":")) + "\n").encode()
    del payload["ownerGithubToken"]
    errors = args.out / (args.phase + "-transport.private.stderr")
    # The only argv program is the short framing/custody bootstrap. The large
    # program, held record and state are stdin data, avoiding Linux ARG_MAX.
    with errors.open("xb") as error_file:
        if args.phase == "publish":
            process = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=error_file)
            try:
                process.stdin.write(frame)
                process.stdin.flush()
                first = process.stdout.readline()
                need(first, "Publication preflight returned no signing request; inspect private stderr")
                message = json.loads(first)
                response = sign_request(message, args, held, held_sha)
                process.stdin.write((json.dumps(response) + "\n").encode())
                process.stdin.flush()
                output, _ = process.communicate()
            except BaseException:
                if process.poll() is None:
                    process.stdin.close()
                    process.wait()
                raise
            returncode = process.returncode
        else:
            process = subprocess.run(command, input=frame, stdout=subprocess.PIPE, stderr=error_file)
            output, returncode = process.stdout, process.returncode
    save_exact(args.out / (args.phase + "-transport.stdout.private.json"), output, raw=True)
    need(returncode == 0, "C phase failed; inspect retained remote evidence/private stderr before any retry")
    response = json.loads(output)
    need(response.get("kind") == "sol-c-phase-result-v1" and response.get("phase") == args.phase,
         "Unexpected C operation response")
    result = response.get("result", {})
    need(result.get("host") == args.current_host and result.get("resultTree") == args.candidate_tree
         and result.get("heldObservationSHA256") == held_sha and result.get("nativeEventsCreated") is False,
         "Qualified C result belongs to another current hold or transport")
    names = {"attest": "candidate-diagnostic-attestation.json", "gates": "candidate-hosted-gates-readback.json",
             "official": "candidate-c-official-run-readback.json", "official-readback": "candidate-c-official-run-readback.json",
             "publish": "candidate-c-publication-readback.json"}
    target = args.out / names[args.phase]
    save_exact(target, response["result"])
    save_exact(args.out / (args.phase + "-transport-readback.json"),
               {"phase": args.phase, "operationSHA256": operation_sha, "heldObservationSHA256": held_sha,
                "executionHost":ctx.execution_host, "sourceHost":SOURCE_HOST,
                "firstBundleSHA256":args.first_bundle_sha256, "sourceManifestSHA256":args.source_manifest_sha256,
                "mappingSHA256":args.mapping_sha256, "mappingLocalPath":str(args.mapping),
                "mappingRemotePath":ctx.mapping_descriptor["path"],
                "postHoldManifestSHA256":args.post_hold_manifest_sha256, "candidateTree":args.candidate_tree,
                "resultPath": str(target), "resultSHA256": sha(target.read_bytes()),
                "remoteEvidenceDirectory": response["remoteEvidenceDirectory"]})
    print(json.dumps({"phase": args.phase, "resultPath": str(target), "resultSHA256": sha(target.read_bytes()),
                      "remoteEvidenceDirectory": response["remoteEvidenceDirectory"],
                      "nativeEventsCreated": False}))


if __name__ == "__main__":
    main()
