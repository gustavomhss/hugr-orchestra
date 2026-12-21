"""Bind the two recorded selectors to the card actually created by Maestro."""


def verify_card(session, issue):
    if session["info"]["agent"] != "maestro":
        raise ValueError("Expected the Maestro export")
    calls = [part for message in session["messages"] if message["type"] == "assistant"
             for part in message["content"] if part["type"] == "tool"]
    if [part["name"] for part in calls[:6]] != [
            "board_read", "board_project", "board_read", "board_issue", "board_read", "task"]:
        raise ValueError("Missing ordered creation, card read or dispatch")
    creation, read, task = [part["state"] for part in calls[3:6]]
    ref = issue["ref"]
    if (type(issue["number"]) is not int or issue["number"] < 1 or ref != f'DEBIT-{issue["number"]}'
            or issue["seat"] != "backend" or not issue["id"]):
        raise ValueError("Invalid board identity")
    for actual in [creation["structured"]["issue"], read["structured"]["issue"]["issue"]]:
        if (type(actual["number"]) is not int
                or any(actual[key] != issue[key] for key in ("id", "ref", "number", "seat"))):
            raise ValueError("Created and returned card identities differ")
    if read["input"] != {"card": ref}:
        raise ValueError("Read must use the returned canonical card alone")
    args = task["input"]
    if args.get("card") != ref or args.get("subagent_type") != "backend" or args.get("writePaths") != ["debit.py"]:
        raise ValueError("Wrong task card, seat or write scope")
    if any(state["status"] != "completed" for state in (creation, read, task)):
        raise ValueError("Incomplete card handoff")
    return {"issueID": issue["id"], "readCard": ref, "taskCard": args["card"], "verified": True}
