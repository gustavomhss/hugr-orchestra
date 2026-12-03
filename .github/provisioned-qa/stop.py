"""Drive the provisioned Desktop's Stop by query journey through its visible controls."""

import re
import time

import gui as g


CASE = "OMNI-04"
STOP_BUTTON = "Stop matching isolated trees"
STOP_DENIED = "Stop query was cancelled, refused, or unavailable"
STOP_RECEIPT = "Stop request submitted"
STOP_UNKNOWN = "Stop outcome is unknown"
MODAL_SCOPE = "Scope: owned isolated activity cohort"
MISSING_QUERY = "orchestra-qa-no-matching-process-73927"


def set_filter(position, value):
    g.click_xy(*position)
    g.key("ctrl+a", "BackSpace")
    if value:
        g.type_text(value)
    time.sleep(0.5)


def observe_row(executable, stage):
    """Identify the live row and its actual membership control by position."""
    _, _, _ = g.observe([executable + " PID"], stage + "-wait", timeout=12)
    png, words, _ = g.capture(stage)
    row = g.locate(words, executable, area=(320, 375, 590, 1050))
    if row is None:
        raise g.Unclear(f"The {executable} row was not readable in {png}")
    members = g.locate(words, "Read members", area=(660, row[1] - 18, 1100, row[1] + 18))
    if members is None:
        raise g.Unclear(f"The {executable} row has no readable member action in {png}")
    g.click_xy(*members)
    _, png, screen = g.observe(["omni.processes"], stage + "-members", timeout=12)
    return png, screen


def verify_native_scope(selected, kept, stage):
    _, png, screen = g.observe([MODAL_SCOPE, "ENTERING STOP"], stage, timeout=12)
    entering = re.search(r"entering\W+stop\W*(.*?)kept\W+out\W*(.*)", screen, re.IGNORECASE | re.DOTALL)
    selected_known = entering and re.search(r"\b" + re.escape(selected) + r"\b", entering.group(1), re.IGNORECASE)
    kept_known = entering and re.search(r"\b" + re.escape(kept) + r"\b", entering.group(2), re.IGNORECASE)
    unexpected = entering and (
        re.search(r"\b" + re.escape(kept) + r"\b", entering.group(1), re.IGNORECASE)
        or re.search(r"\b" + re.escape(selected) + r"\b", entering.group(2), re.IGNORECASE)
    )
    expected_members = entering and all(
        len(re.findall(r"\brecord\W*:", group, re.IGNORECASE)) == 1
        and len(re.findall(r"\bmembers\W*:", group, re.IGNORECASE)) == 1
        for group in entering.groups()
    )
    if not selected_known or not kept_known or unexpected or not expected_members:
        g.visible("Cancel", stage + "-cancel-unclear", click=True)
        g.record(CASE, "Read exact native approval scope", "fail", screen[-2500:], png)
        raise g.Blocked("The native dialog's separate members and kept cohort could not be matched; canceled.")
    g.record(CASE, "Read exact native approval scope", "pass", screen[-2500:], png)


