/* One direct CreateProcessW launch. The child reports only controlled fields through its exit code. */
#define _WIN32_WINNT 0x0A00
#include <windows.h>

#if !defined(_M_ARM64) || defined(_M_ARM64EC)
#error This control requires native Windows ARM64 PE images.
#endif

#define SIGNATURE 0x4f4d0000u
#define ONLY 0x01u
#define SYSTEM_ROOT 0x02u
#define ARCH_ARM64 0x04u
#define ARCH_OTHER 0x08u
#define OMNI_RAW_DUPLICATE 0x10u
#define BLOCK_LIMIT 8192u
#define COUNT_LIMIT 255u

static BOOL native_arm64(HANDLE process) {
    USHORT process_machine = 0;
    USHORT host_machine = 0;
    return IsWow64Process2(process, &process_machine, &host_machine)
        && process_machine == IMAGE_FILE_MACHINE_UNKNOWN && host_machine == IMAGE_FILE_MACHINE_ARM64;
}

#ifdef RAW_CHILD

static WCHAR windows_path[MAX_PATH];

static void mark(DWORD *flags, DWORD value, DWORD mask) {
    if (*flags & mask) *flags |= OMNI_RAW_DUPLICATE;
    *flags |= value;
}

/* /ENTRY:raw_entry; no CRT, and the first API call snapshots the complete native block. */
void WINAPI raw_entry(void) {
    WCHAR *block = GetEnvironmentStringsW();
    DWORD count = 0;
    DWORD flags = 0;
    SIZE_T index = 0;
    UINT path_length = GetSystemWindowsDirectoryW(windows_path, (UINT)ARRAYSIZE(windows_path));
    if (block == NULL || path_length == 0 || path_length >= ARRAYSIZE(windows_path)) ExitProcess(2);

    while (index < BLOCK_LIMIT && block[index] != L'\0') {
        const WCHAR *entry = block + index;
        SIZE_T start = index;
        while (index < BLOCK_LIMIT && block[index] != L'\0') ++index;
        if (index == BLOCK_LIMIT || count == COUNT_LIMIT) ExitProcess(3);
        SIZE_T length = index - start;
        if (lstrcmpW(entry, L"OMNI_ONLY=1") == 0) {
            mark(&flags, ONLY, ONLY);
        } else if (length > 11u && CompareStringOrdinal(entry, 11, L"SystemRoot=", 11, FALSE) == CSTR_EQUAL
                   && CompareStringOrdinal(entry + 11, -1, windows_path, -1, TRUE) == CSTR_EQUAL) {
            mark(&flags, SYSTEM_ROOT, SYSTEM_ROOT);
        } else if (length >= 23u && CompareStringOrdinal(entry, 23, L"PROCESSOR_ARCHITECTURE=", 23, TRUE) == CSTR_EQUAL) {
            DWORD value = lstrcmpW(entry + 23, L"ARM64") == 0 ? ARCH_ARM64 : ARCH_OTHER;
            mark(&flags, value, ARCH_ARM64 | ARCH_OTHER);
        }
        ++count;
        ++index;
    }
    if (index == BLOCK_LIMIT || !FreeEnvironmentStringsW(block) || !native_arm64(GetCurrentProcess())) ExitProcess(4);
    ExitProcess(SIGNATURE | (count << 8) | flags);
}

#else

#include <stdio.h>
#include <wchar.h>

static const WCHAR prefix[] = L"OMNI_ONLY=1\0SystemRoot=";
static WCHAR environment[ARRAYSIZE(prefix) + MAX_PATH];

int wmain(int argc, WCHAR **argv) {
    if (argc != 2 || !native_arm64(GetCurrentProcess())) {
        fputs("control requires a native ARM64 launcher and the full raw child path\n", stderr);
        return 2;
    }

    const UINT prefix_length = (UINT)ARRAYSIZE(prefix) - 1u;
    for (UINT i = 0; i < prefix_length; ++i) environment[i] = prefix[i];
    UINT length = GetEnvironmentVariableW(L"SystemRoot", environment + prefix_length, MAX_PATH);
    if (length == 0 || length >= MAX_PATH) {
        fputs("expected a bounded SystemRoot on the runner\n", stderr);
        return 2;
    }
    environment[prefix_length + length + 1u] = L'\0';

    STARTUPINFOW startup = {0};
    PROCESS_INFORMATION process = {0};
    startup.cb = (DWORD)sizeof(startup);
    if (!CreateProcessW(argv[1], NULL, NULL, NULL, FALSE, CREATE_UNICODE_ENVIRONMENT,
                        environment, NULL, &startup, &process)) {
        fprintf(stderr, "CreateProcessW failed: %lu\n", GetLastError());
        return 2;
    }
    CloseHandle(process.hThread);
    DWORD wait = WaitForSingleObject(process.hProcess, 15000u);
    if (wait == WAIT_TIMEOUT) {
        TerminateProcess(process.hProcess, 2);
        (void)WaitForSingleObject(process.hProcess, 2000u);
    }
    DWORD result = 0;
    BOOL observed = wait == WAIT_OBJECT_0 && GetExitCodeProcess(process.hProcess, &result);
    CloseHandle(process.hProcess);
    const DWORD flags = result & 0xffu;
    if (!observed || (result & 0xffff0000u) != SIGNATURE
        || (flags & (ONLY | SYSTEM_ROOT | OMNI_RAW_DUPLICATE)) != (ONLY | SYSTEM_ROOT)) {
        fprintf(stderr, "raw child did not return a valid observation: wait=%lu result=%lu\n", wait, result);
        return 2;
    }

    const DWORD count = (result >> 8) & 0xffu;
    const BOOL has_arch = (flags & (ARCH_ARM64 | ARCH_OTHER)) != 0;
    if (count < (has_arch ? 3u : 2u)) {
        fputs("raw child returned an inconsistent entry count\n", stderr);
        return 2;
    }
    const char *architecture = (flags & ARCH_ARM64) ? "ARM64" : has_arch ? "other" : "absent";
    printf("{\"inputEntries\":2,\"outputEntries\":%lu,\"omniOnly\":true,\"systemRootMatch\":true,"
           "\"processorArchitecture\":\"%s\",\"otherEntries\":%lu,\"parentNativeArm64\":true,\"childNativeArm64\":true}\n",
           count, architecture, count - (has_arch ? 3u : 2u));
    return 0;
}

#endif
