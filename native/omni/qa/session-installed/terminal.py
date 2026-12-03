"""A controlling PTY and finite, marker-driven interaction; no sleeps or expect dependency."""

import errno
import fcntl
import json
import os
import pty
import select
import signal
import struct
import termios
import time

from support import Pinned, identity
from fixture import PREFIX


def bounded_output(value, limit=4096):
    if isinstance(value, bytes):
        value = value.decode(errors="replace")
    if len(value) <= limit * 2:
        return value
    return value[:limit] + "\n[... output omitted ...]\n" + value[-limit:]


class Terminal:
    def __init__(self, argv, env, cwd, mask=0o077):
        pid, self.fd = pty.fork()
        if pid == 0:
            try:
                os.chdir(cwd)
                os.umask(mask)
                os.execve(argv[0], argv, env)
            except BaseException as error:
                os.write(2, ("PTY exec failed: " + repr(error) + "\n").encode(errors="replace"))
                os._exit(127)
        self.pid = pid
        self.pin = Pinned(identity(pid))
        self.buffer = ""
        self.transcript = ""
        self.reaped = False
        self.returncode = None
        self.resize(80, 24)

    def diagnostics(self, message):
        if not self.reaped:
            pid, status = os.waitpid(self.pid, os.WNOHANG)
            if pid:
                self.reaped = True
                self.returncode = os.waitstatus_to_exitcode(status)
        return message + "; diagnostics=" + json.dumps({
            "pid": self.pid, "exitCode": self.returncode,
            "transcript": bounded_output(self.transcript)})

    def resize(self, columns, lines):
        fcntl.ioctl(self.fd, termios.TIOCSWINSZ, struct.pack("HHHH", lines, columns, 0, 0))

    def send(self, text):
        data = text.encode() if isinstance(text, str) else text
        while data:
            written = os.write(self.fd, data)
            data = data[written:]

    def command(self, text):
        self.send(text + "\n")

    def read(self, deadline):
        remaining = deadline - time.monotonic()
        if remaining <= 0 or not select.select([self.fd], [], [], remaining)[0]:
            raise TimeoutError(self.diagnostics("The terminal did not reach its required marker"))
        try:
            data = os.read(self.fd, 65536)
        except OSError as error:
            if error.errno == errno.EIO:
                raise RuntimeError(self.diagnostics("The terminal closed before its required marker")) from error
            raise
        if not data:
            raise RuntimeError(self.diagnostics("The terminal ended before its required marker"))
        text = data.decode(errors="replace")
        self.buffer += text
        self.transcript += text
        if len(self.transcript) > 4 * 1024 * 1024:
            raise AssertionError("The terminal transcript exceeded the acceptance size bound")

    def event(self, expected, label=None, timeout=20, predicate=None):
        deadline = time.monotonic() + timeout
        while True:
            start = self.buffer.find(PREFIX)
            if start >= 0:
                end = self.buffer.find("\n", start)
                if end >= 0:
                    raw = self.buffer[start + len(PREFIX):end].strip("\r")
                    self.buffer = self.buffer[end + 1:]
                    value = json.loads(raw)
                    if (value.get("event") == expected and (label is None or value.get("label") == label)
                            and (predicate is None or predicate(value))):
                        return value
                    continue
            self.read(deadline)

    def text(self, expected, timeout=10):
        deadline = time.monotonic() + timeout
        while expected not in self.buffer:
            self.read(deadline)
        end = self.buffer.index(expected) + len(expected)
        self.buffer = self.buffer[end:]

    def wait(self, timeout=15):
        if not self.reaped:
            self.pin.wait(timeout)
            _, status = os.waitpid(self.pid, 0)
            self.reaped = True
            self.returncode = os.waitstatus_to_exitcode(status)
        return self.returncode

    def close(self):
        try:
            if not self.pin.exited():
                self.pin.send(signal.SIGKILL)
            if not self.reaped:
                self.wait()
        finally:
            os.close(self.fd)
            self.pin.close()


def pipe_event(process, expected, timeout=15):
    deadline = time.monotonic() + timeout
    buffer = b""
    streams = {process.stdout.fileno(): "stdout", process.stderr.fileno(): "stderr"}
    output = {"stdout": b"", "stderr": b""}

    def diagnostics(message):
        return message + "; diagnostics=" + json.dumps({
            "pid": process.pid, "exitCode": process.poll(),
            **{name: bounded_output(value) for name, value in output.items()}})

    while True:
        remaining = deadline - time.monotonic()
        if not streams:
            raise RuntimeError(diagnostics("The program ended before publishing readiness"))
        readable = select.select(list(streams), [], [], max(0, remaining))[0]
        if remaining <= 0 or not readable:
            raise TimeoutError(diagnostics("The program did not publish its required readiness marker"))
        for fd in readable:
            name = streams[fd]
            chunk = os.read(fd, 65536)
            if not chunk:
                del streams[fd]
                continue
            output[name] += chunk
            if sum(map(len, output.values())) > 4 * 1024 * 1024:
                raise AssertionError(diagnostics("The program output exceeded its acceptance size bound"))
            if name != "stdout":
                continue
            buffer += chunk
            if len(buffer) > 65536:
                raise AssertionError(diagnostics("The readiness marker exceeded its size bound"))
            while b"\n" in buffer:
                line, buffer = buffer.split(b"\n", 1)
                if line.startswith(PREFIX.encode()):
                    value = json.loads(line[len(PREFIX):])
                    if value.get("event") == expected:
                        return value
