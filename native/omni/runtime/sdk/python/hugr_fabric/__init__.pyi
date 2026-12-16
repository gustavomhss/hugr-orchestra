from os import PathLike
from typing import Generator, Literal, Mapping, Sequence, TypeAlias
from . import aio as aio
from ._facts import (
    Attention as Attention, Balance as Balance, Closure as Closure, Control as Control,
    Endpoint as Endpoint, Execution as Execution, Mission as Mission, Request as Request, Resources as Resources,
    Service as Service, ServiceState as ServiceState, Session as Session, Snapshot as Snapshot, Terminal as Terminal,
    TerminalState as TerminalState,
)
from ._policy import Budget as Budget, Condition as Condition, Evidence as Evidence
from ._service import Check as Check, Definition as Definition, Use as Use
from ._managed import Origin as Origin
from ._data import (
    Chunk as Chunk, CommandNotFoundError as CommandNotFoundError, Exit as Exit,
    FabricError as FabricError, MemoryLimit as MemoryLimit, Output as Output, ProcessInfo as ProcessInfo,
)
from ._pipeline import Pipeline as Pipeline, Stage as Stage

_Path: TypeAlias = str | PathLike[str]
_Command: TypeAlias = Sequence[_Path]
_Env: TypeAlias = Mapping[str, str | None]
_Data: TypeAlias = str | bytes

class Child:
    pid: int
    tree_id: str
    @property
    def dropped_bytes(self) -> tuple[int, int]: ...
    def __enter__(self) -> Child: ...
    def __exit__(self, *args: object) -> None: ...
    def wait(self) -> Exit: ...
    def stop(self, grace: float | None = ...) -> Exit: ...
    def processes(self) -> list[ProcessInfo]: ...
    def write(self, data: _Data) -> None: ...
    def close_stdin(self) -> None: ...
    def resize(self, cols: int, rows: int) -> None: ...
    def output(self, *, lines: bool = ...) -> Generator[Chunk, None, None]: ...
    def lines(self) -> Generator[Chunk, None, None]: ...

def run(argv: _Command, *, input: _Data | None = ..., max_output_bytes: int | None = ...,
        text: bool = ..., timeout: float | None = ..., grace: float | None = ...,
        cwd: _Path | None = ..., env: _Env | None = ..., inherit_env: bool = ...,
        max_rss_bytes: int | None = ..., merge_stderr: bool = ...) -> Output: ...

def pipe(stages: Sequence[_Command], *, input: _Data | None = ..., max_output_bytes: int | None = ...,
         timeout: float | None = ..., grace: float | None = ..., text: bool = ...,
         cwd: _Path | None = ..., env: _Env | None = ...) -> Pipeline: ...

def spawn(argv: _Command, *, stdin: Literal["pipe"] | None = ..., backpressure: bool = ...,
          text: bool = ..., timeout: float | None = ..., grace: float | None = ...,
          cwd: _Path | None = ..., env: _Env | None = ..., inherit_env: bool = ...,
          max_rss_bytes: int | None = ..., merge_stderr: bool = ...,
          pty: tuple[int, int] | None = ...) -> Child: ...
