#!/usr/bin/env python3
"""Direct system ConPTY transport. PTY bytes use stdout and lifecycle events use stderr."""

import ctypes as C
from ctypes import wintypes as W
import json
import msvcrt
import os
import subprocess
import sys
import threading


class Coord(C.Structure):
    _fields_ = [("X", W.SHORT), ("Y", W.SHORT)]


class Startup(C.Structure):
    _fields_ = [("cb", W.DWORD), ("reserved", W.LPWSTR), ("desktop", W.LPWSTR), ("title", W.LPWSTR),
                *[(field, W.DWORD) for field in ("x", "y", "width", "height", "cols", "rows", "fill", "flags")],
                ("show", W.WORD), ("reserved_size", W.WORD), ("reserved2", C.c_void_p),
                ("stdin", W.HANDLE), ("stdout", W.HANDLE), ("stderr", W.HANDLE)]


class StartupEx(C.Structure):
    _fields_ = [("startup", Startup), ("attributes", C.c_void_p)]


class Process(C.Structure):
    _fields_ = [("process", W.HANDLE), ("thread", W.HANDLE), ("pid", W.DWORD), ("tid", W.DWORD)]


kernel = C.WinDLL("kernel32", use_last_error=True)
P = C.POINTER


def api(name, result, *args):
    fn = getattr(kernel, name)
    fn.argtypes, fn.restype = args, result
    return fn


create_pipe = api("CreatePipe", W.BOOL, P(W.HANDLE), P(W.HANDLE), C.c_void_p, W.DWORD)
make_console = api("CreatePseudoConsole", W.LONG, Coord, W.HANDLE, W.HANDLE, W.DWORD, P(W.HANDLE))
close_console = api("ClosePseudoConsole", None, W.HANDLE)
init_attributes = api("InitializeProcThreadAttributeList", W.BOOL, C.c_void_p, W.DWORD, W.DWORD, P(C.c_size_t))
update_attributes = api("UpdateProcThreadAttribute", W.BOOL, C.c_void_p, W.DWORD, C.c_size_t,
                        C.c_void_p, C.c_size_t, C.c_void_p, C.c_void_p)
delete_attributes = api("DeleteProcThreadAttributeList", None, C.c_void_p)
control_handler = api("SetConsoleCtrlHandler", W.BOOL, C.c_void_p, W.BOOL)
create_process = api("CreateProcessW", W.BOOL, W.LPCWSTR, W.LPWSTR, C.c_void_p, C.c_void_p, W.BOOL, W.DWORD,
                     C.c_void_p, W.LPCWSTR, P(StartupEx), P(Process))
wait = api("WaitForSingleObject", W.DWORD, W.HANDLE, W.DWORD)
exit_code = api("GetExitCodeProcess", W.BOOL, W.HANDLE, P(W.DWORD))
terminate = api("TerminateProcess", W.BOOL, W.HANDLE, W.UINT)
close = api("CloseHandle", W.BOOL, W.HANDLE)

WAIT_OBJECT_0, WAIT_TIMEOUT = 0, 258
PSEUDOCONSOLE_ATTRIBUTE, STARTF_USESTDHANDLES, EXTENDED_STARTUPINFO_PRESENT = 0x20016, 0x100, 0x80000
BOUND_MS, LIMIT = 160_000, 1024 * 1024


def demand(ok, step):
    if not ok:
        raise C.WinError(C.get_last_error(), step)


def event(kind, **data):
    print(json.dumps({"type": kind, **data}), file=sys.stderr, flush=True)


def pipe():
    read, write = W.HANDLE(), W.HANDLE()
    demand(create_pipe(C.byref(read), C.byref(write), None, 0), "CreatePipe")
    return read, write


def close_handle(handle):
    if handle.value:
        close(handle)
        handle.value = None


def open_fd(handle, mode):
    fd = msvcrt.open_osfhandle(handle.value, mode | os.O_BINARY)
    handle.value = None  # The fd now owns the handle.
    return fd


