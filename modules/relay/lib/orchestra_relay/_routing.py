"""Refuse control outputs that bypass Relay's static approval/check edges."""
from dataclasses import replace
from uuid import uuid4

from langchain_core.runnables import RunnableLambda
from langgraph.errors import ParentCommand
from langgraph.types import Command, Send


def guard_routes(builder, gates, error):
    approved = {node for node, gate in gates.items() if isinstance(gate, dict) and gate.get("approve")}
    reserved = {"relay__end", *(f"{node}__relay_check" for node in gates),
                *(f"{node}__relay_approve" for node in approved)}

    def refuse(source, destination):
        raise error(
            f'relay: dynamic route from "{source}" to "{destination}" bypasses a gate.\n'
            "       Fix: route to a separate node and enter the gated node through its static edge."
        )

    def control_output(value, source):
        # Root/scalar StateGraphs also accept a Send returned directly from a node.
        # A list of Sends is state data here; only top-level Send has control semantics.
        if isinstance(value, Send):
            if source in gates or value.node in approved or value.node in reserved:
                refuse(source, value.node)
            return value
        for item in value if isinstance(value, (list, tuple)) else [value]:
            if not isinstance(item, Command):
                continue
            for destination in item.goto if isinstance(item.goto, (list, tuple)) else [item.goto]:
                target = destination.node if isinstance(destination, Send) else destination
                if target and (source in gates or target in approved or target in reserved):
                    refuse(source, target)
        return value

    def branch_check(source, ends):
        def check(value):
            for item in value if isinstance(value, (list, tuple)) else [value]:
                # LangGraph deliberately bypasses path_map for Send; inspect its real destination.
                destination = item.node if isinstance(item, Send) else ends[item] if ends else item
                if destination in approved or destination in reserved:
                    refuse(source, destination)
            return value
        return check

    # Capture only the author's nodes and branches, before Relay adds its own trusted routes.
    for node, spec in list(builder.nodes.items()):
        check = lambda value, source=node: control_output(value, source)
        builder.nodes[node] = replace(spec, runnable=_guarded(spec.runnable, check, check))
    for source, branches in builder.branches.items():
        for name, branch in list(branches.items()):
            check = lambda value, source=source: control_output(value, source)
            branches[name] = branch._replace(path=_guarded(branch.path, branch_check(source, branch.ends), check))


def _guarded(runnable, check, command_check):
    # RunnableLambda retains the original runnable in its dependency closure, so LangGraph still
    # discovers nested graphs/checkpoints. Forward the original state, config and runtime kwargs.
    def invoke(input, config, **kwargs):
        try:
            return check(runnable.invoke(input, config, **kwargs))
        except ParentCommand as command:
            command_check(command.args[0])
            raise

    async def ainvoke(input, config, **kwargs):
        try:
            return check(await runnable.ainvoke(input, config, **kwargs))
        except ParentCommand as command:
            command_check(command.args[0])
            raise

    guarded = RunnableLambda(invoke, afunc=ainvoke, name=runnable.get_name())
    # LangGraph namespaces cached writes by these attributes. A plain RunnableLambda falls
    # back to a shared "__dynamic__" identity, replaying another graph's writes without guards.
    # Keep cache hits within this installation, never across different gate policies/graphs.
    guarded.__module__ = __name__
    guarded.__qualname__ = f"guarded_{uuid4().hex}"
    return guarded
