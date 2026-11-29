//! Unit checks for protected blob store limits and names.

use super::{LIMIT, STORE_ENTRIES, STORE_LIMIT, valid_digest};

#[test]
fn accepts_only_lowercase_sha256_names() {
    assert!(valid_digest(&"a".repeat(64)));
    assert!(!valid_digest(&"A".repeat(64)));
    assert!(!valid_digest(&"0".repeat(63)));
    assert!(!valid_digest(&"g".repeat(64)));
}

#[test]
fn quota_exceeds_one_object_but_remains_bounded() {
    assert!(STORE_LIMIT >= LIMIT as u64);
    assert!(STORE_ENTRIES > 0);
}
