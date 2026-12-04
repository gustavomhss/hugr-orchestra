"""Click the packaged Desktop through protected Linux quarantine. Run only on hosted CI."""

import os
import re
import time

import gui as g


PLAN = "IN/OUT"
QUARANTINE = "Quarantine"
TABLE = (285, 262, 1595, 1015)
FILTER_ANCHORS = (285, 125, 1595, 440)
PANEL = (285, 205, 1595, 1040)
DIALOG = (185, 115, 1570, 1060)
FILTER_FIELDS = {}
FILTER_QUERIES = {}
ACTIONS = {
    "arm": ("Arm quarantine", "Arm quarantine for these targets"),
    "apply": ("Apply quarantine", "Apply quarantine to this object"),
    "restore": ("Restore quarantine", "Restore this object to its original location"),
    "empty": ("Empty quarantine", "Permanently empty quarantine for every listed activity"),
}


def _center(word):
    return (int(word["left"]) + int(word["width"]) // 2,
            int(word["top"]) + int(word["height"]) // 2)


def _bounds(words, area):
    return [word for word in words
            if area[0] <= _center(word)[0] <= area[2] and area[1] <= _center(word)[1] <= area[3]]


def _lines(words):
    rows = {}
    for word in words:
        group = tuple(word[key] for key in ("block_num", "par_num", "line_num"))
        rows.setdefault(group, []).append(word)
    return sorted(
        ((min(_center(word)[1] for word in row),
          " ".join(word["text"] for word in sorted(row, key=lambda item: int(item["left"]))))
         for row in rows.values()),
        key=lambda row: row[0],
    )


def _poll(name, condition, timeout=16, with_png=False):
    deadline = time.monotonic() + timeout
    while True:
        png, words, screen = g.capture(name)
        outcome = condition(png, words, screen) if with_png else condition(words, screen)
        if outcome:
            return png, outcome
        if time.monotonic() >= deadline:
            print(f"CUSTODY LAST SCREEN {png}: {screen[-2600:]!r}", flush=True)
            raise g.Unclear(f"{name}: expected visible evidence absent ({png})")
        time.sleep(0.45)


def _marker(marker, name, timeout=16, area=None):
    def find(words, screen):
        text = screen if area is None else "\n".join(line for _, line in _lines(_bounds(words, area)))
        return g.normalize(marker) in g.normalize(text)

    return _poll(name, find, timeout)[0]


def _filter(tab, query, name):
    def field(png, words, _):
        anchor = g.locate(words, "Docker", FILTER_ANCHORS)
        if not anchor:
            return None
        cached = FILTER_FIELDS.get(tab)
        if cached and all(abs(old - current) <= 9 for old, current in zip(cached[0], anchor)):
            return cached[1], False
        area = (max(680, anchor[0] + 335), anchor[1] - 20, 1595, anchor[1] + 20)
        # Restrict OCR to the visible search-field row with either Wayland window placement.
        candidates = g.crop_words(png, area, scale=2, psm=7)
        pos = (g.locate(candidates, f"Filter {tab}", area) or g.locate(words, f"Filter {tab}", area)
               or g.locate(candidates, "Filter", area) or g.locate(words, "Filter", area))
        if not pos:
            # The screenshot shows the filter directly above the right-aligned action.
            action = "Verify objects" if tab == PLAN else "Empty quarantine"
            right = g.locate(words, action, (1020, anchor[1]+20, 1595, 1010))
            if right and right[0] >= 1200:
                pos = (right[0] - 150, anchor[1])
        if not pos and 480 <= anchor[0] <= 590 and 270 <= anchor[1] <= 330:
            # In the maximized Desktop, the search field is visible at this offset from Docker.
            pos = (anchor[0] + 710, anchor[1])
        if pos:
            FILTER_FIELDS[tab] = anchor, pos
            return pos, False
        clear = g.locate(candidates, "Clear filter", area) or g.locate(words, "Clear filter", area)
        return (clear, True) if clear else None

    _, (pos, clearing) = _poll(name + "-control", field, with_png=True)
    if clearing:
        g.click_xy(*pos)
        if not query:
            FILTER_QUERIES[tab] = ""
            return
        _, (pos, _) = _poll(name + "-cleared", field, with_png=True)
    g.click_xy(*pos)
    g.key("ctrl+a")
    if query:
        g.type_text(query)
    else:
        g.key("BackSpace")
    g.key("Tab")
    FILTER_QUERIES[tab] = query
    if query:
        _, point_words, _ = g.capture(name + "-typed")
        if not g.locate(point_words, query, (850, 130, 1595, 460)):
            # The later table row and native dialog still require the fixture identity.
            print(f"Filter text {query!r} was not recognized by full-window OCR", flush=True)


def _short(path):
    return "/".join(path.rstrip("/").split("/")[-2:])


def _path_in_filtered_row(path, text):
    normalized = g.normalize(text)
    short = g.normalize(_short(path))
    parent = g.normalize(path.rsplit("/", 1)[0].rsplit("/", 1)[-1])
    return short in normalized or (
        parent in normalized and _short(path) in FILTER_QUERIES.values()
    )

def _row_action(words, action, band):
    action_band = (1070, band[1], band[2], band[3])
    found = g.locate(words, action, action_band)
    if found:
        return found
    labels = {"Arm quarantine": "arm", "Apply": "appl", "Restore": "restor"}
    prefix = labels.get(action)
    if prefix:
        for word in _bounds(words, action_band):
            if g.normalize(word["text"]).startswith(prefix):
                return _center(word)
    return None


def _row(path, state, name, action=None, timeout=17, area=TABLE):
    def find(words, _):
        for y, _ in _lines(_bounds(words, area)):
            band = (area[0], y - 10, area[2], y + 17)
            pos = g.locate(words, state, band)
            if not pos:
                continue
            row_text = " ".join(word["text"] for word in _bounds(words, band))
            if not _path_in_filtered_row(path, row_text):
                continue
            if action:
                # The native confirmation still requires the complete fixture identity.
                return _row_action(words, action, band)
            return True
        return None

    return _poll(name, find, timeout)


def _read_plan(path, name):
    g.visible("Verify objects", name + "-verify", area=PANEL, click=True, timeout=14)
    # The live Omni claim scan needs a quiet PID inventory. OCR spawns host processes.
    time.sleep(20)

    def verification_state(_, screen):
        text = g.normalize(screen)
        if "liveobjectverificationfailed" in text:
            return "verification refused"
        if "verifiedobjectsfromthelocaldesktopserver" not in text:
            return None
        if "thisreadingispartial" in text and "norowswerereturnedinthispartial" in text:
            return "partial reading with zero rows"
        return "verified"

    png, verdict = _poll(name + "-verification", verification_state, timeout=35)
    if verdict != "verified":
        g.record("MONITOR-05", "Verify ignored directories on protected storage", "fail", verdict, png)
        raise g.Blocked(f"Verify objects returned {verdict} ({png})")
    _filter(PLAN, _short(path), name + "-filter")

    def state(words, screen):
        if "liveobjectverificationfailed" in g.normalize(screen):
            return "verification refused"
        if "thisreadingispartial" in g.normalize(screen):
            return "partial reading"
        for y, _ in _lines(_bounds(words, TABLE)):
            band = (285, y - 10, 1595, y + 17)
            text = " ".join(word["text"] for word in _bounds(words, band))
            if _path_in_filtered_row(path, text) and g.locate(words, "Ready", band):
                return "ready"
        return None

    png, verdict = _poll(name + "-verified-plan", state, timeout=24)
    if verdict != "ready":
        g.record("MONITOR-05", "Verify ignored directories on protected storage", "blocked", verdict, png)
        raise g.Blocked(f"Verify objects returned {verdict} for {path} ({png})")
    return png


def _dialog(action, expected, destination, approve, name):
    button, message = ACTIONS[action]
    lead = " ".join(message.split()[:3])

    def bind(png, words, _):
        cancel = g.locate(words, "Cancel", DIALOG)
        if not cancel:
            return None
        above_buttons = (DIALOG[0], DIALOG[1], DIALOG[2], cancel[1] - 30)
        title = g.locate(words, lead, above_buttons) or g.locate(words, button, above_buttons)
        if not title:
            return None
        width = 490 if action != "empty" else 620
        detail = (max(DIALOG[0], cancel[0] - 95), title[1] + 11,
                  min(DIALOG[2], cancel[0] + width), cancel[1] - 24)
        detail_words = g.crop_words(png, detail, scale=3, psm=6)
        body = "\n".join(line for _, line in _lines(detail_words))
        return body, cancel

    time.sleep(6)
    png, (body, cancel) = _poll(name + "-native-confirmation", bind, timeout=16, with_png=True)
    def matches(dialog_text):
        visible_text = g.normalize(dialog_text)
        if not all(g.normalize(path) in visible_text for path in expected):
            return False
        if len(re.findall(r"\bgeneration\s*:", dialog_text, flags=re.IGNORECASE)) != len(expected):
            return False
        if action in ("apply", "restore"):
            return g.normalize(destination + "/q-") in visible_text
        if action == "empty":
            return len(re.findall(r"\boriginal path\s*:", dialog_text, flags=re.IGNORECASE)) == len(expected)
        return True

    if not matches(body):
        g.click_xy(*cancel)
        g.record("MONITOR-06" if action == "empty" else "MONITOR-05",
                 name, "blocked", f"Native dialog identity did not match the disposable fixture: {body}", png)
        raise g.Blocked(f"Cancelled unverified {action} dialog ({png})")
    if not approve:
        g.click_xy(*cancel)
        return png

    def confirm_button(png, words, screen):
        bound = bind(png, words, screen)
        if bound is None or not matches(bound[0]):
            return None
        same_row = (DIALOG[0], bound[1][1] - 13, DIALOG[2], bound[1][1] + 13)
        confirm = g.locate(words, button, same_row)
        return confirm if confirm is not None and confirm != bound[1] else None

    _, point = _poll(name + "-same-dialog-confirm-button", confirm_button, timeout=6, with_png=True)
    g.click_xy(*point)
    # Let the complete two-object claimant scan finish before OCR spawns new host processes.
    time.sleep(15 if action == "empty" else 6)
    return png


def _arm(path, destination, name, check_cancel):
    ready = _read_plan(path, name)
    g.record("MONITOR-05", f"Verify {_short(path)}", "pass", "Ready row was visible after Verify objects", ready)
    if check_cancel:
        _, point = _row(path, "Ready", name + "-arm-cancel-trigger", action="Arm quarantine")
        g.click_xy(*point)
        cancel = _dialog("arm", (path,), destination, False, name + "-arm-cancel")
        _read_plan(path, name + "-after-arm-cancel")
        png, _ = _row(path, "Ready", name + "-cancel-remains-ready", action="Arm quarantine")
        g.record("MONITOR-05", "Cancel native Arm", "pass",
                 f"Same fixture qualified Ready after cancelling dialog {cancel}", png)
    _, point = _row(path, "Ready", name + "-arm-confirm-trigger", action="Arm quarantine")
    g.click_xy(*point)
    _dialog("arm", (path,), destination, True, name + "-arm-confirm")
    png, _ = _row(path, "Armed", name + "-observed-armed", action="Apply")
    g.record("MONITOR-05", f"Arm {_short(path)}", "pass", "Armed row and Apply control appeared", png)


def _apply(path, destination, name, check_cancel):
    if check_cancel:
        _, point = _row(path, "Armed", name + "-apply-cancel-trigger", action="Apply")
        g.click_xy(*point)
        cancel = _dialog("apply", (path,), destination, False, name + "-apply-cancel")
        png, _ = _row(path, "Armed", name + "-cancel-remains-armed", action="Apply")
        g.record("MONITOR-05", "Cancel native Apply", "pass",
                 f"Same fixture stayed Armed after cancelling dialog {cancel}", png)
    _, point = _row(path, "Armed", name + "-apply-confirm-trigger", action="Apply")
    g.click_xy(*point)
    _dialog("apply", (path,), destination, True, name + "-apply-confirm")
    png, _ = _row(path, "Out", name + "-observed-out", timeout=24)
    g.record("MONITOR-05", f"Apply {_short(path)}", "pass",
             "The plan reported Out for the identified target after its persisted read", png)


def _restore(path, destination):
    g.select_tab(QUARANTINE)
    _filter(QUARANTINE, _short(path), "roundtrip-restore-filter")
    png, words, _ = g.capture("roundtrip-restore-table-position")
    header = g.locate(words, "Custody path", TABLE)
    if header is not None:
        # Scroll the visibly clipped restore table within its own horizontal viewport.
        g.command("xdotool", "mousemove", str(header[0]), str(header[1] + 18),
                  "keydown", "Shift", "click", "--repeat", "11", "5", "keyup", "Shift")
    try:
        _, point = _row(path, "In custody", "roundtrip-restore-scrolled", action="Restore", timeout=5)
    except g.Unclear:
        # The normal Desktop zoom shortcut makes the clipped State and Action columns visible.
        g.key("ctrl+minus")
        _, point = _row(path, "In custody", "roundtrip-restore-cancel-trigger", action="Restore")
    g.click_xy(*point)
    cancel = _dialog("restore", (path,), destination, False, "roundtrip-restore-cancel")
    png, point = _row(path, "In custody", "roundtrip-cancel-remains-in-custody", action="Restore")
    g.record("MONITOR-05", "Cancel native Restore", "pass",
             f"Same fixture remained In custody after cancelling dialog {cancel}", png)

    g.click_xy(*point)
    _dialog("restore", (path,), destination, True, "roundtrip-restore-confirm")
    png = _marker("Restore verified", "roundtrip-restore-receipt", timeout=24)
    png, _ = _row(path, "Restored", "roundtrip-observed-restored", timeout=10)
    g.record("MONITOR-05", "Restore the identified object", "pass",
             "Restore verified appeared and the fixture row showed Restored", png)
    g.key("ctrl+0")


def _empty(paths, destination):
    g.select_tab(QUARANTINE)
    _filter(QUARANTINE, "", "empty-show-both-fixtures")
    def session_has_two_entries(words, screen):
        return re.search(r"\bregistered\s+entries\s*:\s*2(?![0-9])", screen, flags=re.IGNORECASE)

    _poll("empty-number-of-registered-fixtures", session_has_two_entries, timeout=18)

    def registered_ledger(name):
        _, words, _ = g.capture(name + "-registered-table")
        heading = g.locate(words, "Registered entries", PANEL)
        if heading is None:
            marker = g.locate(words, "Empty quarantine", PANEL)
            if marker is None:
                raise g.Unclear("The lower quarantine registration table was not visible.")
            return (TABLE[0], marker[1] + 22, TABLE[2], TABLE[3])
        return (TABLE[0], heading[1] + 12, TABLE[2], TABLE[3])

    def show_both(name):
        for index, path in enumerate(paths):
            _filter(QUARANTINE, _short(path), f"{name}-find-{index + 1}")
            png, _ = _row(path, "Ready", f"{name}-present-{index + 1}", area=registered_ledger(name))
        _filter(QUARANTINE, "", name + "-clear-filter")
        _poll(name + "-unfiltered-count", session_has_two_entries)
        return png

    show_both("empty-start")

    def show_filtered(name):
        _filter(QUARANTINE, _short(paths[0]), name + "-filter-one")
        _row(paths[0], "Ready", name + "-visible-fixture", area=registered_ledger(name))
        png, _, screen = g.capture(name + "-second-fixture-hidden")
        if g.normalize(_short(paths[1])) in g.normalize(screen):
            raise g.Unclear(f"Expected second fixture to be hidden by filter ({png})")
        return png

    def click_empty(name):
        return g.visible("Empty quarantine", name + "-trigger", area=PANEL, click=True, timeout=12)

    show_filtered("empty-cancel")
    click_empty("empty-cancel")
    cancel = _dialog("empty", paths, destination, False, "empty-cancel")
    png = show_both("empty-cancel-preserved")
    g.record("MONITOR-06", "Cancel a native Empty over the filtered batch", "pass",
             f"Dialog {cancel} listed both fixtures and both remained in custody after cancellation", png)

    show_filtered("empty-confirm")
    click_empty("empty-confirm")
    _dialog("empty", paths, destination, True, "empty-confirm")
    def read_empty_result(png, words, screen):
        text = g.normalize(screen)
        if "emptyingverifiedfor2entries" in text:
            return "verified"
        if "noregisteredquarantineentries" in text:
            heading = g.locate(words, "registered quarantine entries", (440, 360, 900, 795))
            if heading:
                band = (302, heading[1] + 21, 785, heading[1] + 58)
                receipt = g.crop_words(png, band, scale=3, psm=6)
                if "emptyingverifiedfor2entries" in g.normalize(" ".join(word["text"] for word in receipt)):
                    return "verified"
        if "thequarantineisnotconfirmedempty" in text or "emptyingisunconfirmed" in text:
            return "unconfirmed"
        if "emptyingwasrefusedfor2entries" in text:
            return "refused"
        return None

    png, verdict = _poll("empty-verified-receipt", read_empty_result, timeout=26, with_png=True)
    if verdict != "verified":
        g.record("MONITOR-06", "Confirm Empty for the exact two-object batch", "fail", verdict, png)
        raise g.Blocked(f"Empty returned {verdict} after native confirmation ({png})")
    g.record("MONITOR-06", "Confirm Empty for the exact two-object batch", "pass",
             "Visible receipt verified both entries were emptied", png)
    _filter(QUARANTINE, "", "empty-confirm-clear-filter")
    png = _marker("No registered quarantine entries", "empty-confirm-absent-entries", timeout=14)
    g.record("MONITOR-06", "Verify the resulting ledger was empty", "pass",
             "No registered quarantine entries on the unfiltered ledger", png)


def run():
    token = os.environ["QA_TOKEN"]
    if not re.fullmatch(r"[A-Za-z0-9]{1,18}", token):
        raise g.Blocked("Expected a provisioned disposable runner token")
    root = f"/var/lib/orch-qa-{token}"
    original = f"{root}/worktrees/roundtrip/.turbo"
    first = f"{root}/worktrees/batch/.turbo"
    second = f"{root}/worktrees/batch/node_modules"
    destination = f"{root}/quarantine"

    g.monitor(PLAN)
    if os.environ.get("QA_CUSTODY_PHASE") != "batch":
        _arm(original, destination, "roundtrip", check_cancel=True)
        _apply(original, destination, "roundtrip", check_cancel=True)
        _restore(original, destination)
    for index, path in enumerate((first, second)):
        g.select_tab(PLAN)
        _arm(path, destination, f"batch-{index + 1}", check_cancel=False)
        _apply(path, destination, f"batch-{index + 1}", check_cancel=False)
    _empty((first, second), destination)
