//! Schedule macOS exit inventories without putting a full process scan on each root exit.

use std::time::Instant;

use super::{PIN_MIN, Trees};
use crate::unix::BATCH;

impl Trees {
    pub(super) fn schedule_exit_scan(&mut self, scheduled: Option<Instant>, now: Instant) {
        self.pin_backoff = PIN_MIN;
        if self.host_dead.is_some() || self.map.values().any(|tree| tree.stop.is_some()) || self.admission_pressure() {
            self.next_scan = scheduled.map_or(now, |scan| scan.min(now));
            self.passive_scan_deferred = false;
            return;
        }

        let passive = now + PIN_MIN;
        if scheduled.is_none_or(|scan| passive < scan) {
            self.next_scan = passive;
            self.passive_scan_deferred = true;
        }
    }

    pub(in crate::unix) fn scan_due(&self, now: Instant) -> bool {
        now >= self.next_scan || (self.passive_scan_deferred && self.admission_pressure())
    }

    fn admission_pressure(&self) -> bool {
        // The event loop may process a full request batch before it can sweep again.
        self.map.len().saturating_add(BATCH) >= self.cap
    }
}

#[cfg(test)]
mod tests {
    use std::time::{Duration, Instant};

    use super::{BATCH, PIN_MIN, Trees};
    use crate::unix::trees::{Exec, Stopping};

    #[test]
    fn passive_exit_uses_the_earlier_scheduled_scan() {
        let now = Instant::now();
        let mut trees = Trees::new(false);
        trees.schedule_exit_scan(None, now);
        assert_eq!(trees.next_scan, now + PIN_MIN);
        let scheduled = trees.next_scan;
        trees.schedule_exit_scan(Some(scheduled), now + Duration::from_millis(1));
        assert_eq!(trees.next_scan, scheduled);

        let later = now + PIN_MIN * 3;
        trees.next_scan = later;
        trees.schedule_exit_scan(Some(later), now);
        assert_eq!(trees.next_scan, now + PIN_MIN);
        assert!(trees.passive_scan_deferred);
    }

    #[test]
    fn pressure_advances_a_deferred_scan_with_one_request_batch_remaining() {
        let now = Instant::now();
        let mut trees = Trees::new(false);
        trees.cap = BATCH + 1;
        trees.schedule_exit_scan(None, now);
        assert!(!trees.scan_due(now));
        trees.insert(i32::MAX, None, 0, Exec::Running);
        assert!(trees.scan_due(now));
        assert!(trees.admits(0));

        trees.passive_scan_deferred = false;
        assert!(!trees.scan_due(now), "a scheduled confirmation keeps its cadence");
    }

    #[test]
    fn host_death_does_not_defer_an_exit_scan() {
        let now = Instant::now();
        let mut trees = Trees::new(false);
        trees.host_dead = Some(now);
        trees.schedule_exit_scan(None, now);
        assert!(trees.scan_due(now));
        assert!(!trees.passive_scan_deferred);
    }

    #[test]
    fn an_active_stop_keeps_exit_scans_immediate() {
        let now = Instant::now();
        let mut trees = Trees::new(false);
        let id = trees.insert(i32::MAX, None, 0, Exec::Running);
        let deadline = now + PIN_MIN;
        if let Some(tree) = trees.map.get_mut(&id) {
            tree.stop = Some(Stopping {
                waiters: vec![1],
                deadline,
                forced: false,
                group_graced: false,
                members_left: None,
            });
        }
        trees.next_scan = deadline;
        trees.schedule_exit_scan(Some(deadline), now);
        assert!(trees.scan_due(now));
        assert!(!trees.passive_scan_deferred);
        assert_eq!(trees.last_deadline(), Some(deadline));
    }
}
