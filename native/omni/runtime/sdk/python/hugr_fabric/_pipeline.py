"""Direct native pipes. Python receives only final output and per-stage evidence."""
from __future__ import annotations

import ctypes as c
from dataclasses import dataclass

from . import _abi as a
from ._data import Exit, FabricError, copy, decode_exit, invalid, name, packet, read
from ._request import command, ns, number, optional


@dataclass(frozen=True)
class Stage:
    launch: str
    cleanup: str
    exit: Exit | None
    error: FabricError | None
    stderr: bytes | None
    lost_before: int | None
    execution: str | None = None


@dataclass(frozen=True)
class Pipeline:
    result: str
    cleanup: str
    stages: tuple[Stage, ...]
    stdout: str | bytes | None
    integrity: str

    @property
    def success(self):
        return self.result == "success"


def outcome(report):
    links = read(report.stages)
    if not links.count or not links.items:
        raise invalid()
    stages = []
    for ptr in links.items[:links.count]:
        stage = read(ptr)
        diagnostic = read(stage.diagnostic) if stage.diagnostic else None
        error = read(stage.error) if stage.error else None
        stages.append(Stage(
            name("LAUNCH", stage.launch).lower(), name("CLEANUP", stage.cleanup).lower(),
            decode_exit(read(stage.root)) if stage.root else None,
            FabricError(name("ERROR", error.code), copy(error.message, True)) if error else None,
            copy(diagnostic.data) if diagnostic else None,
            diagnostic.lost_before if diagnostic else None,
            copy(stage.execution_id.contents, True) if stage.execution_id else None,
        ))
    output, integrity = None, "unknown"
    if links.output:
        final = read(links.output)
        integrity = name("INTEGRITY", final.integrity).lower()
        if final.data:
            output = copy(final.data.contents, name("FORMAT", final.format) == "UTF8")
    return Pipeline(name("REQUEST_RESULT", report.result).lower(),
                    name("CLEANUP", links.cleanup).lower(), tuple(stages), output, integrity)


def pipeline_start(driver, stages, managed=None, *, input=None, timeout=None, grace=None, text=True,
                   max_output_bytes=None, cwd=None, env=None):
    commands = [command(argv, cwd=cwd, env=env) for argv in stages]
    if len(commands) < 2:
        raise FabricError("INVALID_ARGUMENT", "a pipeline requires at least two stages")
    items = (c.POINTER(a.CommandSpec) * len(commands))(*(c.pointer(cmd) for cmd in commands))
    req = packet(a.PipelineRequest, stage_count=len(items), stages=items, input=optional(input))
    flags = a.flags["PIPELINE"]
    if not text:
        req.flags |= flags["BINARY_OUTPUT"]
    if timeout is not None:
        req.flags |= flags["HAS_TIMEOUT"]
        req.timeout_ns = ns(timeout)
    if grace is not None:
        req.flags |= flags["HAS_GRACE"]
        req.grace_ns = ns(grace)
    if max_output_bytes is not None:
        req.flags |= flags["HAS_MAX_OUTPUT"]
        req.max_output_bytes = number(max_output_bytes)
    if managed is not None:
        req.flags |= flags["MANAGED"]
        req.managed = c.pointer(managed)
    return driver.start(driver.api.pipeline_start, c.byref(req))
