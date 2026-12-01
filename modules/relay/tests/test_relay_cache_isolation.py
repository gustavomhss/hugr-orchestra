"""Distinct original functions must stay distinct when Relay wraps cached LangGraph nodes."""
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


@pytest.mark.parametrize("shared_cache", [False, True])
def test_distinct_guarded_router_functions_do_not_share_cached_routing_writes(tmp_path, monkeypatch, shared_cache):
    monkeypatch.chdir(tmp_path)
    calls = []

    def seed_router(state):
        calls.append("seed-router")
        return Command(goto="deploy")

    def safe_router(state):
        calls.append("safe-router")
        return Command(goto="bridge")

    def bridge(state):
        calls.append("bridge")
        return {}

    def deploy(state):
        calls.append("deploy")
        return {}

    def builder(router):
        graph = StateGraph(State)
        graph.add_node("router", router, cache_policy=CachePolicy())
        graph.add_node("bridge", bridge)
        graph.add_node("deploy", deploy)
        graph.add_edge(START, "router")
        graph.add_edge("bridge", "deploy")
        graph.add_edge("deploy", END)
        return graph

    assert seed_router.__qualname__ != safe_router.__qualname__
    cache = InMemoryCache()
    # Both graphs are compiled after Relay installs its wrappers. No pre-Relay cache or checkpoint is injected.
    seed = gated(builder(seed_router), {"deploy": {"check": "exit 0"}}).compile(cache=cache)
    seed.invoke({"n": 0}, {"configurable": {"thread_id": "cache-seed"}})
    assert calls == ["seed-router", "deploy"]
    calls.clear()

    graph = gated(builder(safe_router), {"deploy": {"approve": True}}).compile(
        cache=cache if shared_cache else InMemoryCache(), checkpointer=InMemorySaver(),
    )
    config = {"configurable": {"thread_id": f"cache-protected-{shared_cache}"}}
    result = graph.invoke({"n": 0}, config)
    assert calls == ["safe-router", "bridge"], f"unrelated cached writes bypassed the approval bridge: {calls}"
    assert result["__interrupt__"]
    graph.invoke(Command(resume="approve"), config)
    assert calls == ["safe-router", "bridge", "deploy"]
