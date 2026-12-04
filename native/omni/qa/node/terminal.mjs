// The QA terminal peer: cursor state and optional ConPTY prompt cells.
import { PromptScreen } from "./prompt-screen.mjs";

export class Terminal {
  #row = 1;
  #col = 1;
  #wrap = false;
  #saved;
  #unknown;
  #state = "text";
  #sequence = "";
  #string = "";
  #promptScreen;

  constructor(cols = 100, rows = 30) {
    if (!Number.isSafeInteger(cols) || cols <= 0 || !Number.isSafeInteger(rows) || rows <= 0) {
      throw new Error("invalid QA terminal dimensions");
    }
    this.cols = cols;
    this.rows = rows;
  }

  trackNodePrompt() { this.#promptScreen = new PromptScreen(this.cols, this.rows); }

  promptCheckpoint() { return this.#promptScreen?.revision; }

  nodePrompt(after) {
    if (this.#unknown) throw new Error(`QA terminal cannot establish a rendered Node prompt: ${this.#unknown}`);
    return this.#state === "text" && this.#promptScreen.matches(this.#row, this.#col, after);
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
      else if (char === "\n") this.#lineFeed(this.#col);
      else if (char === "\b") this.#move(this.#row, this.#col - 1);
      else if (char === "\t") this.#move(this.#row, Math.floor((this.#col - 1) / 8 + 1) * 8 + 1);
      else if (char === "\0" || char === "\x07" || char === "\x7f") continue;
      else if (char >= " " && char <= "~") {
        if (this.#wrap) this.#lineFeed(1);
        this.#promptScreen?.put(this.#row, this.#col, char);
        if (this.#col === this.cols) this.#wrap = true;
        else this.#col++;
      } else this.#invalidate("unknown control or Unicode cell width");
    }
    return replies;
  }

  #invalidate(reason) {
    this.#unknown ??= reason;
  }

  #invalidateCsi(reason, sequence) {
    // Exclude malformed or incomplete sequences, which could contain ordinary process output.
    if (this.#unknown) return;
    this.#invalidate(/^[\x20-\x3f]*[\x40-\x7e]$/.test(sequence)
      ? `${reason} (CSI hex ${Buffer.from("\x1b[" + sequence, "ascii").toString("hex")})`
      : reason);
  }

  #move(row, col) {
    this.#row = Math.max(1, Math.min(this.rows, row));
    this.#col = Math.max(1, Math.min(this.cols, col));
    this.#wrap = false;
  }

  #lineFeed(col) {
    if (this.#row === this.rows) this.#promptScreen?.scroll();
    this.#move(this.#row + 1, col);
  }

  #restore() {
    if (this.#saved) [this.#row, this.#col, this.#wrap] = this.#saved;
    else this.#invalidate("cursor restore without a saved position");
  }

  #csi(sequence) {
    // ConPTY's startup DA1: VT101 with no optional features. Independent of cursor state.
    if (sequence === "c") return "\x1b[?1;0c";
    if (sequence === "6n" || sequence === "?6n") {
      if (this.#unknown) throw new Error("QA terminal cursor position unknown: " + this.#unknown);
      return `\x1b[${sequence[0] === "?" ? "?" : ""}${this.#row};${this.#col}R`;
    }
    const final = sequence.at(-1);
    const body = sequence.slice(0, -1);
    if (final === "m" && /^\d*(?:[;:]\d*)*$/.test(body)) return;
    // XTWINOPS 1 restores the window without changing its cells or cursor.
    if (this.#promptScreen && sequence === "1t") return;
    if (this.#promptScreen && final === "q" && /^[0-6]? $/.test(body)) return;
    if ("hl".includes(final)) {
      if (this.#promptScreen && /^\?(?:1|12|25|1004|2004|9001)(?:;(?:1|12|25|1004|2004|9001))*$/.test(body)) {
        if (body.slice(1).split(";").includes("25")) this.#promptScreen.visible = final === "h";
        return;
      }
      if (/^\?(?:1|25|2004)$/.test(body)) return;
    }
    if ("JK".includes(final) && /^\d*$/.test(body) && Number(body) <= (final === "J" ? 3 : 2)) {
      if (this.#wrap) this.#invalidateCsi("erase at the pending wrap boundary", sequence);
      else this.#promptScreen?.erase(this.#row, this.#col, final, Number(body));
      return;
    }
    if (!/^\d*(?:;\d*)?$/.test(body)) return this.#invalidateCsi("unknown CSI effect", sequence);
    const values = body.split(";").map((value) => Number(value) || 1);
    if (values.some((value) => !Number.isSafeInteger(value))) return this.#invalidateCsi("CSI parameter exceeds integer range", sequence);
    if ("Hf".includes(final)) return this.#move(values[0], values[1] ?? 1);
    if (values.length !== 1) return this.#invalidateCsi("unknown CSI parameter count", sequence);
    const n = values[0];
    if (final === "A") this.#move(this.#row - n, this.#col);
    else if (final === "B") this.#move(this.#row + n, this.#col);
    else if (final === "C") this.#move(this.#row, this.#col + n);
    else if (final === "D") this.#move(this.#row, this.#col - n);
    else if (final === "E") this.#move(this.#row + n, 1);
    else if (final === "F") this.#move(this.#row - n, 1);
    else if (final === "G" || final === "`") this.#move(this.#row, n);
    else if (final === "d") this.#move(n, this.#col);
    else this.#invalidateCsi("unknown CSI effect", sequence);
  }
}
