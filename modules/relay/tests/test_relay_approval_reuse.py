"""An approval from a completed passage must not authorize a later dynamic entry."""
import sys
from pathlib import Path
from typing import TypedDict

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))
from orchestra_relay import RelayError, gated


class State(TypedDict):
    n: int


def test_completed_approval_does_not_authorize_another_dynamic_entry(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    effects = []
    builder = StateGraph(State)

    def deploy(state):
        effects.append("deploy")
        return {}

    def after(state):
        return Command(goto="deploy" if len(effects) == 1 else END)

    builder.add_node("deploy", deploy)
    # An undeclared Command is still a legal LangGraph return value.
    builder.add_node("after", after)
    builder.add_edge(START, "deploy")
    builder.add_edge("deploy", "after")
    try:
        configured = gated(builder, {"deploy": {"approve": True}})
    except RelayError:
        assert effects == []
        assert not (tmp_path / ".gitignore").exists()
        return
    graph = configured.compile(checkpointer=InMemorySaver())
    config = {"configurable": {"thread_id": "completed-approval-reentry"}}
    result = graph.invoke({"n": 0}, config)
    assert result["__interrupt__"]
    assert effects == []
    refused = False
    resumed = None
    try:
        resumed = graph.invoke(Command(resume="approve"), config)
    except RelayError:
        refused = True
    assert effects == ["deploy"], f"completed approval authorized a new dynamic effect: {effects}"
    assert refused or (resumed is not None and resumed.get("__interrupt__"))
