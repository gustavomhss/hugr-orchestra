/* Hosted diagnosis only. Every timed child runs the unmodified K4 fixture and inherits the same environment. */
#define _DARWIN_C_SOURCE 1
#include <errno.h>
#include <fcntl.h>
#include <inttypes.h>
#include <limits.h>
#include <signal.h>
#include <spawn.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/sysctl.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

extern char **environ;

enum { PAIRS = 48, WARM_PAIRS = 8 };
enum { BAD_DISPOSITION = 1, BAD_MASK = 2, BAD_SESSION = 4, BAD_FD = 8, BAD_IO = 16 };
enum kind { FULL, NARROW, NO_SIGDEF, NO_SIGMASK, NO_SETSID, NO_CLOEXEC, INHERIT_CWD, OPEN_STDIN,
            INHERIT_STDOUT, INHERIT_STDERR, VARIANTS };

static const short flags =
    POSIX_SPAWN_SETSID | POSIX_SPAWN_SETSIGDEF | POSIX_SPAWN_SETSIGMASK | POSIX_SPAWN_CLOEXEC_DEFAULT;
static const char *const names[VARIANTS] = {
    "full", "narrow-sigdef", "without-sigdef", "without-sigmask", "without-setsid", "without-cloexec-default",
    "inherited-cwd", "parent-open-stdin", "inherited-stdout", "inherited-stderr",
};
static const int expected[VARIANTS] = { 0, 0, BAD_DISPOSITION, BAD_MASK, BAD_SESSION, BAD_FD, 0, 0, 0, 0 };

static volatile sig_atomic_t active_pid, timed_out;
static sigset_t all_signals, narrow_signals, empty_mask;

static void check(int error, const char *operation) {
    if (error) {
        fprintf(stderr, "%s: %s\n", operation, strerror(error));
        exit(1);
    }
}

static void syscheck(int status, const char *operation) {
    if (status < 0) check(errno, operation);
}

static void need(int condition, const char *operation) {
    if (!condition) check(EINVAL, operation);
}

static int inspectable(int sig) {
    return sig != SIGKILL && sig != SIGSTOP;
}

static uint64_t now_ns(void) {
    struct timespec now;
    syscheck(clock_gettime(CLOCK_MONOTONIC, &now), "clock_gettime");
    return (uint64_t)now.tv_sec * UINT64_C(1000000000) + (uint64_t)now.tv_nsec;
}

static void set_action(int sig, void (*handler)(int), int flags_value) {
    struct sigaction action = { .sa_handler = handler, .sa_flags = flags_value };
    syscheck(sigemptyset(&action.sa_mask), "sigemptyset action");
    syscheck(sigaction(sig, &action, NULL), "sigaction set");
}

static void on_alarm(int sig) {
    (void)sig;
    const int saved_errno = errno;
    timed_out = 1;
    const pid_t pid = (pid_t)active_pid;
    if (pid > 0) (void)kill(pid, SIGKILL);
    errno = saved_errno;
}

static void on_sigchld(int sig) { (void)sig; }

static void signals(void) {
    syscheck(sigfillset(&all_signals), "sigfillset");
    syscheck(sigemptyset(&narrow_signals), "sigemptyset narrow");
    syscheck(sigemptyset(&empty_mask), "sigemptyset mask");
    syscheck(sigprocmask(SIG_SETMASK, &empty_mask, NULL), "mirror supervisor mask");
    const int ignored[] = { SIGPIPE, SIGINT, SIGHUP, SIGTERM };
    for (size_t i = 0; i < sizeof(ignored) / sizeof(ignored[0]); ++i) set_action(ignored[i], SIG_IGN, 0);
    set_action(SIGCHLD, on_sigchld, SA_RESTART | SA_NOCLDSTOP);
    for (int sig = 1; sig < NSIG; ++sig) {
        if (!inspectable(sig) || sigismember(&all_signals, sig) != 1) continue;
        struct sigaction action;
        syscheck(sigaction(sig, NULL, &action), "sigaction query");
        if (action.sa_handler != SIG_DFL) syscheck(sigaddset(&narrow_signals, sig), "add reset signal");
    }
    set_action(SIGALRM, on_alarm, 0);
}

