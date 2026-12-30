//! Owned spawn preparation keeps validation, byte identity and pointer lifetimes intact.

use super::Prepared;
use fabric_proto::{FailCode, Slot, Spawn};

fn request() -> Spawn {
    Spawn {
        req: 7,
        program: b"/program".to_vec(),
        argv: vec![b"custom argv0".to_vec(), Vec::new(), vec![0xff, b' ']],
        env: vec![
            (b"DUPLICATE".to_vec(), Vec::new()),
            (b"DUPLICATE".to_vec(), vec![0xff, b'=', b' ']),
        ],
        cwd: b"/work".to_vec(),
        pty: None,
        stdin: Slot::Null,
        stderr: Slot::Pipe,
        grace_ms: 2000,
        handles: [0; 3],
        verbatim: None,
    }
}

fn refuses(request: Spawn, message: &str) -> Result<(), String> {
    match Prepared::new(request) {
        Ok(_) => Err(format!("accepted invalid request: {message}")),
        Err(error) => {
            assert_eq!(error.code, FailCode::Invalid);
            assert_eq!(error.errno, 0);
            assert_eq!(error.msg, message);
            Ok(())
        }
    }
}

#[test]
fn owned_strings_preserve_raw_bytes_order_and_pointer_arrays() -> Result<(), String> {
    let prepared = Prepared::new(request()).map_err(|error| error.msg)?;
    assert_eq!(prepared.program.to_bytes(), b"/program");
    assert_eq!(prepared.cwd.to_bytes(), b"/work");
    assert_eq!(prepared.argv[0].to_bytes(), b"custom argv0");
    assert!(prepared.argv[1].to_bytes().is_empty());
    assert_eq!(prepared.argv[2].to_bytes(), &[0xff, b' ']);
    assert_eq!(prepared.envp.bytes, b"DUPLICATE=\0DUPLICATE=\xff= \0");
    assert_eq!(prepared.envp.offsets, [0, b"DUPLICATE=\0".len()]);
    let (argv, envp) = prepared.ptrs();
    assert_eq!(argv.len(), prepared.argv.len() + 1);
    assert_eq!(envp.len(), prepared.envp.offsets.len() + 1);
    assert_eq!(argv.last(), Some(&std::ptr::null_mut()));
    assert_eq!(envp.last(), Some(&std::ptr::null_mut()));
    for (pointer, value) in argv.iter().zip(&prepared.argv) {
        assert_eq!(*pointer, value.as_ptr().cast_mut());
    }
    for (pointer, offset) in envp.iter().zip(&prepared.envp.offsets) {
        assert_eq!(*pointer, prepared.envp.bytes[*offset..].as_ptr().cast_mut().cast());
    }
    Ok(())
}

#[test]
fn owned_environment_rejects_invalid_names_and_embedded_nuls() -> Result<(), String> {
    for key in [Vec::new(), b"BAD=NAME".to_vec()] {
        let mut input = request();
        input.env = vec![(key, b"value".to_vec())];
        input.program.push(0); // Environment validation still precedes program NUL validation.
        refuses(input, "an environment name is empty or contains '='")?;
    }
    for (key, value) in [
        (b"NUL\0KEY".to_vec(), b"value".to_vec()),
        (b"KEY".to_vec(), b"NUL\0VALUE".to_vec()),
    ] {
        let mut input = request();
        input.env = vec![(key, value)];
        input.program.push(0);
        refuses(input, "an environment entry contains a NUL byte")?;
    }
    Ok(())
}

#[test]
fn owned_preparation_preserves_path_argument_and_verbatim_errors() -> Result<(), String> {
    let mut input = request();
    input.program = b"relative".to_vec();
    input.cwd = b"relative".to_vec();
    refuses(input, "the program path is not absolute")?;
    let mut input = request();
    input.cwd = b"relative".to_vec();
    input.argv.clear();
    refuses(input, "the working directory is not absolute")?;
    let mut input = request();
    input.argv.clear();
    input.verbatim = Some(Vec::new());
    refuses(input, "argv is empty")?;
    let mut input = request();
    input.verbatim = Some(Vec::new());
    input.env = vec![(Vec::new(), Vec::new())];
    refuses(input, "a verbatim command line exists only on Windows")?;
    let mut input = request();
    input.program.push(0);
    input.argv[0].push(0);
    refuses(input, "the program path contains a NUL byte")?;
    let mut input = request();
    input.argv[0].push(0);
    input.cwd.push(0);
    refuses(input, "an argument contains a NUL byte")?;
    let mut input = request();
    input.cwd.push(0);
    refuses(input, "the working directory contains a NUL byte")
}

#[cfg(target_os = "linux")]
#[test]
fn owned_preparation_keeps_privileged_restriction() -> Result<(), String> {
    let mut prepared = Prepared::new(request()).map_err(|error| error.msg)?;
    prepared.restrict();
    assert_eq!(prepared.argv[0], prepared.program);
    assert!(prepared.argv[1].to_bytes().is_empty());
    assert_eq!(prepared.argv[2].to_bytes(), &[0xff, b' ']);
    assert_eq!(prepared.envp.bytes, b"PATH=/usr/bin:/bin\0LANG=C\0");
    assert_eq!(prepared.envp.offsets, [0, b"PATH=/usr/bin:/bin\0".len()]);
    Ok(())
}
