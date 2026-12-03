//! Independent frame bytes, append atomicity and the exact body-size boundary.

use super::{decode, encode};
use crate::{Ack, ControlMember, Exit, MAX_FRAME, Msg, ProtoError, Slot, Spawn};

fn spawn() -> Spawn {
    Spawn {
        req: 7,
        program: b"/p".to_vec(),
        argv: vec![b"p".to_vec(), Vec::new(), vec![0xff, b' ']],
        env: vec![(b"K".to_vec(), b"V=1".to_vec())],
        cwd: b"/".to_vec(),
        pty: None,
        stdin: Slot::Null,
        stderr: Slot::Pipe,
        grace_ms: 2000,
        handles: [0; 3],
        verbatim: None,
    }
}

/// Literal bytes from the frozen layout; no encoder or decoder constructs this oracle.
fn hex(text: &str) -> Vec<u8> {
    text.split_whitespace()
        .map(|byte| u8::from_str_radix(byte, 16).unwrap())
        .collect()
}

#[test]
fn spawn_frames_match_independent_pipe_and_pty_bytes() -> Result<(), ProtoError> {
    let pipe = spawn();
    let pty = Spawn {
        pty: Some((0x1234, 0x5678)),
        stdin: Slot::Pipe,
        stderr: Slot::Merge,
        handles: [1, u64::MAX, 0x0102_0304_0506_0708],
        verbatim: Some(b"x".to_vec()),
        ..spawn()
    };
    for (message, expected) in [
        (
            Msg::Spawn(pipe),
            "5f 00 00 00 01 07 00 00 00 00 00 00 00
             02 00 00 00 2f 70 03 00 00 00
             01 00 00 00 70 00 00 00 00 02 00 00 00 ff 20
             01 00 00 00 01 00 00 00 4b 03 00 00 00 56 3d 31
             01 00 00 00 2f 00 00 00 00 00 00 01 d0 07 00 00
             00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
             00 00 00 00 00 00 00 00 00 00 00 00 00",
        ),
        (
            Msg::Spawn(pty),
            "60 00 00 00 01 07 00 00 00 00 00 00 00
             02 00 00 00 2f 70 03 00 00 00
             01 00 00 00 70 00 00 00 00 02 00 00 00 ff 20
             01 00 00 00 01 00 00 00 4b 03 00 00 00 56 3d 31
             01 00 00 00 2f 01 34 12 78 56 01 02 d0 07 00 00
             01 00 00 00 00 00 00 00 ff ff ff ff ff ff ff ff
             08 07 06 05 04 03 02 01 01 01 00 00 00 78",
        ),
    ] {
        let mut out = Vec::new();
        encode(&message, &mut out)?;
        assert_eq!(out, hex(expected));
        assert_eq!(decode(&out)?, Some((message, out.len())));
    }
    Ok(())
}

#[test]
fn replies_match_independent_bytes() -> Result<(), ProtoError> {
    for (message, expected) in [
        (
            Msg::Spawned {
                req: 0x0102_0304_0506_0708,
                id: 0xf1f2_f3f4_f5f6_f7f8,
                pid: u32::MAX,
                pty_ends: [u64::MAX, 1],
            },
            "25 00 00 00 82 08 07 06 05 04 03 02 01
             f8 f7 f6 f5 f4 f3 f2 f1 ff ff ff ff ff ff ff ff ff ff ff ff
             01 00 00 00 00 00 00 00",
        ),
        (
            Msg::Exited {
                id: 9,
                exit: Exit::Code(u32::MAX),
            },
            "0e 00 00 00 84 09 00 00 00 00 00 00 00 00 ff ff ff ff",
        ),
        (
            Msg::Exited {
                id: 9,
                exit: Exit::Signal(15),
            },
            "0e 00 00 00 84 09 00 00 00 00 00 00 00 01 0f 00 00 00",
        ),
        (
            Msg::Ack {
                req: 7,
                id: 9,
                result: Ack::Closed,
            },
            "12 00 00 00 87 07 00 00 00 00 00 00 00 09 00 00 00 00 00 00 00 04",
        ),
    ] {
        let mut out = Vec::with_capacity(8);
        encode(&message, &mut out)?;
        assert_eq!(out, hex(expected));
        assert_eq!(decode(&out)?, Some((message, out.len())));
    }
    Ok(())
}

