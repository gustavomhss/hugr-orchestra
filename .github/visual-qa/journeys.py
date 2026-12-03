import csv
import io
import json
import os
from pathlib import Path
import re
import subprocess
import time

out = Path(os.environ["QA_EVIDENCE"])
out.mkdir(parents=True, exist_ok=True)
results = []
sequence = 0
WIDTH, HEIGHT = 1600, 1100


class Blocked(Exception):
    pass


class Unclear(Exception):
    pass


def command(*args):
    return subprocess.check_output(args, text=True, stderr=subprocess.DEVNULL)


def key(*keys):
    command("xdotool", "key", "--clearmodifiers", *keys)


def type_text(value):
    command("xdotool", "type", "--clearmodifiers", "--delay", "1", "--", value)


def click_xy(x, y):
    print(f"POINTER {x},{y}", flush=True)
    command("xdotool", "mousemove", str(x), str(y), "click", "1")
    time.sleep(0.35)


def capture(name):
    global sequence
    sequence += 1
    stem = out / f"{sequence:03d}-{name}"
    command("import", "-window", "root", "-depth", "8", str(stem) + ".png")
    raw = command("tesseract", str(stem) + ".png", "stdout", "--psm", "11", "tsv")
    words = [row for row in csv.DictReader(io.StringIO(raw), delimiter="\t", quoting=csv.QUOTE_NONE) if row["text"].strip()]
    lines = {}
    for word in words:
        group = tuple(word[field] for field in ("block_num", "par_num", "line_num"))
        lines.setdefault(group, []).append(word)
    rendered = "\n".join(" ".join(word["text"] for word in row) for row in lines.values())
    stem.with_suffix(".txt").write_text(rendered + "\n")
    return stem.name + ".png", words, rendered


def normalize(value):
    return re.sub(r"[^a-z0-9]", "", value.lower())


def locate(words, label, area=(0, 0, WIDTH, HEIGHT)):
    expected = normalize(label)
    for start, word in enumerate(words):
        left, top, width, height = (int(word[k]) for k in ("left", "top", "width", "height"))
        if not (area[0] <= left + width / 2 <= area[2] and area[1] <= top + height / 2 <= area[3]):
            continue
        seen = ""
        for candidate in words[start:start + 10]:
            if abs(int(candidate["top"]) - top) > 7:
                break
            seen += normalize(candidate["text"])
            if not expected.startswith(seen):
                break
            if seen == expected:
                right = int(candidate["left"]) + int(candidate["width"])
                return (left + right) // 2, top + height // 2
    return None


def visible(label, name, *, area=(0, 0, WIDTH, HEIGHT), timeout=12, click=False):
    until = time.monotonic() + timeout
    while True:
        png, words, _ = capture(name)
        where = locate(words, label, area)
        if where:
            if click:
                print(f"CLICK {label!r} {where} {png}", flush=True)
                click_xy(*where)
            return png
        if time.monotonic() >= until:
            raise Unclear(f"Could not locate {label!r} on screen ({png})")
        time.sleep(0.55)


def observe(candidates, name, timeout=15, exact_token=False):
    until = time.monotonic() + timeout
    while True:
        png, _, screen = capture(name)
        for candidate in candidates:
            matched = re.search(r"(?<![A-Za-z0-9])" + re.escape(candidate) + r"(?![A-Za-z0-9])", screen) if exact_token else normalize(candidate) in normalize(screen)
            if matched:
                return candidate, png, screen
        if time.monotonic() >= until:
            print(f"LAST SCREEN {png}: {screen[-2600:]!r}", flush=True)
            raise Unclear(f"No expected visual result after {timeout}s ({png})")
        time.sleep(0.65)


def record(case, step, status, detail, png=None):
    row = dict(case=case, step=step, status=status, detail=detail, screenshot=png)
    results.append(row)
    (out / "results.json").write_text(json.dumps(results, indent=2) + "\n")
    print(json.dumps(row), flush=True)


def run_case(case, step, action):
    try:
        action()
    except Blocked as failure:
        record(case, step, "blocked", str(failure))
    except Unclear as failure:
        record(case, step, "inconclusive", str(failure))


sidebar = (0, 55, 360, HEIGHT)
tabs = (270, 167, 890, 214)
tab_positions = {"Trees": 345, "Worktrees": 418, "Cache": 485, "Docker": 546,
                 "Temporary": 620, "Logs": 691, "IN/OUT": 750, "Quarantine": 827}


def select_tab(label):
    # The tab bar geometry was confirmed in the prior hosted capture at 1600x1100.
    capture("before-tab-" + normalize(label))
    click_xy(tab_positions[label], 194)
