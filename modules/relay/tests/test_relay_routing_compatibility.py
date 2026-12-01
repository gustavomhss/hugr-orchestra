"""Runtime routing guards preserve original invocation and refuse whole unsafe packets."""
import asyncio
import json
import sys
from pathlib import Path
from typing import TypedDict

import pytest
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime
from langgraph.types import Command, Send

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))
from orchestra_relay import RelayError, gated


class State(TypedDict):
    n: int


class Context(TypedDict):
    tag: str


@pytest.mark.parametrize("asynchronous", [False, True])
def test_approved_retry_preserves_state_config_context_and_one_decision(tmp_path, monkeypatch, asynchronous):
    monkeypatch.chdir(tmp_path)
    calls = []

    def deploy(state, config, runtime: Runtime[Context]):
        calls.append((state["n"], config["configurable"]["thread_id"], runtime.context["tag"]))
        return {"n": state["n"] + 1}

    async def deploy_async(state, config, runtime: Runtime[Context]):
        return deploy(state, config, runtime)

    builder = StateGraph(State, context_schema=Context)
    builder.add_node("deploy", deploy_async if asynchronous else deploy)
    builder.add_edge(START, "deploy")
    builder.add_edge("deploy", END)
    graph = gated(builder, {"deploy": {"approve": True, "retries": 2,
                                      "check": "test -f ready || { touch ready; exit 1; }"}}).compile(
        checkpointer=InMemorySaver()
    )
    config = {"configurable": {"thread_id": "retry-context"}}

    def invoke(value):
        if asynchronous:
            return asyncio.run(graph.ainvoke(value, config, context={"tag": "owner-context"}))
        return graph.invoke(value, config, context={"tag": "owner-context"})

    assert invoke({"n": 0})["__interrupt__"]
    assert calls == []
    assert invoke(Command(resume="approve"))["n"] == 2
    assert calls == [(0, "retry-context", "owner-context"), (1, "retry-context", "owner-context")]
    entries = [json.loads(line) for line in (tmp_path / ".relay/runs/retry-context/ledger.jsonl").read_text().splitlines()]
    assert sum(entry["event"] == "approval.request" for entry in entries) == 1
    assert sum(entry["event"] == "approval.decision" for entry in entries) == 1
    assert [entry["verdict"] for entry in entries if entry["event"] == "check.result"] == ["fail", "pass"]


@pytest.mark.parametrize("transport", ["send", "command-send", "command-list", "command-tuple", "command-output-list"])
def test_mixed_dynamic_packet_is_refused_before_any_destination_runs(tmp_path, monkeypatch, transport):
    monkeypatch.chdir(tmp_path)
    calls = []

    def router(state):
        calls.append("router")
        if transport == "command-send":
            return Command(goto=Send("deploy", state))
        if transport == "command-list":
            return Command(goto=["bridge", "deploy"])
        if transport == "command-tuple":
            return Command(goto=(Send("bridge", state), Send("deploy", state)))
        if transport == "command-output-list":
            return [Command(goto="bridge"), Command(goto="deploy")]
        return {}

    def bridge(state):
        calls.append("bridge")
        return {}

    def deploy(state):
        calls.append("deploy")
        return {}

    builder = StateGraph(State)
    builder.add_node("router", router)
    builder.add_node("bridge", bridge)
    builder.add_node("deploy", deploy)
    builder.add_edge(START, "router")
    builder.add_edge("bridge", "deploy")
    builder.add_edge("deploy", END)
    if transport == "send":
        builder.add_conditional_edges("router", lambda state: [Send("bridge", state), Send("deploy", state)],
                                      {"safe": "bridge"})
    graph = gated(builder, {"deploy": {"approve": True}}).compile(checkpointer=InMemorySaver())
    with pytest.raises(RelayError, match="dynamic route.*bypasses a gate"):
        graph.invoke({"n": 0}, {"configurable": {"thread_id": transport}})
    assert calls == ["router"]


@pytest.mark.parametrize("asynchronous", [False, True])
@pytest.mark.parametrize("target", ["bridge", "deploy"])
def test_nested_parent_command_keeps_subgraph_discovery_and_the_approval_boundary(
    tmp_path, monkeypatch, asynchronous, target,
):
    monkeypatch.chdir(tmp_path)
    calls = []

    def route(state):
        calls.append("child")
        return Command(graph=Command.PARENT, goto=target)

    async def route_async(state):
        return route(state)

    child = StateGraph(State)
    child.add_node("route", route_async if asynchronous else route)
    child.add_edge(START, "route")
    builder = StateGraph(State)
    builder.add_node("router", child.compile())

    def bridge(state):
        calls.append("bridge")
        return {}

    def deploy(state):
        calls.append("deploy")
        return {}

    builder.add_node("bridge", bridge)
    builder.add_node("deploy", deploy)
    builder.add_edge(START, "router")
    builder.add_edge("bridge", "deploy")
    builder.add_edge("deploy", END)
    graph = gated(builder, {"deploy": {"approve": True}}).compile(checkpointer=InMemorySaver())
    assert [name for name, _ in graph.get_subgraphs()] == ["router"]
    config = {"configurable": {"thread_id": f"child-{target}"}}

    def invoke(value):
        if asynchronous:
            return asyncio.run(graph.ainvoke(value, config))
        return graph.invoke(value, config)

    if target == "deploy":
        with pytest.raises(RelayError, match="dynamic route.*bypasses a gate"):
            invoke({"n": 0})
        assert calls == ["child"]
        return
    assert invoke({"n": 0})["__interrupt__"]
    assert calls == ["child", "bridge"]
    invoke(Command(resume="approve"))
    assert calls == ["child", "bridge", "deploy"]


def test_unannotated_gated_command_cannot_skip_its_check(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    calls = []
    builder = StateGraph(State)

    def work(state):
        calls.append("work")
        return Command(goto="after")

    def after(state):
        calls.append("after")
        return {}

    builder.add_node("work", work)
    builder.add_node("after", after)
    builder.add_edge(START, "work")
    builder.add_edge("work", "after")
    builder.add_edge("after", END)
    graph = gated(builder, {"work": {"check": "exit 1"}}).compile()
    with pytest.raises(RelayError, match="dynamic route.*bypasses a gate"):
        graph.invoke({"n": 0}, {"configurable": {"thread_id": "unchecked-command"}})
    assert calls == ["work"]
