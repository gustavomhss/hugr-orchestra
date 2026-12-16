"""Exercise only the installed wheel. All console messages are ASCII."""
from __future__ import annotations

import asyncio
import ctypes as c
from pathlib import Path
import sys

sys.path.insert(0, sys.argv[1])
import hugr_fabric as fabric
from hugr_fabric import _abi as a
from hugr_fabric._driver import driver, negotiate

fixture = sys.argv[2]


async def asynchronous():
    try:
        await fabric.aio.connect("standalone")
    except fabric.FabricError as exc:
        assert exc.code == "BINDING_REQUIRED"
    else:
        raise AssertionError("An origin name was mistaken for authorization")
    output, wrong = await asyncio.gather(
        fabric.aio.run([fixture, "cat"], input=b"a\x00\xff", text=False),
        fabric.aio.run([fixture, "exit=7"]),
    )
    assert output.stdout == b"a\x00\xff" and wrong.code == 7 and not wrong.success
    async with await fabric.aio.spawn([fixture, "ready", "read-line"], stdin="pipe") as child:
        lines = child.lines()
        assert (await anext(lines)).data == "READY"
        # Each wait is a distinct native observation. A task that has reached
        # the first suspension of Child.wait has submitted its operation.
        submitted = asyncio.Event()

        async def observe():
            submitted.set()
            return await child.wait()

        first = asyncio.create_task(observe())
        await submitted.wait()
        submitted.clear()
        other = asyncio.create_task(observe())
        await submitted.wait()
        assert not first.done() and not other.done()
        first.cancel()
        try:
            await first
        except asyncio.CancelledError:
            pass
        else:
            raise AssertionError("Cancelled root wait completed normally")
        assert not other.done()
        await child.write(b"done\n")
        assert (await anext(lines)).data == "GOT done"
        assert (await other).success and (await child.wait()).success
        await lines.aclose()
    # The marker proves the child started before cancellation.
    task = asyncio.create_task(fabric.aio.run([fixture, "pidlog=started.txt", "hang"]))
    observed = await fabric.aio.run([fixture, "watch=stdout:1:started.txt"], timeout=10)
    assert observed.success and observed.stdout.startswith("LOGGED ")
    assert not task.done()
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass
    else:
        raise AssertionError("expected CancelledError")


def synchronous():
    output = fabric.run([fixture, r"out=\x00\xff", "exit=42"], text=False)
    assert output.stdout == b"\x00\xff" and output.code == 42
    assert fabric.run([fixture, "hang"], timeout=0.2).reason == "timeout"
    try:
        fabric.run([fixture, "out=abcdef"], max_output_bytes=3)
    except fabric.FabricError as exc:
        assert exc.code == "OUTPUT_LIMIT" and exc.result.stdout == "abc"
    else:
        raise AssertionError("capture limit was ignored")
    try:
        fabric.run(["fabric-missing-command-000000"])
    except fabric.CommandNotFoundError as exc:
        assert isinstance(exc, FileNotFoundError) and exc.code == "NOT_FOUND"
    else:
        raise AssertionError("missing command appeared to run")
    chain = fabric.pipe([[fixture, "out=data", "exit=2"], [fixture, "cat"]])
    assert not chain.success and chain.stdout == "data" and chain.stages[0].exit.code == 2


def reject_partial_success():
    table = a.Api()

    class PartialProvider:
        @staticmethod
        def get_api(major, out):
            info = c.cast(out, c.POINTER(a.ApiInfoV1)).contents
            info.abi_major = major
            info.table_size = c.sizeof(table)
            info.table = c.addressof(table)
            return 0

    setattr(PartialProvider, a.symbol, staticmethod(PartialProvider.get_api))
    try:
        negotiate(PartialProvider)
    except fabric.FabricError as error:
        assert type(error) is fabric.FabricError and error.code == "INCOMPATIBLE_ABI"
    else:
        raise AssertionError("An incomplete v1 table was accepted")


def check_packet_lifetimes():
    from hugr_fabric._data import packet
    from hugr_fabric._facts import snapshot
    from hugr_fabric._request import blob, command
    from hugr_fabric._service import environment
    import gc

    for record in (a.StateSubject, a.ServiceCheck, a.TreeTarget, a.InputTarget, a.BindingInput):
        assert packet(record, kind=1).kind == 1
    cmd = command([fixture, "ready"], env={"LANG": "C"}, timeout=0.001)
    services = environment([fabric.Definition("api", [fixture, "ready", "hang"],
                                              ready=fabric.Check("output", b"READY", stream="stdout"))], 1)
    session = packet(a.SessionState, state=a.values["SESSION_STATE"]["ACTIVE"],
                     identity=a.SessionId(blob("here"), blob("s1")), name=blob("test"),
                     binding=c.pointer(a.MissionBinding(None, blob("v1"))))
    row = a.StateRow(a.row["SESSION"], c.cast(c.pointer(session), c.c_void_p))
    state = packet(a.StateSnapshot, status=a.values["READ_STATUS"]["OBSERVED"],
                   origin_id=blob("here"), count=1, rows=c.pointer(row))
    del row, session
    gc.collect()
    assert cmd.timeout_ns == 1_000_000 and cmd.environment.contents.change_count == 1
    assert services.definitions[0].contents.ready.contents.criterion.len == 5
    report = snapshot(state)
    del state
    gc.collect()
    assert report.rows == (fabric.Session("here", "s1", "test", "active", "v1", None),)


