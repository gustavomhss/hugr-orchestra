//! Real provider, no test cipher or deterministic key material.
use super::*;
use std::time::Duration;

fn handshake() -> Result<(Pending, Pending), Rejected> {
    let deadline = Instant::now() + Duration::from_secs(10);
    let (a, first) = Client::start(deadline)?;
    let (b, second) = Server::accept(&first, deadline)?;
    let (a, last) = a.finish(&second)?;
    Ok((a, b.finish(&last)?))
}

#[test]
fn bilateral_and_replay() -> Result<(), Rejected> {
    let (a, b) = handshake()?;
    let left = *a.verification();
    let right = *b.verification();
    let binding = b"v1/owner-1/participant-a/control/read-B3".to_vec();
    let (a, first) = a.confirm(binding.clone(), |v, _| v == &right)?;
    let (b, second) = b.confirm(binding.clone(), |v, _| v == &left)?;
    let mut a = a.accept(&second, |v| v == binding)?;
    let mut b = b.accept(&first, |v| v == binding)?;
    let frame = a.seal(b"\0query")?;
    assert_eq!(b.open(&frame)?, b"\0query");
    assert!(b.open(&frame).is_err());
    assert!(b.seal(b"rejected").is_err());
    Ok(())
}

#[test]
fn mismatched_grant_cannot_connect() -> Result<(), Rejected> {
    let (a, b) = handshake()?;
    let left = *a.verification();
    let right = *b.verification();
    let (a, _) = a.confirm(b"owner-1/control".to_vec(), |v, _| v == &right)?;
    let (_, second) = b.confirm(b"owner-1/data".to_vec(), |v, _| v == &left)?;
    assert!(a.accept(&second, |_| true).is_err());
    let (a, _) = handshake()?;
    assert!(a.confirm(b"unsupported".to_vec(), |_, _| false).is_err());
    assert!(Client::start(Instant::now()).is_err());
    Ok(())
}

#[test]
fn expired_or_withdrawn_grants_do_not_yield_work_channels() -> Result<(), Rejected> {
    let (client, server) = handshake()?;
    let binding = b"v1/owner-1/participant-a/control/read-B3".to_vec();
    let left = *client.verification();
    let right = *server.verification();
    let (a, first) = client.confirm(binding.clone(), |v, _| v == &right)?;
    let (mut b, second) = server.confirm(binding, |v, _| v == &left)?;
    assert!(a.accept(&second, |_| false).is_err());
    b.1 = Instant::now();
    assert!(b.accept(&first, |_| true).is_err());
    Ok(())
}

#[test]
fn data_can_renew_through_the_confirmed_control_connection() -> Result<(), Rejected> {
    let (client, server) = handshake()?;
    let control = b"v1/owner-1/participant-a/control/read-B3".to_vec();
    let left = *client.verification();
    let right = *server.verification();
    let (a, first) = client.confirm(control.clone(), |v, _| v == &right)?;
    let (b, second) = server.confirm(control.clone(), |v, _| v == &left)?;
    let mut sender = a.accept(&second, |grant| grant == control)?;
    let mut receiver = b.accept(&first, |grant| grant == control)?;
    let data = b"v1/owner-1/participant-a/data/read-B3".to_vec();
    for block in [b"block 1", b"block 2"] {
        let (client, server) = handshake()?;
        // Full checks travel only on the existing authenticated control link.
        let at_server = receiver.open(&sender.seal(client.verification())?)?;
        let at_client = sender.open(&receiver.seal(server.verification())?)?;
        let (a, first) = client.confirm(data.clone(), |v, _| v.as_slice() == at_client)?;
        let (b, second) = server.confirm(data.clone(), |v, _| v.as_slice() == at_server)?;
        let mut tx = a.accept(&second, |grant| grant == data)?;
        let mut rx = b.accept(&first, |grant| grant == data)?;
        assert_eq!(rx.open(&tx.seal(block)?)?, block);
    }
    assert_eq!(receiver.open(&sender.seal(b"status")?)?, b"status");
    Ok(())
}
