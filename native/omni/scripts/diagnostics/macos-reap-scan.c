// Hosted Darwin diagnostic. This measures inventory cost and has no K4 verdict.
#include <errno.h>
#include <fcntl.h>
#include <inttypes.h>
#include <libproc.h>
#include <limits.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/event.h>
#include <sys/proc.h>
#include <sys/proc_info.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

enum { WATCH_LIMIT = 256, SLOTS = WATCH_LIMIT * 2, PAIRS = 96 };

#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
static const unsigned int reap_note = NOTE_REAP;
#pragma clang diagnostic pop

struct watch_slot {
    pid_t pid;
    bool active;
};

struct watches {
    int fd;
    unsigned active;
    struct watch_slot slots[SLOTS];
};

struct snapshot {
    pid_t *pids;
    size_t count;
};

struct members {
    pid_t leader, child;
};

struct scan {
    uint64_t ns, list_ns;
    size_t pids, getsid_calls, excluded;
    unsigned watchers, members;
    bool leader_seen, child_seen;
};

static int canary_gate = -1, session_gate = -1;
static pid_t canary_pid, session_pid;

static _Noreturn void fail(const char *what) {
    fprintf(stderr, "OMNI_REAP_ERROR %s\n", what);
    exit(EXIT_FAILURE);
}

static _Noreturn void fail_errno(const char *what) {
    fprintf(stderr, "OMNI_REAP_ERROR %s: %s\n", what, strerror(errno));
    exit(EXIT_FAILURE);
}

static pid_t await_exit(pid_t pid, int *status) {
    pid_t result;
    do {
        result = waitpid(pid, status, 0);
    } while (result < 0 && errno == EINTR);
    return result;
}

static void cleanup(void) {
    const int gates[] = {session_gate, canary_gate};
    const pid_t pids[] = {session_pid, canary_pid};
    for (size_t i = 0; i < sizeof pids / sizeof *pids; ++i) {
        if (gates[i] >= 0) {
            close(gates[i]);
        }
        if (pids[i] > 0) {
            int status;
            await_exit(pids[i], &status);
        }
    }
}

static bool transfer(int fd, void *data, size_t bytes, bool writing) {
    unsigned char *cursor = data;
    while (bytes != 0) {
        ssize_t n = writing ? write(fd, cursor, bytes) : read(fd, cursor, bytes);
        if (n < 0 && errno == EINTR) {
            continue;
        }
        if (n <= 0) {
            return false;
        }
        cursor += n;
        bytes -= (size_t)n;
    }
    return true;
}

static pid_t hold_canary(void) {
    int gate[2];
    if (pipe(gate) < 0) {
        fail_errno("canary pipe");
    }
    pid_t pid = fork();
    if (pid < 0) {
        fail_errno("fork canary");
    }
    if (pid == 0) {
        close(gate[1]);
        char ready;
        if (!transfer(gate[0], &ready, sizeof ready, false) || ready != 'x') {
            _exit(2);
        }
        close(gate[0]);
        execl("/usr/bin/true", "true", (char *)NULL);
        _exit(3);
    }
    close(gate[0]);
    canary_gate = gate[1];
    canary_pid = pid;
    return pid;
}

static struct snapshot snapshot(void) {
    const int hint = proc_listallpids(NULL, 0);
    if (hint <= 0) {
        fail("could not count processes");
    }
    for (size_t cap = (size_t)hint * 2; cap <= (size_t)INT_MAX / sizeof(pid_t); cap *= 2) {
        pid_t *pids = malloc(cap * sizeof *pids);
        if (pids == NULL) {
            fail_errno("allocate PID snapshot");
        }
        const int count = proc_listallpids(pids, (int)(cap * sizeof *pids));
        if (count <= 0 || (size_t)count > cap) {
            fail("incomplete PID snapshot");
        }
        if ((size_t)count < cap) {
            return (struct snapshot){pids, (size_t)count};
        }
        free(pids);
    }
    fail("PID snapshot exceeded the supported byte count");
}

static struct watch_slot *slot_for(struct watches *cache, pid_t pid) {
    size_t start = ((uint32_t)pid * UINT32_C(2654435761)) >> 23;
    for (size_t i = 0; i < SLOTS; ++i) {
        struct watch_slot *slot = &cache->slots[(start + i) % SLOTS];
        if (slot->pid == 0 || slot->pid == pid) {
            return slot;
        }
    }
    fail("startup watch table unexpectedly full");
}

