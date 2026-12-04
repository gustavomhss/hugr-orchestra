// The ASCII cells needed to recognize an active Node REPL prompt after a ConPTY redraw.
export class PromptScreen {
  revision = 0;
  visible = true;

  constructor(cols, rows) {
    this.cols = cols;
    this.rows = Array.from({ length: rows }, () => this.blank());
  }

  blank() { return { cells: Array(this.cols).fill(" "), prompt: 0 }; }

  put(row, col, char) {
    const line = this.rows[row - 1];
    line.cells[col - 1] = char;
    if (col === 1 && char === ">") line.prompt = ++this.revision;
  }

  scroll() {
    this.rows.shift();
    this.rows.push(this.blank());
  }

  erase(row, col, kind, mode) {
    const line = this.rows[row - 1].cells;
    if (kind === "K") {
      line.fill(" ", mode === 0 ? col - 1 : 0, mode === 1 ? col : this.cols);
    } else if (mode === 0) {
      line.fill(" ", col - 1);
      for (let i = row; i < this.rows.length; i++) this.rows[i] = this.blank();
    } else if (mode === 1) {
      line.fill(" ", 0, col);
      for (let i = 0; i < row - 1; i++) this.rows[i] = this.blank();
    } else if (mode === 2) {
      this.rows = this.rows.map(() => this.blank());
    }
  }

  matches(row, col, after) {
    const line = this.rows[row - 1];
    // ConPTY can move the cursor over the blank after `>` without emitting a space byte.
    return this.visible && col === 3 && line.prompt > after && line.cells[0] === ">" && line.cells.slice(1).every((cell) => cell === " ");
  }
}
