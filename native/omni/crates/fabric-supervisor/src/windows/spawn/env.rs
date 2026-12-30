//! Builds and memoizes the Windows environment block.

use super::{Failure, bad_text, cmdline, invalid};

/// The supervisor's last validated environment, whose key is bounded by the incoming frame limit.
#[derive(Default)]
pub(in super::super) struct EnvMemo {
    pairs: Vec<(Vec<u8>, Vec<u8>)>,
    block: Vec<u16>,
}

impl EnvMemo {
    pub(super) fn get(&mut self, pairs: &mut Vec<(Vec<u8>, Vec<u8>)>) -> Result<&[u16], Failure> {
        // Every valid block includes its terminators, even for an empty environment.
        if self.block.is_empty() || self.pairs.as_slice() != pairs.as_slice() {
            self.clear();
            self.block = env_block(pairs)?;
            self.pairs = std::mem::take(pairs);
        }
        Ok(&self.block)
    }

    pub(in super::super) fn clear(&mut self) {
        *self = Self::default();
    }
}

/// `KEY=VALUE\0...\0`, sorted by name ignoring ASCII case (the order Windows documents for the block).
fn env_block(env: &[(Vec<u8>, Vec<u8>)]) -> Result<Vec<u16>, Failure> {
    struct Entry {
        start: usize,
        name_end: usize,
        end: usize,
    }

    // UTF-16 uses no more code units than the input uses bytes, plus '=' and NUL for each record.
    let capacity = env.iter().fold(2usize, |size, (name, value)| {
        size.saturating_add(name.len())
            .saturating_add(value.len())
            .saturating_add(2)
    });
    let mut block = Vec::with_capacity(capacity);
    let mut entries = Vec::with_capacity(env.len());
    for (name, value) in env {
        let start = block.len();
        cmdline::append_wide(name, &mut block).ok_or_else(|| bad_text("environment name"))?;
        let name_end = block.len();
        let key = &block[start..name_end];
        // A leading `=` is legal (the hidden per-drive `=C:` variables); one anywhere else is not.
        if key.is_empty() || key.iter().skip(1).any(|&c| c == u16::from(b'=')) {
            return Err(invalid(format!(
                "environment name {:?} is empty or contains `=`",
                String::from_utf16_lossy(key)
            )));
        }
        block.push(u16::from(b'='));
        cmdline::append_wide(value, &mut block).ok_or_else(|| bad_text("environment value"))?;
        block.push(0);
        entries.push(Entry {
            start,
            name_end,
            end: block.len(),
        });
    }
    let upper = |c: &u16| if (97..=122).contains(c) { c - 32 } else { *c };
    let order = |a: &Entry, b: &Entry| {
        block[a.start..a.name_end]
            .iter()
            .map(upper)
            .cmp(block[b.start..b.name_end].iter().map(upper))
    };
    if !entries.is_sorted_by(|a, b| !order(a, b).is_gt()) {
        // Equal folded names retain their original order, including duplicate records.
        entries.sort_by(order);
        let mut sorted = Vec::with_capacity(block.len() + 1);
        for entry in entries {
            sorted.extend_from_slice(&block[entry.start..entry.end]);
        }
        block = sorted;
    }
    if block.is_empty() {
        block.push(0);
    }
    block.push(0);
    Ok(block)
}

#[cfg(test)]
mod env_tests {
    use fabric_proto::FailCode;

    use super::{EnvMemo, env_block};

    fn entry(name: &str, value: &[u8]) -> (Vec<u8>, Vec<u8>) {
        (name.as_bytes().to_vec(), value.to_vec())
    }

