use super::{Looped, assign, pause};
use crate::windows::{cohort_admission::TreeSnapshot, job, selective_stop, tree::Tree};
use std::sync::Arc;

#[test]
fn cohort_admission_is_effect_free_and_refuses_drift_or_unowned_trees() {
    let mut owner = Looped::new();
    let mut first = pause();
    let mut second = pause();
    for (id, child) in [(11, &first), (12, &second)] {
        let job = job::create().unwrap();
        assign(&job, child);
        let job::Probe::Member(root) = job::probe(&job, child.id()).unwrap() else {
            panic!("root not in Job")
        };
        owner
            .sup
            .trees
            .insert(id, Tree::new(id, child.id(), Arc::new(root), job, None, 0));
    }
    let snapshot = |owner: &mut Looped, id| TreeSnapshot {
        id,
        members: selective_stop::list(owner.sup.live(id).unwrap().inventory_job().unwrap()).unwrap(),
    };
    let cohort = vec![snapshot(&mut owner, 11), snapshot(&mut owner, 12)];
    let admitted = owner.sup.admit_cohort(&cohort).unwrap();
    assert_eq!(admitted.len(), 2);
    drop(admitted);
    assert!(first.try_wait().unwrap().is_none());
    assert!(second.try_wait().unwrap().is_none());

    let mut drift = vec![snapshot(&mut owner, 11), snapshot(&mut owner, 12)];
    drift[1].members[0].birth ^= 1;
    assert!(owner.sup.admit_cohort(&drift).is_err());
    let duplicate = vec![snapshot(&mut owner, 11), snapshot(&mut owner, 11)];
    assert!(owner.sup.admit_cohort(&duplicate).is_err());
    let unknown = vec![
        snapshot(&mut owner, 11),
        TreeSnapshot {
            id: 99,
            members: cohort[1].members.clone(),
        },
    ];
    assert!(owner.sup.admit_cohort(&unknown).is_err());
    assert!(first.try_wait().unwrap().is_none());
    assert!(second.try_wait().unwrap().is_none());
    first.kill().unwrap();
    second.kill().unwrap();
    first.wait().unwrap();
    second.wait().unwrap();
}
