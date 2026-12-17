"""Borrow input until run_start returns. ctypes pointers keep their exporters alive."""
from __future__ import annotations

import ctypes as c
import math
import os

from . import _abi as a
from ._data import FabricError, packet


def blob(value):
    if isinstance(value, str):
        value = value.encode("utf-8")
    if not isinstance(value, bytes):
        raise TypeError("expected str or bytes")
    return a.Bytes(c.cast(c.c_char_p(value), c.POINTER(c.c_uint8)), len(value))


def optional(value):
    return None if value is None else c.pointer(blob(value))


def number(value, bits=64):
    if type(value) is not int or not 0 <= value < (1 << bits):
        raise FabricError("INVALID_ARGUMENT", f"expected an unsigned {bits}-bit integer")
    return value


def ns(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value < (1 << 64) / 1e9:
        raise FabricError("INVALID_ARGUMENT", "expected nonnegative seconds")
    return number(math.ceil(value * 1_000_000_000))


def command(argv, *, text=True, timeout=None, grace=None, cwd=None, env=None, inherit_env=True,
            max_rss_bytes=None, merge_stderr=False, pty=None):
    if isinstance(argv, (str, bytes)) or not argv:
        raise FabricError("INVALID_ARGUMENT", "expected a nonempty sequence of command arguments")
    items = tuple(os.fspath(s) for s in argv)
    if not items:
        raise FabricError("INVALID_ARGUMENT", "command has no program")
    args = (a.Bytes * (len(items) - 1))(*(blob(s) for s in items[1:]))
    spec = packet(a.CommandSpec, program=blob(items[0]), args=args, arg_count=len(args),
                  cwd=optional(None if cwd is None else os.fspath(cwd)))
    flags = a.flags["COMMAND"]
    if not text:
        spec.flags |= flags["BINARY_OUTPUT"]
    if merge_stderr:
        spec.flags |= flags["MERGE_STDERR"]
    if timeout is not None:
        spec.flags |= flags["HAS_TIMEOUT"]
        spec.timeout_ns = ns(timeout)
    if grace is not None:
        spec.flags |= flags["HAS_GRACE"]
        spec.grace_ns = ns(grace)
    if max_rss_bytes is not None:
        spec.flags |= flags["HAS_MAX_RSS"]
        spec.max_rss_bytes = number(max_rss_bytes)
    if pty is not None:
        cols, rows = pty
        spec.pty = c.pointer(a.PtySize(number(cols, 16), number(rows, 16)))
    if env is not None or not inherit_env:
        pairs = [a.EnvEntry(blob(key), optional(value)) for key, value in (env or {}).items()]
        changes = (a.EnvEntry * len(pairs))(*pairs)
        base = a.values["ENV_BASE"]["HOST" if inherit_env else "CLEAN"]
        spec.environment = c.pointer(packet(a.Environment, base=base, changes=changes, change_count=len(changes)))
    return spec


def run_start(driver, argv, managed=None, *, input=None, max_output_bytes=None, **options):
    spec = command(argv, **options)
    request = packet(a.RunRequest, command=c.pointer(spec), input=optional(input))
    if max_output_bytes is not None:
        request.flags = a.flags["RUN"]["HAS_MAX_OUTPUT"]
        request.max_output_bytes = number(max_output_bytes)
    if managed is not None:
        request.flags |= a.flags["RUN"]["MANAGED"]
        request.managed = c.pointer(managed)
    return driver.start(driver.api.run_start, c.byref(request))
