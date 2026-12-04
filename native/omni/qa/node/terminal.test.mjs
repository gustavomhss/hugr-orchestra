// Private QA terminal controls. Run only in CI: node --test qa/node/terminal.test.mjs.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Terminal } from "./terminal.mjs";
import { TerminalStream } from "./terminal-stream.mjs";

const query = "\x1b[6n";
const cpr = (row, col) => `\x1b[${row};${col}R`;

test("the rendered Node prompt requires fresh cells and the active cursor", () => {
  for (const falsePrompt of [">\x1b[1;2H", ">\x1b[2;3H", "> different text\x1b[1;3H",
    "\x1b]0;> \x07\x1b[1;3H", "\x1b[?25l>\x1b[1;3H", ">\x1b[1;3H\x1b[2J", "\x1b[1t\x1b[1;3H"]) {
    const terminal = new Terminal();
    terminal.trackNodePrompt();
    terminal.push(falsePrompt);
    assert(!terminal.nodePrompt(0), JSON.stringify(falsePrompt));
  }

  const terminal = new Terminal();
  terminal.trackNodePrompt();
  const redraw = "\x1b[1t\x1b[2J\x1b[3;1H\x1b[?25l>\x1b[K\r\n\x1b[K\r\n\x1b[3;3H\x1b[?25h\x1b[1t";
  for (const byte of redraw) terminal.push(byte);
  assert(terminal.nodePrompt(0));
  const after = terminal.promptCheckpoint();
  terminal.push("\x1b[2;3H\x1b[3;3H");
  assert(!terminal.nodePrompt(after));
  terminal.push("\x1b[30;1H>\x1b[K\r\n\x1b[29;3H");
  assert(terminal.nodePrompt(after));

  for (const unsupported of ["\x1b[2t", "\x1b[8;24;80t", "\x1b[1;0t", "\x1b[?1t"]) {
    const terminal = new Terminal();
    terminal.trackNodePrompt();
    terminal.push("> " + unsupported);
    assert.throws(() => terminal.nodePrompt(0), /unknown CSI/, JSON.stringify(unsupported));
  }
});

test("ConPTY Primary Device Attributes replies in order without moving the prompt", () => {
  const text = "\x1b]0;title\x1b[c\x07\x1b[1t\x1b[c> " + query;
  for (let split = 0; split <= text.length; split++) {
    const terminal = new Terminal();
    terminal.trackNodePrompt();
    assert.deepEqual([...terminal.push(text.slice(0, split)), ...terminal.push(text.slice(split))], ["\x1b[?1;0c", cpr(1, 3)]);
    assert(terminal.nodePrompt(0));
  }
  for (const unmodeled of ["\x1b[>c", "\x1b[?c", "\x1b[1c", "\x1b[?1;0c"]) {
    const terminal = new Terminal();
    terminal.trackNodePrompt();
    assert.deepEqual(terminal.push(unmodeled), []);
    assert.deepEqual(terminal.push("\x1b[c> "), ["\x1b[?1;0c"]);
    assert.throws(() => terminal.nodePrompt(0), /unknown CSI/);
  }
});

test("the retained r13 PTY bytes yield the six observed CPR positions across chunk boundaries", () => {
  const raw = readFileSync(new URL("../../docs/evidence/qualification-2026-12-03/runs/93e4c37/pty-diagnostic/plain-cursor-response/output.bin", import.meta.url));
  assert.equal(createHash("sha256").update(raw).digest("hex"), "ebc6aa1308edd9073603fb11cadd6eb215cf35c669732f23cfb4ebfa642490c5");
  const expected = [cpr(1, 1), cpr(1, 5), cpr(5, 1), cpr(5, 5), cpr(10, 1), cpr(10, 5)];
  for (const size of [1, 2, 3, 7, 31, raw.length]) {
    const terminal = new Terminal();
    const replies = [];
    for (let at = 0; at < raw.length; at += size) replies.push(...terminal.push(raw.subarray(at, at + size).toString("ascii")));
    assert.deepEqual(replies, expected, `chunk size ${size}`);
  }
});

