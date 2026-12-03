//! A bounded cursor model for QA's fresh PTY. No screen, Unicode width inference or program-specific behavior.
//! Unsupported layout leaves position unknown permanently; only a subsequent CPR makes that a QA error.

use std::future::Future;
use std::time::Instant;

use hugr_omni::{Child, Output};

use super::Seen;

mod pump;
#[cfg(test)]
mod tests;

pub(super) const COLS: u16 = 100;
pub(super) const ROWS: u16 = 30;
const CONTROL_LIMIT: usize = 128;

enum Escape {
    Ground,
    Esc,
    Csi(String),
    DiscardCsi,
    String {
        osc: bool,
        code: Option<String>,
        escaped: bool,
    },
}

pub(super) struct Terminal {
    row: usize,
    col: usize,
    wrap: bool,
    saved: Option<(usize, usize, bool)>,
    escape: Escape,
    unknown: Option<&'static str>,
    ended: bool,
    failure: Option<String>,
}

impl Terminal {
    pub(super) fn new() -> Self {
        Self {
            row: 1,
            col: 1,
            wrap: false,
            saved: None,
            escape: Escape::Ground,
            unknown: None,
            ended: false,
            failure: None,
        }
    }

    pub(super) async fn more(
        &mut self,
        out: &mut Output,
        child: &Child,
        seen: &mut Seen,
        until: Instant,
    ) -> Result<bool, String> {
        pump::more(self, out, child, seen, Some(until)).await
    }

    pub(super) async fn during<T: Send>(
        &mut self,
        out: &mut Output,
        child: &Child,
        seen: &mut Seen,
        operation: impl Future<Output = Result<T, String>> + Send,
        until: Option<Instant>,
    ) -> Result<T, String> {
        pump::during(self, out, child, seen, operation, until).await
    }

    fn unknown(&mut self, why: &'static str) {
        self.unknown.get_or_insert(why);
    }

    fn feed(&mut self, text: &str, lost: u64) -> Result<Vec<String>, String> {
        if lost > 0 {
            self.unknown("output was lost");
            self.escape = Escape::Ground;
            return Err(format!("QA terminal lost {lost} output bytes"));
        }
        let mut replies = Vec::new();
        for c in text.chars() {
            self.escape = match std::mem::replace(&mut self.escape, Escape::Ground) {
                Escape::Ground => self.ground(c),
                Escape::Esc => match c {
                    '[' => Escape::Csi(String::new()),
                    ']' => Escape::String {
                        osc: true,
                        code: Some(String::new()),
                        escaped: false,
                    },
                    'P' | 'X' | '^' | '_' => {
                        self.unknown("unsupported control string");
                        Escape::String {
                            osc: false,
                            code: None,
                            escaped: false,
                        }
                    }
                    '7' => {
                        self.saved = Some((self.row, self.col, self.wrap));
                        Escape::Ground
                    }
                    '8' => {
                        if let Some(saved) = self.saved {
                            (self.row, self.col, self.wrap) = saved;
                        } else {
                            self.unknown("cursor restored without a saved position");
                        }
                        Escape::Ground
                    }
                    '=' | '>' => Escape::Ground,
                    _ => {
                        self.unknown("unsupported escape");
                        if c == '\u{1b}' { Escape::Esc } else { Escape::Ground }
                    }
                },
                Escape::Csi(mut body) => {
                    if ('@'..='~').contains(&c) {
                        if let Some(reply) = self.csi(&body, c)? {
                            replies.push(reply);
                        }
                        Escape::Ground
                    } else if (' '..='?').contains(&c) && body.len() < CONTROL_LIMIT {
                        body.push(c);
                        Escape::Csi(body)
                    } else {
                        self.unknown("unsupported or oversized CSI");
                        if c == '\u{1b}' { Escape::Esc } else { Escape::DiscardCsi }
                    }
                }
                Escape::DiscardCsi => match c {
                    '\u{1b}' => Escape::Esc,
                    '@'..='~' => Escape::Ground,
                    _ => Escape::DiscardCsi,
                },
                Escape::String { osc, mut code, escaped } => {
                    if (escaped && c == '\\') || (osc && c == '\u{7}') {
                        if code.is_some() {
                            self.unknown("unsupported OSC");
                        }
                        Escape::Ground
                    } else if matches!(c, '\u{18}' | '\u{1a}') {
                        self.unknown("interrupted control string");
                        Escape::Ground
                    } else {
                        if let Some(head) = &mut code {
                            if c == ';' {
                                if !matches!(head.as_str(), "0" | "1" | "2" | "8") {
                                    self.unknown("unsupported OSC");
                                }
                                code = None;
                            } else if head.len() < CONTROL_LIMIT && c.is_ascii_digit() {
                                head.push(c);
                            } else {
                                self.unknown("unsupported OSC");
                                code = None;
                            }
                        }
                        Escape::String {
                            osc,
                            code,
                            escaped: c == '\u{1b}',
                        }
                    }
                }
            };
        }
        Ok(replies)
    }

