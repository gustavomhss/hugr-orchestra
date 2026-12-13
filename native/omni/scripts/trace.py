"""Account only this probe and its descendants. No job limits or priority changes."""
import json
import os
import subprocess
import sys

if os.name == "nt":
    import ctypes as c
    from ctypes import wintypes as w

    class Usage(c.Structure):
        _fields_ = [
            ("user", c.c_longlong), ("system", c.c_longlong),
            ("lastUser", c.c_longlong), ("lastSystem", c.c_longlong),
            ("faults", w.DWORD), ("total", w.DWORD), ("active", w.DWORD), ("terminated", w.DWORD),
        ]

    kernel = c.WinDLL("kernel32", use_last_error=True)
    kernel.CreateJobObjectW.restype = w.HANDLE
    kernel.AssignProcessToJobObject.argtypes = [w.HANDLE, w.HANDLE]
    kernel.QueryInformationJobObject.argtypes = [w.HANDLE, c.c_int, c.c_void_p, w.DWORD, c.c_void_p]
    job = kernel.CreateJobObjectW(None, None)
    if not job or not kernel.AssignProcessToJobObject(job, w.HANDLE(-1)):
        raise c.WinError(c.get_last_error())
else:
    import resource

subprocess.run(sys.argv[2:], check=True, timeout=110)
if os.name == "nt":
    u = Usage()
    if not kernel.QueryInformationJobObject(job, 1, c.byref(u), c.sizeof(u), None):
        raise c.WinError(c.get_last_error())
    if u.total < 642:
        raise RuntimeError("missing Git children")
    result = dict(user=u.user/1e7, system=u.system/1e7, faults=u.faults, processes=u.total)
else:
    u = resource.getrusage(resource.RUSAGE_CHILDREN)
    result = dict(user=u.ru_utime, system=u.ru_stime, voluntary=u.ru_nvcsw,
                  involuntary=u.ru_nivcsw, faults=u.ru_majflt, reads=u.ru_inblock)
with open(sys.argv[1], "x", encoding="utf8") as output:
    json.dump(result, output)
