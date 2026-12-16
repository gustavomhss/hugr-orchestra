//! Validate the call's shape before borrowing any pointed-to data.
//! Only called within the ABI entrypoint that owns the foreign borrow.

use crate::{Call, raw as c};
use hugr_fabric::Command;
use std::{ffi::OsString, time::Duration};

const BAD: u32 = c::STATUS_INVALID_ARGUMENT;

pub(crate) fn region<T>(address: *const T, count: usize) -> Call<()> {
    if count == 0 {
        return Ok(());
    }
    let bytes = count.checked_mul(size_of::<T>()).ok_or(BAD)?;
    if address.is_null()
        || !address.is_aligned()
        || bytes > isize::MAX as usize
        || address.addr().checked_add(bytes).is_none()
    {
        return Err(BAD);
    }
    Ok(())
}

/// A call-scoped token. Only ABI entrypoints can establish the memory preconditions.
pub(crate) struct Inputs(());

impl Inputs {
    /// # Safety
    /// Every nonempty input region must be initialized and readable, including nested
    /// ranges, and kept alive without mutation until the caller returns.
    pub(crate) unsafe fn new() -> Self {
        Self(())
    }

    pub(crate) fn prefix<T: Copy>(&self, address: *const T) -> Call<T> {
        region(address.cast::<u32>(), 1)?;
        // SAFETY: the caller supplies the leading uint32_t unconditionally.
        let size = unsafe { address.cast::<u32>().read() } as usize;
        if size < size_of::<T>() {
            return Err(c::STATUS_INSUFFICIENT_SPACE);
        }
        self.fixed(address)
    }

    pub(crate) fn fixed<T: Copy>(&self, address: *const T) -> Call<T> {
        region(address, 1)?;
        // SAFETY: the validated fixed-size or prefix region is readable for this call.
        Ok(unsafe { address.read() })
    }

    pub(crate) fn array<T>(&self, address: *const T, count: usize) -> Call<&[T]> {
        if count == 0 {
            return Ok(&[]);
        }
        region(address, count)?;
        // SAFETY: the call guarantees one contiguous initialized region for the borrow.
        Ok(unsafe { std::slice::from_raw_parts(address, count) })
    }

    pub(crate) fn bytes(&self, value: c::Bytes) -> Call<&[u8]> {
        self.array(value.data, value.len)
    }

    pub(crate) fn text(&self, value: c::Bytes) -> Call<String> {
        let text = std::str::from_utf8(self.bytes(value)?).map_err(|_| BAD)?;
        if text.contains('\0') {
            return Err(BAD);
        }
        Ok(text.to_owned())
    }

    fn string(&self, arg: c::Bytes, native: bool) -> Call<OsString> {
        let bytes = self.bytes(arg)?;
        if !native {
            if bytes.contains(&0) {
                return Err(BAD);
            }
            return std::str::from_utf8(bytes).map(OsString::from).map_err(|_| BAD);
        }
        #[cfg(unix)]
        {
            use std::os::unix::ffi::OsStringExt;
            if bytes.contains(&0) {
                return Err(BAD);
            }
            Ok(OsString::from_vec(bytes.to_vec()))
        }
        #[cfg(windows)]
        {
            use std::os::windows::ffi::OsStringExt;
            let (pairs, tail) = bytes.as_chunks::<2>();
            if !tail.is_empty() {
                return Err(BAD);
            }
            let units: Vec<_> = pairs.iter().copied().map(u16::from_le_bytes).collect();
            if units.contains(&0) {
                return Err(BAD);
            }
            Ok(OsString::from_wide(&units))
        }
    }

    fn environment(&self, cmd: &mut Command, env: c::Environment, native: bool) -> Call<()> {
        match env.base {
            c::ENV_BASE_HOST | c::ENV_BASE_CLEAN if env.entry_count == 0 && env.entries.is_null() => {
                cmd.inherit_env(env.base == c::ENV_BASE_HOST);
            }
            c::ENV_BASE_SNAPSHOT => {
                cmd.inherit_env(false);
                for item in self.array(env.entries, env.entry_count)? {
                    cmd.env(
                        self.string(item.key, native)?,
                        self.string(self.fixed(item.value)?, native)?,
                    );
                }
            }
            _ => return Err(BAD),
        }
        for item in self.array(env.changes, env.change_count)? {
            let key = self.string(item.key, native)?;
            if item.value.is_null() {
                cmd.env_remove(key);
            } else {
                cmd.env(key, self.string(self.fixed(item.value)?, native)?);
            }
        }
        Ok(())
    }

