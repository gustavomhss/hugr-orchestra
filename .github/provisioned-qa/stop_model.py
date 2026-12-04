"""Try to create the disposable Omni Stop targets through ordinary Desktop Chat."""

import os
import time

import gui as g
import stop


CASE = "OMNI-04"
DISPLAY_NAME = "Omni QA Qwen"
PROVIDER_NAME = "Omni QA Ollama"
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
    png, words, _ = g.capture("stop-select-model")
    active = g.locate(words, DISPLAY_NAME, INPUT)
    if active and g.locate(words, "Connect provider", INPUT) is None:
        g.record(CASE, "Read the trusted project's selected local model in Chat", "pass", DISPLAY_NAME, png)
        return
    trigger = g.locate(words, control, INPUT)
    if trigger is None:
        raise g.Blocked(f"The Chat model selector could not be identified ({png}).")
    if control == DISPLAY_NAME:
        g.record(CASE, "Select the trusted project's local model in Chat", "pass", DISPLAY_NAME, png)
        return
    g.click_xy(*trigger)
    g.visible("Search models", "stop-search-model", click=True)
    g.type_text(DISPLAY_NAME)

    # The search box contains the model text too. Read and click the result
    # directly under its provider heading, where the UI also displays eligibility.
    deadline = time.monotonic() + 12
    while time.monotonic() < deadline:
        png, words, _ = g.capture("stop-select-qwen")
        active_model = g.locate(words, DISPLAY_NAME, (trigger[0] - 90, trigger[1] - 12, trigger[0] + 185, trigger[1] + 12))
        if active_model:
            break
        provider_region = (max(0, trigger[0] - 105), max(110, trigger[1] - 330), min(g.WIDTH, trigger[0] + 235), trigger[1] - 29)
        heading = g.locate(words, PROVIDER_NAME, provider_region)
        if heading is None:
            heading = g.locate(g.crop_words(png, provider_region, scale=3, psm=6), PROVIDER_NAME, provider_region)
        if heading is not None:
            row = (max(0, heading[0] - 55), heading[1] + 16,
                   min(g.WIDTH, heading[0] + 237), heading[1] + 42)
            result = g.crop_words(png, row, scale=3)
            label = g.locate(result, DISPLAY_NAME, row) or g.locate(words, DISPLAY_NAME, row)
            text = g.normalize(" ".join(word["text"] for word in result))
            if "modelisnotsupp" in text:
                raise g.Blocked(f"The model picker shows the local model as unsupported ({png}).")
            if label is not None:
                g.click_xy(*label)
                break
        time.sleep(0.6)
    else:
        raise g.Blocked(f"The configured local model could not be identified in its search result ({png}).")

    # Confirm the resulting composer state at the original trigger, outside
    # the model popup, instead of accepting the result row on its own.
    selected_area = (trigger[0] - 90, trigger[1] - 12, trigger[0] + 185, trigger[1] + 12)
    png = g.visible(DISPLAY_NAME, "stop-chat-qwen-selected", area=selected_area, timeout=15)
    g.click_xy(min(g.WIDTH - 300, trigger[0] + 290), trigger[1] - 190)
    g.record(CASE, "Select the trusted project's local model in Chat", "pass", DISPLAY_NAME, png)