test("queries take the position at their own byte, with delayed wrap and full-height scrolling", () => {
  const terminal = new Terminal(4, 2);
  assert.deepEqual(terminal.push("abcd" + query + "e" + query + "fghI" + query), [cpr(1, 4), cpr(2, 2), cpr(2, 2)]);
  assert.deepEqual(terminal.push("\r\nX\x1b[?6n"), ["\x1b[?2;2R"]);
});

test("CR LF BS HT and cursor movements have explicit bounded coordinates", () => {
  const terminal = new Terminal();
  const vectors = [
    ["abc\b\t" + query, cpr(1, 9)], ["\r\n" + query, cpr(2, 1)],
    ["\x1b[3;8H" + query, cpr(3, 8)], ["\x1b[0A\x1b[2C" + query, cpr(2, 10)],
    ["\x1b[99B\x1b[99D" + query, cpr(30, 1)], ["\x1b[2F" + query, cpr(28, 1)],
    ["\x1b[1E\x1b[9G" + query, cpr(29, 9)], ["\x1b[2d\x1b[3`" + query, cpr(2, 3)],
    ["\x1b[f" + query, cpr(1, 1)],
  ];
  for (const [input, expected] of vectors) assert.deepEqual(terminal.push(input), [expected]);
});

test("save and restore preserve cursor and pending wrap; erase at that boundary is unknown", () => {
  const terminal = new Terminal(4, 2);
  assert.deepEqual(terminal.push("abcd\x1b7\r\n\x1b8X" + query), [cpr(2, 2)]);
  assert.deepEqual(terminal.push("\x1b7\r\x1b8" + query), [cpr(2, 2)]);
  assert.deepEqual(terminal.push("\x1b[0J\x1b[2K" + query), [cpr(2, 2)]);
  for (const erase of ["J", "K"]) {
    const boundary = new Terminal(4, 2);
    boundary.push("abcd\x1b[0" + erase + "X");
    assert.throws(() => boundary.push(query), /pending wrap/);
  }
});

test("known title and hyperlink strings never expose their embedded queries", () => {
  for (const code of [0, 1, 2, 8]) {
    for (const terminator of ["\x07", "\x1b\\"]) {
      const terminal = new Terminal();
      const text = `ab\x1b]${code};inside${query}${terminator}c${query}`;
      const replies = [...text].flatMap((char) => terminal.push(char));
      assert.deepEqual(replies, [cpr(1, 4)]);
    }
  }
});

test("unknown strings consume embedded queries and invalidate later positions", () => {
  for (const start of ["\x1bP", "\x1b_", "\x1b^", "\x1bX", "\x1b]999;"]) {
    const terminal = new Terminal();
    for (const char of start + "hidden" + query + "\x1b\\") assert.deepEqual(terminal.push(char), []);
    assert.throws(() => terminal.push(query), /unknown/);
  }
});

test("CAN and SUB cancel control strings and invalidate subsequent cursor queries", () => {
  for (const start of ["\x1b]0;title", "\x1bP", "\x1b_", "\x1b^", "\x1bX"]) {
    for (const cancel of ["\x18", "\x1a"]) {
      const terminal = new Terminal();
      terminal.push(start + cancel + "X");
      assert.throws(() => terminal.push(query), /unknown/);
    }
  }
});

test("unknown width, loss and cursor controls cannot be repaired by fabricating a new position", () => {
  for (const unknown of ["é", "\x0b", "\x1b[?7l", "\x1b[2;20r", "\x1b[99999999999999999999A", "\x1b8", "\x1b[s", "\x1b[u"]) {
    const terminal = new Terminal();
    assert.deepEqual(terminal.push(unknown + "text without query"), []);
    assert.throws(() => terminal.push("\x1b[1;1H" + query), /unknown/);
  }
  const lost = new Terminal();
  lost.push("", 1);
  assert.throws(() => lost.push(query), /lost/);
});

