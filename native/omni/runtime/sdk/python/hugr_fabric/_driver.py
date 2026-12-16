"""One interruptible native waiter per active context. No callbacks into Python from Rust."""
from __future__ import annotations

import asyncio
import ctypes as c
import hashlib
import os
import sys
from concurrent.futures import Future, TimeoutError as WaitExpired
from pathlib import Path
from threading import Lock, Thread

from . import _abi as a
from ._data import FabricError, check, consume, invalid, packet


class IncompleteProvider(FabricError):
    """The native library explicitly refused to advertise its v1 table."""


def negotiate(lib):
    try:
        get_api = getattr(lib, a.symbol)
    except AttributeError as exc:
        raise invalid() from exc
    get_api.argtypes = [c.c_uint32, c.POINTER(a.ApiInfoV1)]
    get_api.restype = c.c_uint32
    info = packet(a.ApiInfoV1)
    status = get_api(1, c.byref(info))
    if (status == a.values["STATUS"]["INCOMPATIBLE_ABI"] and
            info.struct_size == c.sizeof(info) and info.abi_major == 1 and
            not info.table and info.table_size == info.capabilities == 0):
        raise IncompleteProvider("INCOMPATIBLE_ABI", "Native component refused ABI v1")
    check(status)
    if (info.struct_size != c.sizeof(info) or info.abi_major != 1 or
            info.table_size < c.sizeof(a.Api) or not info.table or info.table % c.alignment(a.Api)):
        raise invalid()
    table = c.cast(info.table, c.POINTER(a.Api)).contents
    if not all(getattr(table, slot) for slot, _ in table._fields_):
        raise invalid()
    return table


def direct(api, func, *args):
    out, error = c.c_uint64(), c.c_uint64()
    status = func(*args, c.byref(out), c.byref(error))
    if error.value:
        consume(api, error.value)
    check(status)
    if not out.value:
        raise invalid()
    return out.value


class Call:
    def __init__(self, driver):
        self.driver = driver
        self.future = Future()
        self.op = 0

    def cancel(self):
        status = self.driver.api.operation_cancel(self.driver.id, self.op)
        if status != a.values["STATUS"]["INVALID_REFERENCE"]:
            check(status)

    def result(self):
        try:
            if os.name == "nt" and sys.version_info < (3, 14):
                # Older Windows locks do not interrupt an unbounded acquire on Ctrl-C.
                while not self.future.done():
                    try:
                        return self.future.result(timeout=0.1)
                    except WaitExpired:
                        continue
            return self.future.result()
        except KeyboardInterrupt:
            self.cancel()
            try:
                self.future.result()
            except FabricError:
                pass
            raise

    async def wait(self):
        delivery = asyncio.wrap_future(self.future)
        try:
            return await asyncio.shield(delivery)
        except asyncio.CancelledError:
            self.cancel()
            # Keep draining the original result. Do not submit again if cancellation
            # races with its delivery. A shared operation only detaches its observer.
            while True:
                try:
                    await asyncio.shield(delivery)
                    break
                except asyncio.CancelledError:
                    if delivery.done():
                        break
                except FabricError:
                    break
            raise


class Driver:
    def __init__(self):
        from ._request import blob
        native = Path(__file__).resolve().parent / "_native"
        basename = {"win32": "fabric_runtime_abi.dll", "darwin": "libfabric_runtime_abi.dylib",
                    "linux": "libfabric_runtime_abi.so"}[sys.platform]
        supervisor = native / ("hugr-fabric-supervisor" + (".exe" if os.name == "nt" else ""))
        # Detect a mixed installation before loading the ABI or starting a
        # supervisor. This identifies the bundled pair, not the wheel publisher.
        for path in (native / basename, supervisor):
            try:
                with path.open("rb") as src:
                    digest = hashlib.sha256()
                    for chunk in iter(lambda: src.read(1024 * 1024), b""):
                        digest.update(chunk)
            except OSError as exc:
                code = "NOT_EXECUTABLE" if path == supervisor else "INCOMPATIBLE_ABI"
                raise FabricError(code, f"Cannot open packaged {path.name}") from exc
            if a.native_hashes.get(path.name) != digest.hexdigest():
                raise FabricError("INCOMPATIBLE_ABI", f"Incompatible packaged {path.name}")
        try:
            self.lib = c.CDLL(str(native / basename))
        except OSError as exc:
            raise FabricError("INCOMPATIBLE_ABI", f"Cannot load {basename} on {sys.platform}") from exc
        if not supervisor.is_file() or not os.access(supervisor, os.X_OK):
            raise FabricError("NOT_EXECUTABLE", f"Missing packaged supervisor {supervisor.name}")
        self.api = negotiate(self.lib)
        opts = packet(a.ContextOptions, supervisor_package=c.pointer(blob(str(supervisor))))
        self.id = direct(self.api, self.api.context_open, c.byref(opts))
        self.lock = Lock()
        self.calls = {}
        self.counter = 0
        self.closed = False
        self.waiter = None

    def start(self, submit, *args):
        call = Call(self)
        with self.lock:
            if self.closed:
                raise FabricError("CONTEXT_CLOSED", "Open a new Fabric client")
            self.counter += 1
            tag = self.counter
            call.op = direct(self.api, submit, self.id, tag, *args)
            self.calls[tag] = call
            if self.waiter is None:
                self.waiter = Thread(target=self._drain, name="fabric-wait", daemon=True)
                try:
                    self.waiter.start()
                except RuntimeError:
                    self.waiter = None
                    self.calls.pop(tag)
                    self.api.operation_cancel(self.id, call.op)
                    self.api.release(call.op)
                    raise
        return call

    def _drain(self):
        batch = (a.Completion * 32)()
        try:
            while True:
                with self.lock:
                    if not self.calls:
                        self.waiter = None
                        return
                check(self.api.wait(self.id))
                count, required = c.c_size_t(), c.c_size_t()
                check(self.api.take(self.id, batch, len(batch), c.c_size_t(-1),
                                    c.byref(count), c.byref(required)))
                if count.value > len(batch) or (count.value == 0 and required.value):
                    raise invalid()
                for item in batch[:count.value]:
                    with self.lock:
                        pending = self.calls.pop(item.correlation, None)
                    if pending is None:
                        if item.result:
                            self.api.release(item.result)
                        continue
                    try:
                        if item.operation != pending.op:
                            if item.result:
                                self.api.release(item.result)
                            raise invalid()
                        result = consume(self.api, item.result, item)
                    except Exception as error:
                        pending.future.set_exception(error)
                    else:
                        pending.future.set_result(result)
        except Exception as error:
            with self.lock:
                pending, self.calls = self.calls, {}
                self.waiter = None
                self.closed = True
            for call in pending.values():
                call.future.set_exception(error)

    def close(self):
        with self.lock:
            if not self.id:
                return
            self.closed = True
            self.api.context_close(self.id)
            thread = self.waiter
        if thread is not None:
            thread.join()
        with self.lock:
            if self.id:
                self.api.release(self.id)
                self.id = 0


_default_lock = Lock()
_default = None


def driver():
    global _default
    with _default_lock:
        if _default is None:
            _default = Driver()
        return _default