static void attributes(posix_spawnattr_t *attr, enum kind variant) {
    short spawn_flags = flags;
    switch (variant) {
        case NO_SIGDEF: spawn_flags &= ~POSIX_SPAWN_SETSIGDEF; break;
        case NO_SIGMASK: spawn_flags &= ~POSIX_SPAWN_SETSIGMASK; break;
        case NO_SETSID: spawn_flags &= ~POSIX_SPAWN_SETSID; break;
        case NO_CLOEXEC: spawn_flags &= ~POSIX_SPAWN_CLOEXEC_DEFAULT; break;
        default: break;
    }
    check(posix_spawnattr_init(attr), "posix_spawnattr_init");
    check(posix_spawnattr_setflags(attr, spawn_flags), "posix_spawnattr_setflags");
    check(posix_spawnattr_setsigdefault(attr, variant == NARROW ? &narrow_signals : &all_signals),
          "posix_spawnattr_setsigdefault");
    check(posix_spawnattr_setsigmask(attr, &empty_mask), "posix_spawnattr_setsigmask");
}

static void pipe_cloexec(int endpoints[2]) {
    syscheck(pipe(endpoints), "pipe");
    syscheck(fcntl(endpoints[0], F_SETFD, FD_CLOEXEC), "pipe read cloexec");
    syscheck(fcntl(endpoints[1], F_SETFD, FD_CLOEXEC), "pipe write cloexec");
}

static void action_output(posix_spawn_file_actions_t *actions, int writer, int slot, int inherit) {
    if (inherit) {
        check(posix_spawn_file_actions_addinherit_np(actions, slot), "inherit pipe");
    } else {
        check(posix_spawn_file_actions_adddup2(actions, writer, slot), "dup2 pipe");
    }
}

struct sample {
    int spawn_error, status, timeout, io;
    pid_t pid;
    uint64_t setup_ns, spawn_ns, restore_ns;
};

static int has_output(int fd, char expected_byte) {
    char bytes[2];
    syscheck(fcntl(fd, F_SETFL, O_NONBLOCK), "make drained fixture pipe nonblocking");
    const ssize_t count = read(fd, bytes, sizeof(bytes));
    if (expected_byte == '\0') return count == 0;
    return count == 1 && bytes[0] == expected_byte && read(fd, bytes, 1) == 0;
}

static struct sample run(const char *cwd, char *const args[], enum kind variant, int inspect) {
    struct sample sample = { .status = -1 };
    int out[2], err[2];
    pipe_cloexec(out);
    pipe_cloexec(err);
    const uint64_t setup = now_ns();
    posix_spawnattr_t attr;
    attributes(&attr, variant);
    posix_spawn_file_actions_t actions;
    check(posix_spawn_file_actions_init(&actions), "posix_spawn_file_actions_init");
    int null_fd = -1, saved_slot = -1, saved_flags = 0, slot = -1;
    if (variant == OPEN_STDIN) {
        null_fd = open("/dev/null", O_RDONLY | O_CLOEXEC);
        syscheck(null_fd, "open /dev/null in parent");
        check(posix_spawn_file_actions_adddup2(&actions, null_fd, STDIN_FILENO), "dup2 stdin");
    } else {
        check(posix_spawn_file_actions_addopen(&actions, STDIN_FILENO, "/dev/null", O_RDONLY, 0), "open /dev/null action");
    }
    action_output(&actions, out[1], STDOUT_FILENO, variant == INHERIT_STDOUT);
    action_output(&actions, err[1], STDERR_FILENO, variant == INHERIT_STDERR);
    if (variant != INHERIT_CWD) check(posix_spawn_file_actions_addchdir_np(&actions, cwd), "chdir action");
    if (variant == INHERIT_STDOUT || variant == INHERIT_STDERR) {
        /* Standalone single-threaded process. Lend this exact pipe on the target descriptor for one call. */
        slot = variant == INHERIT_STDOUT ? STDOUT_FILENO : STDERR_FILENO;
        saved_flags = fcntl(slot, F_GETFD);
        syscheck(saved_flags, "get parent stdio flags");
        saved_slot = fcntl(slot, F_DUPFD_CLOEXEC, 3);
        syscheck(saved_slot, "save parent stdio");
        syscheck(dup2(slot == STDOUT_FILENO ? out[1] : err[1], slot), "lend parent stdio");
    }
    const uint64_t start = now_ns();
    sample.spawn_error = posix_spawn(&sample.pid, args[0], &actions, &attr, args, environ);
    const uint64_t end = now_ns();
    if (slot >= 0) {
        syscheck(dup2(saved_slot, slot), "restore parent stdio");
        syscheck(fcntl(slot, F_SETFD, saved_flags), "restore parent stdio flags");
        syscheck(close(saved_slot), "close parent stdio copy");
    }
    if (null_fd >= 0) syscheck(close(null_fd), "close parent null");
    check(posix_spawn_file_actions_destroy(&actions), "destroy actions");
    check(posix_spawnattr_destroy(&attr), "destroy attributes");
    sample.setup_ns = start - setup;
    sample.spawn_ns = end - start;
    sample.restore_ns = now_ns() - end;
    syscheck(close(out[1]), "close stdout writer");
    syscheck(close(err[1]), "close stderr writer");
    if (!sample.spawn_error) {
        active_pid = sample.pid;
        timed_out = 0;
        alarm(5);
        /* Keep the PID reserved until the timeout handler no longer owns it. */
        siginfo_t exit_info = { 0 };
        int observed;
        do {
            observed = waitid(P_PID, (id_t)sample.pid, &exit_info, WEXITED | WNOWAIT);
        } while (observed < 0 && errno == EINTR);
        alarm(0);
        active_pid = 0;
        sample.timeout = timed_out;
        syscheck(observed, "waitid");
        need(exit_info.si_pid == sample.pid, "waitid fixture pid");
        pid_t waited;
        do {
            waited = waitpid(sample.pid, &sample.status, 0);
        } while (waited < 0 && errno == EINTR);
        syscheck(waited, "waitpid");
        const int stdout_ok = has_output(out[0], inspect ? 'O' : '\0');
        const int stderr_ok = has_output(err[0], inspect ? 'E' : '\0');
        sample.io = stdout_ok && stderr_ok;
    }
    syscheck(close(out[0]), "close stdout reader");
    syscheck(close(err[0]), "close stderr reader");
    return sample;
}