test("the first unsupported CSI keeps prompt detection closed and records only CSI bytes", () => {
  const terminal = new Terminal();
  terminal.trackNodePrompt();
  terminal.push("text\x1b[?7");
  terminal.push("l\x1b[1;20r> ");
  assert.throws(() => terminal.nodePrompt(0), {
    message: "QA terminal cannot establish a rendered Node prompt: unknown CSI effect (CSI hex 1b5b3f376c)",
  });
});

test("SGR and known keyboard/visibility modes do not move the cursor", () => {
  const terminal = new Terminal();
  assert.deepEqual(terminal.push("\0\x07\x1b=\x1b>\x1b[31mA\x1b[0m\x1b[?1h\x1b[?1l\x1b[?25l\x1b[?25h\x1b[?2004h\x1b[?2004l" + query), [cpr(1, 2)]);
});

function fixture(onWrite = () => {}) {
  const queue = [];
  let pending;
  let reads = 0;
  const firstRead = Promise.withResolvers();
  const consumed = Promise.withResolvers();
  const exit = Promise.withResolvers();
  const seen = [];
  const writes = [];
  const enqueue = (item) => {
    if (!pending) return queue.push(item);
    const resolve = pending;
    pending = undefined;
    resolve(item);
  };
  const output = {
    [Symbol.asyncIterator]() { return this; },
    next() {
      assert.equal(pending, undefined, "there must be only one pending next()");
      reads++;
      firstRead.resolve();
      if (queue.length) return Promise.resolve(queue.shift());
      return new Promise((resolve) => { pending = resolve; });
    },
  };
  const child = {
    output,
    async write(data) { writes.push(data); return onWrite(data); },
    wait: () => exit.promise,
  };
  return {
    stream: new TerminalStream(child, (text) => { seen.push(text); consumed.resolve(); }),
    push: (data, lostBefore = 0) => enqueue({ done: false, value: { data, lostBefore } }),
    end: () => enqueue({ done: true }),
    reads: () => reads, firstRead: firstRead.promise, consumed: consumed.promise, exit, seen, writes,
  };
}

test("a read timeout keeps the same next() and consumes its eventual chunk once", { timeout: 2000 }, async () => {
  const f = fixture();
  const waiting = f.stream.more(Date.now() + 20);
  await f.firstRead;
  await assert.rejects(waiting, /timed out/);
  f.push("ready");
  assert.equal(await f.stream.more(Date.now() + 1000), true);
  assert.deepEqual(f.seen, ["ready"]);
  assert.equal(f.reads(), 1);
});

test("an acquired chunk and its pending reply survive timeout without a retry", { timeout: 2000 }, async () => {
  const reply = Promise.withResolvers();
  const writing = Promise.withResolvers();
  const f = fixture(() => { writing.resolve(); return reply.promise; });
  f.push(query + "ready");
  const waiting = f.stream.more(Date.now() + 20);
  await writing.promise;
  await assert.rejects(waiting, /timed out/);
  reply.resolve();
  assert.equal(await f.stream.more(Date.now() + 1000), true);
  assert.deepEqual(f.writes, [cpr(1, 1)]);
  assert.deepEqual(f.seen, [query + "ready"]);
  assert.equal(f.reads(), 1);
});

test("a query after write(exit) is answered while waiting for root exit", { timeout: 2000 }, async () => {
  const f = fixture((data) => { if (data === cpr(1, 1)) f.exit.resolve({ exitCode: 0 }); });
  await f.stream.write("exit\r");
  const waiting = f.stream.wait(Date.now() + 1000);
  f.push(query);
  assert.deepEqual(await waiting, { exitCode: 0 });
  assert.deepEqual(f.writes, ["exit\r", cpr(1, 1)]);
  assert.deepEqual(f.seen, [query]);
});

test("queries are served during a single pending command write", { timeout: 2000 }, async () => {
  const command = Promise.withResolvers();
  const writing = Promise.withResolvers();
  const f = fixture((data) => {
    if (data === "say\r") { writing.resolve(); return command.promise; }
    command.resolve();
  });
  const waiting = f.stream.write("say\r");
  await writing.promise;
  f.push(query);
  await waiting;
  assert.deepEqual(f.writes, ["say\r", cpr(1, 1)]);
});

