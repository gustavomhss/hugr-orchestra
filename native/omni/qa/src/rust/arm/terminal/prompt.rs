//! The ASCII cells needed to recognize an active Node REPL prompt after a ConPTY redraw.

use super::{COLS, ROWS};

#[derive(Clone, Copy)]
struct Row {
    cells: [u8; COLS as usize],
    prompt: u64,
}

const BLANK: Row = Row {
    cells: [b' '; COLS as usize],
    prompt: 0,
};

pub(super) struct PromptScreen {
    rows: [Row; ROWS as usize],
    revision: u64,
    pub(super) visible: bool,
}

impl PromptScreen {
    pub(super) fn new() -> Self {
        Self {
            rows: [BLANK; ROWS as usize],
            revision: 0,
            visible: true,
        }
    }

    pub(super) fn checkpoint(&self) -> u64 {
        self.revision
    }

    pub(super) fn put(&mut self, row: usize, col: usize, value: u8) {
        let row = &mut self.rows[row - 1];
        row.cells[col - 1] = value;
        if col == 1 && value == b'>' {
            self.revision = self.revision.saturating_add(1);
            row.prompt = self.revision;
        }
    }

    pub(super) fn scroll(&mut self) {
        self.rows.rotate_left(1);
        self.rows[usize::from(ROWS) - 1] = BLANK;
    }

    pub(super) fn erase(&mut self, row: usize, col: usize, kind: char, mode: u64) {
        let row = row - 1;
        match (kind, mode) {
            ('J', 0) => {
                self.rows[row].cells[col - 1..].fill(b' ');
                self.rows[row + 1..].fill(BLANK);
            }
            ('J', 1) => {
                self.rows[..row].fill(BLANK);
                self.rows[row].cells[..col].fill(b' ');
            }
            ('J', 2) => self.rows.fill(BLANK),
            ('K', 0) => self.rows[row].cells[col - 1..].fill(b' '),
            ('K', 1) => self.rows[row].cells[..col].fill(b' '),
            ('K', 2) => self.rows[row].cells.fill(b' '),
            _ => {}
        }
    }

    pub(super) fn matches(&self, row: usize, col: usize, after: u64) -> bool {
        let row = &self.rows[row - 1];
        // ConPTY can move the cursor over the blank after `>` without emitting a space byte.
        self.visible
            && col == 3
            && row.prompt > after
            && row.cells[0] == b'>'
            && row.cells[1..].iter().all(|&c| c == b' ')
    }

    pub(super) fn trace_row(&self, row: usize) -> (u64, bool, bool) {
        let row = &self.rows[row - 1];
        (row.prompt, row.cells[0] == b'>', row.cells[1..].iter().all(|&c| c == b' '))
    }
}
