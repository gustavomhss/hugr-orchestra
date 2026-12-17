"""Preserve exact scope, priority and evidence. Unknown is distinct from zero."""
from __future__ import annotations

import ctypes as c
from dataclasses import dataclass

from . import _abi as a
from ._data import FabricError, name, packet, read
from ._request import number


@dataclass(frozen=True)
class Budget:
    concurrency: int
    reserve_interactive: int = 0
    cpu_units: int | None = None
    memory_bytes: int | None = None


@dataclass(frozen=True)
class Condition:
    mode: str
    metric: str
    scope: str
    value: int = 0


@dataclass(frozen=True)
class Evidence:
    condition: Condition
    support: str
    applied: str
    maximum: int | None


def budget_spec(concurrency, reserve_interactive, cpu_units, memory_bytes):
    if concurrency is None:
        if reserve_interactive or cpu_units is not None or memory_bytes is not None:
            raise FabricError("INVALID_ARGUMENT", "Set concurrency for this budget")
        return None
    flags = a.flags["BUDGET"]
    result = packet(a.BudgetSpec, slots=number(concurrency),
                    reserved_interactive=number(reserve_interactive),
                    flags=flags["HAS_SLOTS"] | flags["HAS_RESERVED_INTERACTIVE"])
    if cpu_units is not None:
        result.cpu_units = number(cpu_units)
        result.flags |= flags["HAS_CPU_UNITS"]
    if memory_bytes is not None:
        result.memory_bytes = number(memory_bytes)
        result.flags |= flags["HAS_MEMORY_BYTES"]
    return c.pointer(result)


def budget(ptr):
    if not ptr:
        return None
    value = read(ptr)
    flags = a.flags["BUDGET"]
    return Budget(value.slots, value.reserved_interactive,
                  value.cpu_units if value.flags & flags["HAS_CPU_UNITS"] else None,
                  value.memory_bytes if value.flags & flags["HAS_MEMORY_BYTES"] else None)


def evidence(item):
    value = item.condition
    condition = Condition(name("RESOURCE_MODE", value.mode).lower(), name("METRIC", value.metric).lower(),
                          name("SCOPE", value.scope).lower(), value.value)
    return Evidence(condition, name("SUPPORT", item.support).lower(), name("APPLIED", item.applied).lower(),
                    item.maximum.contents.value if item.maximum else None)


def conditions(requirements):
    try:
        values = [a.ResourceCondition(a.values["RESOURCE_MODE"][r.mode.upper()],
                                      a.values["METRIC"][r.metric.upper()],
                                      a.values["SCOPE"][r.scope.upper()], number(r.value))
                  for r in requirements]
    except KeyError as exc:
        raise FabricError("INVALID_ARGUMENT", "Unknown resource condition") from exc
    if not values:
        return {}
    return dict(requirements=(a.ResourceCondition * len(values))(*values), requirement_count=len(values))
