//! Linux pipe roots reset inherited realtime dispositions and masks using each supervisor's own snapshot.
#![cfg(target_os = "linux")]
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

mod common;

use std::os::unix::process::CommandExt;
use std::process::Command;

use common::host::{Cmd, Host, Lines, T, wait_child};
use common::os;
use fabric_proto::{Exit, Msg};

fn selected_signals() -> [i32; 5] {
    [
        libc::SIGUSR1,
        libc::SIGUSR2,
        libc::SIGCHLD,
        libc::SIGRTMIN() + 1,
        libc::SIGRTMAX(),
    ]
}

/// A real post-exec probe; the existing `info` role only inspects signals below 32.
#[test]
fn role() {
    if std::env::var(common::role::VAR).as_deref() != Ok("signal-probe") {
        common::role::main();
        return;
    }
    // SAFETY: queries only; every action and mask output points to live local storage.
    unsafe {
        let mut mask: libc::sigset_t = std::mem::zeroed();
        assert_eq!(libc::sigprocmask(libc::SIG_BLOCK, std::ptr::null(), &raw mut mask), 0);
        for signal in selected_signals() {
            let mut action: libc::sigaction = std::mem::zeroed();
            assert_eq!(libc::sigaction(signal, std::ptr::null(), &raw mut action), 0);
            let disposition = match action.sa_sigaction {
                libc::SIG_DFL => 0,
                libc::SIG_IGN => 1,
                _ => 2,
            };
            let blocked = libc::sigismember(&raw const mask, signal);
            assert!(blocked >= 0);
            common::role::say(&format!("SIGNAL {signal} {disposition} {blocked}"));
        }
        let mut blocked = 0;
        for signal in 1..=libc::SIGRTMAX() {
            let member = libc::sigismember(&raw const mask, signal);
            assert!(member >= 0);
            blocked += member;
        }
        common::role::say(&format!("BLOCKED {blocked}"));
    }
    std::process::exit(0);
}

fn inherited_state(command: &mut Command, ignored: &[i32]) {
    os::hostile(command);
    let ignored = ignored.to_vec();
    let realtime = [libc::SIGRTMIN() + 1, libc::SIGRTMAX()];
    // SAFETY: the hook changes only the forked test process, using async-signal-safe calls and locals.
    unsafe {
        command.pre_exec(move || {
            let mut action: libc::sigaction = std::mem::zeroed();
            let mut blocked: libc::sigset_t = std::mem::zeroed();
            if libc::sigemptyset(&raw mut action.sa_mask) != 0 || libc::sigemptyset(&raw mut blocked) != 0 {
                return Err(std::io::Error::last_os_error());
            }
            // Make the two realtime inputs distinct even if the test runner inherited an ignore.
            for signal in realtime {
                if libc::sigaction(signal, &raw const action, std::ptr::null_mut()) != 0 {
                    return Err(std::io::Error::last_os_error());
                }
            }
            action.sa_sigaction = libc::SIG_IGN;
            for &signal in &ignored {
                if libc::sigaction(signal, &raw const action, std::ptr::null_mut()) != 0
                    || libc::sigaddset(&raw mut blocked, signal) != 0
                {
                    return Err(std::io::Error::last_os_error());
                }
            }
            if libc::sigprocmask(libc::SIG_BLOCK, &raw const blocked, std::ptr::null_mut()) != 0 {
                return Err(std::io::Error::last_os_error());
            }
            Ok(())
        });
    }
}

fn proc_mask(pid: u32, name: &str) -> u64 {
    let status = std::fs::read_to_string(format!("/proc/{pid}/status")).unwrap();
    let value = status.lines().find_map(|line| line.strip_prefix(name)).unwrap();
    u64::from_str_radix(value.trim(), 16).unwrap()
}

fn contains(mask: u64, signal: i32) -> bool {
    mask & (1u64 << (signal - 1)) != 0
}

fn assert_default_child(host: &mut Host) {
    let child = host.spawn(&Cmd::role("signal-probe"));
    let lines = child.out.rest();
    for signal in selected_signals() {
        assert!(lines.contains(&format!("SIGNAL {signal} 0 0")), "{lines:?}");
    }
    assert!(lines.contains(&"BLOCKED 0".to_owned()), "{lines:?}");
    assert_eq!(host.exited(child.id), Exit::Code(0));
}

#[test]
fn repeated_pipe_children_reset_realtime_signals_without_changing_the_supervisor() {
    let signals = selected_signals();
    let mut host = Host::start_with(|command| inherited_state(command, &signals));
    let ignored = proc_mask(host.sup.id(), "SigIgn:");
    for signal in [libc::SIGPIPE, libc::SIGINT, libc::SIGHUP, libc::SIGTERM] {
        assert!(contains(ignored, signal));
    }
    for signal in signals.into_iter().filter(|&signal| signal != libc::SIGCHLD) {
        assert!(contains(ignored, signal));
    }
    assert!(!contains(ignored, libc::SIGCHLD));
    assert!(contains(proc_mask(host.sup.id(), "SigCgt:"), libc::SIGCHLD));
    for _ in 0..3 {
        assert_default_child(&mut host);
    }

    // Observe creates the real worker; a later spawn still uses the same immutable reset set.
    let mut held = host.spawn(&Cmd::new("/bin/cat", &[]).stdin());
    let req = host.req();
    host.send(&Msg::Observe { req, id: held.id }, &[]);
    let root_pid = u32::try_from(held.pid).unwrap();
    match host.recv() {
        Some(Msg::Processes { req: r, id, list }) => {
            assert_eq!((r, id), (req, held.id));
            assert!(list.iter().any(|process| process.pid == root_pid));
        }
        other => panic!("expected a complete observation, got {other:?}"),
    }
    drop(held.stdin.take());
    assert_eq!(host.exited(held.id), Exit::Code(0));
    assert_default_child(&mut host);
    assert_eq!(proc_mask(host.sup.id(), "SigIgn:"), ignored);
    assert!(contains(proc_mask(host.sup.id(), "SigCgt:"), libc::SIGCHLD));
    assert!(host.close().success());

    // Negative control: this same post-exec probe really sees inherited ignores and blocked RT signals.
    let mut command = Cmd::role("signal-probe").std();
    inherited_state(&mut command, &signals);
    let mut child = command.spawn().unwrap();
    let lines = Lines::new(child.stdout.take().unwrap()).rest();
    assert!(wait_child(&mut child, T).unwrap().success());
    for signal in signals {
        assert!(lines.contains(&format!("SIGNAL {signal} 1 1")), "{lines:?}");
    }
    assert!(!lines.contains(&"BLOCKED 0".to_owned()));
}

#[test]
fn each_supervisor_captures_its_own_inherited_realtime_dispositions() {
    let realtime = [libc::SIGRTMIN() + 1, libc::SIGRTMAX()];
    for signal in realtime {
        let mut host = Host::start_with(|command| inherited_state(command, &[signal]));
        let ignored = proc_mask(host.sup.id(), "SigIgn:");
        for candidate in realtime {
            assert_eq!(contains(ignored, candidate), candidate == signal);
        }
        assert_default_child(&mut host);
        assert_default_child(&mut host);
        assert_eq!(proc_mask(host.sup.id(), "SigIgn:"), ignored);
        assert!(host.close().success());
    }
}