def check_output_contract():
    from hugr_fabric._data import decode, packet
    from hugr_fabric._pipeline import outcome
    from hugr_fabric._request import blob, optional

    # A managed pipeline must retain the identity needed to reopen stage output.
    stage = packet(a.StageOutcome, launch=a.values["LAUNCH"]["STARTED"], execution_id=optional("exec-0"))
    items = (c.POINTER(a.StageOutcome) * 1)(c.pointer(stage))
    links = packet(a.StageLinks, items=items, count=1)
    report = packet(a.PipelineOutcome, stages=c.pointer(links), result=a.values["REQUEST_RESULT"]["SUCCESS"])
    assert outcome(report).stages[0].execution == "exec-0"

    # No host is needed to check typed wire selection or copied cursor positions.
    client = object.__new__(fabric.Origin)
    execution = fabric.Execution("target", "exec")
    terminal = fabric.Terminal("target", "exec", "term")
    query = client._output_query(execution, "stderr", False, b"after")
    assert query.subject.contents.kind == a.subject["EXECUTION"]
    assert query.stream == a.values["STREAM"]["STDERR"]
    query = client._output_query(terminal, None, False, None)
    assert query.subject.contents.kind == a.subject["TERMINAL"]
    assert query.stream == a.values["STREAM"]["PTY"]
    for bad, stream in [("request", "stdout"), (execution, "pty"), (terminal, "stdout")]:
        try:
            client._output_query(bad, stream, False, None)
        except fabric.FabricError as exc:
            assert exc.code == "INVALID_ARGUMENT"
        else:
            raise AssertionError("Wrong output subject or stream was accepted")
    item = a.OutputItemJ6(base=packet(a.OutputItem, stream=query.stream, data=blob(b"line"),
                                      format=a.values["ITEM_FORMAT"]["BINARY_CHUNK"]),
                          next_position=blob(b"opaque"))
    item.base.struct_size = c.sizeof(item)
    view = packet(a.ResultView, kind=a.kind["OUTPUT_ITEM"], value=c.addressof(item))
    chunk = decode(view)
    del item
    assert chunk.next_position == b"opaque" and chunk.data == b"line" and chunk.stream == "pty"


def check_host_link():
    from io import BytesIO
    from struct import pack
    from hugr_fabric.link import HostLink

    hello = b"HuGR-Fabric/2" + pack(">HcHcQB", 1, b"o", 1, b"k", 7, 0)
    frame = pack(">I", len(hello)) + hello

    def status(state, flags, detail):
        source = BytesIO(frame + pack(">BQQBIB", state, 3, 2, flags, 0, detail))
        sink = BytesIO()
        client = HostLink(source, sink, "o", "k", 7)
        try:
            result = client.status()
        except ValueError:
            client.close()
            assert sink.getvalue() == frame + bytes([1])
            raise
        client.close()
        assert sink.getvalue() == frame + bytes([1, 0])
        return result

    for tag, label in enumerate(("unknown", "success", "failure", "cancelled", "timeout", "output_limit")):
        flags = 3 | {3: 4, 4: 8}.get(tag, 0)
        result = status(3, flags, tag)
        assert result.outcome == label and not result.live
    assert status(1, 3, 8).live
    for invalid in [(1, 3, bit) for bit in (6, 7, 14, 15, 16, 255)] + [
        (1, 2, 8), (3, 3, 8), (1, 3, 3), (1, 3, 4), (1, 7, 0), (1, 11, 0),
    ]:
        try:
            status(*invalid)
        except ValueError:
            pass
        else:
            raise AssertionError("Invalid control receipt was accepted")


def main():
    if not __debug__:
        raise RuntimeError("Assertions must be enabled")
    assert Path(fixture).is_file()
    assert Path(fabric.__file__).resolve().is_relative_to(Path(sys.argv[1]).resolve())
    if "--smoke" in sys.argv[3:]:
        assert fabric.run([fixture, "out=alive"]).stdout == "alive"
        driver().close()
        return
    if "--incompatible" in sys.argv[3:]:
        marker = Path("unexpected-pid")
        assert not marker.exists()
        try:
            fabric.run([fixture, f"pidlog={marker}"])
        except fabric.FabricError as error:
            assert error.code == "INCOMPATIBLE_ABI" and "Incompatible packaged " in str(error)
        else:
            raise AssertionError("Mixed installation was accepted")
        assert not marker.exists()
        return
    assert c.sizeof(a.Api) == 44 * c.sizeof(c.c_void_p)
    assert c.sizeof(a.Completion) == 32 and c.sizeof(a.ApiInfoV1) == 32
    assert c.sizeof(a.RunRequest) == 40
    reject_partial_success()
    check_packet_lifetimes()
    check_output_contract()
    check_host_link()
    context = driver()
    try:
        synchronous()
        asyncio.run(asyncio.wait_for(asynchronous(), 40))
    finally:
        context.close()
    print("Python installed consumer: private execution and pipeline passed.")


if __name__ == "__main__":
    main()
