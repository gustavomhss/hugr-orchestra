// CI-only native observer. Never linked into or injected into the installed application.
#import <AppKit/AppKit.h>
#include <libproc.h>
#include <sys/proc_info.h>
#include <sys/proc.h>
#include <sys/sysctl.h>
#include <sys/param.h>
#include <errno.h>
#include <unistd.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static void output(id value) {
  NSError *error = nil;
  NSData *data = [NSJSONSerialization dataWithJSONObject:value options:0 error:&error];
  if (!data) { fprintf(stderr, "JSON encoding failed\n"); exit(2); }
  fwrite(data.bytes, 1, data.length, stdout);
  fputc('\n', stdout);
}

static NSString *birth(struct proc_bsdinfo info) {
  return [NSString stringWithFormat:@"%llu.%06llu", info.pbi_start_tvsec, info.pbi_start_tvusec];
}

static NSDictionary *arguments(pid_t pid) {
  int mib[] = { CTL_KERN, KERN_PROCARGS2, pid };
  size_t size = 0;
  if (sysctl(mib, 3, NULL, &size, NULL, 0) != 0) return @{ @"available": @NO, @"errno": @(errno) };
  char *bytes = calloc(size + 1, 1);
  if (!bytes) exit(2);
  if (sysctl(mib, 3, bytes, &size, NULL, 0) != 0) { int saved = errno; free(bytes); return @{ @"available": @NO, @"errno": @(saved) }; }
  if (size < sizeof(int)) { free(bytes); return @{ @"available": @NO, @"errno": @(EINVAL) }; }
  int argc = 0;
  memcpy(&argc, bytes, sizeof(argc));
  if (argc <= 0) { free(bytes); return @{ @"available": @NO, @"errno": @(EINVAL) }; }
  char *cursor = bytes + sizeof(argc), *end = bytes + size;
  while (cursor < end && *cursor) cursor++;
  while (cursor < end && !*cursor) cursor++;
  NSMutableArray *flags = [NSMutableArray array];
  BOOL noSandbox = NO;
  int parsed = 0;
  for (int index = 0; index < argc && cursor < end; index++) {
    size_t length = strnlen(cursor, (size_t)(end - cursor));
    if (cursor + length >= end) break;
    NSString *value = [[NSString alloc] initWithBytes:cursor length:length encoding:NSUTF8StringEncoding];
    if ([value isEqualToString:@"--no-sandbox"] || [value hasPrefix:@"--no-sandbox="] ||
        [value isEqualToString:@"--disable-sandbox"] || [value isEqualToString:@"--disable-setuid-sandbox"]) noSandbox = YES;
    if ([value isEqualToString:@"--remote-debugging-address=127.0.0.1"] ||
        [value isEqualToString:@"--remote-debugging-port=0"] || [value isEqualToString:@"--lang=en-US"]) [flags addObject:value];
    cursor += length + 1;
    parsed++;
  }
  free(bytes);
  if (parsed != argc) return @{ @"available": @NO, @"errno": @(EINVAL) };
  return @{ @"available": @YES, @"noSandbox": @(noSandbox), @"recognized": flags };
}

static NSDictionary *identity(pid_t pid) {
  struct proc_bsdinfo info = {0};
  errno = 0;
  int count = proc_pidinfo(pid, PROC_PIDTBSDINFO, 0, &info, sizeof(info));
  if (count != sizeof(info)) {
    if (errno == ESRCH) return nil;
    return @{ @"pid": @(pid), @"unknown": @YES, @"errno": @(errno), @"returnedBytes": @(count) };
  }
  char executable[PROC_PIDPATHINFO_MAXSIZE] = {0};
  int pathSize = proc_pidpath(pid, executable, sizeof(executable));
  NSString *file = pathSize > 0 ? [NSString stringWithUTF8String:executable] : @"";
  NSDictionary *flags = arguments(pid);
  struct proc_bsdinfo checked = {0};
  errno = 0;
  int checkedSize = proc_pidinfo(pid, PROC_PIDTBSDINFO, 0, &checked, sizeof(checked));
  if (checkedSize != sizeof(checked)) {
    if (errno == ESRCH) return nil;
    return @{ @"pid": @(pid), @"unknown": @YES, @"errno": @(errno), @"returnedBytes": @(checkedSize) };
  }
  if (checked.pbi_start_tvsec != info.pbi_start_tvsec || checked.pbi_start_tvusec != info.pbi_start_tvusec)
    return @{ @"pid": @(pid), @"unknown": @YES, @"reason": @"identity-changed-during-observation" };
  info = checked;
  NSString *state = info.pbi_status == SZOMB ? @"Z" : @"live";
  return @{ @"pid": @(pid), @"ppid": @(info.pbi_ppid), @"startTicks": birth(info), @"state": state,
    @"executable": file ?: @"", @"uid": @(info.pbi_uid), @"flags": flags };
}