static void checked_sample(struct sample sample, int code) {
    check(sample.spawn_error, "posix_spawn");
    need(!sample.timeout, "fixture wait timeout");
    if (!WIFEXITED(sample.status) || WEXITSTATUS(sample.status) != code) {
        fprintf(stderr, "child %d status %d, expected exit %d\n", sample.pid, sample.status, code);
        exit(1);
    }
    need(sample.io, "unexpected fixture stdout/stderr");
}

static int inspect_child(const char *cwd, const char *fd_string) {
    int failure = 0;
    sigset_t mask;
    syscheck(sigprocmask(SIG_SETMASK, NULL, &mask), "read child mask");
    for (int sig = 1; sig < NSIG; ++sig) {
        if (sigismember(&mask, sig) == 1) failure |= BAD_MASK;
        if (!inspectable(sig)) continue;
        struct sigaction action;
        syscheck(sigaction(sig, NULL, &action), "read child disposition");
        if (action.sa_handler != SIG_DFL) failure |= BAD_DISPOSITION;
    }
    if (getsid(0) != getpid()) failure |= BAD_SESSION;
    if (fcntl(atoi(fd_string), F_GETFD) != -1 || errno != EBADF) failure |= BAD_FD;
    char actual[PATH_MAX], byte;
    if (!getcwd(actual, sizeof(actual)) || strcmp(actual, cwd) != 0 ||
        read(STDIN_FILENO, &byte, 1) != 0 ||
        write(STDOUT_FILENO, "O", 1) != 1 ||
        write(STDERR_FILENO, "E", 1) != 1) {
        failure |= BAD_IO;
    }
    return failure;
}

static void controls(char *self, char *cwd, char *cwd_real) {
    /* A deliberate blocked signal and inheritable descriptor make these negative controls observable. */
    sigset_t blocked;
    syscheck(sigemptyset(&blocked), "empty control mask");
    syscheck(sigaddset(&blocked, SIGUSR2), "add control signal");
    syscheck(sigprocmask(SIG_BLOCK, &blocked, NULL), "block control signal");
    int base = open("/dev/null", O_RDONLY | O_CLOEXEC);
    syscheck(base, "open control descriptor");
    int fd = fcntl(base, F_DUPFD, 32);
    syscheck(fd, "make inheritable control descriptor");
    char fd_string[32];
    snprintf(fd_string, sizeof(fd_string), "%d", fd);
    char *args[] = { self, "--inspect-child", cwd_real, fd_string, NULL };
    for (int variant = FULL; variant < VARIANTS; ++variant) {
        struct sample sample = run(cwd, args, (enum kind)variant, 1);
        printf("# control,%s,pid=%d,status=%d,expected=%d,io=%d\n",
               names[variant], sample.pid, sample.status, expected[variant], sample.io);
        checked_sample(sample, expected[variant]);
    }
    syscheck(close(fd), "close control descriptor");
    syscheck(close(base), "close base control descriptor");
    syscheck(sigprocmask(SIG_SETMASK, &empty_mask, NULL), "restore supervisor mask");
}

