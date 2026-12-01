"""Approval preflight distinguishes unknown destinations from proven disjoint routes."""
import sys
from pathlib import Path
from typing import Literal, TypedDict

import pytest
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))
from orchestra_relay import RelayError, gated


class State(TypedDict):
    n: int


def routed(calls, destination, declared):
    builder = StateGraph(State)

    def router(state):
        calls.append("router")
        return {}

    def bridge(state):
        calls.append("bridge")
        return {}

    def deploy(state):
        calls.append("deploy")
        return {}

    def direct(state) -> Literal["deploy"]:
        return "deploy"

    def indirect(state) -> Literal["bridge"]:
        return "bridge"

    builder.add_node("router", router)
    builder.add_node("bridge", bridge)
    builder.add_node("deploy", deploy)
    builder.add_edge(START, "router")
    builder.add_edge("bridge", "deploy")
    builder.add_edge("deploy", END)
    if declared == "map":
        builder.add_conditional_edges("router", lambda state: "next", {"next": destination})
    elif declared == "literal":
        builder.add_conditional_edges("router", direct if destination == "deploy" else indirect)
    elif declared == "empty":
        builder.add_conditional_edges("router", lambda state: destination, {})
    else:
        builder.add_conditional_edges("router", lambda state: destination)
    return builder


def shape(builder):
    return (
        dict(builder.nodes), set(builder.edges), set(builder.waiting_edges),
        {name: {key: (branch.path, dict(branch.ends) if branch.ends is not None else None, branch.input_schema)
                for key, branch in branches.items()} for name, branches in builder.branches.items()},
    )


@pytest.mark.parametrize("existing_ignore", [False, True])
@pytest.mark.parametrize("destination", ["deploy", "bridge"])
@pytest.mark.parametrize("declared", [None, "empty"])
def test_unknown_conditional_destinations_refused_before_any_mutation(
    tmp_path, monkeypatch, existing_ignore, destination, declared,
):
    monkeypatch.chdir(tmp_path)
    ignore = tmp_path / ".gitignore"
    if existing_ignore:
        ignore.write_bytes(b"owner-content\n")
    calls = []
    builder = routed(calls, destination, declared)
    assert not next(iter(builder.branches["router"].values())).ends
    # An earlier check-only gate must also remain untouched when approval preflight refuses.
    builder.add_node("first", lambda state: {})
    builder.add_edge("first", END)
    before = shape(builder)
    with pytest.raises(RelayError, match="unknown destinations") as rejected:
        gated(builder, {"first": {"check": "exit 0"}, "deploy": {"approve": True}})
    assert "deploy" in str(rejected.value)
    assert "router" in str(rejected.value)
    assert "path_map" in str(rejected.value)
    assert shape(builder) == before
    assert calls == []
    assert not (tmp_path / ".relay").exists()
    assert ignore.read_bytes() == b"owner-content\n" if existing_ignore else not ignore.exists()


@pytest.mark.parametrize("declared", ["map", "literal"])
def test_declared_conditional_destination_cannot_bypass_approval(tmp_path, monkeypatch, declared):
    monkeypatch.chdir(tmp_path)
    calls = []
    builder = routed(calls, "deploy", declared)
    assert "deploy" in next(iter(builder.branches["router"].values())).ends.values()
    before = shape(builder)
    with pytest.raises(RelayError, match='deploy.*conditional edge'):
        gated(builder, {"deploy": {"approve": True}})
    assert shape(builder) == before
    assert calls == []
    assert not (tmp_path / ".gitignore").exists()


@pytest.mark.parametrize("declared", ["map", "literal"])
@pytest.mark.parametrize("decision", ["approve", "reject"])
def test_declared_route_to_static_bridge_preserves_approval(tmp_path, monkeypatch, declared, decision):
    monkeypatch.chdir(tmp_path)
    calls = []
    builder = routed(calls, "bridge", declared)
    assert set(next(iter(builder.branches["router"].values())).ends.values()) == {"bridge"}
    graph = gated(builder, {"deploy": {"approve": True}}).compile(checkpointer=InMemorySaver())
    config = {"configurable": {"thread_id": "static-bridge"}}
    result = graph.invoke({"n": 0}, config)
    assert calls == ["router", "bridge"]
    assert result["__interrupt__"]
    graph.invoke(Command(resume=decision), config)
    assert calls == (["router", "bridge", "deploy"] if decision == "approve" else ["router", "bridge"])


def test_unknown_conditional_route_remains_supported_for_check_only(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    calls = []
    builder = routed(calls, "deploy", declared=None)
    graph = gated(builder, {"deploy": {"check": f'"{sys.executable}" -c "pass"'}}).compile()
    graph.invoke({"n": 0}, {"configurable": {"thread_id": "dynamic-check-only"}})
    assert calls == ["router", "deploy"]
