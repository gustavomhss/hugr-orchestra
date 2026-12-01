# orchestra-relay

Verifiable gates for LangGraph graphs, in one line. A gated node gets an optional human approval before it runs, a check after it, a bounded retry, and a hash-chained ledger that `relay verify` checks.

## Install

From git until the package is on PyPI:

```bash
pip install "git+https://github.com/gustavomhss/hugr-orchestra#subdirectory=modules/relay/lib/orchestra_relay"
```

## Quickstart

```python
from orchestra_relay import gated

graph = gated(builder, {"write_code": "pytest -q"}, dev=True).compile()
graph.invoke(state, {"configurable": {"thread_id": "my-run"}})
```

```
relay  write_code   check pytest -q ............ FAIL  (attempt 1/3)  → retrying
relay  write_code   check pytest -q ............ PASS  (attempt 2/3)
relay  ledger       8 entries · chain intact · 9f2c…e41a
relay  verify  →    relay verify .relay/runs/my-run
```

A runnable version is in [examples/quickstart.py](examples/quickstart.py).

A gate is a command string, or a dict:

```python
gated(builder, {"deploy": {"check": "make smoke", "judge": "the change is safe", "approve": True, "retries": 3}})
```

- `check`: a shell command run from the project root; exit code 0 passes. A failure retries the node until `retries` (default 3) attempts are used, then the run escalates and ends.
- `judge`: recorded as advisory. Real model judging comes in a later version.
- `approve`: pauses with LangGraph's `interrupt()` before the node runs, so a rejected step never happens; retries after a failed check do not ask again. Resume with `graph.invoke(Command(resume="approve"), config)` or `Command(resume={"decision": "reject", "note": "..."})`. A decision already on the ledger is replayed, never asked again. While it waits, the run folder holds `waiting.pid`; Orchestra shows a waiting run whose process has exited as failed. Only a checkpointer that outlives the process (not `dev=True`'s in-memory one) can resume that thread; otherwise start a new run with a new `thread_id`.

Static out-edges move behind the check node, and with `approve` static in-edges go through the approval node first. A gated node with declared conditional out-edges, `Command` destinations or an outgoing join is refused with an error. Approval-gated nodes also refuse declared incoming conditional edges and joins: join or route at a separate node with one static edge to the protected node. Incoming joins remain supported for check-only gates. All requested gates are preflighted before changing the graph or `.gitignore`, so a gate rejected during preflight leaves earlier gates unmodified.

When any gate needs approval, every conditional route must declare its destinations with a nonempty `path_map` or an inferred `Literal` return type. An unbounded route, including one with an empty `path_map`, could name the protected node directly and is refused before any graph or project-file change. Declared routes remain supported when their destinations exclude approval-gated nodes: route to a separate node, then use its static edge to enter the approval gate. Check-only graphs do not require destination declarations for incoming routes.

Declarations do not constrain every LangGraph control output. Relay also composes a runtime guard around the original node and branch runnables, forwarding state, config and runtime context through their original sync/async invocation. Before LangGraph schedules destinations, the guard refuses direct `Send` or `Command` routes into approval-gated nodes or Relay's internal nodes. A gated node cannot return a routing `Command` or top-level `Send` that bypasses its check. Branch packets, lists/tuples of commands and nested-graph parent commands are checked as whole outputs; a rejected packet schedules none of its destinations. The router itself may already have run, and its effects are not rolled back. Routes to separate static bridge nodes remain supported, and Relay's own approved/retry routes are unchanged. A prior approval never exempts an author's later dynamic packet from this validation.

Each installed guard has its own cache identity, so a shared LangGraph cache cannot replay another graph's routing writes without this graph's validation. Cache hits, custom keys and TTLs remain available within the same guarded graph. Constructing a new guarded graph starts a separate cache namespace, even when it uses the same original functions; cached routing decisions do not cross gate policies. A cached route to a static bridge still reaches approval for each new thread.

Runs are written to `<project>/.relay/runs/<thread_id>/ledger.jsonl`, where the project is the nearest folder with `.git`; a run is named after that folder unless you pass `compile(name=...)`. A failing check prints its last output lines. `.relay/` is added to `.gitignore` once.

```bash
relay verify [run_dir]        # or: python -m orchestra_relay verify
relay demo tamper [run_dir]   # flips one byte in a copy and shows verify catch it
```

## Honest limits

- The check runs in the agent's own process. The ledger shows what that process recorded and that nothing changed afterwards. It does not show an independent party ran the check.
- Plain SHA-256 catches edits by anyone who does not recompute the chain. A process that controls the folder can rewrite it whole. Approvals are self-reported in the MVP.
- Install is from git until the package is on PyPI.
- `gated()` rewires the graph through LangGraph builder internals (`edges`, `branches`), so `langgraph` is pinned below 2.
- Gated nodes with conditional edges or `Command` destinations are refused, not supported.
- One run per `thread_id`: invoking the same thread again after it finished does not write a new end entry.