panel = (170, 100, WIDTH, HEIGHT)


def monitor(tab=None):
    _, words, _ = capture("navigation")
    action = locate(words, "Monitor", sidebar)
    if not action:
        group = locate(words, "Extensions", sidebar)
        if not group:
            raise Unclear("Monitor and Extensions were not visible in the sidebar")
        click_xy(*group)
        visible("Monitor", "extensions-open", area=sidebar, click=True)
    else:
        click_xy(*action)
    if tab:
        select_tab(tab)


def readings():
    monitor("Trees")
    marker, png, _ = observe(["Active trees", "The process snapshot could not be read", "No pipe spawns"], "trees-opening")
    status = "fail" if "could not be read" in marker else "pass"
    record("MONITOR-01", "Open Monitor and render Trees", status, marker, png)
    for tab, markers in [
        ("Worktrees", ["Registered worktrees", "Attest landed commits"]),
        ("Cache", ["Declared roots", "External caches", "Read disk usage"]),
        ("Docker", ["Read containers"]),
        ("Temporary", ["Declared roots", "Read disk usage"]),
        ("Logs", ["Declared roots", "Read disk usage"]),
        ("IN/OUT", ["Move files", "Verify objects", "No objects"]),
        ("Quarantine", ["registered quarantine entries", "No registered quarantine entries", "Quarantine storage", "Custody entries", "The quarantine storage projection", "Quarantine state", "The owned local server"]),
    ]:
        def inspect():
            select_tab(tab)
            marker, png, _ = observe(markers, "panel-" + normalize(tab), timeout=7)
            record("MONITOR-01", "Open " + tab, "pass", marker, png)
        run_case("MONITOR-01", "Open " + tab, inspect)


def docker():
    monitor("Docker")
    png, _, initial = capture("docker-before-manual")
    record("MONITOR-02", "Open Docker before any manual read", "observed", initial[:1200], png)
    click_xy(1345, 249)
    time.sleep(1)
    png, _, state = capture("docker-cache-refresh")
    if "hasnotbeenread" in normalize(initial) and "hasnotbeenread" in normalize(state):
        record("MONITOR-02", "Refresh cache stays unread", "pass", "Inventory still says it has not been read", png)
    else:
        record("MONITOR-02", "Refresh cache visible outcome", "observed", state[:1200], png)
    for attempt in range(1):
        click_xy(1461, 249)
        marker, png, screen = observe([
            "No containers in the last complete reading",
            "Latest attempt: Complete",
            "Latest attempt: Failed",
            "Latest attempt: Unavailable",
            "Latest attempt: Partial",
            "Container sizes are unavailable",
            "The Docker inventory request failed",
        ], f"docker-read-{attempt+1}-result", timeout=30)
        record("MONITOR-02", f"Manual Docker reading {attempt+1}",
               "pass" if "complete" in marker.lower() else "fail", screen[-1800:], png)
        time.sleep(3)
        png, _, screen = capture("docker-container-and-size")
        record("MONITOR-02", "Container and size after read", "observed", screen[-2200:], png)
    record("MONITOR-03", "Daemon failure and recovery", "blocked", "This run did not switch the Docker daemon off and on from a graphical surface")


def disk():
    for tab in ("Worktrees", "Cache", "Temporary", "Logs"):
        def inspect():
            monitor(tab)
            png, _, screen = capture("disk-" + tab.lower() + "-before")
            if tab == "Worktrees" and any(normalize(item) in normalize(screen) for item in [
                "Registered worktrees: 0", "No recorded Git worktrees", "No registered worktrees"
            ]):
                record("MONITOR-04", tab, "blocked", "No registered worktree on this profile", png)
                return
            label = "Read disk usage"
            if tab == "Cache" and normalize("Read cache usage") in normalize(screen):
                label = "Read cache usage"
            visible(label, "disk-" + tab.lower() + "-click", area=panel, timeout=4, click=True)
            marker, png, screen = observe([
                "Observed bytes", "walk complete", "walk partial", "The disk reading failed",
                "The selected server returned no directory",
            ], "disk-" + tab.lower() + "-result", timeout=16)
            status = "fail" if "failed" in marker or "returned no" in marker else "pass"
            record("MONITOR-04", tab + " manual disk reading", status, screen[-1500:], png)
        run_case("MONITOR-04", tab, inspect)


