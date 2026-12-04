/* Native, system ConPTY control. Raw input and output use the helper's inherited pipes. */
#define WIN32_LEAN_AND_MEAN
#define _WIN32_WINNT 0x0A00
#include <windows.h>
#include <stdio.h>
#include <stdlib.h>
#include <wchar.h>

#if !defined(_M_ARM64)
#error This diagnostic must be built for native Windows ARM64.
#endif

typedef struct {
    HANDLE source;
    HANDLE destination;
} Pump;

static DWORD WINAPI forward(LPVOID context) {
    const Pump *pump = context;
    char bytes[4096];
    for (;;) {
        DWORD count;
        if (!ReadFile(pump->source, bytes, sizeof(bytes), &count, NULL)) {
            const DWORD error = GetLastError();
            return error == ERROR_BROKEN_PIPE ? ERROR_SUCCESS : error;
        }
        if (!count) return ERROR_SUCCESS;
        for (DWORD at = 0; at < count;) {
            DWORD written;
            if (!WriteFile(pump->destination, bytes + at, count - at, &written, NULL)) {
                return GetLastError();
            }
            if (!written) return ERROR_WRITE_FAULT;
            at += written;
        }
    }
}

static DWORD WINAPI close_console(LPVOID console) {
    ClosePseudoConsole((HPCON)console);
    return 0;
}

static wchar_t *skip_path(wchar_t *line) {
    while (*line == L' ' || *line == L'\t') ++line;
    if (*line == L'"') {
        ++line;
        while (*line && *line != L'"') ++line;
        if (*line) ++line;
    } else {
        while (*line && *line != L' ' && *line != L'\t') ++line;
    }
    while (*line == L' ' || *line == L'\t') ++line;
    return line;
}

static void close_handle(HANDLE handle) {
    if (handle != NULL) CloseHandle(handle);
}

