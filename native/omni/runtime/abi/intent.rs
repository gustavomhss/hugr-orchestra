//! Length-framed command identity for the trusted owner. No C addresses,
//! padding, or unused fields participate in replay comparison.
use crate::{Call, input::Inputs, raw as c};

#[derive(Default)]
pub(crate) struct Intent(Vec<u8>);

impl Intent {
    pub(crate) fn bytes(&self) -> &[u8] {
        &self.0
    }
    pub(crate) fn number(&mut self, n: u64) {
        self.0.extend_from_slice(&n.to_be_bytes());
    }
    pub(crate) fn field(&mut self, data: &[u8]) {
        self.number(data.len() as u64);
        self.0.extend_from_slice(data);
    }
    pub(crate) fn optional(&mut self, i: &Inputs, p: *const c::Bytes) -> Call<()> {
        self.number(u64::from(!p.is_null()));
        if !p.is_null() {
            self.field(i.bytes(i.fixed(p)?)?);
        }
        Ok(())
    }
    pub(crate) fn command(&mut self, i: &Inputs, s: c::CommandSpec) -> Call<()> {
        self.number(u64::from(s.flags));
        self.field(i.bytes(s.program)?);
        self.number(s.arg_count as u64);
        for arg in i.array(s.args, s.arg_count)? {
            self.field(i.bytes(*arg)?);
        }
        self.optional(i, s.cwd)?;
        self.optional(i, s.windows_verbatim_args)?;
        self.number(u64::from(!s.environment.is_null()));
        if !s.environment.is_null() {
            let env = i.prefix(s.environment)?;
            self.number(u64::from(env.base));
            for (p, n) in [(env.entries, env.entry_count), (env.changes, env.change_count)] {
                self.number(n as u64);
                for pair in i.array(p, n)? {
                    self.field(i.bytes(pair.key)?);
                    self.optional(i, pair.value)?;
                }
            }
        }
        self.number(u64::from(!s.pty.is_null()));
        if !s.pty.is_null() {
            let size = i.fixed(s.pty)?;
            self.number(u64::from(size.cols));
            self.number(u64::from(size.rows));
        }
        for (flag, value) in [
            (c::COMMAND_HAS_MAX_RSS, s.max_rss_bytes),
            (c::COMMAND_HAS_GRACE, s.grace_ns),
            (c::COMMAND_HAS_TIMEOUT, s.timeout_ns),
        ] {
            if s.flags & flag != 0 {
                self.number(value);
            }
        }
        Ok(())
    }
}
