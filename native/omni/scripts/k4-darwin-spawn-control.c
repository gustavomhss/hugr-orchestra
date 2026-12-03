/* Scratch-only comparison of Darwin's full and disposition-derived spawn reset sets. */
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

enum { PAIRS = 48, WARM_PAIRS = 6, BAD_DISPOSITION = 1, BAD_MASK = 2, BAD_SESSION = 4, BAD_IO = 8 };
static const short FLAGS =
    POSIX_SPAWN_SETSID | POSIX_SPAWN_SETSIGDEF | POSIX_SPAWN_SETSIGMASK | POSIX_SPAWN_CLOEXEC_DEFAULT;

static void check(int error, const char *operation) {
    if (error != 0) {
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
    /* Darwin rejects even a query for either uncatchable signal. */
    return sig != SIGKILL && sig != SIGSTOP;
}

static unsigned capture(const sigset_t *all, sigset_t *reset) {
    unsigned count = 0;
    syscheck(sigemptyset(reset), "sigemptyset reset");
    for (int sig = 1; sig < NSIG; ++sig) {
        if (!inspectable(sig) || sigismember(all, sig) != 1) continue;
        struct sigaction action;
        syscheck(sigaction(sig, NULL, &action), "sigaction read");
        if (action.sa_handler != SIG_DFL) {
            syscheck(sigaddset(reset, sig), "sigaddset reset");
            ++count;
        }
    }
    return count;
}

static uint64_t monotonic_ns(void) {
    struct timespec t;
    syscheck(clock_gettime(CLOCK_MONOTONIC, &t), "clock_gettime");
    return (uint64_t)t.tv_sec * UINT64_C(1000000000) + (uint64_t)t.tv_nsec;
}

static void pipe_cloexec(int endpoints[2]) {
    syscheck(pipe(endpoints), "pipe");
    syscheck(fcntl(endpoints[0], F_SETFD, FD_CLOEXEC), "fcntl read FD_CLOEXEC");
    syscheck(fcntl(endpoints[1], F_SETFD, FD_CLOEXEC), "fcntl write FD_CLOEXEC");
}

static void attributes(posix_spawnattr_t *attr, short flags, const sigset_t *reset) {
    sigset_t empty;
    syscheck(sigemptyset(&empty), "sigemptyset attr");
    check(posix_spawnattr_init(attr), "posix_spawnattr_init");
    check(posix_spawnattr_setflags(attr, flags), "posix_spawnattr_setflags");
    check(posix_spawnattr_setsigdefault(attr, reset), "posix_spawnattr_setsigdefault");
    check(posix_spawnattr_setsigmask(attr, &empty), "posix_spawnattr_setsigmask");
}

/* Same file actions as the pipe K4 spawn. Setup and reap stay outside the timed call. */
static uint64_t run(const char *dir, char *const args[], const posix_spawnattr_t *attr, int expected_exit) {
    int out[2], err[2];
    pipe_cloexec(out);
    pipe_cloexec(err);
    posix_spawn_file_actions_t actions;
    check(posix_spawn_file_actions_init(&actions), "posix_spawn_file_actions_init");
    check(posix_spawn_file_actions_addopen(&actions, STDIN_FILENO, "/dev/null", O_RDONLY, 0), "open /dev/null");
    check(posix_spawn_file_actions_adddup2(&actions, out[1], STDOUT_FILENO), "dup2 stdout");
    check(posix_spawn_file_actions_adddup2(&actions, err[1], STDERR_FILENO), "dup2 stderr");
    check(posix_spawn_file_actions_addchdir_np(&actions, dir), "chdir action");
    pid_t pid;
    const uint64_t start = monotonic_ns();
    const int error = posix_spawn(&pid, args[0], &actions, attr, args, environ);
    const uint64_t elapsed = monotonic_ns() - start;
    check(error, "posix_spawn");
    check(posix_spawn_file_actions_destroy(&actions), "posix_spawn_file_actions_destroy");
    syscheck(close(out[1]), "close stdout writer");
    syscheck(close(err[1]), "close stderr writer");
    int status;
    pid_t waited;
    do {
        waited = waitpid(pid, &status, 0);
    } while (waited < 0 && errno == EINTR);
    syscheck(waited, "waitpid");
    if (!WIFEXITED(status) || WEXITSTATUS(status) != expected_exit) {
        fprintf(stderr, "child status %d, expected exit %d\n", status, expected_exit);
        exit(1);
    }
    char byte;
    need(read(out[0], &byte, 1) == 0, "unexpected child stdout");
    need(read(err[0], &byte, 1) == 0, "unexpected child stderr");
    syscheck(close(out[0]), "close stdout reader");
    syscheck(close(err[0]), "close stderr reader");
    return elapsed;
}

static int inspect_child(const char *expected_dir) {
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
    char cwd[PATH_MAX], byte;
    struct stat out, err;
    if (getcwd(cwd, sizeof(cwd)) == NULL || strcmp(cwd, expected_dir) != 0 ||
        read(STDIN_FILENO, &byte, 1) != 0 ||
        fstat(STDOUT_FILENO, &out) != 0 || !S_ISFIFO(out.st_mode) ||
        fstat(STDERR_FILENO, &err) != 0 || !S_ISFIFO(err.st_mode)) {
        failure |= BAD_IO;
    }
    return failure;
}

static void handle_sigchld(int sig) { (void)sig; }

static void set_action(int sig, void (*handler)(int), int flags) {
    struct sigaction action = { .sa_handler = handler, .sa_flags = flags };
    syscheck(sigemptyset(&action.sa_mask), "sigemptyset action");
    syscheck(sigaction(sig, &action, NULL), "sigaction set");
}

static void controls(char *self, char *dir, const sigset_t *all) {
    set_action(SIGUSR1, SIG_IGN, 0);
    sigset_t mask, reset;
    syscheck(sigemptyset(&mask), "sigemptyset control");
    syscheck(sigaddset(&mask, SIGUSR2), "sigaddset control");
    syscheck(sigprocmask(SIG_BLOCK, &mask, NULL), "block control signal");
    capture(all, &reset);
    posix_spawnattr_t attr;
    char *args[] = { self, "--inspect-child", dir, NULL };
    const sigset_t *sets[] = { all, &reset, &reset, &reset };
    const short flags[] = { FLAGS, FLAGS, FLAGS & ~POSIX_SPAWN_SETSIGDEF, FLAGS & ~POSIX_SPAWN_SETSIGMASK };
    const int outcomes[] = { 0, 0, BAD_DISPOSITION, BAD_MASK };
    for (unsigned i = 0; i < sizeof(outcomes) / sizeof(outcomes[0]); ++i) {
        attributes(&attr, flags[i], sets[i]);
        run(dir, args, &attr, outcomes[i]);
        check(posix_spawnattr_destroy(&attr), "destroy control attr");
    }
}

int main(int argc, char **argv) {
    if (argc == 3 && strcmp(argv[1], "--inspect-child") == 0) return inspect_child(argv[2]);
    if (argc != 3 || !getenv("GITHUB_ACTIONS") || strcmp(getenv("GITHUB_ACTIONS"), "true") != 0) {
        fprintf(stderr, "usage on GitHub macOS runner: %s /absolute/path/to/omni-fixture /checkout/native/omni\n", argv[0]);
        return 2;
    }
    char fixture[PATH_MAX], dir[PATH_MAX], self[PATH_MAX];
    need(realpath(argv[1], fixture) && realpath(argv[2], dir) && realpath(argv[0], self), "resolve control paths");
    struct stat before, after;
    syscheck(stat(fixture, &before), "stat fixture before");
    set_action(SIGALRM, SIG_DFL, 0);
    alarm(60);
    sigset_t all, empty, reset;
    syscheck(sigfillset(&all), "sigfillset");
    syscheck(sigemptyset(&empty), "sigemptyset");
    syscheck(sigprocmask(SIG_SETMASK, &empty, NULL), "clear parent mask");
    const int ignored[] = { SIGPIPE, SIGINT, SIGHUP, SIGTERM };
    for (unsigned i = 0; i < sizeof(ignored) / sizeof(ignored[0]); ++i) set_action(ignored[i], SIG_IGN, 0);
    set_action(SIGCHLD, handle_sigchld, SA_RESTART | SA_NOCLDSTOP);
    const unsigned reduced = capture(&all, &reset);
    need(reduced > 0 && reduced < NSIG - 1, "distinct signal reset sets");

    int cputype, translated = 0;
    size_t length = sizeof(cputype);
    syscheck(sysctlbyname("hw.cputype", &cputype, &length, NULL, 0), "hw.cputype");
    length = sizeof(translated);
    if (sysctlbyname("sysctl.proc_translated", &translated, &length, NULL, 0) < 0 && errno != ENOENT) {
        check(errno, "sysctl.proc_translated");
    }
    printf("qualifying=false cputype=%d translated=%d flags=%#x full=%#x reduced=%#x reduced_count=%u "
           "fixture_dev=%ju fixture_inode=%ju fixture_size=%jd\n",
           cputype, translated, (unsigned)FLAGS, (unsigned)all, (unsigned)reset, reduced,
           (uintmax_t)before.st_dev, (uintmax_t)before.st_ino, (intmax_t)before.st_size);
    posix_spawnattr_t full, narrow;
    attributes(&full, FLAGS, &all);
    attributes(&narrow, FLAGS, &reset);
    char *args[] = { fixture, "exit=0", NULL };
    puts("pair,first,full_ns,reduced_ns");
    for (unsigned i = 0; i < WARM_PAIRS + PAIRS; ++i) {
        uint64_t full_ns, reduced_ns;
        if (i % 2 == 0) {
            full_ns = run(dir, args, &full, 0);
            reduced_ns = run(dir, args, &narrow, 0);
        } else {
            reduced_ns = run(dir, args, &narrow, 0);
            full_ns = run(dir, args, &full, 0);
        }
        if (i >= WARM_PAIRS) {
            printf("%u,%s,%" PRIu64 ",%" PRIu64 "\n", i - WARM_PAIRS, i % 2 == 0 ? "full" : "reduced",
                   full_ns, reduced_ns);
        }
    }
    check(posix_spawnattr_destroy(&full), "destroy full attr");
    check(posix_spawnattr_destroy(&narrow), "destroy reduced attr");
    syscheck(stat(fixture, &after), "stat fixture after");
    need(before.st_dev == after.st_dev && before.st_ino == after.st_ino &&
             before.st_size == after.st_size && before.st_mtime == after.st_mtime,
         "fixture identity changed");
    controls(self, dir, &all);
    puts("controls=pass full=default reduced=default no_sigdef=ignored no_sigmask=blocked");
    return 0;
}