    fn ground(&mut self, c: char) -> Escape {
        match c {
            '\u{1b}' => return Escape::Esc,
            '\0' | '\u{7}' | '\u{7f}' => {}
            '\r' => {
                self.col = 1;
                self.wrap = false;
            }
            '\n' => {
                self.row = (self.row + 1).min(usize::from(ROWS));
                self.wrap = false;
            }
            '\u{8}' => {
                self.col = self.col.saturating_sub(1).max(1);
                self.wrap = false;
            }
            '\t' => {
                self.col = (((self.col - 1) / 8 + 1) * 8 + 1).min(usize::from(COLS));
                self.wrap = false;
            }
            ' '..='~' => {
                if self.wrap {
                    self.row = (self.row + 1).min(usize::from(ROWS));
                    self.col = 1;
                }
                self.wrap = self.col == usize::from(COLS);
                if !self.wrap {
                    self.col += 1;
                }
            }
            _ => self.unknown("unsupported control or character width"),
        }
        Escape::Ground
    }

    fn csi(&mut self, body: &str, final_byte: char) -> Result<Option<String>, String> {
        if final_byte == 'm' && body.bytes().all(|b| b.is_ascii_digit() || matches!(b, b';' | b':')) {
            return Ok(None);
        }
        let private = body.starts_with('?');
        let numbers = body.strip_prefix('?').unwrap_or(body);
        if !numbers.bytes().all(|b| b.is_ascii_digit() || b == b';') {
            self.unknown("unsupported CSI parameters");
            return Ok(None);
        }
        let params = numbers
            .split(';')
            .map(|p| if p.is_empty() { Ok(0) } else { p.parse::<u64>() })
            .collect::<Result<Vec<_>, _>>();
        let Ok(params) = params else {
            self.unknown("unsupported CSI parameters");
            return Ok(None);
        };
        if params.iter().any(|p| *p > 9_007_199_254_740_991) {
            self.unknown("oversized CSI parameter");
            return Ok(None);
        }
        if final_byte == 'n' && matches!(body, "6" | "?6") {
            if let Some(why) = self.unknown {
                return Err(format!("QA terminal cannot answer cursor position: {why}"));
            }
            return Ok(Some(format!(
                "\u{1b}[{}{};{}R",
                if private { "?" } else { "" },
                self.row,
                self.col
            )));
        }
        if matches!(final_byte, 'h' | 'l') && matches!(body, "?1" | "?25" | "?2004") {
            return Ok(None);
        }
        let n = params[0].clamp(1, u64::from(COLS.max(ROWS))) as usize;
        if !private && params.len() == 1 {
            match final_byte {
                'A' | 'F' => self.row = self.row.saturating_sub(n).max(1),
                'B' | 'E' => self.row = self.row.saturating_add(n).min(usize::from(ROWS)),
                'C' => self.col = self.col.saturating_add(n).min(usize::from(COLS)),
                'D' => self.col = self.col.saturating_sub(n).max(1),
                'G' | '`' => self.col = n.min(usize::from(COLS)),
                'd' => self.row = n.min(usize::from(ROWS)),
                'J' | 'K' => {
                    if self.wrap || params[0] > if final_byte == 'J' { 3 } else { 2 } {
                        self.unknown("unsupported erase or erase at pending wrap");
                    }
                    return Ok(None);
                }
                'H' | 'f' => {
                    self.row = n.min(usize::from(ROWS));
                    self.col = 1;
                }
                _ => {
                    self.unknown("unsupported CSI");
                    return Ok(None);
                }
            }
            if matches!(final_byte, 'E' | 'F') {
                self.col = 1;
            }
            self.wrap = false;
            return Ok(None);
        }
        if !private && params.len() == 2 && matches!(final_byte, 'H' | 'f') {
            self.row = n.min(usize::from(ROWS));
            self.col = params[1].clamp(1, u64::from(COLS)) as usize;
            self.wrap = false;
            return Ok(None);
        }
        self.unknown("unsupported CSI");
        Ok(None)
    }
}
