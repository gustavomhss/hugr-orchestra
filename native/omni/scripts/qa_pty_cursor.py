"""Partial cursor intervention for the nonqualifying Linux PTY diagnostic, never product code."""
import codecs
import unicodedata


class Terminal:
    """Track output only; unknown cursor effects prevent a fabricated position reply."""
    def __init__(self, event, respond, cols, rows):
        self.event, self.respond, self.cols, self.rows = event, respond, cols, rows
        self.row, self.col, self.saved = 1, 1, (1, 1)
        self.escape, self.text, self.queries, self.unknown = "", "", [], set()
        self.decoder = codecs.getincrementaldecoder("utf-8")("replace")

    def push(self, data):
        for char in self.decoder.decode(data):
            if self.escape:
                self.escape += char
                if self.escape.startswith(("\x1b]", "\x1bP", "\x1b_", "\x1b^")):
                    if self.escape.startswith("\x1b]") and char == "\x07" or self.escape.endswith("\x1b\\"):
                        if not self.escape.startswith("\x1b]"):
                            self.unknown.add("unmodelled terminal control string")
                        self.escape = ""
                elif self.escape.startswith("\x1b["):
                    if len(self.escape) > 2 and "@" <= char <= "~":
                        self.csi(self.escape)
                        self.escape = ""
                elif len(self.escape) == 2 and char not in "[]":
                    if char == "7":
                        self.saved = self.row, self.col
                    elif char == "8":
                        self.row, self.col = self.saved
                    elif char not in "=>":
                        self.unknown.add(self.escape)
                    self.escape = ""
                if len(self.escape) > 4096:
                    raise ValueError("unterminated terminal escape exceeds bound")
                continue
            if char == "\x1b":
                self.escape = char
                continue
            self.text += char
            if char == "\r":
                self.col = 1
            elif char == "\n":
                self.row = min(self.rows, self.row + 1)
            elif char == "\b":
                self.col = max(1, self.col - 1)
            elif char == "\t":
                self.col = min(self.cols, ((self.col - 1) // 8 + 1) * 8 + 1)
            elif char >= " " and char != "\x7f" and not unicodedata.combining(char):
                if self.col > self.cols:
                    self.row, self.col = min(self.rows, self.row + 1), 1
                self.col += 2 if unicodedata.east_asian_width(char) in "WF" else 1

    def csi(self, sequence):
        if sequence in ("\x1b[6n", "\x1b[?6n"):
            response = f"\x1b[{'?' if '?' in sequence else ''}{self.row};{min(self.cols, self.col)}R"
            query = {"requestHex": sequence.encode().hex(), "row": self.row, "col": min(self.cols, self.col),
                     "responseHex": response.encode().hex() if self.respond and not self.unknown else None,
                     "partialModel": True, "initialModelCell": [1, 1], "cursorKnown": not self.unknown,
                     "unknownControls": sorted(self.unknown)}
            self.queries.append(query)
            self.event({"type": "cursor-query", **query})
            if self.respond and not self.unknown:
                self.respond(response.encode(), "cursor-response-intervention")
            return
        body, final = sequence[2:-1], sequence[-1]
        if final in "mJK" or body in ("?1", "?25", "?2004") and final in "hl":
            return
        try:
            values = [int(value or "1") for value in body.split(";")]
        except ValueError:
            self.unknown.add(sequence)
            return
        n = values[0]
        if final in "ABCD":
            self.row += n if final == "B" else -n if final == "A" else 0
            self.col += n if final == "C" else -n if final == "D" else 0
        elif final in "Hf":
            self.row, self.col = (values + [1])[:2]
        elif final in "EF":
            self.row, self.col = self.row + (n if final == "E" else -n), 1
        elif final in "G`":
            self.col = n
        elif final == "d":
            self.row = n
        elif final == "s":
            self.saved = self.row, self.col
        elif final == "u":
            self.row, self.col = self.saved
        else:
            self.unknown.add(sequence)
        self.row, self.col = max(1, min(self.rows, self.row)), max(1, min(self.cols, self.col))