def custody():
    for case, tab in [("MONITOR-05", "IN/OUT"), ("MONITOR-06", "Quarantine"), ("MONITOR-07", "IN/OUT"), ("MONITOR-07", "Worktrees")]:
        def inspect():
            monitor(tab)
            if case == "MONITOR-07" and tab == "Worktrees":
                _, words, _ = capture("attestation-worktrees")
                if locate(words, "Read checkout pairs", panel):
                    visible("Read checkout pairs", "attestation-read", area=panel, click=True)
            png, _, screen = capture(case.lower() + "-" + normalize(tab) + "-qualification")
            record(case, tab + " qualification", "blocked", screen[-1800:] or "No visible task fixture", png)
        run_case(case, tab + " qualification", inspect)


project_opened = False


def chat():
    global project_opened
    if not project_opened:
        visible("Home", "go-home-for-project", area=sidebar, click=True)
        png, words, screen = capture("onboarding-home")
        choose = locate(words, "Choose folder and trust it")
        if not choose and normalize("Pick the folder Maestro works in") in normalize(screen):
            choose = (730, 214)
        if not choose:
            raise Blocked(f"Folder trust button could not be identified from Home ({png})")
        click_xy(*choose)
        observe(["Open project", "Other Locations"], "onboarding-folder-picker", timeout=10)
        visible("Home", "chooser-home", area=(240, 150, 400, 270), click=True)
        visible("aaa-orchestra-qa-project", "chooser-project", area=(380, 140, 1360, 920), click=True)
        visible("Open", "chooser-open", area=(1090, 875, 1380, 1030), click=True)
        _, png, screen = observe(["What the agents", "actually shipped"], "onboarding-project-result", timeout=12)
        print(f"FOLDER RESULT {png}: {screen[-2100:]!r}", flush=True)
        project_opened = True
    visible("Chat", "nav-chat", area=sidebar, click=True)
    _, png, screen = observe(["Ask anything", "Select model"], "chat-session", timeout=10)
    print(f"CHAT {png}: {screen[-2100:]!r}", flush=True)
    time.sleep(1)
    capture("new-session")


def enter_shell():
    key("ctrl+shift+x")
    _, png, _ = observe(["Enter shell command", "esc to exit", "shell mode"], "chat-shell-mode", timeout=8)
    _, words, _ = capture("chat-shell-input")
    if editor := locate(words, "Enter shell command"):
        click_xy(*editor)
    return png


def pipe():
    chat()
    _, words, _ = capture("normal-chat")
    if editor := locate(words, "Ask anything"):
        click_xy(*editor)
    type_text("QA ordinary chat requires a model")
    key("Return")
    _, png, _ = observe(["Select a model", "Choose a model before sending"], "ordinary-chat-model-gate", timeout=5)
    record("OMNI-01", "Ordinary chat still requires a model", "pass", "Normal prompt kept its model requirement", png)
    key("ctrl+a", "BackSpace")
    png = enter_shell()
    record("OMNI-01", "Open shell within Chat", "pass", "Shell composer visible", png)
    type_text("echo $((17000+307))")
    key("Return")
    until = time.monotonic() + 30
    opened_result = False
    opened_output = False
    while time.monotonic() < until:
        png, words, screen = capture("shell-result")
        if re.search(r"(?<![0-9])17307(?![0-9])", screen):
            record("OMNI-01", "Run local command in a new session without a model", "pass", "Visible output 17307", png)
            time.sleep(1.2)
            png, words, screen = capture("single-shell-turn")
            user_rows = [word for word in words if normalize(word["text"]) == "you"
                         and 305 <= int(word["left"]) <= 550 and 145 <= int(word["top"]) <= 860]
            record("OMNI-01", "Show one transcript entry for the command",
                   "pass" if len(user_rows) == 1 else "fail",
                   f"{len(user_rows)} visible You entries in the session", png)
            return
        if normalize("Choose a model before sending") in normalize(screen):
            record("OMNI-01", "Run local command in a new session without a model", "fail", "Shell blocked by Select a model", png)
            return
        if not opened_output and (button := locate(words, "Output", (320, 120, WIDTH, 940))):
            click_xy(*button)
            opened_output = True
        elif not opened_result and (button := locate(words, "Shell", (310, 120, WIDTH, 940))):
            click_xy(*button)
            opened_result = True
        time.sleep(0.65)
    record("OMNI-01", "Run local command in a new session without a model", "fail", screen[-2200:], png)


