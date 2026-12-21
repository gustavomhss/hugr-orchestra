//! Real socket framing, peer and deadline checks.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::net::Shutdown;

use super::*;

#[test]
fn frames_one_request_and_rejects_oversize_and_unterminated_input() {
    let (mut reader, mut writer) = UnixStream::pair().unwrap();
    writer.write_all(b"{\"v\":2,\"op\":\"status\"}\n").unwrap();
    assert!(matches!(
        protocol::parse(&read_request(&mut reader).unwrap()),
        Ok(Operation::Status)
    ));
    drop(writer);

    let (mut reader, mut writer) = UnixStream::pair().unwrap();
    writer.write_all(&[b'x'; MAX_REQUEST_BYTES]).unwrap();
    assert_eq!(read_request(&mut reader).unwrap_err().code, "REQUEST_TOO_LARGE");

    let (mut reader, mut writer) = UnixStream::pair().unwrap();
    writer.write_all(b"{}").unwrap();
    // Send EOF while keeping the client's response side open.
    writer.shutdown(Shutdown::Write).unwrap();
    assert_eq!(read_request(&mut reader).unwrap_err().code, "BAD_REQUEST");
}

#[test]
fn authenticates_the_socket_peer_and_bounds_an_idle_connection() {
    let (mut reader, _writer) = UnixStream::pair().unwrap();
    assert_eq!(crate::sys::unix::peer_uid(&reader).unwrap(), crate::sys::unix::uid());
    let started = Instant::now();
    assert_eq!(read_request(&mut reader).unwrap_err().code, "TIMEOUT");
    assert!(started.elapsed() < CLIENT_BUDGET + Duration::from_secs(3));
}

#[test]
fn permit_is_released_when_a_client_task_is_dropped() {
    let clients = Arc::new(AtomicUsize::new(1));
    let permit = ClientPermit(Arc::clone(&clients));
    drop(permit);
    assert_eq!(clients.load(Ordering::Acquire), 0);
}