int main(int argc, const char *argv[]) {
  @autoreleasepool {
    if (argc == 2 && strcmp(argv[1], "host") == 0) {
      int translated = 0, arm64 = 0, x86_64 = 0;
      size_t size = sizeof(translated);
      errno = 0;
      int translatedResult = sysctlbyname("sysctl.proc_translated", &translated, &size, NULL, 0);
      int translatedError = errno;
      if (translatedResult != 0 && translatedError != ENOENT) { fprintf(stderr, "translation state unavailable\n"); return 2; }
      size = sizeof(arm64);
      errno = 0;
      int arm64Result = sysctlbyname("hw.optional.arm64", &arm64, &size, NULL, 0);
      int arm64Error = errno;
      if (arm64Result != 0 && arm64Error != ENOENT) { fprintf(stderr, "native CPU unavailable\n"); return 2; }
      if (arm64 == 0) {
        size = sizeof(x86_64);
        if (sysctlbyname("hw.optional.x86_64", &x86_64, &size, NULL, 0) != 0 || x86_64 != 1) {
          fprintf(stderr, "native Intel CPU unconfirmed\n"); return 2;
        }
      }
      output(@{ @"schemaVersion": @1, @"observer": @"sysctl", @"pid": @(getpid()),
        @"arm64": @(arm64), @"arm64KeyPresent": @(arm64Result == 0), @"arm64Errno": @(arm64Error),
        @"x86_64": @(x86_64), @"x86_64Checked": @(arm64 == 0),
        @"translated": @(translated), @"translatedKeyPresent": @(translatedResult == 0), @"translatedErrno": @(translatedError) });
      return 0;
    }
    if (argc == 2 && strcmp(argv[1], "snapshot") == 0) {
      int bytes = proc_listpids(PROC_UID_ONLY, getuid(), NULL, 0);
      if (bytes <= 0) { fprintf(stderr, "proc_listpids size failed\n"); return 2; }
      int capacity = bytes + 1024 * sizeof(pid_t);
      pid_t *pids = calloc(1, (size_t)capacity);
      if (!pids) return 2;
      int used = proc_listpids(PROC_UID_ONLY, getuid(), pids, capacity);
      if (used <= 0 || used >= capacity) { free(pids); fprintf(stderr, "proc_listpids incomplete\n"); return 2; }
      NSMutableArray *rows = [NSMutableArray array];
      for (int index = 0; index < used / sizeof(pid_t); index++) {
        if (pids[index] <= 0) continue;
        NSDictionary *row = identity(pids[index]);
        if (row) [rows addObject:row];
      }
      free(pids);
      output(@{ @"schemaVersion": @1, @"observer": @"libproc", @"pid": @(getpid()), @"uid": @(getuid()), @"rows": rows });
      return 0;
    }
    if (argc == 6 && strcmp(argv[1], "quit") == 0) {
      pid_t pid = (pid_t)strtol(argv[2], NULL, 10);
      NSString *expectedBirth = [NSString stringWithUTF8String:argv[3]];
      NSString *expectedExecutable = [[NSString stringWithUTF8String:argv[4]] stringByResolvingSymlinksInPath];
      NSString *expectedBundle = [[NSString stringWithUTF8String:argv[5]] stringByResolvingSymlinksInPath];
      NSDictionary *row = identity(pid);
      NSRunningApplication *app = [NSRunningApplication runningApplicationWithProcessIdentifier:pid];
      NSString *actualBundle = app.bundleURL.path.stringByResolvingSymlinksInPath;
      NSString *actualExecutable = app.executableURL.path.stringByResolvingSymlinksInPath;
      if (!row || row[@"unknown"] || ![row[@"startTicks"] isEqual:expectedBirth] ||
          ![row[@"executable"] isEqual:expectedExecutable] || ![actualExecutable isEqual:expectedExecutable] ||
          ![actualBundle isEqual:expectedBundle] || app.terminated) {
        fprintf(stderr, "normal Quit identity mismatch\n"); return 2;
      }
      BOOL requested = [app terminate];
      output(@{ @"method": @"NSRunningApplication.terminate", @"requested": @(requested), @"pid": @(pid),
        @"birth": expectedBirth, @"bundle": actualBundle, @"executable": actualExecutable,
        @"executableArchitecture": @(app.executableArchitecture), @"scope": @"normal request only; caller independently observes termination" });
      return requested ? 0 : 1;
    }
    fprintf(stderr, "expected host, snapshot or quit pid birth executable bundle\n");
    return 2;
  }
}