def member_read():
    if not any(row["status"] == "pass" and row["step"].startswith("Run local command") for row in results):
        raise Blocked("The first shell command must create an ordinary session before targeting a live task")
    visible("Chat", "live-shell-chat", area=sidebar, click=True)
    enter_shell()
    type_text("/bin/sleep 65")
    key("Return")
    time.sleep(1)
    monitor("Trees")
    click_xy(505, 250)
    marker, png, screen = observe(["Active trees: 1", "Active trees: 2", "Read members"], "live-shell-tree", timeout=15)
    record("OMNI-01", "Find active shell tree", "observed", screen[-2000:], png)
    visible("Read members", "read-live-members", area=(319, 385, WIDTH, HEIGHT), timeout=8, click=True)
    time.sleep(2.0)
    png, _, screen = capture("actual-member-reading")
    confirmed = "omniprocesses" in normalize(screen) and re.search(r"\bsleep\b", screen)
    record("OMNI-01", "Read members from visible tree", "pass" if confirmed else "fail", screen[-2200:], png)


def qualification_messages():
    monitor("Quarantine")
    label, png, screen = observe(["Check the Linux custody service and select Refresh"], "quarantine-actionable-status", timeout=9)
    duplicate = normalize("Quarantine state has not been read") in normalize(screen)
    record("MONITOR-06", "Missing custody is actionable without duplicate unread", "fail" if duplicate else "pass", screen[-1800:], png)
    monitor("IN/OUT")
    label, png, screen = observe(["Check the Linux custody service and select Refresh files"], "in-out-actionable-status", timeout=9)
    duplicate = normalize("File moves are unavailable for this server") in normalize(screen)
    record("MONITOR-07", "File ledger failure gives a single actionable status", "fail" if duplicate else "pass", screen[-1800:], png)


def terminal():
    visible("Chat", "terminal-via-chat", area=sidebar, click=True)
    key("Escape")
    key("ctrl+grave")
    time.sleep(1.5)
    png, _, screen = capture("terminal-open")
    if not any(normalize(term) in normalize(screen) for term in ("Terminal", "bash", "orchestra-qa-project")):
        key("ctrl+alt+t")
        time.sleep(1.5)
        png, _, screen = capture("terminal-new")
    if not any(normalize(term) in normalize(screen) for term in ("Terminal", "bash", "orchestra-qa-project")):
        print(f"TERMINAL {png}: {screen[-2200:]!r}", flush=True)
        raise Unclear(f"Terminal could not be identified after its visible command ({png})")
    # Split markers in the input so the complete marker can only be from output.
    type_text("printf '%s%s\\n' ORCHESTRAQAPTY READY")
    key("Return")
    _, png, _ = observe(["ORCHESTRAQAPTYREADY"], "terminal-output", timeout=15, exact_token=True)
    record("OMNI-03", "Interactive command returns output", "pass", "ORCHESTRAQAPTYREADY", png)
    type_text("/bin/sleep 45")
    key("Return")
    time.sleep(0.6)
    key("ctrl+c")
    type_text("printf '%s%s\\n' ORCHESTRAQAPTY RESUMED")
    key("Return")
    _, png, _ = observe(["ORCHESTRAQAPTYRESUMED"], "terminal-interrupt", timeout=12, exact_token=True)
    record("OMNI-03", "Interrupt foreground wait and run another command", "pass", "ORCHESTRAQAPTYRESUMED", png)


def native():
    monitor("Trees")
    png, _, screen = capture("native-controls-qualification")
    for case, step in [("OMNI-04", "Stop A while B remains active"), ("OMNI-05", "Suspend and resume one member")]:
        record(case, step, "blocked", "This stock hosted profile has no verified pair of disposable isolated targets. " + screen[-1000:], png)


started = time.monotonic()
until = started + 100
while True:
    png, words, screen = capture("desktop-startup")
    if locate(words, "Extensions", sidebar) or locate(words, "Monitor", sidebar):
        record("SETUP", "Open normal packaged Desktop", "pass", f"Sidebar visible after {time.monotonic() - started:.1f}s in this GUI runner", png)
        break
    if "erroroccurredwhilestartingthelocalserver" in normalize(screen):
        record("SETUP", "Open normal packaged Desktop", "fail", screen[-1300:], png)
        break
    if time.monotonic() >= until:
        record("SETUP", "Open normal packaged Desktop", "inconclusive", screen[-1300:], png)
        break
    time.sleep(1)

if results[0]["status"] == "pass":
    for case, step, action in [
        ("OMNI-01", "Run shell in a model-free Desktop session", pipe),
        ("OMNI-01", "Read a live shell tree", member_read),

    ]:
        run_case(case, step, action)

with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as summary:
    summary.write("## Packaged Desktop visual journeys\n\n")
    summary.write("| Journey | Step | Result | Screenshot |\n|---|---|---|---|\n")
    for row in results:
        summary.write(f"| {row['case']} | {row['step']} | {row['status']} | {row['screenshot'] or ''} |\n")
raise SystemExit(1 if any(row["status"] in ("fail", "inconclusive") for row in results) else 0)