def exercise_qualified_targets(position):
    # These names match the documented administrator profile. They may only have been
    # started by the normal Desktop UI before this journey; the test cannot seed them.
    for process in ("sleep", "tail"):
        set_filter(position, process)
        png, screen = observe_row(process, "stop-before-" + process)
        if "isolated" not in g.normalize(screen) or "alive" not in g.normalize(screen):
            raise g.Blocked(f"The {process} row did not establish a live isolated workload ({png}).")
        g.record(CASE, "Read initial members for " + process, "pass", screen[-1800:], png)

    set_filter(position, "sleep")
    g.visible(STOP_BUTTON, "stop-preview-before-cancel", area=g.panel, click=True)
    verify_native_scope("sleep", "tail", "stop-native-cancel")
    g.visible("Cancel", "stop-cancel-click", click=True)
    g.observe([STOP_DENIED], "stop-after-cancel", timeout=12)
    for process in ("sleep", "tail"):
        set_filter(position, process)
        png, screen = observe_row(process, "stop-cancel-" + process)
        if "alive" not in g.normalize(screen):
            raise g.Blocked(f"The {process} fixture was not active after cancel ({png}).")
        g.record(CASE, "Cancel retains " + process, "pass", screen[-1800:], png)

    set_filter(position, "sleep")
    g.visible(STOP_BUTTON, "stop-preview-before-confirm", area=g.panel, click=True)
    verify_native_scope("sleep", "tail", "stop-native-confirm")
    g.visible("Stop selected members", "stop-click-confirm", click=True)
    status, png, screen = g.observe([STOP_RECEIPT, STOP_UNKNOWN, STOP_DENIED], "stop-receipt", timeout=15)
    if status != STOP_RECEIPT:
        g.record(CASE, "Submit confirmed Stop", "fail", screen[-2200:], png)
        return
    g.record(CASE, "Submit confirmed Stop", "pass", screen[-2200:], png)

    g.visible("Include recent history", "stop-include-history", area=g.panel, click=True)
    deadline = time.monotonic() + 15
    while True:
        png, words, screen = g.capture("stop-selected-post")
        process = g.locate(words, "sleep", area=(310, 370, 590, 1050))
        column = g.locate(words, "State", area=(430, 350, 720, 850))
        if process and column:
            state_area = (column[0] - 45, process[1] - 10, column[0] + 60, process[1] + 10)
            if any(g.locate(words, state, area=state_area) for state in ("gone", "exited")):
                break
        # A submitted receipt alone never certifies the selected tree's exit.
        if time.monotonic() >= deadline:
            g.record(CASE, "Observe selected fixture exit", "inconclusive", screen[-2200:], png)
            return
        time.sleep(1.0)
    g.record(CASE, "Observe selected fixture exit", "pass", screen[-2200:], png)

    set_filter(position, "tail")
    png, screen = observe_row("tail", "stop-control-final")
    if "alive" not in g.normalize(screen):
        g.record(CASE, "Observe kept fixture stays alive", "fail", screen[-2200:], png)
        return
    g.record(CASE, "Observe kept fixture stays alive", "pass", screen[-2200:], png)


def run():
    g.monitor("Trees")
    try:
        png = g.visible(STOP_BUTTON, "stop-supported", area=g.panel, timeout=20)
    except g.Unclear:
        # Re-enter after an early handshake; a missing native capability is still blocked.
        g.monitor("Trees")
        png, words, screen = g.capture("stop-provisioning-status")
        if not g.locate(words, STOP_BUTTON, area=g.panel):
            g.record(CASE, "Expose Stop on provisioned Desktop", "blocked", screen[-2400:], png)
            return
    g.record(CASE, "Expose Stop on provisioned Desktop", "pass",
             "The packaged Desktop exposes Stop matching isolated trees.", png)
    _, words, _ = g.capture("stop-filter")
    position = g.locate(words, "Filter Trees", area=g.panel)
    if position is None:
        raise g.Unclear("The visible Trees filter could not be identified.")

    set_filter(position, MISSING_QUERY)
    g.visible(STOP_BUTTON, "stop-unmatched-query-click", area=g.panel, click=True)
    status, png, screen = g.observe([STOP_DENIED, MODAL_SCOPE, "Stop selected members"], "stop-unmatched-query", timeout=12)
    if status != STOP_DENIED:
        g.visible("Cancel", "stop-unexpected-dialog-cancel", click=True)
        g.record(CASE, "Refuse unmatched query", "fail", screen[-2200:], png)
        return
    g.record(CASE, "Refuse unmatched query", "pass", screen[-2200:], png)
    set_filter(position, "")
    g.visible("Technical columns", "stop-show-native-tree-ids", area=g.panel, click=True)
    png, _, screen = g.capture("stop-cohort-qualification")
    normalized = g.normalize(screen)
    if not all(g.normalize(item) in normalized for item in ("isolated", "sleep PID", "tail PID")):
        g.record(CASE, "Cancel and confirm on an isolated target with a live control", "blocked",
                 "No known pair of live disposable isolated workloads was created by the normal Desktop UI. "
                 "Chat shell and PTY use the regular profile. No target was stopped.", png)
        return
    exercise_qualified_targets(position)
