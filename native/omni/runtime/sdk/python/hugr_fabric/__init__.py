"""HuGR Fabric for Python. A command is always an argument sequence."""
from ._child import Child
from ._data import Chunk, CommandNotFoundError, Exit, FabricError, MemoryLimit, Output, ProcessInfo
from ._driver import driver as _driver
from ._pipeline import Pipeline, Stage, pipeline_start as _pipeline
from ._request import run_start as _run
from ._facts import (Attention, Balance, Closure, Control, Endpoint, Execution, Mission, Request, Resources,
                     Service, ServiceState, Session, Snapshot, Terminal, TerminalState)
from ._managed import Origin
from ._policy import Budget, Condition, Evidence
from ._service import Check, Definition, Use
from . import aio


def run(argv, **options) -> Output:
    """Run one private command. Durations are seconds. Use text=False for bytes."""
    return _run(_driver(), argv, **options).result()


def pipe(stages, **options) -> Pipeline:
    """Run direct pipes and preserve every stage's status and diagnostics."""
    return _pipeline(_driver(), stages, **options).result()


def spawn(argv, **options) -> Child:
    """Own a private child. Use 'with' for confirmed tree cleanup."""
    return Child(argv, **options)


__all__ = ["run", "pipe", "spawn", "aio", "Child", "Chunk", "CommandNotFoundError",
           "Exit", "FabricError", "MemoryLimit", "Output", "Pipeline", "ProcessInfo", "Stage"]

__all__ += ["Budget", "Condition", "Evidence", "ServiceState", "Attention", "Balance", "Check", "Closure", "Control", "Definition", "Endpoint", "Execution",
            "Mission", "Origin", "Request", "Resources", "Service", "Session", "Snapshot",
            "Terminal", "TerminalState", "Use"]
