"""Exercise only the installed wheel. All console messages are ASCII."""
from __future__ import annotations

import asyncio
import ctypes as c
from pathlib import Path
import sys

sys.path.insert(0, sys.argv[1])
import hugr_fabric as fabric
from hugr_fabric import _abi as a
from hugr_fabric._driver import IncompleteProvider, driver, negotiate

fixture = sys.argv[2]


async def asynchronous():
    output, wrong = await asyncio.gather(
        fabric.aio.run([fixture, "cat"], input=b"a\x00\xff", text=False),
        fabric.aio.run([fixture, "exit=7"]),
    )
    assert output.stdout == b"a\x00\xff" and wrong.code == 7 and not wrong.success
    async with await fabric.aio.spawn([fixture, "ready", "read-line"], stdin="pipe") as child:
        lines = child.lines()
        assert (await anext(lines)).data == "READY"
        await child.write(b"done\n")
        assert (await anext(lines)).data == "GOT done"
        assert (await child.wait()).success
        await lines.aclose()
    # The marker proves the child started before cancellation.
    marker = Path("started.txt")
    task = asyncio.create_task(fabric.aio.run([fixture, "pidlog=started.txt", "hang"]))
    while not marker.exists() or not marker.read_bytes().endswith(b"\n"):
        if task.done():
            raise AssertionError("command finished before marker")
        await asyncio.sleep(0)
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


def main():
    if not __debug__:
        raise RuntimeError("Assertions must be enabled")
    assert Path(fixture).is_file()
    assert Path(fabric.__file__).resolve().is_relative_to(Path(sys.argv[1]).resolve())
    assert c.sizeof(a.Api) == 44 * c.sizeof(c.c_void_p)
    assert c.sizeof(a.Completion) == 32 and c.sizeof(a.ApiInfoV1) == 32
    assert c.sizeof(a.RunRequest) == 40
    reject_partial_success()
    try:
        context = driver()
    except IncompleteProvider as exc:
        if exc.code != "INCOMPATIBLE_ABI" or "--require-complete" in sys.argv:
            raise
        print("Python wheel installed. ABI v1 refused. Runtime parity remains unproven.")
        return
    try:
        synchronous()
        asyncio.run(asyncio.wait_for(asynchronous(), 40))
    finally:
        context.close()
    print("Python installed consumer: private execution and pipeline passed.")


if __name__ == "__main__":
    main()
