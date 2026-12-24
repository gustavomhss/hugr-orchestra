//! Immutable pipe-child reset set captured after supervisor signal setup, before Ready or workers.

use crate::unix::sys;

/// Only non-default dispositions need explicit resetting; the others are already default.
/// The supervisor never changes public dispositions after setup. Worker-only masks do not affect this set.
pub(in crate::unix) struct Defaults(libc::sigset_t);

impl Defaults {
    /// Query once per supervisor, preserving every disposition and the calling thread's mask.
    pub(in crate::unix) fn capture() -> std::io::Result<Defaults> {
        // SAFETY: the sets and action are plain old data. The libc calls initialize the sets, query
        // dispositions without replacing them, and add only signals admitted by this libc's full set.
        // In particular, its internal thread signals are excluded rather than hard-coded here.
        let set = unsafe {
            let mut supported: libc::sigset_t = std::mem::zeroed();
            let mut reset: libc::sigset_t = std::mem::zeroed();
            sys::cvt(libc::sigfillset(&raw mut supported))?;
            sys::cvt(libc::sigemptyset(&raw mut reset))?;
            for signal in 1..=libc::SIGRTMAX() {
                if sys::cvt(libc::sigismember(&raw const supported, signal))? == 0 {
                    continue;
                }
                let mut action: libc::sigaction = std::mem::zeroed();
                sys::cvt(libc::sigaction(signal, std::ptr::null(), &raw mut action))?;
                if action.sa_sigaction != libc::SIG_DFL {
                    sys::cvt(libc::sigaddset(&raw mut reset, signal))?;
                }
            }
            reset
        };
        Ok(Defaults(set))
    }

    /// The complete set, borrowed unchanged by each pipe spawn.
    pub(in crate::unix) fn as_set(&self) -> &libc::sigset_t {
        &self.0
    }
}
