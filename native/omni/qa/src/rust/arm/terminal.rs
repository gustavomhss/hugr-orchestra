//! A bounded cursor model for QA's fresh PTY, with optional ConPTY prompt cells.
//! Unsupported layout leaves position unknown permanently; only a subsequent CPR makes that a QA error.

use std::future::Future;
use std::path::PathBuf;
use std::time::Instant;

use hugr_omni::{Child, Output};
use serde_json::json;

use prompt::PromptScreen;

use super::Seen;

mod prompt;
mod pump;
#[cfg(test)]
mod tests;
mod trace;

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
    prompt_screen: Option<Box<PromptScreen>>,
    trace: Option<trace::Trace>,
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
            prompt_screen: None,
            trace: None,
        }
    }

    pub(super) fn trace_node_prompt(&mut self, path: PathBuf) {
        self.trace = Some(trace::Trace::new(path));
        self.trace_repl_phase("attached");
    }

    pub(super) fn trace_bytes(&mut self, kind: &str, bytes: &[u8], lost: u64) {
        if let Some(trace) = &mut self.trace {
            trace.bytes(kind, bytes, lost);
        }
    }

    pub(super) fn trace_event(&mut self, kind: &str) {
        if let Some(trace) = &mut self.trace {
            trace.event(kind, serde_json::Value::Null);
        }
    }

    pub(super) fn trace_repl_phase(&mut self, kind: &str) {
        if let Some(trace) = &mut self.trace
            && let Some(screen) = &self.prompt_screen
        {
            let (prompt, starts_prompt, blank_suffix) = screen.trace_row(self.row);
            trace.event(kind, json!({
                "row": self.row, "column": self.col, "visible": screen.visible,
                "revision": screen.checkpoint(), "rowPromptRevision": prompt,
                "startsPrompt": starts_prompt, "blankSuffix": blank_suffix,
                "escapeGround": matches!(self.escape, Escape::Ground), "unknown": self.unknown,
            }));
        }
    }

    pub(super) fn track_node_prompt(&mut self) {
        self.prompt_screen = Some(Box::new(PromptScreen::new()));
    }

    pub(super) fn prompt_checkpoint(&self) -> Option<u64> {
        self.prompt_screen.as_deref().map(PromptScreen::checkpoint)
    }

    pub(super) fn node_prompt(&self, after: u64) -> Result<bool, String> {
        if let Some(why) = self.unknown {
            return Err(format!("QA terminal cannot establish a rendered Node prompt: {why}"));
        }
        let screen = self
            .prompt_screen
            .as_deref()
            .ok_or("QA terminal does not track prompt cells")?;
        Ok(matches!(self.escape, Escape::Ground) && screen.matches(self.row, self.col, after))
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
                self.line_feed();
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
                    self.line_feed();
                    self.col = 1;
                }
                if let Some(screen) = &mut self.prompt_screen {
                    screen.put(self.row, self.col, c as u8);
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

    fn line_feed(&mut self) {
        if self.row < usize::from(ROWS) {
            self.row += 1;
        } else if let Some(screen) = &mut self.prompt_screen {
            screen.scroll();
        }
    }

    fn csi(&mut self, body: &str, final_byte: char) -> Result<Option<String>, String> {
        if final_byte == 'c' && body.is_empty() {
            // ConPTY's startup DA1: VT101 with no optional features. Independent of cursor state.
            return Ok(Some("\u{1b}[?1;0c".into()));
        }
        if final_byte == 'm' && body.bytes().all(|b| b.is_ascii_digit() || matches!(b, b';' | b':')) {
            return Ok(None);
        }
        // XTWINOPS 1 restores the window without changing its cells or cursor.
        if self.prompt_screen.is_some() && final_byte == 't' && body == "1" {
            return Ok(None);
        }
        if self.prompt_screen.is_some()
            && final_byte == 'q'
            && matches!(body, " " | "0 " | "1 " | "2 " | "3 " | "4 " | "5 " | "6 ")
        {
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
        if matches!(final_byte, 'h' | 'l') && private {
            if let Some(screen) = &mut self.prompt_screen
                && params.iter().all(|p| matches!(p, 1 | 12 | 25 | 1004 | 2004 | 9001))
            {
                if params.contains(&25) {
                    screen.visible = final_byte == 'h';
                }
                return Ok(None);
            }
            if matches!(body, "?1" | "?25" | "?2004") {
                return Ok(None);
            }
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
                    } else if let Some(screen) = &mut self.prompt_screen {
                        screen.erase(self.row, self.col, final_byte, params[0]);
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