test("reply failure wins over an operation that completes during the acquired chunk", { timeout: 2000 }, async () => {
  const f = fixture(() => { f.exit.resolve({ exitCode: 0 }); throw new Error("reply rejected"); });
  f.push(query);
  await assert.rejects(f.stream.wait(Date.now() + 1000), /reply rejected/);
  assert.deepEqual(f.seen, []);
  assert.deepEqual(f.writes, [cpr(1, 1)]);
});

test("a failed command write is propagated once", async () => {
  const f = fixture(() => { throw new Error("command rejected"); });
  await assert.rejects(f.stream.write("command"), /command rejected/);
  assert.deepEqual(f.writes, ["command"]);
});

test("root exit does not require EOF and does not discard the outstanding read", { timeout: 2000 }, async () => {
  const f = fixture();
  f.exit.resolve({ exitCode: 7 });
  assert.deepEqual(await f.stream.wait(Date.now() + 1000), { exitCode: 7 });
  f.push("descendant output");
  assert.equal(await f.stream.more(Date.now() + 1000), true);
  assert.deepEqual(f.seen, ["descendant output"]);
  assert.equal(f.reads(), 1);
});

test("an already-settled root exit wins over a previously fulfilled pending read", { timeout: 2000 }, async () => {
  const f = fixture();
  await f.stream.write("exit\r");
  f.push(query);
  await Promise.resolve(); // Settle the existing next().then tag before constructing the wait operation.
  f.exit.resolve({ exitCode: 0 });
  assert.deepEqual(await f.stream.wait(Date.now() + 1000), { exitCode: 0 });
  assert.deepEqual(f.writes, ["exit\r"], "wait must not acquire the old chunk after root exit");
  assert.deepEqual(f.seen, []);
  assert.equal(await f.stream.more(Date.now() + 1000), true);
  assert.deepEqual(f.writes, ["exit\r", cpr(1, 1)]);
  assert.deepEqual(f.seen, [query]);
  assert.equal(f.reads(), 1);
});

test("EOF stops reading while wait still requires the root result", { timeout: 2000 }, async () => {
  const f = fixture();
  f.end();
  const waiting = f.stream.wait(Date.now() + 1000);
  await f.consumed;
  f.exit.resolve({ exitCode: 9 });
  assert.deepEqual(await waiting, { exitCode: 9 });
  assert.equal(f.reads(), 1);
});

test("output loss fails even without a later query or with an empty last chunk", async () => {
  for (const text of ["marker", ""]) {
    const f = fixture();
    f.push(text, 1);
    await assert.rejects(f.stream.more(Date.now() + 1000), /output bytes were lost/);
    assert.deepEqual(f.seen, []);
  }
});

test("fragmented UTF8 makes unknown width explicit instead of counting replacement cells", async () => {
  const f = fixture();
  f.push(Buffer.from([0xc3]));
  await f.stream.more(Date.now() + 1000);
  f.push(Buffer.from([0xa9]));
  await f.stream.more(Date.now() + 1000);
  f.push(query);
  await assert.rejects(f.stream.more(Date.now() + 1000), /Unicode cell width/);
  assert.equal(f.seen.join(""), "é");
  assert.deepEqual(f.writes, []);
});

test("queries do not renew the absolute wait deadline", { timeout: 3000 }, async () => {
  let active = true;
  let timer;
  const f = fixture(() => {
    if (f.writes.length < 60) timer = setTimeout(() => { if (active) f.push(query); }, 10);
  });
  f.push(query);
  try {
    await assert.rejects(f.stream.wait(Date.now() + 100), /timed out/);
    assert(f.writes.length < 60, "a renewed deadline consumed the complete 600 ms query stream");
  } finally {
    active = false;
    clearTimeout(timer);
    f.end();
    f.exit.resolve({ exitCode: 0 });
  }
});