static bool attach(struct watches *cache, pid_t pid) {
    struct kevent change, receipt;
    const struct timespec immediate = {0, 0};
    EV_SET(&change, (uintptr_t)pid, EVFILT_PROC, EV_ADD | EV_RECEIPT, reap_note, 0, NULL);
    const int n = kevent(cache->fd, &change, 1, &receipt, 1, &immediate);
    if (n != 1 || receipt.ident != (uintptr_t)pid ||
        receipt.filter != EVFILT_PROC || !(receipt.flags & EV_ERROR)) {
        fail("ambiguous watcher registration receipt");
    }
    if (receipt.data == ESRCH || receipt.data == EPERM || receipt.data == EACCES) {
        return false; // There will be no exclusion for an unobserved generation.
    }
    if (receipt.data != 0) {
        errno = (int)receipt.data;
        fail_errno("register startup watcher");
    }
    struct watch_slot *slot = slot_for(cache, pid);
    if (slot->pid != 0 || cache->active == WATCH_LIMIT) {
        fail("duplicate or excess startup watcher");
    }
    slot->pid = pid;
    slot->active = true;
    ++cache->active;
    return true;
}

static bool drain(struct watches *cache) {
    struct kevent events[WATCH_LIMIT];
    const struct timespec immediate = {0, 0};
    unsigned drained = 0;
    for (;;) {
        const int n = kevent(cache->fd, NULL, 0, events, WATCH_LIMIT, &immediate);
        if (n < 0 || drained + (unsigned)n > WATCH_LIMIT) {
            return false;
        }
        if (n == 0) {
            return true;
        }
        drained += (unsigned)n;
        for (int i = 0; i < n; ++i) {
            const struct kevent *event = &events[i];
            if (event->filter != EVFILT_PROC || event->ident == 0 || event->ident > INT_MAX ||
                (event->flags & EV_ERROR) || !(event->fflags & reap_note)) {
                return false;
            }
            struct watch_slot *slot = slot_for(cache, (pid_t)event->ident);
            if (!slot->active) {
                return false;
            }
            slot->active = false;
            --cache->active;
        }
    }
}

static struct members start_session(int inherited_kqueue) {
    int ready[2], gate[2];
    if (pipe(ready) < 0 || pipe(gate) < 0) {
        fail_errno("session control pipes");
    }
    session_pid = fork();
    if (session_pid < 0) {
        fail_errno("fork session leader");
    }
    if (session_pid == 0) {
        close(inherited_kqueue);
        close(ready[0]);
        close(gate[1]);
        const pid_t leader = setsid();
        if (leader < 0) {
            _exit(4);
        }
        const pid_t child = fork();
        if (child < 0) {
            _exit(5);
        }
        if (child == 0) {
            struct members found = {leader, getpid()};
            if (setpgid(0, 0) < 0 || !transfer(ready[1], &found, sizeof found, true)) {
                _exit(6);
            }
            close(ready[1]);
            char marker;
            ssize_t n;
            do {
                n = read(gate[0], &marker, sizeof marker);
            } while (n < 0 && errno == EINTR);
            _exit(n == 0 ? 0 : 7);
        }
        close(gate[0]);
        close(ready[1]);
        int status;
        const bool reaped = await_exit(child, &status) == child && WIFEXITED(status) && WEXITSTATUS(status) == 0;
        _exit(reaped ? 0 : 8);
    }
    close(ready[1]);
    close(gate[0]);
    session_gate = gate[1];
    struct members found;
    const bool received = transfer(ready[0], &found, sizeof found, false);
    close(ready[0]);
    if (!received || found.leader != session_pid || found.child <= 0 ||
        getsid(found.child) != found.leader || getpgid(found.child) != found.child ||
        getpgid(found.leader) != found.leader) {
        fail("missing live session and distinct process-group control");
    }
    return found;
}

static struct scan scan(struct watches *cache, struct members expected) {
    const uint64_t start = clock_gettime_nsec_np(CLOCK_UPTIME_RAW);
    struct snapshot snap = snapshot();
    struct scan result = {.list_ns = clock_gettime_nsec_np(CLOCK_UPTIME_RAW) - start, .pids = snap.count};
    const bool exclusions = cache != NULL && cache->active > 0 && drain(cache);
    if (cache != NULL && !exclusions) {
        cache->active = 0;
    }
    result.watchers = exclusions ? cache->active : 0;
    for (size_t i = 0; i < snap.count; ++i) {
        const pid_t pid = snap.pids[i];
        if (pid <= 0) {
            continue;
        }
        if (exclusions && slot_for(cache, pid)->active) {
            ++result.excluded;
            continue;
        }
        ++result.getsid_calls;
        const pid_t sid = getsid(pid);
        if (sid < 0 && errno != ESRCH) {
            fail_errno("inspect PID session");
        }
        if (sid != expected.leader) {
            continue;
        }
        struct proc_bsdshortinfo info;
        if (proc_pidinfo(pid, PROC_PIDT_SHORTBSDINFO, 0, &info, (int)sizeof info) != (int)sizeof info ||
            info.pbsi_pid != (uint32_t)pid || info.pbsi_status == SZOMB) {
            fail("incomplete or changed live session member");
        }
        ++result.getsid_calls;
        if (getsid(pid) != expected.leader) {
            fail("session identity changed during inspection");
        }
        ++result.members;
        result.leader_seen |= pid == expected.leader && info.pbsi_pgid == (uint32_t)expected.leader;
        result.child_seen |= pid == expected.child && info.pbsi_pgid == (uint32_t)expected.child;
    }
    free(snap.pids);
    result.ns = clock_gettime_nsec_np(CLOCK_UPTIME_RAW) - start;
    if (result.members != 2 || !result.leader_seen || !result.child_seen) {
        fail("session members did not match both known live PIDs");
    }
    return result;
}

