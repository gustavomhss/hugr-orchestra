"""Independent snapshots, including missing evidence and explicit control versions."""
from __future__ import annotations

import ctypes as c
from dataclasses import dataclass
import weakref

from . import _abi as a
from ._data import Exit, Output, check, copy, decode_exit, decode_run, invalid, name, read
from ._pipeline import Pipeline, outcome
from ._policy import Budget, Evidence, budget, evidence


@dataclass(frozen=True)
class Mission:
    origin: str
    id: str
    name: str
    state: str
    budget: Budget | None = None


@dataclass(frozen=True)
class Session:
    origin: str
    id: str
    name: str
    state: str
    version: str
    mission: str | None
    lifetime: str = "host"
    priority: str = "default"
    budget: Budget | None = None


@dataclass(frozen=True)
class Balance:
    scope: str
    id: str
    metric: str
    limit: int | None
    used: int | None
    reserved: int | None
    protected: int | None


@dataclass(frozen=True)
class Resources:
    target: str
    pressure: str
    queued: int | None
    balances: tuple[Balance, ...]


@dataclass(frozen=True)
class Service:
    origin: str
    session: str
    name: str
    target: str
    execution: str
    lifecycle: str
    readiness: str
    health: str
    address: str | None
    relation: str | None
    last_status: int | None


@dataclass(frozen=True)
class ServiceState:
    origin: str
    session: str
    name: str
    recovery: str
    current: Service | None
    previous: str | None
    restarts_used: int | None
    max_restarts: int | None


@dataclass(frozen=True)
class Request:
    origin: str
    key: str
    session: str
    mission: str | None
    target: str | None
    state: str
    reason: str
    result: str
    cancellation: str
    execution: str | None
    interaction: str | None
    cleanup: str | None
    exit: Exit | None
    output: Output | None
    pipeline: Pipeline | None
    services: tuple[Service, ...]
    resources: tuple[Evidence, ...]
    priority: str
    position: bytes | None


@dataclass(frozen=True)
class Closure:
    state: str
    entries: tuple[tuple[str, str, str], ...]


@dataclass(frozen=True)
class Execution:
    target: str
    execution: str


@dataclass(frozen=True)
class Terminal:
    target: str
    execution: str
    id: str


@dataclass(frozen=True)
class Endpoint:
    instance: str
    participant: str
    connection: str


@dataclass(frozen=True)
class Control:
    terminal: Terminal
    state: str
    version: str | None
    holder: Endpoint | None
    return_to: Endpoint | None
    actions: tuple[str, ...]


@dataclass(frozen=True)
class Attention:
    terminal: Terminal
    notice: str
    state: str
    item: str | None
    prompt: str | None
    decision: str | None


@dataclass(frozen=True)
class TerminalState:
    terminal: Terminal
    state: str
    control: Control | None
    attention: Attention | None


@dataclass(frozen=True)
class Snapshot:
    origin: str
    status: str
    rows: tuple[Mission | Session | Request | Resources | Service | ServiceState | TerminalState | Attention, ...]
    position: bytes | None
    gap: bool
    partial: bool


def text(value):
    return copy(value, True)


def optional(ptr):
    return text(ptr.contents) if ptr else None


def scalar(ptr):
    return ptr.contents.value if ptr else None


def array(ptr, count):
    if count and not ptr:
        raise invalid()
    return ptr[:count] if count else ()


def label(domain, value):
    return name(domain, value).lower()


def mission(m):
    return Mission(text(m.identity.origin_id), text(m.identity.id), text(m.name),
                   label("MISSION_STATE", m.state), budget(m.budget))


def session(s):
    if not s.binding:
        raise invalid()
    binding = s.binding.contents
    return Session(text(s.identity.origin_id), text(s.identity.id), text(s.name),
                   label("SESSION_STATE", s.state), text(binding.version), optional(binding.mission_id),
                   label("LIFETIME", s.lifetime), label("PRIORITY", s.priority), budget(s.budget))


def resources(r):
    balances = tuple(Balance(label("SCOPE", b.scope), text(b.scope_id), label("METRIC", b.metric),
                             scalar(b.limit), scalar(b.in_use), scalar(b.reserved_interactive),
                             scalar(b.protected_free)) for b in array(r.balances, r.balance_count))
    return Resources(text(r.target_id), label("PRESSURE", r.pressure), scalar(r.queued_count), balances)


def service(s, relation=None):
    target = read(s.target)
    return Service(text(target.session.origin_id), text(target.session.id), text(target.service_id),
                   text(target.execution.target_id), text(target.execution.execution_id),
                   label("SERVICE_LIFECYCLE", s.lifecycle), label("READINESS", s.readiness),
                   label("HEALTH", s.health), text(read(s.endpoint).address) if s.endpoint else None,
                   relation, scalar(read(s.last_check).http_status) if s.last_check else None)


def service_state(s):
    what = read(s.subject)
    return ServiceState(text(what.session.origin_id), text(what.session.id), text(what.service_id),
                        label("RECOVERY", s.recovery), service(read(s.current)) if s.current else None,
                        text(read(s.previous).execution.execution_id) if s.previous else None,
                        scalar(s.restarts_used), read(s.restart_policy).max_restarts if s.restart_policy else None)


