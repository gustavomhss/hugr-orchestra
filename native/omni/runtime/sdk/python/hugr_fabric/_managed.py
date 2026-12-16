"""Async client for a previously authorized origin. Never recover by submitting twice."""
from __future__ import annotations

import asyncio
import ctypes as c

from . import _abi as a
from ._data import FabricError, invalid, packet
from ._driver import driver
from ._facts import Control, Endpoint, Execution, Mission, Request, Resource, Service, Session, Terminal
from ._pipeline import pipeline_start
from ._request import blob, command, ns, number, optional, run_start
from ._service import environment, prerequisites
from ._policy import budget_spec


def enum(domain, label):
    if not isinstance(label, str) or label.upper() not in a.values[domain]:
        raise FabricError("INVALID_ARGUMENT", f"Unknown {domain} value")
    return a.values[domain][label.upper()]


def deadline(seconds):
    return c.pointer(c.c_uint64(ns(seconds))) if seconds is not None else None


def identity(value):
    kind = a.MissionId if isinstance(value, Mission) else a.SessionId
    return c.pointer(kind(blob(value.origin), blob(value.id)))


def binding(session):
    return c.pointer(a.MissionBinding(optional(session.mission), blob(session.version)))


def target(terminal):
    execution = a.ExecutionKey(blob(terminal.target), blob(terminal.execution))
    return c.pointer(a.TerminalKey(execution, blob(terminal.id)))


def control(state, notice):
    if state.version is None:
        raise FabricError("STALE_STATE", "Read terminal control before acting")
    owner = target(state.terminal)
    attention = None if notice is None else c.pointer(a.AttentionKey(owner, blob(notice)))
    return c.pointer(packet(a.ControlTarget, terminal=owner, expected_version=blob(state.version),
                            attention=attention))


async def connect(origin: str, *, query_only=False):
    """Open only a host-authorized binding. A name never creates one."""
    ctx = await asyncio.to_thread(driver)
    opts = packet(a.ConnectOptions, origin_id=blob(origin),
                  purpose=enum("PURPOSE", "query" if query_only else "work"))
    link = await ctx.start(ctx.api.origin_connect_start, c.byref(opts)).wait()
    if not isinstance(link, Resource) or not link.value or link.value[0] != origin:
        raise invalid()
    return Origin(ctx, link)


