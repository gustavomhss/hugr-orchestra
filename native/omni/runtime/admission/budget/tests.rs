//! Deterministic B3 admission and retirement scenarios for CI.

use super::*;
use std::num::NonZeroU64;

fn b3(id: u64) -> Request {
    Request::new(id, vec!["target".into(), "mission".into()], "v7".into())
}

fn ledger() -> Result<Ledger, Denial> {
    Ledger::new([("target".into(), 2), ("mission".into(), 1)])
}

fn stopped(obligation: u64, position: u32) -> Evidence {
    Evidence::Stopped { obligation, position }
}

#[test]
fn c1_2b_one_slot() -> Result<(), Denial> {
    let check = Check::new("v7");
    let mut ledger = ledger()?;
    let p7 = ledger.reserve(b3(1), check)?;
    // The journal is still pending. A competing decision sees all charges.
    assert_eq!(ledger.available("target"), Some(1));
    assert_eq!(ledger.available("mission"), Some(0));
    assert_eq!(ledger.reserve(b3(2), check), Err(Denial::Capacity("mission".into())));
    assert_eq!(ledger.available("target"), Some(1));
    assert_eq!(ledger.reserve(b3(1), check), Err(Denial::Duplicate));
    assert!(!ledger.settle(&p7, stopped(1, 0)));
    // Owner confirmed the transaction was never applied and launch was fenced.
    assert!(ledger.abort(&p7));
    assert!(!ledger.abort(&p7));
    assert_eq!(ledger.reserve(b3(1), check), Err(Denial::Duplicate));
    let debit = ledger.reserve(b3(2), check)?;
    ledger.authorize(&debit, check)?;
    assert_eq!(ledger.authorize(&debit, check), Err(Denial::Stale));
    assert!(!ledger.abort(&debit));
    assert_eq!(ledger.available("mission"), Some(0));
    Ok(())
}

#[test]
fn revalidate_after_commit_before_any_effect() -> Result<(), Denial> {
    let mut ledger = ledger()?;
    let ready = Check::new("v7");
    // Session moves away and back to the same mission under a new version.
    for (i, (stale, expected)) in [
        (Check::new("v9"), Denial::MissionChanged),
        (Check { expired: true, ..ready }, Denial::Expired),
        (
            Check {
                cancelled: true,
                ..ready
            },
            Denial::Cancelled,
        ),
    ]
    .into_iter()
    .enumerate()
    {
        let request = b3(i as u64 + 1);
        assert_eq!(ledger.reserve(request.clone(), stale), Err(expected.clone()));
        let debit = ledger.reserve(request, ready)?;
        assert_eq!(ledger.authorize(&debit, stale), Err(expected));
        assert_eq!(ledger.authorize(&debit, ready), Err(Denial::Stale));
        assert_eq!(ledger.available("mission"), Some(0));
        // Only after durable retirement of the prevented dispatch.
        assert!(ledger.abort(&debit));
        assert_eq!(ledger.available("mission"), Some(1));
    }
    Ok(())
}

#[test]
fn condition_must_match_mode_scope_and_value() -> Result<(), Denial> {
    let mut ledger = ledger()?;
    let ready = Check::new("v7");
    let bytes = NonZeroU64::new(1024).ok_or(Denial::Invalid)?;
    let strict = Limit::EnforceRss(bytes);
    let request = b3(1).requiring(strict);
    for support in [
        vec![],
        vec![(Coverage::Tree, Limit::MonitorRss(bytes))],
        vec![(Coverage::Tree, Limit::EnforceCpuMs(bytes))],
        vec![(Coverage::Tree, Limit::EnforceRss(NonZeroU64::MIN))],
        vec![(Coverage::Pipeline, strict)],
    ] {
        ledger.set_supported_limits(support);
        assert_eq!(ledger.reserve(request.clone(), ready), Err(Denial::UnsupportedLimit));
        assert_eq!(ledger.available("mission"), Some(1));
    }
    ledger.set_supported_limits(vec![(Coverage::Tree, strict)]);
    let debit = ledger.reserve(request, ready)?;
    ledger.set_supported_limits(Vec::new());
    assert_eq!(ledger.authorize(&debit, ready), Err(Denial::UnsupportedLimit));
    assert!(ledger.abort(&debit));
    Ok(())
}

#[test]
fn reject_ambiguous_or_unknown_scopes_without_charging() -> Result<(), Denial> {
    let mut ledger = ledger()?;
    for scopes in [vec![], vec!["target", "target"], vec!["target", "missing"]] {
        let request = Request::new(1, scopes.into_iter().map(String::from).collect(), "v7".into());
        assert_eq!(ledger.reserve(request, Check::new("v7")), Err(Denial::Invalid));
        assert_eq!(ledger.available("target"), Some(2));
    }
    Ok(())
}