    pub(crate) fn command(&self, spec: c::CommandSpec) -> Call<Command> {
        let native = spec.flags & c::COMMAND_NATIVE_STRINGS != 0;
        if spec.flags
            & !(c::COMMAND_NATIVE_STRINGS
                | c::COMMAND_BINARY_OUTPUT
                | c::COMMAND_MERGE_STDERR
                | c::COMMAND_MEMBER_ISOLATION
                | c::COMMAND_HAS_TIMEOUT
                | c::COMMAND_HAS_GRACE
                | c::COMMAND_HAS_MAX_RSS)
            != 0
        {
            return Err(BAD);
        }
        let mut command = Command::new(self.string(spec.program, native)?);
        for &arg in self.array(spec.args, spec.arg_count)? {
            command.arg(self.string(arg, native)?);
        }
        if !spec.cwd.is_null() {
            command.cwd(self.string(self.fixed(spec.cwd)?, native)?);
        }
        if !spec.windows_verbatim_args.is_null() {
            command.windows_verbatim_args(self.string(self.fixed(spec.windows_verbatim_args)?, native)?);
        }
        if !spec.environment.is_null() {
            self.environment(&mut command, self.prefix(spec.environment)?, native)?;
        }
        if !spec.pty.is_null() {
            let size = self.fixed(spec.pty)?;
            command.pty(hugr_fabric::PtySize {
                cols: size.cols,
                rows: size.rows,
            });
        }
        if spec.flags & c::COMMAND_HAS_TIMEOUT != 0 {
            command.timeout(Duration::from_nanos(spec.timeout_ns));
        }
        if spec.flags & c::COMMAND_HAS_GRACE != 0 {
            command.grace(Duration::from_nanos(spec.grace_ns));
        }
        if spec.flags & c::COMMAND_HAS_MAX_RSS != 0 {
            command.max_rss_bytes(spec.max_rss_bytes);
        }
        command
            .text(spec.flags & c::COMMAND_BINARY_OUTPUT == 0)
            .merge_stderr(spec.flags & c::COMMAND_MERGE_STDERR != 0)
            .member_isolation(spec.flags & c::COMMAND_MEMBER_ISOLATION != 0);
        Ok(command)
    }

    pub(crate) fn run(&self, request: c::RunRequest) -> Call<Command> {
        if request.flags & !(c::RUN_HAS_MAX_OUTPUT | c::RUN_MANAGED) != 0
            || (request.flags & c::RUN_MANAGED == 0) != request.managed.is_null()
        {
            return Err(BAD);
        }
        // A managed request may only be sent through the authorized owner.
        if !request.managed.is_null() {
            return Err(c::STATUS_INCOMPATIBLE_ABI);
        }
        let mut command = self.command(self.prefix(request.command)?)?;
        if request.flags & c::RUN_HAS_MAX_OUTPUT != 0 {
            command.max_output_bytes(usize::try_from(request.max_output_bytes).map_err(|_| BAD)?);
        }
        if !request.input.is_null() {
            command.input(self.bytes(self.fixed(request.input)?)?.to_vec());
        }
        Ok(command)
    }

    pub(crate) fn supervisor(&self, options: *const c::ContextOptions) -> Call<Option<(OsString, bool)>> {
        if options.is_null() {
            return Ok(None);
        }
        let options = self.prefix(options)?;
        let native = match options.path_format {
            c::PATH_FORMAT_UTF8 => false,
            c::PATH_FORMAT_NATIVE => true,
            _ => return Err(BAD),
        };
        for (path, fallback) in [
            (options.supervisor_explicit, false),
            (options.supervisor_env, false),
            (options.supervisor_package, true),
        ] {
            if !path.is_null() {
                return Ok(Some((self.string(self.fixed(path)?, native)?, fallback)));
            }
        }
        Ok(None)
    }
}
