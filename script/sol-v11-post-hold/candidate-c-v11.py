#!/usr/bin/env python3
"""Explicit phases for the already-authorized candidate C; nothing runs on import."""
import argparse
import base64
import hashlib
import importlib
import json
import os
from pathlib import Path
import shlex
import stat
import subprocess
import sys

from candidate_c_v11 import PUBLIC_CONFIG, REMOTE_CAPTURE
from v11_post_support import post_payload, REMOTE_POST_GUARD

BASE = Path("/Users/gustavoschneiter/Documents/HuGR/orchestra-sol-native-return/operator-state")
REC = BASE / "recovery-20261130"
COMMON_SHA256 = 'ae8ce5db4d3ecef312cc4ea3e10897aa71c608d09027289380784988a328ab68'
CUSTODY_SHA256 = "43189047799fe57c744a6eeb5cdc0d43a535e0807128f5f71215d07fc7675c0f"
SID = "ses_ddcdd167effe1eV28PIu3oGtEJ"
PROJECT = "6d2de99a197af9c167f4291bc31321b4dd341c0c"
CASE = "3c199f8ba92a808da542b387ef869dacf73cf9a2"
CARD = 'sol-native-scope-recovery-v11'
METHOD = 'sol-recovery-20261202-v11'
HOST = {'runID': 46870857460, 'jobID': 143434617692, 'attempt': 2, 'runtimeRevision': '541ca9da4779a96a11eb6e0df36ec3c9aaf14127'}


def need(ok, reason):
    if not ok:
        raise SystemExit(reason)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def json_file(path):
    return json.loads(Path(path).read_bytes())


