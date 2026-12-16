//! Mission version and request equivalence cases.
use super::*;

fn checkout(id: &str) -> Session {
    Session {
        id: id.into(),
        name: "checkout".into(),
        version: "1".into(),
        mission: Some("M42".into()),
        open: true,
        policy: SessionPolicy::default(),
    }
}
fn missions() -> Vec<Mission> {
    vec![Mission {
        id: "M42".into(),
        name: "mobile".into(),
        completed: false,
        budget: None,
    }]
}

#[test]
fn c1_2a_same_intent() -> Result<(), Error> {
    let session = checkout("a");
    let mut catalog = Sessions::restore(missions(), vec![session.clone(), checkout("b")])?;
    assert_eq!(catalog.named("checkout").count(), 2);
    let detached = catalog.change("a", "1", None)?;
    catalog.sessions.insert("a".into(), detached);
    assert!(catalog.change("a", "1", Some("M42".into())).is_err());
    let rebound = catalog.change("a", "2", Some("M42".into()))?;
    assert_eq!(rebound.version, "3");
    assert_eq!(catalog.get("b").map(|s| s.version.as_str()), Some("1"));

    let digest = |s: &Session, args: &[String], scopes: &[String]| -> Result<[u8; 32], Error> {
        let mut i = Intent::new(&[7; 32])?;
        i.binding(s);
        i.command("checkout", args);
        i.policy(None, false, scopes);
        Ok(i.finish())
    };
    let scopes = ["local".into(), "M42".into()];
    let args = ["a".into(), "bc".into()];
    let original = digest(&session, &args, &scopes)?;
    let mut reversed = scopes.clone();
    reversed.reverse();
    assert_eq!(digest(&session, &args, &reversed)?, original);
    assert_ne!(digest(&session, &["ab".into(), "c".into()], &scopes)?, original);
    assert_ne!(digest(&rebound, &args, &scopes)?, original);
    Ok(())
}

#[test]
fn reject_broken_bindings_and_incompatible_view_names() {
    assert!(Sessions::restore(vec![], vec![checkout("a")]).is_err());
    assert!(Sessions::restore(missions(), vec![checkout("a"), checkout("a")]).is_err());
    let mut session = checkout("a");
    session.name = "𝛑".repeat(65);
    assert!(Sessions::restore(missions(), vec![session]).is_err());
    assert_eq!(checkout("a").view(false).owner, "host");
}