int wmain(int argc, wchar_t **argv) {
    if (argc != 8 || (_wcsicmp(argv[2], argv[1]) != 0 && _wcsicmp(argv[2], L"powershell.exe") != 0)) {
        fputs("expected the absolute PowerShell image, original argv0 and five startup arguments\n", stderr);
        return 2;
    }
    /* MSVC parsed the two filepath tokens; paths cannot contain a double quote. Preserve the remaining command
       line from Node verbatim (including argv0 and its quoting) and use the separately pinned image to execute. */
    wchar_t *line = _wcsdup(skip_path(skip_path(GetCommandLineW())));
    if (line == NULL) return 2;

    HANDLE input = NULL, pseudoin = NULL, output = NULL, pseudoout = NULL;
    HANDLE input_worker = NULL, output_worker = NULL;
    HANDLE job = NULL;
    HPCON console = NULL;
    PPROC_THREAD_ATTRIBUTE_LIST attributes = NULL;
    BOOL attributes_ready = FALSE;
    PROCESS_INFORMATION child = {0};
    STARTUPINFOEXW startup = {0};
    JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits = {0};
    COORD size = {100, 30};
    SIZE_T required = 0;
    Pump input_pump = {0}, output_pump = {0};
    DWORD result = 2;
    DWORD shell_exit = 0;
    const char *stage = "CreatePipe";

    if (!CreatePipe(&pseudoin, &input, NULL, 0) || !CreatePipe(&output, &pseudoout, NULL, 0)) goto done;
    stage = "CreatePseudoConsole";
    const HRESULT created = CreatePseudoConsole(size, pseudoin, pseudoout, 0, &console);
    if (FAILED(created)) {
        fprintf(stderr, "CreatePseudoConsole HRESULT=0x%08lx\n", (unsigned long)created);
        goto done;
    }
    CloseHandle(pseudoin);
    pseudoin = NULL;
    CloseHandle(pseudoout);
    pseudoout = NULL;

    stage = "output pump";
    output_pump.source = output;
    output_pump.destination = GetStdHandle(STD_OUTPUT_HANDLE);
    output_worker = CreateThread(NULL, 0, forward, &output_pump, 0, NULL);
    if (output_worker == NULL) goto done;
    stage = "input pump";
    input_pump.source = GetStdHandle(STD_INPUT_HANDLE);
    input_pump.destination = input;
    input_worker = CreateThread(NULL, 0, forward, &input_pump, 0, NULL);
    if (input_worker == NULL) goto done;

    stage = "owned Job";
    job = CreateJobObjectW(NULL, NULL);
    if (job == NULL) goto done;
    limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    if (!SetInformationJobObject(job, JobObjectExtendedLimitInformation, &limits, sizeof(limits))) goto done;

    stage = "spawn attributes";
    InitializeProcThreadAttributeList(NULL, 2, 0, &required);
    if (required == 0) goto done;
    attributes = HeapAlloc(GetProcessHeap(), 0, required);
    if (attributes == NULL || !InitializeProcThreadAttributeList(attributes, 2, 0, &required)) goto done;
    attributes_ready = TRUE;
    if (!UpdateProcThreadAttribute(attributes, 0, PROC_THREAD_ATTRIBUTE_JOB_LIST, &job, sizeof(job), NULL, NULL)
        || !UpdateProcThreadAttribute(
            attributes, 0, PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE, console, sizeof(console), NULL, NULL
        )) goto done;

    stage = "CreateProcessW";
    startup.StartupInfo.cb = sizeof(startup);
    startup.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
    startup.lpAttributeList = attributes;
    if (!CreateProcessW(
        argv[1], line, NULL, NULL, FALSE, EXTENDED_STARTUPINFO_PRESENT | CREATE_UNICODE_ENVIRONMENT,
        NULL, NULL, &startup.StartupInfo, &child
    )) goto done;
    fprintf(stderr, "shell_pid=%lu\n", (unsigned long)child.dwProcessId);

    stage = "shell lifetime";
    HANDLE watched[] = { child.hProcess, input_worker };
    /* Separate backstop for an abandoned controller. The controller still applies its original per-step 20s. */
    if (WaitForMultipleObjects(2, watched, FALSE, 125000) != WAIT_OBJECT_0) goto done;
    if (!GetExitCodeProcess(child.hProcess, &shell_exit)) goto done;
    result = shell_exit == 0 ? 0 : 3;
    fprintf(stderr, "shell_exit=%lu\n", (unsigned long)shell_exit);

done:
    if (result == 2) fprintf(stderr, "stage=%s win32=%lu\n", stage, (unsigned long)GetLastError());
    if (job != NULL) {
        const BOOL ended = TerminateJobObject(job, 1);
        CloseHandle(job);
        const BOOL observed = child.hProcess == NULL || WaitForSingleObject(child.hProcess, 1000) == WAIT_OBJECT_0;
        fprintf(stderr, "job_terminated=%d shell_reaped=%d\n", (int)ended, (int)observed);
        if (!ended || !observed) result = 4;
    }
    if (console != NULL) {
        HANDLE closer = CreateThread(NULL, 0, close_console, console, 0, NULL);
        const BOOL closed = closer != NULL && WaitForSingleObject(closer, 6000) == WAIT_OBJECT_0;
        close_handle(closer);
        fprintf(stderr, "console_closed=%d\n", (int)closed);
        if (!closed) result = 5;
    }
    if (output_worker != NULL) {
        DWORD output_error = ERROR_TIMEOUT;
        const BOOL drained = WaitForSingleObject(output_worker, 2000) == WAIT_OBJECT_0
            && GetExitCodeThread(output_worker, &output_error) && output_error == ERROR_SUCCESS;
        fprintf(stderr, "output_drained=%d win32=%lu\n", (int)drained, (unsigned long)output_error);
        if (!drained) result = 6;
    }
    if (attributes_ready) DeleteProcThreadAttributeList(attributes);
    if (attributes != NULL) HeapFree(GetProcessHeap(), 0, attributes);
    close_handle(child.hThread);
    close_handle(child.hProcess);
    close_handle(output_worker);
    close_handle(input_worker);
    close_handle(pseudoin);
    close_handle(pseudoout);
    free(line);
    fflush(stderr);
    /* Process exit releases pipe handles and ends any blocked per-direction worker before its stack goes away. */
    ExitProcess(result);
}