def save_exact(path, value, *, raw=False):
    data = value if raw else (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()
    if path.exists():
        need(path.read_bytes() == data, "Refusing to overwrite different observed C evidence: " + path.name)
    else:
        with path.open("xb") as output:
            output.write(data)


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
    need(message.get("kind") == "sol-c-signing-request-v1" and message.get("host") == HOST and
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
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("phase", choices=("attest", "gates", "official", "official-readback", "publish"))
    parser.add_argument("--held", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--native-out", type=Path, required=True)
    parser.add_argument("--native-helper-dir", type=Path, required=True)
    parser.add_argument("--held-module-dir", type=Path, default=Path(__file__).resolve().parent)
    parser.add_argument("--held-module", default="held_candidate_v11")
    parser.add_argument("--ssh-helper", type=Path, default=BASE / "sol-ratified-ssh")
    parser.add_argument("--dispatch-observation", required=True)
    parser.add_argument("--dispatch-observation-sha256", required=True)
    parser.add_argument("--expected-head", required=True, type=int)
    parser.add_argument("--official-run", type=int)
    parser.add_argument("--official-job", type=int)
    parser.add_argument("--official-attempt", type=int)
    args = parser.parse_args()
    os.umask(0o077)
    for name in ("held", "out", "native_out", "native_helper_dir", "held_module_dir", "ssh_helper"):
        value = getattr(args, name)
        need(value.is_absolute() and not any(ord(c) < 32 for c in str(value)), "Use an absolute safe " + name)
    common_path = args.native_helper_dir / "native_v11_common.py"
    need(sha(common_path.read_bytes()) == COMMON_SHA256, "Use root's canonical fixed v5b common; do not overwrite it")
    sys.path.insert(0, str(args.native_helper_dir))
    common = importlib.import_module("native_v11_common")
    sys.path.insert(0, str(args.held_module_dir))
    held_module = importlib.import_module(args.held_module)
    state = json_file(args.native_out / "preparation-state.json")
    pointer = json_file(args.native_out / "active-review.json")
    state = {**state, "validationRecordID": pointer["validationRecordID"]}
    card = (args.native_out / "work-card.txt").read_bytes()
    need(state.get("sessionID") == SID and state.get("projectID") == PROJECT and state.get("workCardID") == CARD and
         state.get("runtimeRevision") == PUBLIC_CONFIG["runtimeRevision"] and state.get("methodVersion") == METHOD and
         sha(card) == state.get("workCardHash"), "Current native VALID/card preparation differs")
    need([str(state.get(key)) for key in ("hostRun", "hostJob", "hostAttempt")] ==
         [str(HOST[key]) for key in ("runID", "jobID", "attempt")], "Current native host differs")
    held_raw = args.held.read_bytes()
    held = held_module.checked_held(held_raw, state)
    need(all(held.get("host", {}).get(key) == value for key, value in HOST.items()),
         "Held observation belongs to another host")
    if args.phase == "official-readback":
        need(all(isinstance(x, int) and x > 0 for x in (args.official_run, args.official_job, args.official_attempt)),
             "Official readback needs actual positive --official-run/--official-job/--official-attempt")
    args.out.mkdir(mode=0o700, parents=True, exist_ok=True)
    held_sha = sha(held_raw)
    save_exact(args.out / "held-candidate-observation.json", held_raw, raw=True)
    # A real VALID event is observed again remotely by the shared held preflight.
    payload = {"hostRoot": PUBLIC_CONFIG["hostRoot"], "caseDirectory": PUBLIC_CONFIG["worktree"],
               "sessionID": SID, "projectID": PROJECT, "runtimeRevision": PUBLIC_CONFIG["runtimeRevision"],
               "workCardID": CARD, "runID": HOST["runID"], "jobID": HOST["jobID"], "attempt": HOST["attempt"],
               "publicConfig": PUBLIC_CONFIG, "phase": args.phase, "held": held,
               "heldRaw": base64.b64encode(held_raw).decode(), "state": state,
               "officialRun": args.official_run, "officialJob": args.official_job, "officialAttempt": args.official_attempt,
               "ownerGithubToken": owner_token()}
    payload.update(post_payload(args, state, idle_required=True))
    common_source = common.REMOTE_COMMON
    needle = "payload = json.load(sys.stdin)"
    need(common_source.count(needle) == 1, "Canonical framing input anchor changed")
    common_source = common_source.replace(needle, "payload = _sol_payload", 1)
    operation = (common_source + "\n" + common.REMOTE_GUARD + "\n" + common.REMOTE_RUNTIME_DELTA + "\nruntime_delta_observation = runtime_delta_readback(" + repr(state["runtimeDeltaEvidence"]) + ")\n" +
                 common.remote_historical_readable_preflight(state["readableEvidence"]) + "\n" + common.REMOTE_C6_READABLE + "\n" + REMOTE_POST_GUARD + "\n" + REMOTE_CAPTURE + "\n" +
                 held_module.remote_held_preflight(held, require_no_code_review=True) + "\n" +
                 Path(__file__).with_name("candidate_c_remote.py").read_text())
    operation_sha = sha(operation.encode())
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
    command = [str(args.ssh_helper), str(HOST["runID"]), shlex.join(["python3", "-c", custody_bootstrap])]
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
    need(returncode == 0, "C phase failed; inspect retained remote evidence/private stderr before any retry")
    response = json.loads(output)
    need(response.get("kind") == "sol-c-phase-result-v1" and response.get("phase") == args.phase,
         "Unexpected C operation response")
    names = {"attest": "candidate-diagnostic-attestation.json", "gates": "candidate-hosted-gates-readback.json",
             "official": "candidate-c-official-run-readback.json", "official-readback": "candidate-c-official-run-readback.json",
             "publish": "candidate-c-publication-readback.json"}
    target = args.out / names[args.phase]
    save_exact(target, response["result"])
    save_exact(args.out / (args.phase + "-transport-readback.json"),
               {"phase": args.phase, "operationSHA256": operation_sha, "heldObservationSHA256": held_sha,
                "resultPath": str(target), "resultSHA256": sha(target.read_bytes()),
                "remoteEvidenceDirectory": response["remoteEvidenceDirectory"]})
    print(json.dumps({"phase": args.phase, "resultPath": str(target), "resultSHA256": sha(target.read_bytes()),
                      "remoteEvidenceDirectory": response["remoteEvidenceDirectory"],
                      "nativeEventsCreated": False}))


if __name__ == "__main__":
    main()
