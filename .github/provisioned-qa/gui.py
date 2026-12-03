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
        png, words, rendered = capture(name)
        where = locate(words, label, area)
        if where:
            if click:
                print(f"CLICK {label!r} {where} {png}", flush=True)
                click_xy(*where)
            return png
        if time.monotonic() >= until:
            print(f"LAST SCREEN {png}: {rendered[-2200:]!r}", flush=True)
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



sidebar = (0, 55, 360, HEIGHT)
panel = (170, 100, WIDTH, HEIGHT)
tab_deltas = {"Trees": -201, "Worktrees": -128, "Cache": -61, "Docker": 0,
              "Temporary": 74, "Logs": 145, "IN/OUT": 204, "Quarantine": 281}


def select_tab(label):
    png, words, _ = capture("before-tab-" + normalize(label))
    row = (170, 100, WIDTH, 415)
    anchor = locate(words, "Docker", row)
    if not anchor:
        raise Unclear(f"The Monitor categories were not visible ({png})")
    target = locate(words, label, (170, anchor[1] - 12, WIDTH, anchor[1] + 12))
    click_xy(*(target or (anchor[0] + tab_deltas[label], anchor[1])))


def monitor(tab=None):
    _, words, _ = capture("navigation")
    if target := locate(words, "Monitor", sidebar):
        # An active route remains on the same page when selected again.
        click_xy(*target)
    else:
        visible("Extensions", "open-extensions", area=sidebar, timeout=8, click=True)
        visible("Monitor", "open-monitor", area=sidebar, timeout=8, click=True)
    if tab:
        select_tab(tab)


def write_summary():
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as summary:
        summary.write("## Packaged Desktop visual journey\n\n")
        summary.write("| Journey | Step | Result | Screenshot |\n|---|---|---|---|\n")
        for row in results:
            summary.write(f"| {row['case']} | {row['step']} | {row['status']} | {row['screenshot'] or ''} |\n")
