//! Receive-buffer reuse preserves partial frames, descriptor ownership, empty reads and EOF.

use std::io::{Read, Write};
use std::os::fd::{AsFd, AsRawFd};
use std::os::unix::net::UnixStream;
use std::time::Duration;

use fabric_proto::{Msg, Slot, Spawn, encode};

use super::{Chan, Closed, READ_CHUNK, send_some};

#[test]
fn fragmented_then_short_frames_keep_exact_bytes_and_one_descriptor() {
    let (mut host, sock) = UnixStream::pair().unwrap();
    host.set_write_timeout(Some(Duration::from_secs(5))).unwrap();
    let mut chan = Chan::new(sock.into()).unwrap();
    let (mut output, writer) = std::io::pipe().unwrap();
    let spawn = Msg::Spawn(Spawn {
        req: 1,
        program: b"/bin/true".to_vec(),
        argv: vec![b"true".to_vec()],
        env: vec![(b"PAYLOAD".to_vec(), vec![b'x'; READ_CHUNK + 37])],
        cwd: b"/".to_vec(),
        pty: None,
        stdin: Slot::Null,
        stderr: Slot::Merge,
        grace_ms: 0,
        handles: [0; 3],
        verbatim: None,
    });
    let mut bytes = Vec::new();
    encode(&spawn, &mut bytes).unwrap();
    assert!(bytes.len() > READ_CHUNK);

    // The descriptor arrives with the first byte and must survive incomplete frame decodes.
    assert_eq!(send_some(host.as_fd(), &bytes[..1], Some(writer.as_fd())).unwrap(), 1);
    drop(writer);
    assert!(chan.read().unwrap());
    assert!(!chan.read().unwrap());
    assert!(!chan.has_frame());
    assert_eq!(chan.next().unwrap(), None);
    let last = bytes.len() - 1;
    for chunk in bytes[1..last].chunks(4096) {
        host.write_all(chunk).unwrap();
        while chan.read().unwrap() {}
        assert!(!chan.has_frame());
        assert_eq!(chan.next().unwrap(), None);
    }

    // A shorter read reuses storage containing an older, longer fragment. Only new bytes may be decoded.
    let list = Msg::List { req: 2, id: 7 };
    let release = Msg::Release { req: 3, id: 7 };
    let mut tail = bytes[last..].to_vec();
    encode(&list, &mut tail).unwrap();
    encode(&release, &mut tail).unwrap();
    host.write_all(&tail).unwrap();
    while chan.read().unwrap() {}
    assert!(chan.has_frame());
    assert_eq!(chan.next().unwrap(), Some(spawn));
    let fd = chan.take_fds(1).unwrap().pop().unwrap();
    // SAFETY: fd is owned and live; F_GETFD only queries its descriptor flags.
    let flags = unsafe { libc::fcntl(fd.as_raw_fd(), libc::F_GETFD) };
    assert!(flags >= 0 && flags & libc::FD_CLOEXEC != 0);
    std::fs::File::from(fd).write_all(b"!").unwrap();
    let mut byte = [0];
    output.read_exact(&mut byte).unwrap();
    assert_eq!(&byte, b"!");
    assert!(
        chan.take_fds(1).is_err(),
        "the first fragment's descriptor was duplicated"
    );
    assert_eq!(chan.next().unwrap(), Some(list));
    assert_eq!(chan.next().unwrap(), Some(release));
    assert!(!chan.has_frame());
    assert_eq!(chan.next().unwrap(), None);
    assert!(!chan.read().unwrap());

    drop(host);
    assert!(matches!(chan.read(), Err(Closed::Gone)));
}
