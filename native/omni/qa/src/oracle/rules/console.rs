//! Exact supervisor console identity from the pipe fixture handshake.

use super::{History, Id};
use crate::oracle::Proc;
#[cfg(any(windows, test))]
use crate::oracle::{Root, STAMP};

impl History {
    /// During the pipe-only fixture handshake, identify its exact supervisor and that supervisor's sole other child.
    #[cfg(any(windows, test))]
    pub fn console_candidate(&self, snap: &[Proc], fixture: Root) -> Result<(Id, Id), String> {
        if self.private_console.is_some() {
            return Err("the supervisor console handshake already ran".into());
        }
        let fixtures: Vec<_> = snap
            .iter()
            .filter(|p| p.created != 0 && fixture.is(p.pid, p.created))
            .collect();
        let [fixture] = fixtures.as_slice() else {
            let observed: Vec<_> = snap
                .iter()
                .filter(|p| p.pid == fixture.pid)
                .map(|p| p.created)
                .collect();
            return Err(format!(
                "console diagnostic: fixture PID {} outside accepted window {}..={} (from={}), observed FILETIMEs {observed:?}",
                fixture.pid,
                fixture.from.saturating_sub(STAMP),
                fixture.to,
                fixture.from
            ));
        };
        let pinned = self
            .host
            .filter(|id| snap.iter().any(|p| Id::of(p) == *id))
            .ok_or_else(|| format!("console diagnostic: no live host anchor {:?}", self.host))?;
        let supervisors: Vec<_> = snap
            .iter()
            .filter(|p| p.ppid == pinned.pid && p.name.starts_with("hugr-omni-sup") && p.created >= pinned.created)
            .collect();
        let [supervisor] = supervisors.as_slice() else {
            return Err(format!(
                "console diagnostic: host {pinned:?} has {} supervisor candidates {:?}",
                supervisors.len(),
                supervisors.iter().map(|p| Id::of(p)).collect::<Vec<_>>()
            ));
        };
        let sup = Id::of(supervisor);
        if !self.is_supervisor(sup) || self.parent(Id::of(fixture)) != Some(sup) {
            return Err(format!(
                "console diagnostic: fixture PID {} has parent {:?}, expected supervisor {sup:?}, recorded_supervisor={}",
                fixture.pid,
                self.parent(Id::of(fixture)),
                self.is_supervisor(sup)
            ));
        }
        let children: Vec<_> = snap
            .iter()
            .filter(|p| p.pid != fixture.pid && self.parent(Id::of(p)) == Some(sup))
            .collect();
        let [console] = children.as_slice() else {
            let identities: Vec<_> = children.iter().map(|p| Id::of(p)).collect();
            return Err(format!(
                "console diagnostic: supervisor {sup:?} has {} non-fixture child identities {identities:?}",
                children.len()
            ));
        };
        if console.created == 0
            || console.created > fixture.created
            || !console.name.eq_ignore_ascii_case("conhost.exe")
        {
            return Err(format!(
                "console diagnostic: expected one conhost with FILETIME no later than {}, observed {:?}, is_conhost={}",
                fixture.created,
                Id::of(console),
                console.name.eq_ignore_ascii_case("conhost.exe")
            ));
        }
        Ok((sup, Id::of(console)))
    }

    /// Record only the console identity whose image was confirmed while the fixture was held.
    #[cfg(any(windows, test))]
    pub fn pin_console(&mut self, supervisor: Id, console: Id) {
        self.private_console = Some((supervisor, console));
    }

    /// An unobserved console or a different supervisor generation makes scoped cleanup unsafe.
    pub fn require_console(&self, snap: &[Proc], final_check: bool) -> Result<(), String> {
        let Some((supervisor, console)) = self.private_console else {
            return Err("the supervisor console handshake did not complete".into());
        };
        let alive = |id| snap.iter().any(|p| Id::of(p) == id);
        if self.console_generation_changed || (!final_check && (!alive(supervisor) || !alive(console))) {
            return Err("the observed supervisor console generation ended or changed".into());
        }
        Ok(())
    }

    pub(super) fn is_private_console(&self, p: &Proc) -> bool {
        self.private_console.is_some_and(|(_, console)| Id::of(p) == console)
    }
}
