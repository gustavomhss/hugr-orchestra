// Bounded screen model for the ConPTY diagnostic. An unknown layout cannot prove a prompt.
const WIDTH = 100;
const HEIGHT = 30;
const blank = () => Array.from({ length: WIDTH }, () => ({ char: " ", at: 0 }));

export class ConPtyScreen {
  lines = Array.from({ length: HEIGHT }, blank);
  row = 0;
  col = 0;
  at = 0;
  visible = true;
  wrap = false;
  escape = "";
  saved;
  unknown;

  checkpoint() { return this.at; }

  prompt(after) {
    const cells = this.lines[this.row];
    if (this.unknown || this.escape || this.col !== 2 || cells[0].char !== ">" || cells[0].at <= after ||
        cells.slice(1).some(({ char }) => char !== " ")) return undefined;
    return { row: this.row + 1, column: this.col + 1, cells: cells.slice(0, 2).map(({ char }) => char).join(""),
      cursorVisible: this.visible, promptWrittenAt: cells[0].at };
  }

  move(row, col) {
    this.row = Math.max(0, Math.min(HEIGHT - 1, row));
    this.col = Math.max(0, Math.min(WIDTH - 1, col));
    this.wrap = false;
  }

  lineFeed() {
    if (this.row === HEIGHT - 1) {
      this.lines.shift();
      this.lines.push(blank());
    } else this.row++;
    this.wrap = false;
  }

  erase(row, from, to) {
    this.lines[row].fill({ char: " ", at: 0 }, from, to);
  }

  csi(body, final) {
    if (final === "m" && /^[\d;:]*$/.test(body)) return;
    if (final === "q" && /^[0-6]? $/.test(body)) return;
    if ((final === "h" || final === "l") && /^\?(?:12|25|1004|9001|2004)(?:;(?:12|25|1004|9001|2004))*$/.test(body)) {
      if (body.slice(1).split(";").includes("25")) this.visible = final === "h";
      return;
    }
    if (final === "n" && (body === "6" || body === "?6")) return;
    if (!/^\d*(?:;\d*)?$/.test(body)) return void (this.unknown ??= `CSI ${body}${final}`);
    const [first, second] = body.split(";").map(Number);
    const n = first || 1;
    if (final === "H" || final === "f") return this.move(n - 1, (second || 1) - 1);
    if (second !== undefined) return void (this.unknown ??= `CSI ${body}${final}`);
    if (final === "A") return this.move(this.row - n, this.col);
    if (final === "B" || final === "e") return this.move(this.row + n, this.col);
    if (final === "C" || final === "a") return this.move(this.row, this.col + n);
    if (final === "D") return this.move(this.row, this.col - n);
    if (final === "E") return this.move(this.row + n, 0);
    if (final === "F") return this.move(this.row - n, 0);
    if (final === "G" || final === "`") return this.move(this.row, n - 1);
    if (final === "d") return this.move(n - 1, this.col);
    if (final === "s" && body === "") { this.saved = [this.row, this.col]; return; }
    if (final === "u" && body === "" && this.saved) return this.move(...this.saved);
    if (final === "K" && first <= 2) return this.erase(this.row, first === 0 ? this.col : 0, first === 1 ? this.col + 1 : WIDTH);
    if (final === "X") return this.erase(this.row, this.col, this.col + n);
    if (final === "J" && first <= 3) {
      if (first === 2) this.lines = Array.from({ length: HEIGHT }, blank);
      if (first === 0) {
        this.erase(this.row, this.col, WIDTH);
        for (let row = this.row + 1; row < HEIGHT; row++) this.lines[row] = blank();
      } else if (first === 1) {
        this.erase(this.row, 0, this.col + 1);
        for (let row = 0; row < this.row; row++) this.lines[row] = blank();
      }
      return;
    }
    this.unknown ??= `CSI ${body}${final}`;
  }

  feed(text) {
    for (const char of text) {
      this.at++;
      if (this.escape) {
        this.escape += char;
        if (this.escape.startsWith("\x1b[")) {
          if (this.escape.length > 2 && char >= "@" && char <= "~") {
            this.csi(this.escape.slice(2, -1), char);
            this.escape = "";
          }
        } else if (this.escape.startsWith("\x1b]")) {
          if (char === "\x07" || this.escape.endsWith("\x1b\\")) {
            if (!/^\x1b\](?:0|1|2);/.test(this.escape)) this.unknown ??= "unsupported OSC";
            this.escape = "";
          }
        } else {
          if (char === "7") this.saved = [this.row, this.col];
          else if (char === "8" && this.saved) this.move(...this.saved);
          else if (char !== "=" && char !== ">") this.unknown ??= "unsupported ESC";
          this.escape = "";
        }
        if (this.escape.length > 4096) {
          this.unknown ??= "terminal control exceeded 4096 characters";
          this.escape = "";
        }
      } else if (char === "\x1b") this.escape = char;
      else if (char === "\r") this.move(this.row, 0);
      else if (char === "\n") this.lineFeed();
      else if (char === "\b") this.move(this.row, this.col - 1);
      else if (char === "\t") this.move(this.row, (Math.floor(this.col / 8) + 1) * 8);
      else if (char === "\0" || char === "\x07" || char === "\x7f") continue;
      else if (char >= " " && char <= "~") {
        if (this.wrap) { this.lineFeed(); this.col = 0; }
        this.lines[this.row][this.col] = { char, at: this.at };
        if (this.col === WIDTH - 1) this.wrap = true;
        else this.col++;
      } else this.unknown ??= "non-ASCII or unsupported control";
    }
  }
}
