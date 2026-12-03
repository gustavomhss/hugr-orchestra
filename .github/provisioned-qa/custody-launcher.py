"""Launch the packaged Desktop as the ordinary user with the administrator's credential FD."""

import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile


def main():
    token, raw_uid, raw_gid, display, executable = sys.argv[1:]
    uid, gid = int(raw_uid), int(raw_gid)
    if (
        os.environ.get("CI") != "true"
        or os.geteuid() != 0
        or min(uid, gid) <= 0
        or not re.fullmatch(r"[A-Za-z0-9]{1,18}", token)
        or not Path(display).is_absolute()
        or not Path(display).is_socket()
        or not Path(executable).is_absolute()
    ):
        raise SystemExit("Expected hosted Linux root launcher, ordinary UID/GID and an existing Wayland socket")

    root = Path("/var/lib") / f"orch-qa-{token}"
    runtime = Path("/run") / f"orch-qa-{token}"
    fd = os.open(root / "desktop.credential", os.O_RDONLY | os.O_NOFOLLOW)
    credential = os.fstat(fd)
    if (
        not stat.S_ISREG(credential.st_mode)
        or credential.st_uid != 0
        or credential.st_mode & 0o077
    ):
        raise SystemExit("Custody credential file must be private to root")

    profile = Path(tempfile.mkdtemp(prefix="orchqa-", dir="/tmp"))
    session = runtime / "desktop-session"
    session.mkdir(mode=0o700)
    os.chown(profile, uid, gid)
    os.chown(session, uid, gid)
    if stop_project := os.environ.get("QA_STOP_PROJECT"):
        project = Path(stop_project)
        if (
            project.parent != Path("/tmp")
            or not re.fullmatch(r"orch-qa-stop-[a-zA-Z0-9-]+", project.name)
            or not project.is_dir()
            or project.is_symlink()
        ):
            raise SystemExit("Expected the disposable Stop project under /tmp")
        # Trust approval records a real path. The folder chooser and Chat must
        # open that same physical directory for the project's provider to run.
        fixture = profile / project.name
        fixture.mkdir(mode=0o755)
        os.chown(fixture, uid, gid)
        for name in ("README.txt", "orchestra.json"):
            source = project / name
            if not source.is_file() or source.is_symlink():
                raise SystemExit(f"Expected the disposable Stop fixture file {name}")
            destination = fixture / name
            destination.write_bytes(source.read_bytes())
            os.chown(destination, uid, gid)
        # The isolated workload user changes into the project after dropping
        # privileges. Grant directory traversal without listing the profile.
        subprocess.run(["setfacl", "-m", "u:62000:--x", str(profile)], check=True)
    descriptor = 42
    if fd != descriptor:
        os.dup2(fd, descriptor)
        os.close(fd)
    os.set_inheritable(descriptor, True)

    env = {
        "HOME": str(profile),
        "PATH": "/usr/local/bin:/usr/bin:/bin",
        "LANG": "C.UTF-8",
        "TMPDIR": str(profile),
        "XDG_RUNTIME_DIR": str(session),
        "XDG_SESSION_TYPE": "wayland",
        "WAYLAND_DISPLAY": display,
        "GDK_BACKEND": "wayland",
        "ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER": "strict",
        "ORCHESTRA_ACTIVITY_CUSTODY_SOCKET": str(runtime / "custody.sock"),
        "ORCHESTRA_ACTIVITY_CUSTODY_FD": str(descriptor),
    }
    for key in ("DBUS_SESSION_BUS_ADDRESS", "ORCHESTRA_ACTIVITY_ISOLATED_EXECUTABLES"):
        if key in os.environ:
            env[key] = os.environ[key]

    os.setgroups([])
    os.setresgid(gid, gid, gid)
    os.setresuid(uid, uid, uid)
    os.chdir(profile)
    os.execve(executable, [executable, "--ozone-platform=wayland", "--disable-gpu"], env)


if __name__ == "__main__":
    main()
