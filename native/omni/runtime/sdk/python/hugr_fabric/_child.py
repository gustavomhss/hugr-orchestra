"""Ownership and typed handles for a private child."""
from __future__ import annotations

import ctypes as c
import weakref

from . import _abi as a
from ._data import FabricError, check, consume, copy, packet
from ._driver import direct, driver
from ._request import blob, command, ns, number


class NativeChild:
    def __init__(self, argv, *, stdin=None, backpressure=False, **options):
        if stdin not in (None, "pipe"):
            raise FabricError("INVALID_ARGUMENT", "stdin must be None or 'pipe'")
        spec = command(argv, **options)
        request = packet(a.SpawnOptions, command=c.pointer(spec))
        if stdin == "pipe":
            request.flags |= a.flags["SPAWN"]["PIPE_STDIN"]
        if backpressure:
            request.flags |= a.flags["SPAWN"]["BACKPRESSURE"]
        self.context = driver()
        self.api = self.context.api
        self.handle = direct(self.api, self.api.spawn, self.context.id, c.byref(request))
        self.release = weakref.finalize(self, self.api.release, self.handle)
        self.release.atexit = False
        self.pid, self.tree_id, _, _ = self.info()

    def info(self):
        item = packet(a.ChildInfo)
        check(self.api.child_info(self.handle, c.byref(item)))
        return item.pid, copy(item.tree_id, True), item.dropped_stdout, item.dropped_stderr

    @property
    def dropped_bytes(self):
        return self.info()[2:]

    def _write(self, data):
        dest = packet(a.InputTarget, kind=a.values["INPUT_TARGET"]["PRIVATE_CHILD"], child=self.handle)
        return self.context.start(self.api.write_start, c.byref(dest), c.byref(blob(data)))

    def _stop(self, grace):
        tree = packet(a.TreeTarget, kind=a.values["TREE_TARGET"]["PRIVATE_CHILD"], child=self.handle)
        options = packet(a.StopOptions)
        if grace is not None:
            options.flags = a.flags["STOP"]["HAS_GRACE"]
            options.grace_ns = ns(grace)
        return self.context.start(self.api.tree_stop_start, c.byref(tree), c.byref(options))

    def _processes(self):
        opts = packet(a.TreeReadOptions, mode=a.values["TREE_READ"]["PROCESSES"])
        return self.context.start(self.api.tree_read_start, self.handle, c.byref(opts))

    def _output(self, lines):
        opts = packet(a.OutputOptions, view=a.values["VIEW"]["LINES" if lines else "CHUNKS"])
        return direct(self.api, self.api.child_output, self.handle, c.byref(opts))

    def _read(self, cursor):
        return self.context.start(self.api.read_start, cursor, c.byref(packet(a.ReadOptions)))

    def resize(self, cols, rows):
        error = c.c_uint64()
        status = self.api.pty_resize(self.handle, number(cols, 16), number(rows, 16), c.byref(error))
        if error.value:
            consume(self.api, error.value)
        check(status)


class Child(NativeChild):
    def __enter__(self):
        return self

    def __exit__(self, *_):
        try:
            self.stop()
        finally:
            self.release()

    def wait(self):
        return self.context.start(self.api.root_wait_start, self.handle).result()

    def stop(self, grace=None):
        return self._stop(grace).result()

    def processes(self):
        return self._processes().result()

    def write(self, data):
        return self._write(data).result()

    def close_stdin(self):
        return self.context.start(self.api.stdin_close_start, self.handle).result()

    def output(self, *, lines=False):
        cursor = self._output(lines)
        try:
            while (item := self._read(cursor).result()) is not None:
                yield item
        finally:
            self.api.release(cursor)

    def lines(self):
        return self.output(lines=True)