def spawn(program, args, console):
    length = C.c_size_t()
    init_attributes(None, 1, 0, C.byref(length))
    demand(length.value, "InitializeProcThreadAttributeList size")
    memory = C.create_string_buffer(length.value)
    demand(init_attributes(memory, 1, 0, C.byref(length)), "InitializeProcThreadAttributeList")
    try:
        demand(update_attributes(memory, 0, PSEUDOCONSOLE_ATTRIBUTE, console, C.sizeof(console), None, None),
               "UpdateProcThreadAttribute PSEUDOCONSOLE")
        startup, proc = StartupEx(), Process()
        startup.startup.cb = C.sizeof(StartupEx)
        startup.startup.flags = STARTF_USESTDHANDLES
        startup.attributes = C.cast(memory, C.c_void_p).value
        command_line = C.create_unicode_buffer(subprocess.list2cmdline([program, *args]))
        demand(control_handler(None, False), "clear inherited Ctrl-C ignore flag")
        demand(create_process(program, command_line, None, None, False, EXTENDED_STARTUPINFO_PRESENT,
                              None, None, C.byref(startup), C.byref(proc)), "CreateProcessW")
        close(proc.thread)
        return proc
    finally:
        delete_attributes(memory)


def write_all(fd, data):
    while data:
        written = os.write(fd, data)
        if written <= 0:
            raise OSError("short ConPTY write")
        data = data[written:]


def copy_output(fd, errors):
    try:
        captured = 0
        while data := os.read(fd, 8192):
            captured += len(data)
            if captured > LIMIT:
                raise ValueError("direct ConPTY transcript exceeded 1 MiB")
            write_all(1, data)
    except OSError as error:
        if getattr(error, "winerror", None) != 109:  # ERROR_BROKEN_PIPE is the console's EOF.
            errors.append(str(error))
    except ValueError as error:
        errors.append(str(error))
    finally:
        os.close(fd)


def copy_input(fd, process, forced, errors):
    try:
        while data := os.read(0, 8192):
            write_all(fd, data)
    except OSError as error:
        if wait(process, 0) == WAIT_TIMEOUT:
            errors.append(str(error))
    finally:
        os.close(fd)
        if wait(process, 0) == WAIT_TIMEOUT:
            forced.set()
            if not terminate(process, 125) and wait(process, 0) == WAIT_TIMEOUT:
                errors.append("unable to terminate the owned ConPTY child during cleanup")


def main():
    if sys.platform != "win32" or os.environ.get("GITHUB_ACTIONS") != "true":
        raise RuntimeError("Windows GitHub Actions transport required")
    program, *args = sys.argv[1:]
    console, proc, reader, writer = W.HANDLE(), None, None, None
    handles, errors, forced = [], [], threading.Event()
    try:
        from_host, to_console = pipe()
        handles.extend([from_host, to_console])
        from_console, to_host = pipe()
        handles.extend([from_console, to_host])
        result = make_console(Coord(100, 30), from_host, to_host, 0, C.byref(console))
        if result < 0:
            raise OSError(f"CreatePseudoConsole HRESULT 0x{result & 0xffffffff:08x}")
        close_handle(from_host)
        close_handle(to_host)
        msvcrt.setmode(0, os.O_BINARY)
        msvcrt.setmode(1, os.O_BINARY)
        reader = threading.Thread(target=copy_output, args=(open_fd(from_console, os.O_RDONLY), errors), daemon=True)
        reader.start()
        proc = spawn(program, args, console)
        writer = threading.Thread(target=copy_input, args=(open_fd(to_console, os.O_WRONLY), proc.process, forced, errors), daemon=True)
        writer.start()
        event("ready", pid=proc.pid)
        if wait(proc.process, BOUND_MS) != WAIT_OBJECT_0:
            raise TimeoutError("direct ConPTY root did not exit within the task cap")
        code = W.DWORD()
        demand(exit_code(proc.process, C.byref(code)), "GetExitCodeProcess")
        event("exit", exitCode=code.value, forced=forced.is_set())
    finally:
        try:
            if proc and wait(proc.process, 0) != WAIT_OBJECT_0:
                forced.set()
                terminate(proc.process, 125)
                if wait(proc.process, 5000) != WAIT_OBJECT_0:
                    errors.append("direct ConPTY root was not stopped")
            if console.value:
                closer = threading.Thread(target=close_console, args=(console,), daemon=True)
                closer.start()
                closer.join(7)
                if closer.is_alive():
                    errors.append("ClosePseudoConsole exceeded seven seconds")
            if reader:
                reader.join(2)
                if reader.is_alive():
                    errors.append("direct ConPTY output did not reach EOF")
        finally:
            for handle in handles:
                close_handle(handle)
            # The daemon input reader may still wait for adapter stdin to close. The
            # process handle stays owned until this short-lived adapter exits.
            event("cleaned", ok=not errors, errors=errors)
        if errors:
            raise RuntimeError("; ".join(errors))


if __name__ == "__main__":
    main()