def request(r):
    execution = read(r.execution) if r.execution else None
    report = None
    if r.stages:
        report = outcome(r)
    services = ()
    if r.services:
        links = read(r.services)
        services = tuple(service(read(link.instance), label("RELATION", link.relation))
                         for link in array(links.items, links.count))
    return Request(text(r.key.origin_id), text(r.key.request_id), text(r.session_id),
                   optional(r.mission_id), optional(r.target_id), label("REQUEST_STATE", r.state),
                   label("REQUEST_REASON", r.reason), label("REQUEST_RESULT", r.result),
                   label("CANCEL_STATE", r.cancel_state),
                   text(execution.execution_id) if execution else None,
                   optional(r.interaction_execution_id),
                   label("CLEANUP", execution.cleanup) if execution else None,
                   decode_exit(read(execution.root)) if execution and execution.root else None,
                   decode_run(read(execution.outcome)) if execution and execution.outcome else None,
                   report, services, tuple(evidence(item) for item in array(r.resources, r.resource_count)),
                   label("PRIORITY", r.priority), copy(r.position.contents) if r.position else None)


def closure(report):
    return Closure(label("CLEANUP", report.state),
                   tuple((text(e.target_id), text(e.execution_id), label("CLEANUP", e.state))
                         for e in array(report.entries, report.count)))


def terminal(ptr):
    if not ptr:
        raise invalid()
    key = ptr.contents
    return Terminal(text(key.execution.target_id), text(key.execution.execution_id), text(key.terminal_id))


def endpoint(ptr):
    if not ptr:
        return None
    e = ptr.contents
    return Endpoint(text(e.instance_id), text(e.participant_id), text(e.connection_id))


def control(value):
    return Control(terminal(value.terminal), label("CONTROL_STATE", value.state),
                   optional(value.version), endpoint(value.holder), endpoint(value.return_to),
                   tuple(k.lower() for k, mask in a.flags["ACTION"].items() if value.actions & mask))


def attention(value):
    if not value.key:
        raise invalid()
    key = value.key.contents
    return Attention(terminal(key.terminal), text(key.notice_id), label("ATTENTION_STATE", value.state),
                     optional(value.item_id), optional(value.prompt), optional(value.decision))


def terminal_state(value):
    return TerminalState(terminal(value.terminal), label("TERMINAL_STATE", value.state),
                         control(read(value.control)) if value.control else None,
                         attention(read(value.attention)) if value.attention else None)


def project(view, handlers):
    if view.kind not in handlers:
        raise invalid()
    cls, convert = handlers[view.kind]
    return convert(read(c.cast(view.value, c.POINTER(cls))))


def snapshot(s):
    handlers = {
        a.row["SESSION"]: (a.SessionState, session),
        a.row["MISSION"]: (a.MissionState, mission),
        a.row["REQUEST"]: (a.RequestState, request),
        a.row["RESOURCES"]: (a.ResourceState, resources),
        a.row["SERVICE"]: (a.ServiceState, service_state),
        a.row["SERVICE_INSTANCE"]: (a.ServiceInstance, service),
        a.row["TERMINAL"]: (a.TerminalState, terminal_state),
        a.row["ATTENTION"]: (a.AttentionState, attention),
    }
    return Snapshot(text(s.origin_id), label("READ_STATUS", s.status),
                    tuple(project(item, handlers) for item in array(s.rows, s.count)),
                    copy(s.position.contents) if s.position else None,
                    bool(s.flags & a.flags["SNAPSHOT"]["GAP"]),
                    bool(s.flags & a.flags["SNAPSHOT"]["PARTIAL"]))


def managed_result(view):
    return project(view, {
        a.kind["MISSION"]: (a.MissionState, mission),
        a.kind["SESSION"]: (a.SessionState, session),
        a.kind["CLOSURE"]: (a.ClosureReport, closure),
        a.kind["REQUEST"]: (a.RequestState, request),
        a.kind["SNAPSHOT"]: (a.StateSnapshot, snapshot),
        a.kind["CONTROL"]: (a.ControlState, control),
        a.kind["ATTENTION"]: (a.AttentionState, attention),
    })


class Resource:
    """One claim, one explicit release or last-reference fallback."""

    def __init__(self, api, result, kind, value):
        self.value = value
        handle = c.c_uint64()
        check(api.result_claim(result, kind, c.byref(handle)))
        if not handle.value:
            raise invalid()
        self.id = handle.value
        self.close = weakref.finalize(self, api.release, self.id)
        self.close.atexit = False


def claim(api, result, view):
    if view.kind == a.kind["CONNECTION"] and view.resource_kind == a.values["RESOURCE"]["CONNECTION"]:
        origin = read(c.cast(view.value, c.POINTER(a.OriginInfo)))
        value = (text(origin.origin_id), origin.retention_ms,
                 text(origin.target_id) if origin.flags & a.flags["ORIGIN"]["HAS_TARGET"] else None)
    elif view.kind == a.kind["CURSOR"] and view.resource_kind == a.values["RESOURCE"]["CURSOR"]:
        if view.value:
            raise invalid()
        value = None
    else:
        raise invalid()
    return Resource(api, result, view.resource_kind, value)
