"""Check the PR tool's actual host output against Git and the exported sessions."""
import hashlib
import json
import re


def session_binding(events):
    tools = [event["data"] for event in events if event.get("type") == "tool_use"]
    task, = [row for row in tools if row["tool"] == "task"]
    review, = [row for row in tools if row["tool"] == "maestro_request_review"]
    root = task["sessionID"]
    child = task["structured"]
    if (tools.index(task) >= tools.index(review) or task.get("error") or review.get("error")
            or child.get("background") or child["agent"] != "backend" or child["parentSessionId"] != root
            or review["sessionID"] != root or review["structured"]["schema"] != "maestro-review-text-v1"):
        raise ValueError("Missing completed backend task or native PR result")
    part, = review["content"]
    if part["type"] != "text":
        raise ValueError("Expected the native review text")
    # Exact wire format emitted by ReviewPRRequestV2.output, never a model summary.
    match = re.fullmatch(r"PR identity: ([^\n]+)\n\n```review-result\n([^\n]+)\n```", part["text"])
    if not match:
        raise ValueError("Missing PR identity or validated card")
    identity, card = [json.loads(value) for value in match.groups()]
    candidate = identity["candidate"]
    if not re.fullmatch("[0-9a-f]{64}", candidate):
        raise ValueError("Invalid PR candidate")
    lead = "ses_lucy_pr_" + hashlib.sha256((candidate + "\0lead").encode()).hexdigest()
    sessions = {"maestro": root, "backend": child["sessionID"], "lucy": lead}
    if len(set(sessions.values())) != 3 or not all(re.fullmatch(r"ses_[a-zA-Z0-9_-]+", sid) for sid in sessions.values()):
        raise ValueError("Invalid or reused session")
    return sessions, identity, card


def verify_review(binding, expected, exports, model):
    sessions, identity, card = binding
    for seat, sid in sessions.items():
        info = exports[sid]["info"]
        if (info["id"] != sid or info["agent"] != seat or not exports[sid]["messages"]
                or info["model"]["providerID"] != "openrouter" or info["model"]["id"] != model
                or (seat != "maestro" and info["parentID"] != sessions["maestro"])):
            raise ValueError("Unverified session, parent or model for " + seat)
    base, head = expected["baseCommit"], expected["headCommit"]
    fields = {"baseRef": "proof-base", "headRef": "HEAD", "baseCommit": base, "headCommit": head,
              "baseSHA": base, "headSHA": head, "diffSHA256": expected["diffSHA256"]}
    if (not base or not head or base == head or not fields["diffSHA256"] or expected["changedPaths"] != ["debit.py"]
            or any(identity[key] != value for key, value in fields.items())):
        raise ValueError("Native review does not cover the exact fixture commit and patch")
    scope = card["scope"]
    if (card["profile"] != "pr" or card["tier"] != "quick" or scope["base"] != base
            or scope["head"] != head or scope["files"] != 1):
        raise ValueError("Mismatched PR review scope")
    return {"sessions": sessions, "identity": identity, "outcome": card["outcome"], "verdict": card.get("verdict"),
            "approved": card["outcome"] == "done" and card.get("verdict") == "APPROVE"}
