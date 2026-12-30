"""Installed-entry-point helpers and identity-restricted ownership oracles."""

import json
import os
from pathlib import Path
import re
import signal
import socket
import subprocess
import time

from fixture import LITERAL
from support import (Pinned, cleanup_unit, finish_bridge, identity, marker, properties,
                     run, wait_group_empty)
from terminal import Terminal


def payload(result):
    value = json.loads(result.stdout)
    if isinstance(value, dict) and "ok" in value:
        if not value["ok"]:
            raise AssertionError("The product returned an error: " + json.dumps(value["error"]))
        return value["result"]
    return value


def alive(pin):
    if pin.exited() or identity(pin.identity["pid"])["birth"] != pin.identity["birth"]:
        raise AssertionError("An expected process identity no longer exists")


class Case:
    def __init__(self, settings, name):
        self.settings = settings
        self.name = name
        self.root = Path(settings["root"]) / name
        self.home, self.work, self.state = (self.root / part for part in ("home", "work $% space", "state"))
        for path in (self.home, self.work, self.state):
            path.mkdir(mode=0o700, parents=True)
        self.env = {**settings["environment"], "HOME": str(self.home),
                    "XDG_CONFIG_HOME": str(self.home / ".config"),
                    "XDG_STATE_HOME": str(self.home / ".local/state"),
                    "TERM": "xterm-256color", "FABRIC_TEST_LITERAL": LITERAL}
        self.binary, self.cli, self.node = (settings[key] for key in ("binary", "cli", "node"))
        self.fixture = str(Path(__file__).with_name("fixture.py"))
        self.python = "/usr/bin/python3"
        self.pins, self.processes, self.terminals, self.sessions = [], [], [], []
        self.outcome = {"name": name, "status": "failed", "assertions": {}}

    def cli_call(self, args, check=True, env=None):
        result = subprocess.run([self.node, self.cli, *args, "--state-dir", str(self.state), "--json"],
                                env=env or self.env, cwd=self.work, umask=0o027,
                                timeout=30, capture_output=True, text=True, check=False)
        if check and result.returncode:
            raise AssertionError("The installed CLI failed: " + result.stdout + result.stderr)
        return result

    def native(self, command, *args, check=True):
        return run([self.binary, command, "--state-dir", str(self.state), *args, "--json"],
                   self.env, timeout=30, check=check)

    def pin(self, item):
        existing = next((pin for pin in self.pins if pin.identity["pid"] == item["pid"]
                         and pin.identity["birth"] == item["birth"]), None)
        if existing:
            return existing
        pin = Pinned(item)
        self.pins.append(pin)
        return pin

    def spawn(self, argv, env=None):
        process = subprocess.Popen(argv, env=env or self.env, cwd=self.work, umask=0o077,
                                   stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.processes.append(process)
        return process

    def terminal(self, argv, env=None):
        terminal = Terminal(argv, env or self.env, str(self.work))
        self.terminals.append(terminal)
        return terminal

    def bind(self, root, children=()):
        match = re.search(r"/(hugr-fabric-session-([0-9a-f]{32})\.service)$", root["cgroup"])
        if not match:
            raise AssertionError("The target was not born in a product session cgroup")
        unit, session_id = match[1], match[2]
        fields = properties(unit, self.env)
        expected = {"Type": "exec", "ExitType": "main", "KillMode": "control-group",
                    "SendSIGKILL": "yes", "TimeoutStopUSec": "2s", "Restart": "no",
                    "RemainAfterExit": "no", "Delegate": "no", "ActiveState": "active"}
        if any(fields.get(key) != value for key, value in expected.items()):
            raise AssertionError("The installed launcher did not apply the ownership policy")
        if int(fields["MainPID"]) != root["pid"] or fields["ControlGroup"] != root["cgroup"]:
            raise AssertionError("The actual session root is not the manager's MainPID")
        pins = [self.pin(item) for item in (root, *children)]
        session = {"id": session_id, "unit": unit, "cgroup": root["cgroup"], "root": root,
                   "pins": pins, "properties": fields}
        self.sessions.append(session)
        record_path = self.state / "sessions" / (session_id + ".json")
        record = json.loads(record_path.read_text())
        if set(record) != {"v", "id", "unit", "invocationId", "root", "cgroup"}:
            raise AssertionError("The private receipt contains unexpected fields")
        if record["v"] != 1 or record["id"] != session_id or record["unit"] != unit:
            raise AssertionError("The receipt did not identify the session's exact unit")
        if record["invocationId"] != fields["InvocationID"] or record["cgroup"] != root["cgroup"]:
            raise AssertionError("The receipt does not match the live activation")
        if record["root"] != {"pid": root["pid"], "birth": root["birth"]}:
            raise AssertionError("The receipt does not retain the root's native identity")
        if record_path.stat().st_mode & 0o777 != 0o600 or record_path.parent.stat().st_mode & 0o777 != 0o700:
            raise AssertionError("Session attribution is not private")
        for pin in pins:
            current = identity(pin.identity["pid"])
            if current["cgroup"] != fields["ControlGroup"] or pin.identity["cgroup"] != fields["ControlGroup"]:
                raise AssertionError("A descendant did not inherit ownership at creation")
            if current["uids"] != [os.getuid()] * 4:
                raise AssertionError("The session changed user identity")
        session.update(record=record, recordPath=record_path)
        self.outcome.setdefault("sessions", []).append({"id": session_id, "properties": fields,
                                                       "receipt": record, "identities": [p.identity for p in pins]})
        listing = payload(self.cli_call(["sessions", "list"]))
        if not any(item["id"] == session_id for item in listing):
            raise AssertionError("The installed CLI did not list its verified session")
        return session

    def observer(self):
        process = self.spawn([self.binary, "serve", "--state-dir", str(self.state)])
        ready = marker(process)
        if ready["pid"] != process.pid or ready["socket"] != str(self.state / "service.sock"):
            raise AssertionError("The installed observer did not identify its real socket and PID")
        self.pin(identity(process.pid))
        return process

    def request(self, op="list"):
        with socket.socket(socket.AF_UNIX) as connection:
            connection.settimeout(5)
            connection.connect(str(self.state / "service.sock"))
            connection.sendall((json.dumps({"v": 2, "op": op}) + "\n").encode())
            data = b""
            while b"\n" not in data:
                chunk = connection.recv(65536)
                if not chunk or len(data) + len(chunk) > 4 * 1024 * 1024:
                    raise AssertionError("The observer did not return a complete bounded reply")
                data += chunk
        value = json.loads(data.split(b"\n", 1)[0])
        if value.get("v") != 2 or value.get("ok") is not True:
            raise AssertionError("The matching installed observer did not accept protocol v2")
        return value["result"]

    def inventory(self, session, managed=True):
        deadline = time.monotonic() + 15
        while True:
            response = self.cli_call(["ps"], check=False)
            listing = payload(response)
            items = {item["pid"]: item for item in listing["processes"]}
            expected = "managed" if managed else "observed"
            found = [items.get(pin.identity["pid"]) for pin in session["pins"]]
            if all(item and item["mode"] == expected for item in found):
                break
            if time.monotonic() >= deadline:
                raise TimeoutError("The observer did not publish the required attribution")
        if any(item["birth"] != pin.identity["birth"] for pin, item in zip(session["pins"], found)):
            raise AssertionError("The observer attributed a different process identity")
        if managed and any(item.get("sessionId") != session["id"] for item in found):
            raise AssertionError("The observer did not attribute the verified activation")
        if not managed and any(item.get("sessionId") for item in found):
            raise AssertionError("Unverified receipts granted a managed session identity")
        if managed and (response.returncode != 0 or not listing["sample"]["complete"]):
            raise AssertionError("The verified ownership inventory was reported as unhealthy")
        if not managed and (response.returncode == 0 or not listing["sample"]["error"]):
            raise AssertionError("Inconsistent receipts were not reported as degraded")
        if listing["coverage"]["sessions"] != int(managed):
            raise AssertionError("Session coverage did not count only verified activations")
        counts = listing["counts"]
        if not managed and counts["managed"] != 0:
            raise AssertionError("Degraded attribution retained managed process counts")
        if counts["observed"] + counts["managed"] != counts["returned"]:
            raise AssertionError("Observed and managed counts are not disjoint")
        sentinel = items.get(self.settings["sentinel"]["pid"])
        if not sentinel or sentinel["birth"] != self.settings["sentinel"]["birth"]:
            raise AssertionError("The outside sentinel disappeared from the inventory")
        if sentinel["mode"] != "observed" or sentinel.get("sessionId"):
            raise AssertionError("The observer claimed an external process as managed")
        return {"counts": counts, "coverage": listing["coverage"],
                "fixtureModes": [item["mode"] for item in found]}

    def stop_observer(self, process):
        pin = self.pin(identity(process.pid))
        pin.send(signal.SIGKILL)
        pin.wait()
        process.wait(timeout=5)

    def cleanup(self):
        errors = []
        for session in self.sessions:
            errors.extend(cleanup_unit(session["unit"], self.env, session["pins"]))
            try:
                wait_group_empty(session["cgroup"])
            except (OSError, TimeoutError) as error:
                errors.append(str(error))
        for terminal in self.terminals:
            try:
                terminal.close()
            except (OSError, TimeoutError, RuntimeError) as error:
                errors.append(str(error))
        for process in self.processes:
            try:
                finish_bridge(process)
            except (OSError, subprocess.TimeoutExpired) as error:
                errors.append(str(error))
        for pin in self.pins:
            try:
                if not pin.exited():
                    pin.send(signal.SIGKILL)
                pin.wait()
            except (OSError, TimeoutError) as error:
                errors.append(str(error))
            pin.close()
        self.outcome["cleanup"] = "pass" if not errors else errors
        if errors:
            self.outcome["status"] = "failed"
            raise AssertionError("Installed-session fixtures did not clean up: " + "; ".join(errors))
