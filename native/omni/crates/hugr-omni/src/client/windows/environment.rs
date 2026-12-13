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

/// A fresh snapshot of the process environment. A failed Win32 read leaves inheritance to the standard library.
pub(crate) fn inherited_environment() -> Option<Environment> {
    // SAFETY: Windows returns a newly owned copy of this process's environment, or null.
    let block = Block(NonNull::new(unsafe { GetEnvironmentStringsW() })?);
    let words = block.words();
    let Ok(mut last) = LAST.try_lock() else {
        return Some(decode(words));
    };
    Some(reuse(&mut last, words))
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

fn reuse(last: &mut Option<Decoded>, words: &[u16]) -> Environment {
    if let Some(previous) = last.as_ref().filter(|previous| previous.words == words) {
        return previous.values.clone();
    }
    let values = decode(words);
    *last = (words.len() <= MAX_CACHED_WORDS).then(|| Decoded {
        words: words.to_vec(),
        values: values.clone(),
    });
    values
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

    use super::{MAX_CACHED_WORDS, decode, reuse};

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