def wait_for_start(executable, args, count):
    deadline = time.monotonic() + 480
    approval_clicked = False
    expected = "/usr/bin/" + executable + " " + " ".join(args)
    while time.monotonic() < deadline:
        png, words, screen = g.capture("stop-task-" + executable)
        failed = g.locate(words, "process_control Failed", area=g.panel)
        if failed:
            # Expand the normal error card so evidence contains the raw UI message.
            g.click_xy(*failed)
            time.sleep(0.6)
            detail_png, _, detail = g.capture("stop-process-control-expanded-error")
            g.record(CASE, "Read expanded process_control error", "fail", detail[-5500:], detail_png)
            raise g.Blocked(f"process_control failed before creating {executable} ({detail_png}).")
        if "permissionrequired" in g.normalize(screen):
            label_area = (330, 897, 445, 921)
            label_crop = g.crop_words(png, label_area, scale=4, psm=7)
            prompt = g.locate(label_crop, "Requested", label_area)
            if prompt is None:
                prompt = g.locate(words, "Requested", (295, 625, 1150, 1038))
            if prompt is None:
                raise g.Blocked(f"The approval card had no readable Requested field ({png}).")
            field = (max(295, prompt[0] - 41), prompt[1] + 8,
                     min(g.WIDTH, prompt[0] + 224), prompt[1] + 25)
            rendered = g.crop_words(png, field, scale=4, psm=7)
            command = " ".join(word["text"] for word in rendered).strip()
            if command != expected:
                g.record(CASE, "Read the requested executable from the permission card", "fail",
                         f"Expected {expected!r}; approval showed {command!r}.", png)
                raise g.Blocked(f"The unapproved command did not match the provisioned executable ({png}).")
            button_crop = (977, prompt[1] + 77, 1069, prompt[1] + 105)
            button_words = g.crop_words(png, button_crop, scale=4, psm=7)
            confirmation = g.locate(button_words, "Allow once", button_crop)
            if confirmation is None:
                confirmation = g.locate(words, "Allow once", (295, prompt[1] + 55, 1525, 1048))
            if confirmation is None:
                raise g.Blocked(f"Could not read the one-time approval button ({png}).")
            if not approval_clicked:
                g.click_xy(*confirmation)
                g.record(CASE, "Approve the exact workload once in Chat", "pass", expected, png)
                approval_clicked = True
            time.sleep(0.8)
            continue
        header_area = (g.sidebar[2], 60, g.WIDTH, 220)
        if running := g.locate(words, f"{count} running", area=header_area):
            g.click_xy(*running)
            g.observe(["Background processes"], "stop-chat-background-processes", timeout=12)
            popover, words, _ = g.capture("stop-background-" + executable)
            title = g.locate(words, "Background processes")
            if title is None:
                raise g.Blocked(f"The background processes list could not be located ({popover}).")
            list_area = (max(0, title[0] - 130), title[1] + 10,
                         min(g.WIDTH, title[0] + 400), title[1] + 170)
            proof = g.visible(expected, "stop-background-command-" + executable, area=list_area, timeout=8)
            g.record(CASE, "Start " + executable + " from Chat", "observed", expected, proof)
            g.key("Escape")
            return
        # Use the provider error shown in the Chat as an explicit failure.
        text = g.normalize(screen)
        if "invalidrequesterror" in text or "unabletogenerateparser" in text or "httptransportfailed" in text:
            raise g.Blocked(f"The local provider rejected the Chat request ({png}).")
        if "selectamodel" in text or "modelisunavailable" in text:
            raise g.Blocked(f"The connected model could not run the supported Chat tool in {png}.")
        time.sleep(1.0)
    raise g.Blocked(f"Chat did not show a live {executable} tool result ({png}).")


def start_task(executable, args, count):
    png, words, _ = g.capture("stop-chat-composer-" + executable)
    picker = g.locate(words, "Connect provider", area=INPUT) or g.locate(words, "Manage models", area=INPUT)
    if picker is not None:
        g.click_xy(min(g.WIDTH - 200, picker[0] + 310), max(275, picker[1] - 130))
        png, words, _ = g.capture("stop-model-picker-dismissed")
    editor = (g.locate(words, "Ask anything", area=INPUT)
              or g.locate(words, "Message Maestro", area=INPUT)
              or g.locate(words, "Ask", area=INPUT))
    if editor is None:
        model = g.locate(words, DISPLAY_NAME, area=INPUT)
        if model is None or g.locate(words, "Connect provider", area=INPUT):
            raise g.Blocked(f"The Chat composer was unavailable ({png}).")
        area = (max(INPUT[0], model[0] - 135), model[1] - 85, model[0] + 260, model[1] - 12)
        zoom = g.crop_words(png, area, scale=3, psm=6)
        editor = g.locate(zoom, "Ask", area=area) or g.locate(zoom, "Message", area=area)
        if editor is None:
            # The empty editable surface is directly above the visible model control.
            editor = (model[0] + 28, model[1] - 52)
    g.click_xy(*editor)
    argv = '["/usr/bin/' + executable + '",' + ",".join('"' + value + '"' for value in args) + "]"
    g.type_text(
        'Use the process_control tool with this exact JSON object: {"action":"start","mode":"pipe","argv":'
        + argv
        + '}. Preserve the absolute pathname in argv[0]. A basename is invalid. Leave it running and report the tool result.'
    )
    draft = "process_control tool" if executable == "sleep" else "/dev/null"
    g.observe([draft], "stop-draft-" + executable, timeout=8)
    g.key("Return")
    wait_for_start(executable, args, count)


def run():
    open_project()
    select_model()
    start_task("sleep", ["900"], 1)
    start_task("tail", ["-f", "/dev/null"], 2)
    stop.run()
