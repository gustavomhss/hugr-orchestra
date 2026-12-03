"""Unmodified mini-swe-agent CLI, native deterministic model, and ordinary local commands."""

import hashlib
import json
from pathlib import Path
import shlex

from context import alive
from shell import command, enable, exit_shell, prepare, startup
from support import run
from terminal import bounded_output


COMMIT = "04d809ceab9df28f9adaed044884180159172930"
UPSTREAM = "https://github.com/SWE-agent/mini-swe-agent"
EXPECTED_BLOBS = {"run/mini.py": "ed1ecee4df04cf5b95ea7f65d7058bceb726c9f9",
                  "models/test_models.py": "ff989c175d60398d83e57d7ed91728398e72f532",
                  "environments/local.py": "2b12d33ec90c8db7bb8a36002ba09706be6e7f45"}
METADATA = """
import hashlib, importlib.metadata as m, json
from pathlib import Path
d=m.distribution('mini-swe-agent')
root=Path(d.locate_file('minisweagent'))
files=['run/mini.py','models/test_models.py','environments/local.py']
data={p:(root/p).read_bytes() for p in files}
print(json.dumps({'version':d.version,'origin':json.loads(d.read_text('direct_url.json')),
 'sourceSha256':{p:hashlib.sha256(v).hexdigest() for p,v in data.items()},
 'sourceGitBlobSha':{p:hashlib.sha1(b'blob '+str(len(v)).encode()+bytes([0])+v).hexdigest()
                     for p,v in data.items()}}))
"""


def external_agent(case):
    result = run([case.settings["miniPython"], "-c", METADATA], case.env, timeout=30, check=False)
    try:
        if result.returncode:
            raise ValueError("The metadata interpreter failed")
        metadata = json.loads(result.stdout)
    except (ValueError, TypeError) as error:
        details = {"exitCode": result.returncode, "stdout": bounded_output(result.stdout),
                   "stderr": bounded_output(result.stderr)}
        raise AssertionError("Public-agent metadata failed: " + json.dumps(details)) from error
    origin = metadata["origin"]
    if origin.get("url", "").removesuffix(".git") != UPSTREAM:
        raise AssertionError("The installed agent does not identify the selected public upstream")
    vcs = origin.get("vcs_info", {})
    if vcs.get("vcs") != "git" or vcs.get("commit_id") != COMMIT or vcs.get("requested_revision") != COMMIT:
        raise AssertionError("The installed agent does not identify the exact reviewed commit")
    if metadata["sourceGitBlobSha"] != EXPECTED_BLOBS:
        raise AssertionError("The installed CLI/model/environment differs from the reviewed public source")
    mini = str(Path(case.settings["miniPython"]).with_name("mini"))
    marker = case.work / "agent-child-ready.json"
    trajectory = case.work / "mini-trajectory.json"
    first = command(case, "agent-child", str(marker))
    second = "printf 'COMPLETE_TASK_AND_SUBMIT_FINAL_OUTPUT\\nproof done\\n'"
    outputs = [{"role": "assistant", "content": text,
                "extra": {"actions": [{"command": action}], "cost": 0}}
               for text, action in (("Create the fixture's background work.", first),
                                    ("Submit the completed fixture task.", second))]
    config = {"agent": {"system_template": "Execute the supplied local fixture actions.",
                        "instance_template": "{{ task }}", "step_limit": 3,
                        "wall_time_limit_seconds": 60},
              "model": {"model_name": "deterministic", "cost_per_call": 0, "outputs": outputs},
              "environment": {"cwd": str(case.work), "timeout": 15}}
    config_path = case.work / "mini-config.yaml"
    config_path.write_text(json.dumps(config))
    case.env["MSWEA_CONFIGURED"] = "true"
    prepare(case)
    enable(case)
    terminal, session = startup(case)
    argv = [mini, "-c", str(config_path), "--model-class", "deterministic",
            "--environment-class", "local", "-y", "--exit-immediately", "-l", "0",
            "-t", "Run the two deterministic local fixture actions.", "-o", str(trajectory)]
    terminal.command(shlex.join(argv) + "; " + command(case, "report", "agent-finished") + ' "$?"')
    finished = terminal.event("report", "agent-finished", timeout=90)
    if finished["previousStatus"] != 0 or finished["root"]["pid"] != session["root"]["pid"]:
        raise AssertionError("The official agent CLI failed or replaced its root Bash session")
    data = json.loads(trajectory.read_text())
    info = data["info"]
    if info.get("exit_status") != "Submitted" or info.get("submission", "").strip() != "proof done":
        raise AssertionError("The real agent trajectory did not record successful submission")
    if info["config"]["model_type"] != "minisweagent.models.test_models.DeterministicModel":
        raise AssertionError("The real agent did not use its native deterministic model")
    if info["config"]["environment_type"] != "minisweagent.environments.local.LocalEnvironment":
        raise AssertionError("The real agent did not execute its ordinary local environment")
    if info["model_stats"] != {"instance_cost": 0.0, "api_calls": 2}:
        raise AssertionError("The deterministic agent did not execute exactly the two intended calls")
    observations = [message.get("content", "") for message in data["messages"] if message.get("role") == "user"]
    if not any("fixture-child-ready" in str(text) and "<returncode>0</returncode>" in str(text)
               for text in observations):
        raise AssertionError("The real action did not complete normally after its child was ready")
    descendants = json.loads(marker.read_text())
    for item in descendants["children"]:
        if item["cgroup"] != session["cgroup"]:
            raise AssertionError("A real agent descendant did not inherit the automatic session")
        pinned = case.pin(item)
        alive(pinned)
        session["pins"].append(pinned)
    alive(session["pins"][0])
    case.outcome["agent"] = {"upstream": UPSTREAM, "commit": COMMIT, **metadata,
                            "entryPoint": "mini", "sourceModified": False,
                            "model": "native DeterministicModel", "paidModelInvocation": False,
                            "exitStatus": info["exit_status"], "deterministicCalls": 2,
                            "actionReturnCode": 0, "descendants": descendants["children"],
                            "trajectorySha256": hashlib.sha256(trajectory.read_bytes()).hexdigest()}
    case.outcome["trajectoryPath"] = str(trajectory)
    exit_shell(case, terminal, session, code=1)
    case.outcome["assertions"].update(unmodifiedPublicAgentExecuted=True,
                                      ordinaryAgentCommandsNeededNoAdapter=True,
                                      agentExitPreservedRootSessionAndDescendants=True,
                                      rootExitCleanedRealAgentDescendants=True)