static void print_row(unsigned pair, const char *arm, const struct scan row) {
    printf("%u,%s,%" PRIu64 ",%zu,%zu,%zu,%u,%u,%" PRIu64 "\n",
           pair, arm, row.ns, row.pids, row.getsid_calls, row.excluded, row.watchers, row.members, row.list_ns);
}

int main(int argc, char **argv) {
    (void)argv;
    if (argc != 1 || getenv("GITHUB_ACTIONS") == NULL || strcmp(getenv("GITHUB_ACTIONS"), "true") != 0) {
        fail("run the no-argument control on a hosted macOS runner");
    }
    if (atexit(cleanup) != 0) {
        fail("register child cleanup");
    }
    alarm(30);
    const pid_t control = hold_canary();
    const uint64_t seed_start = clock_gettime_nsec_np(CLOCK_UPTIME_RAW);
    struct watches cache = {.fd = kqueue()};
    if (cache.fd < 0 || fcntl(cache.fd, F_SETFD, FD_CLOEXEC) < 0) {
        fail_errno("create close-on-exec watcher");
    }
    struct snapshot seed = snapshot();
    if (!attach(&cache, control)) {
        fail("could not attach to the live startup canary");
    }
    for (size_t i = 0; i < seed.count && cache.active < WATCH_LIMIT; ++i) {
        const pid_t pid = seed.pids[i];
        if (pid > 1 && pid != control) {
            attach(&cache, pid);
        }
    }
    free(seed.pids);
    const uint64_t seed_ns = clock_gettime_nsec_np(CLOCK_UPTIME_RAW) - seed_start;
    fprintf(stderr, "OMNI_REAP_CONTROL startup ns=%" PRIu64 " pids=%zu watchers=%u\n", seed_ns, seed.count, cache.active);

    char go = 'x';
    int status;
    if (!transfer(canary_gate, &go, sizeof go, true) || await_exit(control, &status) != control) {
        fail("canary did not finish exec and reap");
    }
    canary_pid = 0;
    close(canary_gate);
    canary_gate = -1;
    if (!WIFEXITED(status) || WEXITSTATUS(status) != 0 || !drain(&cache) || slot_for(&cache, control)->active) {
        fail("did not observe actual NOTE_REAP across exec");
    }
    fprintf(stderr, "OMNI_REAP_CONTROL exec_reap pid=%d excluded=0\n", control);

    const struct members expected = start_session(cache.fd);
    puts("pair,arm,elapsed_ns,pids,getsid_calls,excluded,watchers,members,list_ns");
    for (unsigned pair = 0; pair < PAIRS; ++pair) {
        const bool baseline_first = pair % 2 == 0;
        const struct scan first = scan(baseline_first ? NULL : &cache, expected);
        const struct scan second = scan(baseline_first ? &cache : NULL, expected);
        if ((baseline_first ? second : first).excluded == 0) {
            fail("monitored scan made no verified exclusions");
        }
        print_row(pair, baseline_first ? "baseline" : "watch", first);
        print_row(pair, baseline_first ? "watch" : "baseline", second);
    }
    if (close(cache.fd) != 0) {
        fail_errno("close diagnostic kqueue");
    }
    cache.fd = -1;
    const struct scan fallback = scan(&cache, expected);
    if (fallback.watchers != 0 || fallback.excluded != 0) {
        fail("drain error did not disable exclusions");
    }
    fprintf(stderr, "OMNI_REAP_CONTROL fallback getsid_calls=%zu members=%u excluded=0\n", fallback.getsid_calls, fallback.members);

    close(session_gate);
    session_gate = -1;
    if (await_exit(session_pid, &status) != session_pid) {
        fail_errno("reap session leader");
    }
    session_pid = 0;
    if (!WIFEXITED(status) || WEXITSTATUS(status) != 0) {
        fail("session leader did not finish after reaping its child");
    }
    fprintf(stderr, "OMNI_REAP_CONTROL cleanup leader=%d child=%d reaped=1\n", expected.leader, expected.child);
    return fflush(stdout) == 0 ? EXIT_SUCCESS : EXIT_FAILURE;
}
