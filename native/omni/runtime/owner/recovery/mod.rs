//! Conservative continuity. A boot UUID never proves destination continuity on its own.

use super::Error;

/// Qualified observation supplied by the original host. The destination comes
/// from an independent trusted source, never from a user-provided path or ID.
#[derive(Clone)]
pub struct Boot {
    pub(crate) destination: String,
    pub(crate) token: String,
}

impl Boot {
    /// For a host that has verified the original destination and kernel view.
    /// For Linux pass the local kernel UUID, for macOS the boot session UUID.
    /// Windows BootId/QPC is not qualified and cannot enable automatic credit.
    pub fn qualified(destination: String, uuid: &str) -> Result<Self, Error> {
        if cfg!(windows)
            || destination.is_empty()
            || uuid.len() != 36
            || !uuid.bytes().enumerate().all(|(i, c)| {
                if matches!(i, 8 | 13 | 18 | 23) {
                    c == b'-'
                } else {
                    c.is_ascii_hexdigit()
                }
            })
            || uuid == "00000000-0000-0000-0000-000000000000"
        {
            return Err(Error::Incompatible);
        }
        let token = format!("{}:v1:{}", std::env::consts::OS, uuid.to_ascii_lowercase());
        Ok(Self { destination, token })
    }

    /// Sample the kernel on a qualified Linux host. A container namespace or
    /// migration with unverified continuity must use no sample instead.
    #[cfg(target_os = "linux")]
    pub fn linux(destination: String) -> Result<Self, Error> {
        let value = std::fs::read_to_string("/proc/sys/kernel/random/boot_id")?;
        Self::qualified(destination, value.trim_end())
    }
}