class Origin:
    def __init__(self, ctx, link):
        self._ctx = ctx
        self._api = ctx.api
        self._link = link
        self.origin, self.retention_ms, self.target = link.value

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        self.close()

    def close(self):
        self._link.close()

    def _key(self, key):
        return a.RequestKey(blob(self.origin), blob(key))

    async def _submit(self, op, spec):
        return await self._ctx.start(op, self._link.id, c.byref(spec)).wait()

    async def mission(self, name, *, concurrency=None, reserve_interactive=0, cpu_units=None, memory_bytes=None):
        budget = budget_spec(concurrency, reserve_interactive, cpu_units, memory_bytes)
        return await self._submit(self._api.mission_create_start,
                                  packet(a.MissionSpec, name=blob(name), budget=budget))

    async def session(self, name, *, mission: Mission | None = None, lifetime="host", priority="default",
                      concurrency=None, reserve_interactive=0, cpu_units=None, memory_bytes=None):
        budget = budget_spec(concurrency, reserve_interactive, cpu_units, memory_bytes)
        opts = packet(a.SessionSpec, name=blob(name), mission=identity(mission) if mission else None,
                      lifetime=enum("LIFETIME", lifetime), priority=enum("PRIORITY", priority), budget=budget)
        return await self._submit(self._api.session_create_start, opts)

    async def bind(self, session: Session, mission: Mission | None):
        opts = packet(a.MissionChange, session=identity(session), expected=binding(session),
                      next=identity(mission) if mission else None)
        return await self._submit(self._api.session_mission_start, opts)

    async def end(self, session: Session):
        return await self._submit(self._api.session_end_start, identity(session).contents)

    async def complete(self, mission: Mission):
        return await self._submit(self._api.mission_complete_start, identity(mission).contents)

    async def cancel_mission(self, mission: Mission):
        return await self._submit(self._api.mission_cancel_start, identity(mission).contents)

    async def cancel(self, key):
        return await self._submit(self._api.request_cancel_start, self._key(key))

    def _subject(self, value):
        if value is None:
            return packet(a.StateSubject, kind=a.subject["ORIGIN"])
        if isinstance(value, Mission):
            kind, ptr = "MISSION", identity(value)
        elif isinstance(value, Session):
            kind, ptr = "SESSION", identity(value)
        elif isinstance(value, Execution):
            kind = "EXECUTION"
            ptr = c.pointer(a.ExecutionKey(blob(value.target), blob(value.execution)))
        elif isinstance(value, Service):
            kind = "SERVICE_INSTANCE"
            ptr = c.pointer(packet(a.ServiceTarget, service_id=blob(value.name),
                                   session=a.SessionId(blob(value.origin), blob(value.session)),
                                   execution=a.ExecutionKey(blob(value.target), blob(value.execution))))
        elif isinstance(value, tuple) and len(value) == 2 and isinstance(value[0], Session):
            kind = "SERVICE"
            ptr = c.pointer(packet(a.ServiceSubject, session=identity(value[0]).contents,
                                   service_id=blob(value[1])))
        elif isinstance(value, Terminal):
            kind, ptr = "TERMINAL", target(value)
        else:
            kind, ptr = "REQUEST", c.pointer(self._key(value))
        return packet(a.StateSubject, kind=a.subject[kind], selector=c.cast(ptr, c.c_void_p))

    async def state(self, subject=None, *, projection="compact", until=None, after=None, wait=None):
        """Request keys are read in the original origin. A gap requires a fresh snapshot."""
        if until is not None and after is not None:
            raise FabricError("INVALID_ARGUMENT", "Choose either until or after")
        mode = "until" if until is not None else "after" if after is not None else "now"
        opts = packet(a.StateQuery, mode=enum("QUERY_MODE", mode), subject=c.pointer(self._subject(subject)),
                      projection=enum("PROJECTION", projection), after=optional(after), wait_ns=deadline(wait),
                      condition=enum("CONDITION", "absent" if until is None else until))
        return await self._submit(self._api.state_read_start, opts)

    def _options(self, session, key, wait, priority):
        if session.origin != self.origin:
            raise FabricError("CONFLICT", "Session belongs to a different origin")
        return dict(key=self._key(key), session=identity(session), expected_binding=binding(session),
                    initial_wait_ns=deadline(wait), priority=enum("PRIORITY", priority))

    async def run(self, session: Session, argv, *, key, wait=None, priority="default", uses=(), requirements=(), **options):
        spec = packet(a.ManagedRun, connection=self._link.id,
                      **self._options(session, key, wait, priority), **prerequisites(uses, requirements))
        return await run_start(self._ctx, argv, spec, **options).wait()

    async def pipe(self, session: Session, stages, *, key, wait=None, priority="default", uses=(), requirements=(), **options):
        spec = packet(a.ManagedRun, connection=self._link.id,
                      **self._options(session, key, wait, priority), **prerequisites(uses, requirements))
        return await pipeline_start(self._ctx, stages, spec, **options).wait()

    async def up(self, session: Session, definitions, *, key, timeout, wait=None):
        services = environment(definitions, timeout)
        request = packet(a.ServiceRequest, services=c.pointer(services), timeout_ns=deadline(timeout),
                         **self._options(session, key, wait, "default"))
        return await self._submit(self._api.service_up_start, request)

    async def stop_service(self, service: Service):
        execution = a.ExecutionKey(blob(service.target), blob(service.execution))
        request = packet(a.ServiceTarget, service_id=blob(service.name), execution=execution,
                         session=a.SessionId(blob(service.origin), blob(service.session)))
        return await self._submit(self._api.service_stop_start, request)

    async def terminal(self, session: Session, argv, *, key, size, wait=None, uses=(), requirements=(), **options):
        spec = command(argv, pty=size, **options)
        request = packet(a.TerminalRequest, command=c.pointer(spec),
                         **self._options(session, key, wait, "interactive"), **prerequisites(uses, requirements))
        return await self._submit(self._api.terminal_start, request)

    async def attention(self, terminal: Terminal, notice, *, item=None, prompt=None, decision=None):
        key = a.AttentionKey(target(terminal), blob(notice))
        event = "resolved" if decision is not None else "open"
        opts = packet(a.AttentionNotice, key=c.pointer(key), event=enum("ATTENTION_EVENT", event),
                      item_id=optional(item), prompt=optional(prompt), decision=optional(decision))
        return await self._submit(self._api.attention_start, opts)

    async def take(self, current: Control, *, notice=None):
        return await self._submit(self._api.control_take_start, control(current, notice).contents)

    async def transfer(self, current: Control, recipient: Endpoint, *, notice=None):
        endpoint = a.EndpointId(blob(recipient.instance), blob(recipient.participant), blob(recipient.connection))
        request = packet(a.TransferRequest, target=control(current, notice), recipient=c.pointer(endpoint))
        return await self._submit(self._api.control_transfer_start, request)

    async def write(self, current: Control, data, *, notice=None):
        controlled = packet(a.ControlledInput, connection=self._link.id, target=control(current, notice))
        opts = packet(a.InputTarget, kind=enum("INPUT_TARGET", "controlled_terminal"),
                      controlled=c.pointer(controlled))
        await self._ctx.start(self._api.write_start, c.byref(opts), c.byref(blob(data))).wait()

    def _output_query(self, subject, stream, lines, after):
        if isinstance(subject, (Service, Request)):
            if subject.origin != self.origin or not subject.target or not subject.execution:
                raise FabricError("STALE_STATE", "Obtain the execution identity from this origin")
            subject = Execution(subject.target, subject.execution)
        if isinstance(subject, Terminal):
            stream = "pty" if stream is None else stream
            valid = stream == "pty"
        elif isinstance(subject, Execution):
            stream = "stdout" if stream is None else stream
            valid = stream in ("stdout", "stderr")
        else:
            valid = False
        if not valid or (after is not None and (not isinstance(after, bytes) or not after)):
            raise FabricError("INVALID_ARGUMENT", "Select one execution stream or terminal PTY and its own position")
        options = packet(a.OutputOptions, view=enum("VIEW", "lines" if lines else "chunks"))
        return packet(a.OutputQuery, subject=c.pointer(self._subject(subject)),
                      stream=enum("STREAM", stream), options=c.pointer(options), after=optional(after))

    async def output(self, subject, *, stream=None, lines=False, after=None):
        """Use the position of the last consumed chunk for this exact stream."""
        query = self._output_query(subject, stream, lines, after)
        cursor = await self._submit(self._api.output_open_start, query)
        if not isinstance(cursor, Resource) or cursor.value is not None:
            raise invalid()
        try:
            while True:
                read = self._ctx.start(self._api.read_start, cursor.id, c.byref(packet(a.ReadOptions)))
                item = await read.wait()
                if item is None:
                    return
                if not item.next_position or enum("STREAM", item.stream) != query.stream:
                    raise invalid()
                yield item
        finally:
            cursor.close()
