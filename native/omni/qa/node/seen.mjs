/** The output read so far, terminal escapes removed (also across chunks), and where the last match ended. */
export class Seen {
  text = "";
  at = 0;
  state = "none";
  push(chunk) {
    for (const c of chunk) {
      const s = this.state;
      if (s === "none") c === "\x1b" ? (this.state = "esc") : (this.text += c);
      else if (s === "esc") this.state = c === "[" ? "csi" : c === "]" ? "osc" : "none";
      else if (s === "csi") this.state = c >= "\x40" && c <= "\x7e" ? "none" : "csi";
      else if (s === "osc") this.state = c === "\x07" ? "none" : c === "\x1b" ? "oscEsc" : "osc";
      else this.state = "none";
    }
  }
  take(needle) {
    const i = this.text.indexOf(needle, this.at);
    if (i < 0) return false;
    this.at = i + needle.length;
    return true;
  }
  rest() {
    const rest = this.text.slice(this.at);
    this.at = this.text.length;
    return rest;
  }
  tail = () => this.text.slice(this.at).slice(-200);
}
