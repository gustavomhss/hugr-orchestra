//! Exact connection, grant, version and transfer scenarios for J5.
use super::*;

fn agent(connection: u64) -> Participant {
    Participant {
        id: "agent".into(),
        connection,
    }
}

#[test]
fn c1_2g_control_version() -> Result<(), Refused> {
    let a = agent(1);
    let b = Participant {
        id: "person".into(),
        connection: 2,
    };
    let mut keyboard = Control::default();
    for window in [&a, &b] {
        keyboard.grant(window.clone(), Rights::all())?;
    }
    let old = keyboard.take(&a, 0)?;
    keyboard.accept(&a, old)?;
    let current = keyboard.take(&b, old)?;
    assert_eq!(keyboard.accept(&a, old), Err(Refused::Stale));
    assert_eq!(keyboard.take(&a, old), Err(Refused::Stale));
    assert_eq!(keyboard.transfer(&b, current, &agent(3)), Err(Refused::Denied));
    keyboard.accept(&b, current)?;
    let returned = keyboard.transfer(&b, current, &a)?;
    assert_eq!(keyboard.accept(&a, old), Err(Refused::Stale));
    assert_eq!(keyboard.accept(&b, returned), Err(Refused::Denied));
    keyboard.accept(&a, returned)?;
    keyboard.revoke(&a)?;
    keyboard.grant(agent(3), Rights::all())?;
    assert_eq!(keyboard.holder(), None);
    assert_eq!(keyboard.accept(&agent(3), returned), Err(Refused::Stale));
    Ok(())
}

#[test]
fn permission_loss_cuts_only_future_input() -> Result<(), Refused> {
    let mut keyboard = Control::default();
    let owner = agent(1);
    let observer = agent(2);
    let reader = Rights {
        observe: true,
        ..Rights::default()
    };
    keyboard.grant(owner.clone(), Rights::all())?;
    keyboard.grant(observer.clone(), reader)?;
    let active = keyboard.take(&owner, 0)?;
    keyboard.observe(&observer)?;
    assert_eq!(keyboard.stop(&observer), Err(Refused::Denied));
    assert_eq!(keyboard.take(&observer, active), Err(Refused::Denied));
    keyboard.grant(owner.clone(), reader)?;
    assert_eq!(keyboard.holder(), None);
    keyboard.grant(owner.clone(), Rights::all())?;
    assert_eq!(keyboard.accept(&owner, active), Err(Refused::Stale));
    keyboard.close();
    assert_eq!(keyboard.take(&owner, keyboard.version()), Err(Refused::Closed));
    Ok(())
}
