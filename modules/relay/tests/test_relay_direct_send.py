"""Scalar StateGraph nodes may return Send directly; every such packet needs the same gate checks."""
import sys
from pathlib import Path

import pytest
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, Send

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))
from orchestra_relay import RelayError, gated


def routed(calls, target):
    # With root/scalar state, LangGraph's _get_root accepts Send as a node output.
    # Its _control_branch then schedules the packet; a TypedDict would reject this earlier.
    builder = StateGraph(int)

    def router(state):
        calls.append("router")
        return Send(target, state)

    def bridge(state):
        calls.append("bridge")
        return state

    def deploy(state):
        calls.append("deploy")
        return state

    builder.add_node("router", router)
    builder.add_node("bridge", bridge)
    builder.add_node("deploy", deploy)
    builder.add_edge(START, "router")
    builder.add_edge("bridge", "deploy")
    builder.add_edge("deploy", END)
    return builder


@pytest.mark.parametrize("decision", ["approve", "reject"])
def test_direct_node_send_to_bridge_still_waits_for_approval(tmp_path, monkeypatch, decision):
    monkeypatch.chdir(tmp_path)
    calls = []
    graph = gated(routed(calls, "bridge"), {"deploy": {"approve": True}}).compile(checkpointer=InMemorySaver())
    config = {"configurable": {"thread_id": f"scalar-bridge-{decision}"}}
    graph.invoke(7, config)
    assert calls == ["router", "bridge"]
    assert any(task.interrupts for task in graph.get_state(config).tasks)
    graph.invoke(Command(resume=decision), config)
    assert calls == (["router", "bridge", "deploy"] if decision == "approve" else ["router", "bridge"])


def test_direct_node_send_cannot_enter_approval_protected_effect(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    calls = []
    graph = gated(routed(calls, "deploy"), {"deploy": {"approve": True}}).compile(checkpointer=InMemorySaver())
    config = {"configurable": {"thread_id": "scalar-direct-protected"}}
    refused = False
    try:
        graph.invoke(7, config)
    except RelayError:
        refused = True
    # Only a Relay refusal or a real approval interrupt can satisfy the boundary.
    assert "deploy" not in calls, f"direct node Send ran a protected effect: {calls}"
    assert refused or any(task.interrupts for task in graph.get_state(config).tasks)


def test_direct_send_from_gated_node_cannot_schedule_effect_before_its_check(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    calls = []
    builder = StateGraph(int)

    def work(state):
        calls.append("work")
        return Send("after", state)

    def after(state):
        calls.append("after")
        return state

    builder.add_node("work", work)
    builder.add_node("after", after)
    builder.add_edge(START, "work")
    builder.add_edge("work", "after")
    builder.add_edge("after", END)
    graph = gated(builder, {"work": {"check": "exit 1"}}).compile()
    with pytest.raises(RelayError, match="dynamic route.*bypasses a gate"):
        graph.invoke(7, {"configurable": {"thread_id": "scalar-unchecked-send"}})
    assert calls == ["work"]
