"""Lookup and stop on an inherited, host-authorized VINC1 control channel."""
from __future__ import annotations

from dataclasses import dataclass
from struct import unpack
from threading import Lock
from typing import BinaryIO


@dataclass(frozen=True)
class Receipt:
    status: str
    obligation: int
    owner: int
    started: bool
    start_known: bool
    cancelled: bool
    timed_out: bool
    code: int | None
    outcome: str
    live: bool


def _identifier(value: str) -> bytes:
    raw = value.encode("utf-8")
    if not 0 < len(raw) <= 65535:
        raise ValueError("Missing or oversized host identifier")
    return len(raw).to_bytes(2, "big") + raw


class HostLink:
    """The trusted host supplies both private pipes and the exact association.

    This synchronous adapter is for supervised children. Use asyncio.to_thread
    when the child itself has an event loop.
    """

    def __init__(self, source: BinaryIO, sink: BinaryIO, origin: str, key: str, connection: int):
        if type(connection) is not int or not 0 < connection < 2**64:
            raise ValueError("Invalid connection generation")
        self._lock = Lock()
        self._reader = source
        self._writer = sink
        self._closed = True
        body = b"HuGR-Fabric/2" + _identifier(origin) + _identifier(key) + connection.to_bytes(8, "big") + b"\0"
        packet = len(body).to_bytes(4, "big") + body
        self._send(packet)
        if self._read(4) != packet[:4] or self._read(len(body)) != body:
            raise ValueError("Host association mismatch")
        self._closed = False

    def _send(self, data: bytes) -> None:
        if self._writer.write(data) != len(data):
            raise EOFError("Incomplete host write")
        self._writer.flush()

    def _read(self, count: int) -> bytes:
        data = bytearray()
        while len(data) < count:
            part = self._reader.read(count - len(data))
            if not part:
                raise EOFError("Incomplete host reply")
            data.extend(part)
        return bytes(data)

    def _request(self, op: bytes) -> None:
        if self._closed:
            raise ValueError("This host link is closed")
        # On interruption discard this association permanently.
        self._closed = True
        self._send(op)

    def status(self) -> Receipt | None:
        with self._lock:
            self._request(b"\x01")
            status = self._read(1)[0]
            if not status:
                self._closed = False
                return None
            if status > 3:
                raise ValueError("Unknown receipt status")
            obligation, owner, flags, code, detail = unpack(">QQBIB", self._read(22))
            if flags >= 32 or flags & 3 == 1:
                raise ValueError("Invalid receipt flags")
            outcomes = ("unknown", "success", "failure", "cancelled", "timeout", "output_limit")
            outcome = detail & 7
            if detail > 15 or outcome >= len(outcomes):
                raise ValueError("Invalid receipt outcome or live flags")
            result = Receipt(("outstanding", "prevented", "cleaned")[status - 1], obligation, owner,
                             bool(flags & 1), bool(flags & 2), bool(flags & 4), bool(flags & 8),
                             code if flags & 16 else None, outcomes[outcome], bool(detail & 8))
            if (result.live and (not result.started or status != 1)
                    or result.cancelled != (result.outcome == "cancelled")
                    or result.timed_out != (result.outcome == "timeout")):
                raise ValueError("Inconsistent receipt")
            self._closed = False
            return result

    def stop(self) -> bool:
        with self._lock:
            self._request(b"\x02")
            accepted = self._read(1)[0]
            if accepted > 1:
                raise ValueError("Invalid stop receipt")
            self._closed = False
            return bool(accepted)

    def close(self) -> None:
        with self._lock:
            if not self._closed:
                self._request(b"\0")
