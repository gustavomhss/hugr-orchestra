//! Exact supervisor console identity from the pipe fixture handshake.

use super::{History, Id};
use crate::oracle::Proc;
#[cfg(any(windows, test))]
use crate::oracle::Root;

impl History {
    /// During the pipe-only fixture handshake, identify its exact supervisor and that supervisor's sole other child.
    #[cfg(any(windows, test))]
    pub fn console_candidate(&self, snap: &[Proc], fixture: Root) -> Result<(Id, Id), String> {
        if self.private_console.is_some() {
            return Err("the supervisor console handshake already ran".into());
        }
        let boot = || "the pipe fixture and its supervisor console could not be identified".to_owned();
        let fixtures: Vec<_> = snap
            .iter()
            .filter(|p| p.created != 0 && fixture.is(p.pid, p.created))
            .collect();
        let [fixture] = fixtures.as_slice() else {
            return Err(boot());
        };
        let pinned = self
            .host
            .filter(|id| snap.iter().any(|p| Id::of(p) == *id))
            .ok_or_else(boot)?;
        let supervisors: Vec<_> = snap
            .iter()
            .filter(|p| p.ppid == pinned.pid && p.name.starts_with("hugr-fabric-sup") && p.created >= pinned.created)
            .collect();
        let [supervisor] = supervisors.as_slice() else {
            return Err(boot());
        };
        let sup = Id::of(supervisor);
        if !self.is_supervisor(sup) || self.parent(Id::of(fixture)) != Some(sup) {
            return Err(boot());
        }
        let children: Vec<_> = snap
            .iter()
            .filter(|p| p.pid != fixture.pid && self.parent(Id::of(p)) == Some(sup))
            .collect();
        let [console] = children.as_slice() else {
            return Err(boot());
        };
        if console.created == 0
            || console.created > fixture.created
            || !console.name.eq_ignore_ascii_case("conhost.exe")
        {
            return Err(boot());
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
