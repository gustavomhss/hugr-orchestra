"""Exercise dynamic LangGraph packets against Relay's approval boundary."""
import sys
from pathlib import Path
from typing import TypedDict

import pytest
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, Send

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))
from orchestra_relay import RelayError, gated


class State(TypedDict):
    n: int


def routed(calls, kind, target, command_declared=True):
    builder = StateGraph(State)

    def router(state):
        calls.append("router")
        return Command(goto=target) if kind == "command" else {}

    def bridge(state):
        calls.append("bridge")
        return {}

    def deploy(state):
        calls.append("deploy")
        return {}

    builder.add_node("router", router, destinations=(target,) if kind == "command" and command_declared else None)
    builder.add_node("bridge", bridge)
    builder.add_node("deploy", deploy)
    builder.add_edge(START, "router")
    builder.add_edge("bridge", "deploy")
    builder.add_edge("deploy", END)
    if kind == "mapped":
        builder.add_conditional_edges("router", lambda state: "safe", {"safe": "bridge"})
    if kind == "send":
        # A real Send is forwarded directly by LangGraph, even with a disjoint path_map.
        builder.add_conditional_edges("router", lambda state: [Send(target, state)], {"safe": "bridge"})
    return builder


def shape(builder):
    return (
        dict(builder.nodes), set(builder.edges), set(builder.waiting_edges),
        {name: {key: (branch.path, dict(branch.ends) if branch.ends is not None else None, branch.input_schema)
                for key, branch in branches.items()} for name, branches in builder.branches.items()},
    )


@pytest.mark.parametrize("kind", ["mapped", "send", "command"])
@pytest.mark.parametrize("decision", ["approve", "reject"])
def test_dynamic_bridge_control_reaches_approval_before_effect(tmp_path, monkeypatch, kind, decision):
    monkeypatch.chdir(tmp_path)
    calls = []
    builder = routed(calls, kind, "bridge")
    graph = gated(builder, {"deploy": {"approve": True}}).compile(checkpointer=InMemorySaver())
    config = {"configurable": {"thread_id": f"{kind}-bridge-{decision}"}}
    result = graph.invoke({"n": 0}, config)
    assert calls == ["router", "bridge"]
    assert result["__interrupt__"]
    graph.invoke(Command(resume=decision), config)
    assert calls == (["router", "bridge", "deploy"] if decision == "approve" else ["router", "bridge"])


@pytest.mark.parametrize("kind,declared", [("send", True), ("command", True), ("command", False)])
def test_direct_dynamic_packet_cannot_run_protected_effect(tmp_path, monkeypatch, kind, declared):
    monkeypatch.chdir(tmp_path)
    calls = []
    builder = routed(calls, kind, "deploy", command_declared=declared)
    if kind == "send":
        assert set(next(iter(builder.branches["router"].values())).ends.values()) == {"bridge"}
    if kind == "command":
        assert set(builder.nodes["router"].ends or ()) == ({"deploy"} if declared else set())
    before = shape(builder)
    stage = "preflight"
    refused = False
    result = None
    try:
        configured = gated(builder, {"deploy": {"approve": True}})
        stage = "runtime"
        graph = configured.compile(checkpointer=InMemorySaver())
        result = graph.invoke({"n": 0}, {"configurable": {"thread_id": f"{kind}-direct-{declared}"}})
    except RelayError:
        refused = True
        if stage == "preflight":
            assert shape(builder) == before
            assert not (tmp_path / ".gitignore").exists()
            assert not (tmp_path / ".relay").exists()
    # A setup failure cannot satisfy this test: only RelayError or a real approval pause may stop it.
    assert "deploy" not in calls, f"protected effect ran before approval: {calls}"
    assert refused or (result is not None and result.get("__interrupt__"))
