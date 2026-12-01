"""A guarded graph keeps its own cache hits without reusing another thread's approval."""
import asyncio
import json
import sys
from pathlib import Path
from typing import TypedDict

import pytest
from langgraph.cache.memory import InMemoryCache
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import CachePolicy, Command

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))
from orchestra_relay import gated


class State(TypedDict):
    n: int


@pytest.mark.parametrize("asynchronous", [False, True])
@pytest.mark.parametrize("transport", ["command", "branch"])
def test_guarded_graph_keeps_cache_hits_and_approves_each_thread(
    tmp_path, monkeypatch, asynchronous, transport,
):
    monkeypatch.chdir(tmp_path)
    calls = []

    def router(state):
        calls.append("router")
        return Command(goto="bridge") if transport == "command" else {}

    async def router_async(state):
        return router(state)

    def route(state):
        calls.append("route")
        return "safe"

    async def route_async(state):
        return route(state)

    def bridge(state):
        calls.append("bridge")
        return {}

    def deploy(state):
        calls.append("deploy")
        return {}

    builder = StateGraph(State)
    builder.add_node("router", router_async if asynchronous else router,
                     cache_policy=CachePolicy(key_func=lambda state: f"n:{state['n']}", ttl=60))
    builder.add_node("bridge", bridge)
    builder.add_node("deploy", deploy)
    builder.add_edge(START, "router")
    if transport == "branch":
        builder.add_conditional_edges("router", route_async if asynchronous else route, {"safe": "bridge"})
    builder.add_edge("bridge", "deploy")
    builder.add_edge("deploy", END)
    graph = gated(builder, {"deploy": {"approve": True}}).compile(
        cache=InMemoryCache(), checkpointer=InMemorySaver(),
    )

    def invoke(value, config):
        return asyncio.run(graph.ainvoke(value, config)) if asynchronous else graph.invoke(value, config)

    effects = 0
    for index, (n, decision, router_calls) in enumerate([(0, "approve", 1), (0, "reject", 1), (1, "approve", 2)]):
        thread = f"cache-hit-{transport}-{asynchronous}-{index}"
        config = {"configurable": {"thread_id": thread}}
        assert invoke({"n": n}, config)["__interrupt__"]
        assert calls.count("router") == router_calls
        assert calls.count("route") == (router_calls if transport == "branch" else 0)
        assert calls.count("bridge") == index + 1
        assert calls.count("deploy") == effects
        invoke(Command(resume=decision), config)
        effects += decision == "approve"
        assert calls.count("deploy") == effects
        entries = [json.loads(line) for line in
                   (tmp_path / ".relay" / "runs" / thread / "ledger.jsonl").read_text().splitlines()]
        assert sum(entry["event"] == "approval.request" for entry in entries) == 1
        assert [entry["decision"] for entry in entries if entry["event"] == "approval.decision"] == [decision]