static void measure(char *fixture, const char *cwd) {
    char *args[] = { fixture, "exit=0", NULL };
    puts("pair,warm,comparison,arm,order,pid,setup_ns,spawn_ns,restore_ns,spawn_errno,wait_status,timeout,io");
    for (int pair = 0; pair < PAIRS; ++pair) {
        for (int offset = 0; offset < VARIANTS - 1; ++offset) {
            const int other = 1 + (offset + pair) % (VARIANTS - 1);
            const int alternate = (pair + other) % 2;
            for (int order = 0; order < 2; ++order) {
                const enum kind variant = (order == alternate) ? FULL : (enum kind)other;
                struct sample sample = run(cwd, args, variant, 0);
                printf("%d,%d,%s,%s,%d,%d,%" PRIu64 ",%" PRIu64 ",%" PRIu64 ",%d,%d,%d,%d\n",
                       pair, pair < WARM_PAIRS, names[other], names[variant], order, sample.pid,
                       sample.setup_ns, sample.spawn_ns, sample.restore_ns, sample.spawn_error,
                       sample.status, sample.timeout, sample.io);
                checked_sample(sample, 0);
            }
        }
    }
}

int main(int argc, char **argv) {
    if (argc == 4 && strcmp(argv[1], "--inspect-child") == 0) return inspect_child(argv[2], argv[3]);
    if (argc != 3 || argv[1][0] != '/' || argv[2][0] != '/' ||
        !getenv("GITHUB_ACTIONS") || strcmp(getenv("GITHUB_ACTIONS"), "true") != 0) {
        fprintf(stderr, "usage on GitHub macOS runner: %s /absolute/omni-fixture /absolute/checkout/native/omni\n", argv[0]);
        return 2;
    }
    need(setvbuf(stdout, NULL, _IOLBF, 0) == 0, "line-buffer receipt");
    char cwd_real[PATH_MAX], self[PATH_MAX];
    need(realpath(argv[2], cwd_real) && realpath(argv[0], self), "resolve diagnostic paths");
    struct stat before, after;
    syscheck(stat(argv[1], &before), "stat fixture before");
    syscheck(chdir(argv[2]), "match parent and requested cwd");
    signals();
    int translated = 0;
    size_t length = sizeof(translated);
    if (sysctlbyname("sysctl.proc_translated", &translated, &length, NULL, 0) < 0 && errno != ENOENT) {
        check(errno, "sysctl.proc_translated");
    }
    need(translated == 0, "native process required");
#if defined(__arm64__)
    const char *arch = "arm64";
#elif defined(__x86_64__)
    const char *arch = "x64";
#else
#error "unsupported Darwin architecture"
#endif
    size_t env_count = 0;
    for (char **entry = environ; *entry; ++entry) ++env_count;
    printf("# qualifying=false,arch=%s,flags=%#x,env_count=%zu,fixture_dev=%ju,fixture_inode=%ju,fixture_size=%jd\n",
           arch, (unsigned)flags, env_count, (uintmax_t)before.st_dev, (uintmax_t)before.st_ino,
           (intmax_t)before.st_size);
    controls(self, argv[2], cwd_real);
    measure(argv[1], argv[2]);
    syscheck(stat(argv[1], &after), "stat fixture after");
    need(before.st_dev == after.st_dev && before.st_ino == after.st_ino &&
         before.st_size == after.st_size && before.st_mtime == after.st_mtime, "fixture identity changed");
    printf("# complete,comparisons=%d,pairs_each=%d,warm_each=%d,total_calls=%d\n",
           VARIANTS - 1, PAIRS, WARM_PAIRS, 2 * PAIRS * (VARIANTS - 1));
    return 0;
}
