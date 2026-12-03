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


class Terminal:
    def __init__(self, argv, env, cwd, mask=0o077):
        pid, self.fd = pty.fork()
        if pid == 0:
            try:
                os.chdir(cwd)
                os.umask(mask)
                os.execve(argv[0], argv, env)
            finally:
                os._exit(127)
        self.pid = pid
        self.pin = Pinned(identity(pid))
        self.buffer = ""
        self.transcript = ""
        self.reaped = False
        self.resize(80, 24)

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
            raise TimeoutError("The terminal did not reach the required marker before its deadline")
        try:
            data = os.read(self.fd, 65536)
        except OSError as error:
            if error.errno == errno.EIO:
                raise RuntimeError("The terminal closed before the required marker") from error
            raise
        if not data:
            raise RuntimeError("The terminal ended before the required marker")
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
        self.pin.wait(timeout)
        _, status = os.waitpid(self.pid, 0)
        self.reaped = True
        return os.waitstatus_to_exitcode(status)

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
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0 or not select.select([process.stdout], [], [], remaining)[0]:
            raise TimeoutError("The program did not publish its required readiness marker")
        chunk = os.read(process.stdout.fileno(), 65536)
        if not chunk:
            raise RuntimeError("The program ended before publishing readiness")
        buffer += chunk
        if len(buffer) > 65536:
            raise AssertionError("The readiness marker exceeded its size bound")
        while b"\n" in buffer:
            line, buffer = buffer.split(b"\n", 1)
            if line.startswith(PREFIX.encode()):
                value = json.loads(line[len(PREFIX):])
                if value.get("event") == expected:
                    return value