    #[test]
    fn env_block_keeps_utf16_order_case_duplicates_and_wtf8() {
        let ordered = [
            entry("=C:", b"C:\\dir"),
            entry("Path", b"C:\\first"),
            entry("paTH", b"C:\\last"),
            entry("z", &[0xED, 0xA0, 0x80]),
            entry("Ä", "β".as_bytes()),
            entry("ä", b""),
            entry("\u{10000}", b"supplementary"),
            entry("\u{e000}", b"private"),
        ];
        let unsorted = [7, 1, 6, 0, 3, 2, 5, 4].map(|i| ordered[i].clone());
        let expected: Vec<u16> = "=C:=C:\\dir\0Path=C:\\first\0paTH=C:\\last\0z="
            .encode_utf16()
            .chain([0xD800])
            .chain("\0Ä=β\0ä=\0\u{10000}=supplementary\0\u{e000}=private\0\0".encode_utf16())
            .collect();
        assert_eq!(env_block(&ordered).ok().as_deref(), Some(expected.as_slice()));
        assert_eq!(env_block(&unsorted).ok().as_deref(), Some(expected.as_slice()));
        assert_eq!(env_block(&[]).ok().as_deref(), Some([0u16, 0].as_slice()));
    }

    #[test]
    fn env_memo_matches_only_identical_ordered_bytes() {
        let original = vec![entry("Path", b"first"), entry("paTH", b"second")];
        let mut memo = EnvMemo::default();
        let mut first = original.clone();
        let expected = env_block(&original).ok().unwrap();
        assert_eq!(memo.get(&mut first).ok(), Some(expected.as_slice()));
        assert!(first.is_empty());

        let mut identical = original.clone();
        assert_eq!(memo.get(&mut identical).ok(), Some(expected.as_slice()));
        assert_eq!(identical, original);

        let mut changed_value = original.clone();
        changed_value[0].1 = "β".as_bytes().to_vec();
        let mut changed_name = original.clone();
        changed_name[0].0[0] = b'p';
        let mut reversed = original.clone();
        reversed.reverse();
        let shorter = original[..1].to_vec();
        let mut longer = original.clone();
        longer.push(entry("x", &[0xED, 0xA0, 0x80]));
        for candidate in [changed_value, changed_name, reversed, shorter, longer, Vec::new()] {
            let mut prime = original.clone();
            assert_eq!(memo.get(&mut prime).ok(), Some(expected.as_slice()));
            let candidate_block = env_block(&candidate).ok().unwrap();
            let mut candidate = candidate;
            assert_eq!(memo.get(&mut candidate).ok(), Some(candidate_block.as_slice()));
            assert!(candidate.is_empty());
        }
    }

    #[test]
    fn env_memo_discards_prior_environment_on_invalid_input_and_clear() {
        let original = vec![entry("a", b"before")];
        let mut memo = EnvMemo::default();
        assert!(memo.get(&mut original.clone()).is_ok());
        let mut malformed = vec![entry("z", &[0xC0, 0x80]), entry("a=bad", b"x")];
        let failure = memo.get(&mut malformed).err().unwrap();
        assert_eq!(failure.code, FailCode::Invalid);
        assert_eq!(failure.msg, "environment value is not valid WTF-8 or contains NUL");
        assert!(memo.pairs.is_empty());
        assert!(memo.block.is_empty());

        let mut original = original;
        assert!(memo.get(&mut original).is_ok());
        assert!(original.is_empty());
        memo.clear();
        assert!(memo.pairs.is_empty());
        assert!(memo.block.is_empty());
        assert_eq!(memo.get(&mut Vec::new()).ok(), Some([0u16, 0].as_slice()));
    }

    #[test]
    fn env_block_validates_in_input_order_before_sorting() {
        let malformed_first = [entry("z", &[0xC0, 0x80]), entry("a=bad", b"x")];
        let failure = env_block(&malformed_first).err().unwrap();
        assert_eq!(failure.code, FailCode::Invalid);
        assert_eq!(failure.msg, "environment value is not valid WTF-8 or contains NUL");

        let nul_first = [entry("z\0", b"x"), entry("a", &[0x80])];
        let failure = env_block(&nul_first).err().unwrap();
        assert_eq!(failure.code, FailCode::Invalid);
        assert_eq!(failure.msg, "environment name is not valid WTF-8 or contains NUL");
    }
}
