# HuGR Fabric for Python

Internal development wheel for Python 3.10 or later. Each wheel bundles the host's native ABI library and supervisor. Its platform tag describes that host only. Publication, platform compatibility and parity require separate qualification.

## Offline installation

Use a profile containing the workspace ABI library, supervisor and fixture. From the root of the Fabric workspace, CI can exercise the installed wheel with

```sh
python3 runtime/sdk/python/qualify.py --profile target/debug --require-complete
```

CI installs with pip offline, relocates the package and runs an isolated consumer outside the checkout. It checks the complete v1 table, runs concurrent waits, cancels one while the other completes, and verifies that a mismatched ABI or supervisor is refused before the command runs. On first use the SDK checks both bundled binaries against their SHA-256 hashes. These checks detect a mixed installation. The wheel publisher must be verified separately.

The default upgrade and rollback exercise uses two development package versions built from the same native candidate. Supply `--previous-wheel PATH` for a prior compatible wheel and `--version VERSION` for the candidate. The `FABRIC_PYTHON_RECEIPT` line records the hashes, installation order and source of the previous wheel. This checks swapping the local Python package. Continuity of a managed request across owner restarts requires the separate host test.

After qualification the matrix retains the candidate wheel and `candidate.json` in `<profile>/fabric-python/`. The workspace runner passes the original archive hash as `FABRIC_PYTHON_WHEEL_SHA256`. The observer checks that hash, the receipt, source inputs and CI identity before installation. It verifies the ABI and supervisor inside the retained wheel and again in the installed package. Cargo can relink the build directory's native binaries while preparing the test harness. An isolated observer can package its own wheel when the profile has no matrix directory. Use `--observer-dir DIR --reuse` to require the retained wheel even in a focused run. A missing or mismatched candidate fails the full workspace gate.

To retain the package for a local installation, stage into a fresh output directory and use pip in a clean environment.

```sh
python3 runtime/sdk/python/stage.py --profile target/debug --output wheelhouse
python3 -m pip install --no-index --no-deps --find-links wheelhouse hugr-fabric==0.1.0.dev0
```

## Private commands

```python
import sys
import hugr_fabric as fabric

output = fabric.run([sys.executable, "-V"], timeout=2)
print(output.code, output.stdout)

with fabric.spawn([sys.executable, "-u", "-c", "print(input())"], stdin="pipe") as child:
    child.write(b"hello\n")
    print(next(child.lines()).data)
```

Durations are seconds. Use `text=False` for bytes. Nonzero exit codes are normal results. A capture error such as `OUTPUT_LIMIT` carries partial output in `FabricError.result` when available. `fabric.aio.run`, `fabric.aio.pipe` and `fabric.aio.spawn` expose asyncio equivalents. Cancel a private run to request tree cleanup. Use `async with await fabric.aio.spawn(...)` for an owned child.

## Managed work

The native host must authorize the existing context. A standalone process with only an origin name receives `BINDING_REQUIRED`. The following example assumes that host authorization is already in place.

```python
async def workflow(origin, run_id):
    async with await fabric.aio.connect(origin) as client:
        mission = await client.mission("Checkout", concurrency=3, reserve_interactive=1)
        session = await client.session("Checks", mission=mission)
        request = await client.run(session, ["git", "status", "--short"],
                                   key=run_id, timeout=60, wait=1)
        return await client.state(request.key, until="final", wait=30)
```

The host serializes changes. Keep the returned session when calling `bind`. Pass an explicit stable request key to `run`, `pipe`, `up` and `terminal`. Use that same key in `state` after a lost connection. A cancelled wait ends this client's observation. Request cancellation of the work with `cancel(key)`. Inspect the resulting state and cleanup evidence independently.

`up` accepts `Definition` values with optional `Check` and `Use` declarations. `stop_service` addresses the attempt returned by the owner. Terminal control operations use the version from the last observed `Control`. A stale version requires another observation before an action. The provider may refuse unsupported operations explicitly.


## Resuming output

Use `client.output(request, stream="stderr", after=position)` with an observed execution, or `client.output(terminal, stream="pty")` with a terminal key. For a pipeline stage, pass `fabric.Execution(request.target, stage.execution)` when both identifiers are available. Each chunk includes its own opaque `next_position`. Save it only after consuming the chunk. Keep separate positions per execution and stream. A positive `lost_before` counts bytes missing before that item.

## Inherited observation

A trusted host can supervise a Python child and bind its private pipes to one participant and request. The child uses `hugr_fabric.link.HostLink(sys.stdin.buffer, sys.stdout.buffer, origin, key, connection)`. The host authenticates these streams before protocol negotiation. Use `status()` for a read-only receipt and `close()` to detach. Protocol v2 reports `live` separately from cleanup and `outcome` (`unknown`, `success`, `failure`, `cancelled`, `timeout` or `output_limit`). The host may separately authorize `stop()`. Its return value acknowledges the stop request only. After any transport error, obtain a new authenticated channel and look up the original key.
