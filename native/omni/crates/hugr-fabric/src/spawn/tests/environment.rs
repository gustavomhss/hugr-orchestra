//! Child environment merging on both OS rule sets.

use std::ffi::OsString;

use super::super::{Os, env::merge};
use super::{os, vars};

#[test]
fn env_merges_over_the_inherited_one_in_call_order_and_none_removes() {
    let host = vars(&[("A", "1"), ("B", "2"), ("C", "3")]);
    let overrides = [
        (os("B"), Some(os("first"))),
        (os("B"), Some(os("ñandú 日本"))),
        (os("A"), None),
        (os("CAFÉ"), Some(os("é"))),
    ];
    for rules in [Os::Unix, Os::Windows] {
        let mut env = merge(host.clone(), &overrides, true, rules);
        env.sort();
        assert_eq!(env, vars(&[("B", "ñandú 日本"), ("C", "3"), ("CAFÉ", "é")]));
    }
}

#[test]
fn a_clean_env_is_only_what_was_passed_plus_system_root_on_windows() {
    let host = vars(&[("PATH", "/bin"), ("SystemRoot", "C:\\Windows"), ("HOME", "/h")]);
    let set = [(os("X"), Some(os("1")))];
    assert_eq!(merge(host.clone(), &set, false, Os::Unix), vars(&[("X", "1")]));
    let windows = merge(host.clone(), &set, false, Os::Windows);
    assert_eq!(windows, vars(&[("SystemRoot", "C:\\Windows"), ("X", "1")]));
    // ... unless env sets or removes it, in any case.
    assert_eq!(merge(host.clone(), &[(os("SYSTEMROOT"), None)], false, Os::Windows), []);
    let shouted = vars(&[
        ("PATH", "/bin"),
        ("SYSTEMROOT", "C:\\Windows"),
        ("systemroot", "D:\\Other"),
    ]);
    assert_eq!(
        merge(shouted, &[], false, Os::Windows),
        vars(&[("SystemRoot", "C:\\Windows")])
    );
    let replaced = merge(host, &[(os("systemroot"), Some(os("D:\\W")))], false, Os::Windows);
    assert_eq!(replaced, vars(&[("systemroot", "D:\\W")]));
}

#[test]
fn clean_unix_env_keeps_final_assignments_in_call_order() {
    let overrides = [
        (os("PATH"), Some(os("/first"))),
        (os("Drop"), Some(os("1"))),
        (os("Path"), Some(os("/other"))),
        (os("Z"), Some(os("last unique"))),
        (os("PATH"), Some(os("/last"))),
        (os("Drop"), None),
    ];
    assert_eq!(
        merge(vars(&[("Host", "ignored")]), &overrides, false, Os::Unix),
        vars(&[("Path", "/other"), ("Z", "last unique"), ("PATH", "/last")])
    );
}

#[test]
fn env_names_ignore_case_on_windows_only() {
    let host = vars(&[("Path", "/old"), ("Äpfel", "1")]);
    let overrides = [(os("PATH"), Some(os("/new"))), (os("äPFEL"), None)];
    let windows = merge(host.clone(), &overrides, true, Os::Windows);
    assert_eq!(windows, vars(&[("PATH", "/new")]));
    let mut unix = merge(host, &overrides, true, Os::Unix);
    unix.sort();
    assert_eq!(unix, vars(&[("PATH", "/new"), ("Path", "/old"), ("Äpfel", "1")]));
}

#[test]
fn windows_env_preserves_untouched_duplicates_and_orders_final_overrides() {
    let host = vars(&[
        ("Keep", "first"),
        ("PATH", "/one"),
        ("KEEP", "second"),
        ("Path", "/two"),
        ("Drop", "one"),
        ("DROP", "two"),
    ]);
    let overrides = [
        (os("PATH"), Some(os("temporary"))),
        (os("path"), None),
        (os("x"), Some(os("value"))),
        (os("PaTh"), Some(os("last"))),
        (os("drop"), None),
    ];
    assert_eq!(
        merge(host, &overrides, true, Os::Windows),
        vars(&[("Keep", "first"), ("KEEP", "second"), ("x", "value"), ("PaTh", "last")])
    );
}

/// A Windows name from its UTF-16 units, unpaired surrogates included (off Windows, in the WTF-8 form Rust
/// gives Windows strings).
fn wide(units: &[u16]) -> OsString {
    #[cfg(windows)]
    let name = std::os::windows::ffi::OsStringExt::from_wide(units);
    #[cfg(unix)]
    let name = {
        let mut bytes = Vec::new();
        for c in char::decode_utf16(units.iter().copied()) {
            match c {
                Ok(c) => bytes.extend_from_slice(c.encode_utf8(&mut [0; 4]).as_bytes()),
                Err(lone) => {
                    let u = lone.unpaired_surrogate();
                    bytes.extend([
                        0xE0 | (u >> 12) as u8,
                        0x80 | (u >> 6 & 0x3F) as u8,
                        0x80 | (u & 0x3F) as u8,
                    ]);
                }
            }
        }
        std::os::unix::ffi::OsStringExt::from_vec(bytes)
    };
    name
}

#[test]
fn windows_names_ignore_case_over_the_whole_utf16_even_with_lone_surrogates() {
    let (upper, lower, other) = (wide(&[0xC4, 0xD800]), wide(&[0xE4, 0xD800]), wide(&[0xC4, 0xD801]));
    let host = vec![(upper, os("1")), (other.clone(), os("2"))];
    // "ÄD800" and "äD800" are one name; "ÄD801" is another.
    let replaced = merge(host.clone(), &[(lower.clone(), Some(os("x")))], true, Os::Windows);
    assert_eq!(replaced, [(other.clone(), os("2")), (lower.clone(), os("x"))]);
    let removed = merge(host, &[(lower, None)], true, Os::Windows);
    assert_eq!(removed, [(other, os("2"))]);
    // Only one-to-one BMP upper cases fold: ß stays ß, and 𐐨 (upper case 𐐀, outside the BMP) stays 𐐨.
    let kept = vars(&[("ß", "1"), ("𐐨", "2")]);
    assert_eq!(
        merge(kept.clone(), &[(os("SS"), None), (os("𐐀"), None)], true, Os::Windows),
        kept
    );
}
