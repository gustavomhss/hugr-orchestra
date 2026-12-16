"""Service graph declarations consumed by the origin's admission path."""
from __future__ import annotations

import ctypes as c
from dataclasses import dataclass
from typing import Sequence

from . import _abi as a
from ._data import FabricError, packet
from ._facts import Service
from ._policy import Condition, conditions
from ._request import blob, command, ns, number, optional


@dataclass(frozen=True)
class Check:
    kind: str
    criterion: bytes | str = b""
    status: int = 0
    stream: str = "absent"


@dataclass(frozen=True)
class Use:
    name: str
    ready: bool = True
    address_env: str | None = None
    expected: Service | None = None


@dataclass(frozen=True)
class Definition:
    name: str
    argv: Sequence[str]
    ready: Check | None = None
    health: Check | None = None
    port: int | None = None
    port_env: str | None = None
    http: bool = False
    uses: Sequence[Use] = ()
    restarts: int = 0
    env: dict[str, str] | None = None
    cwd: str | None = None
    requirements: Sequence[Condition] = ()


def probe(value):
    if value is None:
        return None
    try:
        kind = a.values["CHECK_KIND"][value.kind.upper()]
        stream = a.values["STREAM"][value.stream.upper()]
    except KeyError as exc:
        raise FabricError("INVALID_ARGUMENT", "Unknown service check or stream") from exc
    return c.pointer(packet(a.ServiceCheck, kind=kind, criterion=blob(value.criterion),
                            expected_status=number(value.status, 32), stream=stream))


def requirement(use):
    condition = a.values["SERVICE_USE"]["READY" if use.ready else "RUNNING"]
    expected = None
    if use.expected is not None:
        if use.expected.name != use.name:
            raise FabricError("INVALID_ARGUMENT", "The requested attempt belongs to a different service")
        expected = c.pointer(a.ExecutionKey(blob(use.expected.target), blob(use.expected.execution)))
    return a.ServiceUse(service_id=blob(use.name), condition=condition, address_env=optional(use.address_env),
                        expected=expected)


def prerequisites(uses, requirements):
    result = conditions(requirements)
    if uses:
        values = [requirement(use) for use in uses]
        links = (a.ServiceUse * len(values))(*values)
        result["services"] = c.pointer(packet(a.ServiceRequirements, uses=links, use_count=len(links)))
    return result


def definition(d):
    port = None
    if d.port is not None or d.port_env is not None:
        delivery = a.values["PORT_DELIVERY"]["ENV" if d.port_env is not None else "FIXED"]
        kind = a.values["ADDRESS_KIND"]["HTTP_URL" if d.http else "HOST_PORT"]
        port = c.pointer(packet(a.PortSpec, delivery=delivery, port=number(0 if d.port is None else d.port, 16),
                                address_kind=kind, env_key=optional(d.port_env)))
    policy = None
    if d.restarts:
        policy = c.pointer(packet(a.RestartPolicy, max_restarts=number(d.restarts, 32)))
    uses = (a.ServiceUse * len(d.uses))(*(requirement(u) for u in d.uses))
    return c.pointer(packet(a.ServiceDefinition, service_id=blob(d.name),
                            command=c.pointer(command(d.argv, env=d.env, cwd=d.cwd)),
                            uses=uses if d.uses else None, use_count=len(uses), port=port,
                            ready=probe(d.ready), health=probe(d.health), restart=policy,
                            **conditions(d.requirements)))


def environment(definitions, timeout):
    definitions = tuple(definitions)
    if not definitions:
        raise FabricError("INVALID_ARGUMENT", "Specify at least one service")
    links = [requirement(Use(d.name, d.ready is not None)) for d in definitions]
    entries = (c.POINTER(a.ServiceDefinition) * len(links))(*(definition(d) for d in definitions))
    return packet(a.ServiceRequirements, definitions=entries, definition_count=len(links),
                  uses=(a.ServiceUse * len(links))(*links), use_count=len(links),
                  ready_timeout_ns=c.pointer(c.c_uint64(ns(timeout))))
