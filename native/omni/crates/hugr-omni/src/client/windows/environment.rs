//! Read the live Windows environment, reusing the decoding of an identical snapshot.

use std::ffi::OsString;
use std::os::windows::ffi::OsStringExt;
use std::ptr::NonNull;
use std::sync::Mutex;

use windows_sys::Win32::System::Environment::{FreeEnvironmentStringsW, GetEnvironmentStringsW};

type Environment = Vec<(OsString, OsString)>;

// Keep at most one snapshot, bounded by the launch protocol's frame size.
const MAX_CACHED_WORDS: usize = omni_proto::MAX_FRAME / size_of::<u16>();
static LAST: Mutex<Option<Decoded>> = Mutex::new(None);

/// The key travels with the launch until its owned strings can be returned after encoding.
#[derive(Default)]
pub(crate) struct Snapshot(Option<Vec<u16>>);

impl Snapshot {
    pub(crate) fn read(&mut self) -> Option<Environment> {
        self.0 = None;
        // SAFETY: Windows returns a newly owned copy of this process's environment, or null.
        let block = Block(NonNull::new(unsafe { GetEnvironmentStringsW() })?);
        let words = block.words();
        let prior = LAST.try_lock().ok().and_then(|mut slot| slot.take());
        Some(self.take(prior, words))
    }

    fn take(&mut self, prior: Option<Decoded>, words: &[u16]) -> Environment {
        if let Some(previous) = prior.filter(|previous| previous.words == words) {
            self.0 = Some(previous.words);
            return previous.values;
        }
        self.0 = (words.len() <= MAX_CACHED_WORDS).then(|| words.to_vec());
        decode(words)
    }

    /// Consume the spec built from this snapshot. Its environment must still be the exact
    /// ordered values from read(), with no overrides or edits since program resolution.
    pub(crate) fn spawn<T>(
        self,
        spec: crate::spawn::Spec,
        setup: impl FnOnce(crate::client::HostStdio) -> T,
    ) -> Result<(crate::client::Tree, u32, T), crate::error::Error> {
        let Some(words) = self.0 else {
            return crate::client::start::attach(spec, setup);
        };
        let sup = crate::client::supervisor(&spec)?;
        crate::client::start::spawn_recycling(
            &sup,
            spec,
            |values| {
                if let Ok(mut last) = LAST.try_lock() {
                    *last = Some(Decoded { words, values });
                }
            },
            setup,
        )
    }
}

struct Block(NonNull<u16>);

impl Block {
    fn words(&self) -> &[u16] {
        // SAFETY: the owned Win32 block contains NUL-terminated entries followed by an empty entry.
        // The loop reads through that terminator and the returned slice borrows the live block.
        unsafe {
            let data = self.0.as_ptr();
            let mut len = 0;
            while *data.add(len) != 0 {
                while *data.add(len) != 0 {
                    len += 1;
                }
                len += 1;
            }
            std::slice::from_raw_parts(data, len + 1)
        }
    }
}

impl Drop for Block {
    fn drop(&mut self) {
        // SAFETY: this is the unmodified pointer from GetEnvironmentStringsW, freed once.
        unsafe { FreeEnvironmentStringsW(self.0.as_ptr()) };
    }
}

struct Decoded {
    words: Vec<u16>,
    values: Environment,
}

fn decode(words: &[u16]) -> Environment {
    words
        .split(|&word| word == 0)
        .take_while(|entry| !entry.is_empty())
        .filter_map(|entry| {
            // Match vars_os: preserve hidden drive entries by looking for '=' after the first code unit.
            let split = entry[1..].iter().position(|&word| word == u16::from(b'='))? + 1;
            Some((
                OsString::from_wide(&entry[..split]),
                OsString::from_wide(&entry[split + 1..]),
            ))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use std::os::windows::ffi::OsStrExt;

    use super::{Decoded, Environment, MAX_CACHED_WORDS, Snapshot, decode};

    fn reuse(cache: &mut Option<Decoded>, words: &[u16]) -> Environment {
        let mut snapshot = Snapshot::default();
        let values = snapshot.take(cache.take(), words);
        *cache = snapshot.0.map(|words| Decoded {
            words,
            values: values.clone(),
        });
        values
    }

    #[test]
    fn unchanged_snapshot_transfers_the_original_string_buffers() {
        let words: Vec<_> = "A=VALUE\0\0".encode_utf16().collect();
        let values = decode(&words);
        let before = values[0].1.as_encoded_bytes().as_ptr();
        let mut snapshot = Snapshot::default();
        let prior = Decoded {
            words: words.clone(),
            values,
        };
        let taken = snapshot.take(Some(prior), &words);
        assert_eq!(taken[0].1.as_encoded_bytes().as_ptr(), before);
        assert_eq!(snapshot.0, Some(words));
    }

    #[test]
    fn inherited_environment_observes_changes_and_preserves_windows_entries() {
        let mut cache = None;
        let mut first: Vec<_> = "=D:=D:\\work\0empty=\0without-a-value\0KEEP=one\0Wide="
            .encode_utf16()
            .chain([0xD800, 0, 0])
            .collect();
        let values = reuse(&mut cache, &first);
        assert_eq!(values.len(), 4);
        assert_eq!(values[0].0, "=D:");
        assert_eq!(values[0].1, "D:\\work");
        assert!(values[1].1.is_empty());
        assert_eq!(values[3].1.encode_wide().collect::<Vec<_>>(), [0xD800]);
        assert_eq!(reuse(&mut cache, &first), values);

        let last_value = first.len() - 3;
        first[last_value] = 0xD801;
        assert_ne!(reuse(&mut cache, &first), values);
        assert_eq!(reuse(&mut cache, &first), decode(&first));
        assert!(reuse(&mut cache, &[0]).is_empty());

        let large: Vec<_> = "large="
            .encode_utf16()
            .chain(std::iter::repeat_n(u16::from(b'a'), MAX_CACHED_WORDS))
            .chain([0, 0])
            .collect();
        assert_eq!(reuse(&mut cache, &large), decode(&large));
        assert!(cache.is_none());
    }
}
