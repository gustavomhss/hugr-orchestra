//! Spawn list allocation controls preserve the wire data and reject impossible counts before reserving.

use super::{SPAWN, decode, encode};
use crate::{Msg, Slot, Spawn};

#[test]
fn spawn_lists_preserve_bytes_at_growth_boundaries() -> Result<(), crate::ProtoError> {
    for count in [0, 1, 127, 128, 129, 256] {
        let message = Msg::Spawn(Spawn {
            req: 7,
            program: b"/program".to_vec(),
            argv: (0..count).map(|i| vec![i as u8, b' ', 0xff]).collect(),
            env: (0..count)
                .map(|i| (b"DUPLICATE".to_vec(), vec![i as u8, b'=', 0xff]))
                .collect(),
            cwd: b"/work".to_vec(),
            pty: None,
            stdin: Slot::Null,
            stderr: Slot::Pipe,
            grace_ms: 2000,
            handles: [0; 3],
            verbatim: None,
        });
        let mut frame = Vec::new();
        encode(&message, &mut frame)?;
        assert_eq!(decode(&frame)?, Some((message, frame.len())));
        assert_eq!(decode(&frame[..frame.len() - 1])?, None);
    }
    Ok(())
}

#[test]
fn impossible_spawn_list_counts_are_rejected() {
    // Spawn kind, request, empty program. Each prefix is an otherwise complete frame body.
    let mut prefix = vec![SPAWN];
    prefix.extend_from_slice(&7u64.to_le_bytes());
    prefix.extend_from_slice(&0u32.to_le_bytes());
    for argument_list in [true, false] {
        let mut body = prefix.clone();
        if !argument_list {
            body.extend_from_slice(&0u32.to_le_bytes());
        }
        body.extend_from_slice(&u32::MAX.to_le_bytes());
        let mut frame = (body.len() as u32).to_le_bytes().to_vec();
        frame.extend_from_slice(&body);
        assert!(decode(&frame).is_err());
    }
}
