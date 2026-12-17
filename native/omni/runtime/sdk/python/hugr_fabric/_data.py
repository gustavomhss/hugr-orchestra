"""Only Python-owned values may outlive the native result handle."""
from __future__ import annotations

import ctypes as c
from dataclasses import dataclass

from . import _abi as a


@dataclass(frozen=True)
class MemoryLimit:
    tree_id: str
    rss_bytes: int
    limit_bytes: int
    sampled_at_ms: int


@dataclass(frozen=True)
class Exit:
    reason: str
    code: int | None
    signal: str | None
    memory_limit: MemoryLimit | None

    @property
    def success(self):
        return self.reason == "exit" and self.code == 0


@dataclass(frozen=True)
class Output(Exit):
    stdout: bytes | str
    stderr: bytes | str


@dataclass(frozen=True)
class Chunk:
    stream: str
    data: bytes | str
    lost_before: int
    continues: bool
    next_position: bytes | None = None


@dataclass(frozen=True)
class ProcessInfo:
    pid: int
    parent_pid: int | None
    name: str | None


class FabricError(Exception):
    def __init__(self, code: str, message: str, result: Output | None = None):
        super().__init__(message)
        self.code = code
        self.result = result


class CommandNotFoundError(FabricError, FileNotFoundError):
    pass


def invalid():
    return FabricError("INCOMPATIBLE_ABI", "Fabric native component does not match this SDK")


def name(domain, value):
    for label, code in a.values[domain].items():
        if code == value:
            return label
    raise invalid()


def check(status):
    if status:
        label = name("STATUS", status)
        raise FabricError(label, f"Fabric ABI v1 returned {label}")


def packet(cls, /, **fields):
    """The record type is positional. ABI fields such as kind remain independent."""
    return cls(struct_size=c.sizeof(cls), **fields)


def read(ptr):
    if not ptr or ptr.contents.struct_size < c.sizeof(ptr._type_):
        raise invalid()
    return ptr.contents


def copy(value, text=False):
    if value.len and not value.data:
        raise invalid()
    raw = c.string_at(value.data, value.len) if value.len else b""
    return raw.decode("utf-8") if text else raw


def decode_exit(view):
    kind = name("NATIVE_KIND", view.native_kind)
    sample = None
    if view.memory_limit:
        m = read(view.memory_limit)
        sample = MemoryLimit(copy(m.tree_id, True), m.rss_bytes, m.limit_bytes, m.sampled_at_ms)
    return Exit(name("EXIT_REASON", view.reason).lower(),
                view.exit_code if kind == "EXIT_CODE" else None,
                copy(view.signal, True) if kind == "SIGNAL" else None, sample)


def decode_run(run):
    exit = decode_exit(read(run.exit))
    text = name("FORMAT", run.format) == "UTF8"
    return Output(exit.reason, exit.code, exit.signal, exit.memory_limit,
                  copy(run.stdout_data, text), copy(run.stderr_data, text))


def decode(view):
    if view.kind in (a.kind["NONE"], a.kind["END"], a.kind["WRITE_RECEIPT"]):
        if view.value:
            raise invalid()
        return None
    if view.kind == a.kind["RUN"]:
        return decode_run(read(c.cast(view.value, c.POINTER(a.RunOutcome))))
    if view.kind == a.kind["EXIT"]:
        return decode_exit(read(c.cast(view.value, c.POINTER(a.ExitView))))
    if view.kind == a.kind["OUTPUT_ITEM"]:
        chunk = read(c.cast(view.value, c.POINTER(a.OutputItem)))
        text = name("ITEM_FORMAT", chunk.format) != "BINARY_CHUNK"
        position = None
        if chunk.struct_size >= c.sizeof(a.OutputItemJ6):
            extended = c.cast(view.value, c.POINTER(a.OutputItemJ6)).contents
            position = copy(extended.next_position)
        return Chunk(name("STREAM", chunk.stream).lower(), copy(chunk.data, text),
                     chunk.lost_before, bool(chunk.flags & a.flags["OUTPUT"]["CONTINUES"]), position)
    if view.kind == a.kind["TREE_SAMPLE"]:
        sample = read(c.cast(view.value, c.POINTER(a.TreeSample)))
        flags = a.flags["PROCESS"]
        return [ProcessInfo(p.pid, p.parent_pid if p.flags & flags["HAS_PARENT"] else None,
                            copy(p.name, True) if p.flags & flags["HAS_NAME"] else None)
                for p in sample.members[:sample.count]]
    if view.kind == a.kind["PIPELINE"]:
        from ._pipeline import outcome
        return outcome(read(c.cast(view.value, c.POINTER(a.PipelineOutcome))))
    from ._facts import managed_result
    return managed_result(view)


def consume(api, result, completion=None):
    """Resolve and release a diagnostic or successful result exactly once."""
    if not result:
        empty = (a.kind["NONE"], a.kind["END"], a.kind["WRITE_RECEIPT"])
        if completion is not None and not completion.code and completion.kind in empty:
            return None
        if completion is not None and completion.code:
            raise FabricError(name("ERROR", completion.code), "No native diagnostic supplied")
        raise invalid()
    try:
        view = packet(a.ResultView)
        check(api.result_view(result, c.byref(view)))
        if (view.struct_size < c.sizeof(view) or
                (completion is not None and completion.kind != view.kind)):
            raise invalid()
        if view.resource_kind:
            if completion is None or view.error or completion.code:
                raise invalid()
            from ._facts import claim
            return claim(api, result, view)
        output = decode(view)
        if view.error:
            error = read(view.error)
            if not error.code or (completion is not None and error.code != completion.code):
                raise invalid()
            label = name("ERROR", error.code)
            cause = CommandNotFoundError if label == "NOT_FOUND" else FabricError
            raise cause(label, copy(error.message, True), output)
        if completion is None:
            raise invalid()
        if completion.code:
            raise FabricError(name("ERROR", completion.code), "No native diagnostic supplied", output)
        return output
    finally:
        api.release(result)
