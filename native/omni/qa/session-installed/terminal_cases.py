"""Real interactive job control and resize acceptance through the installed automatic entry."""

from pathlib import Path

from shell import command, enable, exit_shell, prepare, startup


def job_control(case):
    prepare(case)
    enable(case)
    terminal, session = startup(case)
    terminal.command(command(case, "job"))
    ready = terminal.event("job-ready")
    job = case.pin(ready["process"])
    if not ready["terminal"] or ready["foreground"] != ready["processGroup"]:
        raise AssertionError("The foreground job did not own a real controlling terminal")
    if ready["process"]["cgroup"] != session["cgroup"]:
        raise AssertionError("The foreground job did not inherit the shell's ownership")
    terminal.send(b"\x1a")
    terminal.text("Stopped")
    stat = Path(f"/proc/{ready['process']['pid']}/stat").read_text()
    state = stat[stat.rindex(")") + 2:].split()[0]
    if state not in ("T", "t"):
        raise AssertionError("Ctrl-Z did not stop the actual foreground process")
    terminal.command("fg")
    terminal.event("job-continued")
    terminal.resize(123, 41)
    resized = terminal.event("job-resized", predicate=lambda value:
                             (value["columns"], value["lines"]) == (123, 41))
    if (resized["columns"], resized["lines"]) != (123, 41):
        raise AssertionError("Terminal resize did not reach the nested PTY foreground job")
    terminal.send(b"\x03")
    terminal.event("job-interrupted")
    job.wait()
    terminal.command(command(case, "report", "after-control") + ' "$?"')
    recovered = terminal.event("report", "after-control")
    if recovered["previousStatus"] != 130 or recovered["root"]["pid"] != session["root"]["pid"]:
        raise AssertionError("Ctrl-C did not return control and status 130 to the same shell")
    exit_shell(case, terminal, session)
    case.outcome["assertions"].update(realControllingPty=True, ctrlZStoppedForeground=True,
                                      fgResumedSameIdentity=True, resizeForwarded=True,
                                      ctrlCInterruptedOnlyForeground=True, shellRecovered=True)
