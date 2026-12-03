"""Try to create the disposable Omni Stop targets through ordinary Desktop Chat."""

import os
import re
import time

import gui as g
import stop


CASE = "OMNI-04"
DISPLAY_NAME = "Omni QA Qwen"
INPUT = (350, 395, 1510, 1050)


def open_project():
    g.visible("Home", "stop-project-home", area=g.sidebar, click=True)
    png, words, _ = g.capture("stop-project-chooser")
    pick = g.locate(words, "Choose folder and trust it", g.panel)
    if pick is None:
        title = g.locate(words, "Pick the folder Maestro works in", g.panel)
        if title is None:
            raise g.Blocked(f"The first-run trust page could not be identified ({png}).")
        button_band = (title[0] - 120, title[1] + 83, title[0] + 230, title[1] + 127)
        pick = g.locate(g.crop_words(png, button_band), "Choose folder and trust it", button_band)
        if pick is None:
            # This button is aligned with the heading and two lines of explanatory text.
            pick = (title[0], title[1] + 106)
    g.click_xy(*pick)
    g.visible("Other Locations", "stop-native-chooser-sidebar", timeout=20)
    png, words, _ = g.capture("stop-native-chooser-ready")
    other = g.locate(words, "Other Locations")
    title = g.locate(words, "Open project")
    if other is None or title is None:
        raise g.Blocked(f"The native folder chooser bounds could not be identified ({png}).")
    gtk_sidebar = (max(0, other[0] - 115), title[1] + 12, other[0] + 74, other[1] - 2)
    g.visible("Home", "stop-chooser-home", area=gtk_sidebar, click=True)

    project_name = os.path.basename(os.environ["QA_STOP_PROJECT"])
    files_area = (other[0] + 76, title[1] + 20, g.WIDTH, min(g.HEIGHT, title[1] + 760))
    g.visible(project_name, "stop-chooser-project-row", area=files_area, timeout=16, click=True)

    g.visible("Cancel", "stop-chooser-buttons", area=(title[0], other[1], g.WIDTH, g.HEIGHT))
    png, words, _ = g.capture("stop-chooser-project-selected")
    cancel = g.locate(words, "Cancel", area=(title[0], other[1], g.WIDTH, g.HEIGHT))
    if cancel is None:
        raise g.Blocked(f"The native chooser's action buttons could not be located ({png}).")
    open_area = (cancel[0] + 25, cancel[1] - 16, g.WIDTH, cancel[1] + 16)
    g.visible("Open", "stop-chooser-open-button", area=open_area, click=True)
    _, png, screen = g.observe(["What the agents", "actually shipped"], "stop-project-trusted", timeout=16)
    if g.normalize(project_name) not in g.normalize(screen):
        raise g.Blocked(f"The trusted project was not the disposable fixture ({png}).")
    g.record(CASE, "Trust the disposable project from Home", "pass", project_name, png)
    g.visible("Chat", "stop-project-chat", area=g.sidebar, click=True)
    g.observe(["Ask anything", "Select model", DISPLAY_NAME], "stop-chat-model", timeout=15)


def select_model():
    control, _, _ = g.observe(["Select model", DISPLAY_NAME], "stop-model-control", timeout=15)
    g.visible(control, "stop-select-model", area=INPUT, click=True)
    g.visible("Search models", "stop-search-model", click=True)
    g.type_text(DISPLAY_NAME)
    g.visible(DISPLAY_NAME, "stop-select-qwen", click=True)
    png = g.visible(DISPLAY_NAME, "stop-chat-qwen-selected", area=INPUT, timeout=15)
    g.record(CASE, "Select the trusted project's local model in Chat", "pass", DISPLAY_NAME, png)


def wait_for_start(executable, args, count):
    deadline = time.monotonic() + 145
    approval_clicked = False
    while time.monotonic() < deadline:
        png, words, screen = g.capture("stop-task-" + executable)
        confirmation = g.locate(words, "Allow once", area=g.panel)
        if confirmation:
            formatted = "/usr/bin/" + executable + " " + " ".join(args)
            expected = g.normalize(formatted)
            # Match the exact requested command under the permission prompt. A mention in the
            # user's chat message outside that section cannot authorize any tool execution.
            prompt = g.locate(words, "Requested", area=(
                max(300, confirmation[0] - 420), max(100, confirmation[1] - 270),
                min(g.WIDTH, confirmation[0] + 550), confirmation[1],
            ))
            lines = {}
            if prompt is not None:
                for word in words:
                    if prompt[1] + 7 < int(word["top"]) < confirmation[1] - 5 and (
                        prompt[0] - 180 <= int(word["left"]) < confirmation[0] + 550
                    ):
                        line = tuple(word[key] for key in ("block_num", "par_num", "line_num"))
                        lines.setdefault(line, []).append(word["text"])
            commands = {g.normalize(" ".join(line)) for line in lines.values()}
            if expected not in commands:
                raise g.Blocked(f"An unexpected or unreadable permission request appeared for {executable} ({png}).")
            if not approval_clicked:
                g.click_xy(*confirmation)
                approval_clicked = True
            time.sleep(0.8)
            continue
        running = re.search(r"\b" + str(count) + r"\s+running\b", screen, re.IGNORECASE)
        if running and "processcontrol" in g.normalize(screen):
            g.record(CASE, "Start " + executable + " from Chat", "observed", screen[-2400:], png)
            return
        # This is only an early failure and never a fallback to command execution via the driver.
        if "selectamodel" in g.normalize(screen) or "modelisunavailable" in g.normalize(screen):
            raise g.Blocked(f"The connected model could not run the supported Chat tool in {png}.")
        time.sleep(1.0)
    raise g.Blocked(f"Chat did not show a live {executable} tool result ({png}).")


def start_task(executable, args, count):
    png, words, _ = g.capture("stop-chat-composer-" + executable)
    editor = g.locate(words, "Ask anything", area=INPUT) or g.locate(words, "Message Maestro", area=INPUT)
    if editor is None:
        raise g.Blocked(f"The Chat composer was unavailable ({png}).")
    g.click_xy(*editor)
    argv = '["/usr/bin/' + executable + '",' + ",".join('"' + value + '"' for value in args) + "]"
    g.type_text(
        "Use the process_control tool exactly once. Set action to start, mode to pipe, and argv to "
        + argv
        + ". Do not use a shell and do not change files. Leave the process running and tell me whether the tool started."
    )
    g.key("Return")
    wait_for_start(executable, args, count)


def run():
    open_project()
    select_model()
    start_task("sleep", ["420"], 1)
    start_task("tail", ["-f", "/dev/null"], 2)
    stop.run()
