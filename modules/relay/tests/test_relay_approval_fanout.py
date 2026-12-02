"""Multiple dynamic packets cannot reuse an approval from a completed passage."""
import sys
from pathlib import Path
from typing import TypedDict

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, Send

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))
from orchestra_relay import RelayError, gated


class State(TypedDict):
    n: int


def test_parallel_sends_cannot_reuse_completed_approval(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    effects = []
    builder = StateGraph(State)

    def deploy(state):
        effects.append("deploy")
        return {}

    def routes(state):
        return [Send("deploy", state), Send("deploy", state)] if len(effects) == 1 else END

    builder.add_node("deploy", deploy)
    builder.add_node("router", lambda state: {})
    builder.add_node("bridge", lambda state: {})
    builder.add_edge(START, "deploy")
    builder.add_edge("deploy", "router")
    builder.add_edge("bridge", "deploy")
    builder.add_conditional_edges("router", routes, {"safe": "bridge", END: END})
    graph = gated(builder, {"deploy": {"approve": True}}).compile(checkpointer=InMemorySaver())
    config = {"configurable": {"thread_id": "parallel-packets-after-approval"}}
    first = graph.invoke({"n": 0}, config)
    assert first["__interrupt__"]
    assert effects == []
    refused = False
    resumed = None
    try:
        resumed = graph.invoke(Command(resume="approve"), config)
    except RelayError:
        refused = True
    assert effects == ["deploy"], f"dynamic packets reused completed approval: {effects}"
    assert refused or (resumed is not None and resumed.get("__interrupt__"))
