// The QA terminal peer: cursor state only, not a screen or a product terminal emulator.
export class Terminal {
  #row = 1;
  #col = 1;
  #wrap = false;
  #saved;
  #unknown;
  #state = "text";
  #sequence = "";
  #string = "";

  constructor(cols = 100, rows = 30) {
    if (!Number.isSafeInteger(cols) || cols <= 0 || !Number.isSafeInteger(rows) || rows <= 0) {
      throw new Error("invalid QA terminal dimensions");
    }
    this.cols = cols;
    this.rows = rows;
  }

  push(text, lostBefore = 0) {
    if (lostBefore) this.#invalidate("output bytes were lost");
    const replies = [];
    for (const char of text) {
      if (this.#state === "string" || this.#state === "string-esc") {
        if (char === "\x18" || char === "\x1a") {
          this.#invalidate("cancelled terminal control string");
          this.#state = "text";
        } else if (this.#state === "string-esc" && char === "\\" || this.#string === "]" && char === "\x07") {
          if (this.#string === "]" && !/^(?:0|1|2|8);/.test(this.#sequence)) this.#invalidate("unknown OSC effect");
          this.#state = "text";
        } else if (char === "\x1b") {
          this.#state = "string-esc";
        } else {
          if (this.#sequence.length < 128) this.#sequence += char;
          this.#state = "string";
        }
        continue;
      }
      if (this.#state === "esc") {
        this.#state = "text";
        if (char === "[") {
          this.#state = "csi";
          this.#sequence = "";
        } else if ("]PX^_".includes(char)) {
          this.#state = "string";
          this.#string = char;
          this.#sequence = "";
          if (char !== "]") this.#invalidate("unknown terminal control string");
        } else if (char === "7") {
          this.#saved = [this.#row, this.#col, this.#wrap];
        } else if (char === "8") {
          this.#restore();
        } else if (char !== "=" && char !== ">") {
          this.#invalidate("unknown ESC effect");
        }
        continue;
      }
      if (this.#state === "csi") {
        if (this.#sequence.length < 128) this.#sequence += char;
        else this.#invalidate("CSI exceeds the parser bound");
        if (char >= "@" && char <= "~") {
          this.#state = "text";
          const reply = this.#csi(this.#sequence);
          if (reply !== undefined) replies.push(reply);
        }
        continue;
      }
      if (char === "\x1b") this.#state = "esc";
      else if (char === "\r") this.#move(this.#row, 1);
      else if (char === "\n") this.#move(this.#row + 1, this.#col);
      else if (char === "\b") this.#move(this.#row, this.#col - 1);
      else if (char === "\t") this.#move(this.#row, Math.floor((this.#col - 1) / 8 + 1) * 8 + 1);
      else if (char === "\0" || char === "\x07" || char === "\x7f") continue;
      else if (char >= " " && char <= "~") {
        if (this.#wrap) this.#move(this.#row + 1, 1);
        if (this.#col === this.cols) this.#wrap = true;
        else this.#col++;
      } else this.#invalidate("unknown control or Unicode cell width");
    }
    return replies;
  }

  #invalidate(reason) {
    this.#unknown ??= reason;
  }

  #move(row, col) {
    this.#row = Math.max(1, Math.min(this.rows, row));
    this.#col = Math.max(1, Math.min(this.cols, col));
    this.#wrap = false;
  }

  #restore() {
    if (this.#saved) [this.#row, this.#col, this.#wrap] = this.#saved;
    else this.#invalidate("cursor restore without a saved position");
  }

  #csi(sequence) {
    if (sequence === "6n" || sequence === "?6n") {
      if (this.#unknown) throw new Error("QA terminal cursor position unknown: " + this.#unknown);
      return `\x1b[${sequence[0] === "?" ? "?" : ""}${this.#row};${this.#col}R`;
    }
    const final = sequence.at(-1);
    const body = sequence.slice(0, -1);
    if (final === "m" && /^\d*(?:[;:]\d*)*$/.test(body)) return;
    if ("hl".includes(final) && /^\?(?:1|25|2004)$/.test(body)) return;
    if ("JK".includes(final) && /^\d*$/.test(body) && Number(body) <= (final === "J" ? 3 : 2)) {
      if (this.#wrap) this.#invalidate("erase at the pending wrap boundary");
      return;
    }
    if (!/^\d*(?:;\d*)?$/.test(body)) return this.#invalidate("unknown CSI effect");
    const values = body.split(";").map((value) => Number(value) || 1);
    if (values.some((value) => !Number.isSafeInteger(value))) return this.#invalidate("CSI parameter exceeds integer range");
    if ("Hf".includes(final)) return this.#move(values[0], values[1] ?? 1);
    if (values.length !== 1) return this.#invalidate("unknown CSI parameter count");
    const n = values[0];
    if (final === "A") this.#move(this.#row - n, this.#col);
    else if (final === "B") this.#move(this.#row + n, this.#col);
    else if (final === "C") this.#move(this.#row, this.#col + n);
    else if (final === "D") this.#move(this.#row, this.#col - n);
    else if (final === "E") this.#move(this.#row + n, 1);
    else if (final === "F") this.#move(this.#row - n, 1);
    else if (final === "G" || final === "`") this.#move(this.#row, n);
    else if (final === "d") this.#move(n, this.#col);
    else this.#invalidate("unknown CSI effect");
  }
}
