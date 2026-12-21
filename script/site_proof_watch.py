"""Watch the root CLI event stream without changing or retrying a tool call."""
import json
import os
import selectors
import signal
import subprocess
import tempfile
import time


class BoardSequence:
    def __init__(self):
        self.index = 0
        self.issue = None
        self.stop = None
        self.observed_after_stop = 0
        self.reviews = 0

    def accept(self, line):
        if self.stop:
            self.observed_after_stop += 1
            return
        try:
            event = json.loads(line)
            data = event["data"]
            kind = event["type"]
            if kind in ("retry", "error"):
                self.stop = kind
                return
            if kind != "tool_use":
                return
            tool = data["tool"]
            error = data.get("error")
            if error or data.get("result", {}).get("type") == "error":
                if (self.index == 0 and tool == "board_read" and error
                        and error.get("message") == "There is no board project DEBIT."):
                    self.index = 1
                    return
                self.stop = "refused:" + tool
                return
            sequence = ["board_read", "board_project", "board_read", "board_issue", "board_read", "task"]
            if self.index >= len(sequence):
                if tool == "maestro_request_review":
                    self.reviews += 1
                    if self.reviews > 1:
                        self.stop = "additional-review"
                if tool == "task":
                    self.stop = "additional-dispatch"
                return
            if sequence[self.index] != tool or self.index == 0:
                self.stop = "unexpected-board-event:" + tool
                return
            if self.index == 2 and data["structured"]["project"]["key"] != "DEBIT":
                self.stop = "wrong-project"
                return
            if self.index == 3:
                issue = data["structured"]["issue"]
                number = issue["number"]
                if (type(number) is not int or number < 1 or issue["ref"] != f"DEBIT-{number}"
                        or issue["seat"] != "backend" or not issue["id"]):
                    self.stop = "invalid-created-issue"
                    return
                handoff = data["structured"].get("board_read")
                if (not isinstance(handoff, dict) or type(handoff.get("issue")) is not int
                        or handoff != {"project": "DEBIT", "issue": number}):
                    self.stop = "invalid-read-handoff"
                    return
                self.issue = {k: issue[k] for k in ("id", "ref", "number", "seat")}
            if self.index == 4:
                actual = data["structured"]["issue"]["issue"]
                if (type(actual["number"]) is not int
                        or any(actual[key] != value for key, value in self.issue.items())):
                    self.stop = "wrong-read-issue"
                    return
            self.index += 1
        except (KeyError, TypeError, AttributeError, ValueError):
            self.stop = "invalid-event"


def observe(args, cwd, env, timeout):
    watcher = BoardSequence()
    started = time.monotonic()
    received = bytearray()
    consumed = 0
    with tempfile.TemporaryFile() as err, selectors.DefaultSelector() as selector:
        with subprocess.Popen(args, cwd=cwd, env=env, stdout=subprocess.PIPE, stderr=err,
                              start_new_session=True) as proc:
            selector.register(proc.stdout, selectors.EVENT_READ)
            while not watcher.stop:
                remaining = timeout - (time.monotonic() - started)
                if remaining <= 0 or not selector.select(remaining):
                    watcher.stop = "timeout"
                    break
                block = os.read(proc.stdout.fileno(), 65536)
                if not block:
                    if consumed != len(received):
                        watcher.accept(received[consumed:])
                    try:
                        proc.wait(timeout=max(0, timeout - (time.monotonic() - started)))
                    except subprocess.TimeoutExpired:
                        watcher.stop = "timeout"
                    break
                received.extend(block)
                while (end := received.find(b"\n", consumed)) >= 0:
                    watcher.accept(received[consumed:end])
                    consumed = end + 1
            if watcher.stop and proc.poll() is None:
                try:
                    os.killpg(proc.pid, signal.SIGTERM)
                except ProcessLookupError:
                    pass
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    os.killpg(proc.pid, signal.SIGKILL)
                    proc.wait(timeout=5)
            # Keep bytes buffered before termination, even on a refused turn.
            if watcher.stop:
                os.set_blocking(proc.stdout.fileno(), False)
                tail = proc.stdout.read() or b""
                received.extend(tail)
                watcher.observed_after_stop += len(tail.splitlines())
            err.seek(0)
            result = {"exitCode": proc.returncode, "timedOut": watcher.stop == "timeout",
                      "durationSeconds": round(time.monotonic() - started, 3),
                      "stopReason": watcher.stop, "observedEventsAfterStop": watcher.observed_after_stop,
                      "boardStages": watcher.index, "createdIssue": watcher.issue, "reviewCalls": watcher.reviews}
            return result, received.decode(errors="replace"), err.read().decode(errors="replace")