#[test]
fn append_preserves_existing_bytes_and_exact_frame_boundaries() -> Result<(), ProtoError> {
    let go = Msg::Go { req: 7, id: 9 };
    let ack = Msg::Ack {
        req: 7,
        id: 9,
        result: Ack::Closed,
    };
    let expected = hex(
        "11 00 00 00 02 07 00 00 00 00 00 00 00 09 00 00 00 00 00 00 00
         12 00 00 00 87 07 00 00 00 00 00 00 00 09 00 00 00 00 00 00 00 04",
    );
    for prefix in [Vec::new(), vec![0xa5, 0x5a, 0xff]] {
        let mut out = prefix.clone();
        encode(&go, &mut out)?;
        encode(&ack, &mut out)?;
        assert_eq!(&out[..prefix.len()], prefix);
        assert_eq!(&out[prefix.len()..], expected);
        assert_eq!(decode(&out[prefix.len()..])?, Some((go.clone(), 21)));
        assert_eq!(decode(&out[prefix.len() + 21..])?, Some((ack.clone(), 22)));
    }
    Ok(())
}

#[test]
fn errors_preserve_empty_and_nonempty_outputs_and_their_next_append() -> Result<(), ProtoError> {
    for (message, expected) in [
        (
            Msg::Spawn(Spawn {
                stdin: Slot::Merge,
                argv: vec![vec![b'x'; MAX_FRAME]],
                ..spawn()
            }),
            "invalid stdio slot",
        ),
        (
            Msg::Spawn(Spawn {
                stderr: Slot::Null,
                ..spawn()
            }),
            "invalid stdio slot",
        ),
        (
            Msg::Exited {
                id: 1,
                exit: Exit::Signal(0),
            },
            "signal 0 outside 1..=127",
        ),
        (
            Msg::ObservedTree {
                req: 1,
                id: 2,
                list: Vec::new(),
                footprint: Some(1),
                identity: None,
            },
            "footprint identity mismatch",
        ),
        (
            Msg::ControlStop {
                req: 1,
                id: 2,
                members: Vec::new(),
            },
            "control member list must not be empty",
        ),
        (
            Msg::ControlMembers {
                req: 1,
                id: 2,
                members: vec![ControlMember { pid: 1, birth: 2 }; 257],
            },
            "too many control members",
        ),
    ] {
        for prefix in [Vec::new(), vec![0xa5, 0x5a]] {
            let mut out = Vec::with_capacity(256);
            out.extend_from_slice(&prefix);
            assert_eq!(encode(&message, &mut out).unwrap_err().0, expected);
            assert_eq!(out, prefix);
            encode(&Msg::Go { req: 7, id: 9 }, &mut out)?;
            assert_eq!(&out[..prefix.len()], prefix);
            assert_eq!(
                &out[prefix.len()..],
                hex("11 00 00 00 02 07 00 00 00 00 00 00 00 09 00 00 00 00 00 00 00")
            );
        }
    }
    Ok(())
}

#[test]
fn frame_limit_counts_the_body_and_excludes_the_prefix() -> Result<(), ProtoError> {
    // 65 fixed body bytes + program(2) + cwd(1) + one argument length(4) = 72, before argument bytes.
    for extra in [0, 1] {
        let message = Msg::Spawn(Spawn {
            argv: vec![vec![b'x'; MAX_FRAME - 72 + extra]],
            env: Vec::new(),
            ..spawn()
        });
        for prefix in [Vec::new(), vec![0xa5, 0x5a]] {
            let mut out = prefix.clone();
            let result = encode(&message, &mut out);
            if extra == 0 {
                result?;
                assert_eq!(&out[..prefix.len()], prefix);
                assert_eq!(out.len() - prefix.len(), MAX_FRAME + 4);
                assert_eq!(&out[prefix.len()..prefix.len() + 4], &(MAX_FRAME as u32).to_le_bytes());
                assert_eq!(decode(&out[prefix.len()..])?, Some((message.clone(), MAX_FRAME + 4)));
            } else {
                assert_eq!(result.unwrap_err().0, "frame of 1048577 bytes is over the 1 MiB limit");
                assert_eq!(out, prefix);
            }
        }
    }
    Ok(())
}