#[test]
fn background_and_interactive_slots_share_one_balance() -> Result<(), Denial> {
    let mut ledger = Ledger::with_budgets([
        ("target".into(), Budget::slots(3)),
        (
            "mission".into(),
            Budget {
                reserved_interactive: 1,
                ..Budget::slots(3)
            },
        ),
    ])?;
    let check = Check::new("v7");
    let first = ledger.reserve(b3(1), check)?;
    let second = ledger.reserve(b3(2), check)?;
    assert_eq!(ledger.reserve(b3(3), check), Err(Denial::Capacity("mission".into())));
    let foreground = ledger.reserve(b3(3).interactive(), check)?;
    assert!(ledger.abort(&first));
    // One protected slot is already in use, so two background charges fit.
    let third = ledger.reserve(b3(4), check)?;
    assert_eq!(ledger.available("mission"), Some(0));
    for charge in [foreground, second, third] {
        assert!(ledger.abort(&charge));
    }
    assert_eq!(ledger.available("mission"), Some(3));
    Ok(())
}

#[test]
fn reservation_is_exact_even_at_integer_limits() -> Result<(), Denial> {
    let mut ledger = Ledger::with_budgets([
        ("target".into(), Budget::slots(2)),
        (
            "mission".into(),
            Budget {
                cpu_units: Some(2),
                memory_bytes: Some(u64::MAX),
                ..Budget::slots(2)
            },
        ),
    ])?;
    let one = Some(NonZeroU64::MIN);
    let check = Check::new("v7");
    assert_eq!(ledger.reserve(b3(1), check), Err(Denial::Invalid));
    let first = ledger.reserve(b3(1).resources(one, Some(NonZeroU64::MAX)), check)?;
    assert_eq!(
        ledger.reserve(b3(2).resources(one, one), check),
        Err(Denial::Capacity("target".into()))
    );
    assert_eq!(
        ledger.reserve(b3(2).resources(NonZeroU64::new(3), one), check),
        Err(Denial::ExceedsBudget("mission".into()))
    );
    assert!(ledger.abort(&first));
    let next = ledger.reserve(b3(2).resources(NonZeroU64::new(2), one), check)?;
    assert_eq!(
        ledger.reserve(b3(3).resources(one, one), check),
        Err(Denial::Capacity("mission".into()))
    );
    assert!(ledger.abort(&next));
    Ok(())
}

#[test]
fn c1_2c_settle_once() -> Result<(), Denial> {
    let mut ledger = ledger()?;
    let check = Check::new("v7");
    let p7 = ledger.reserve(b3(1).pipeline(3)?, check)?;
    ledger.authorize(&p7, check)?;
    assert_eq!(ledger.available("target"), Some(1));
    // Consumer stopped, producer fenced, middle stage still lacks tree proof.
    for fact in [
        stopped(1, 2),
        Evidence::NoSpawn {
            obligation: 1,
            position: 0,
        },
        stopped(1, 2),
        stopped(1, 3),
        stopped(2, 1),
    ] {
        assert!(!ledger.would_settle(&p7, fact));
        assert!(!ledger.settle(&p7, fact));
    }
    assert_eq!(ledger.reserve(b3(2), check), Err(Denial::Capacity("mission".into())));
    let proof = stopped(1, 1);
    assert!(ledger.would_settle(&p7, proof));
    // No credit if persistence fails, including on replay of the same proof.
    assert!(ledger.would_settle(&p7, proof));
    assert_eq!(ledger.available("mission"), Some(0));
    assert!(ledger.settle(&p7, proof));
    let next = ledger.reserve(b3(2), check)?;
    assert!(!ledger.settle(&p7, proof));
    assert_eq!(ledger.available("mission"), Some(0));
    ledger.authorize(&next, check)?;
    assert!(ledger.settle(&next, stopped(2, 0)));
    assert_eq!(ledger.available("mission"), Some(1));
    Ok(())
}

#[test]
fn equal_numbers_do_not_confer_authority_in_another_ledger() -> Result<(), Denial> {
    let mut left = ledger()?;
    let mut right = ledger()?;
    let check = Check::new("v7");
    let a = left.reserve(b3(1), check)?;
    let b = right.reserve(b3(1), check)?;
    assert!(!right.abort(&a));
    assert_eq!(right.authorize(&a, check), Err(Denial::Stale));
    right.authorize(&b, check)?;
    assert!(!right.settle(&a, stopped(1, 0)));
    assert_eq!(right.available("mission"), Some(0));
    assert!(right.settle(&b, stopped(1, 0)));
    Ok(())
}
