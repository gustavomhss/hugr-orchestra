// One terminal-output reader shared by expect, write and wait. A timeout never discards its pending work.
import { StringDecoder } from "node:string_decoder";
import { Terminal } from "./terminal.mjs";

export class TerminalStream {
  #items;
  #pending;
  #processing;
  #ended = false;
  #failure;
  #trace;
  #terminal = new Terminal(100, 30);
  #decoder = new StringDecoder("utf8");

  constructor(child, consume, trace) {
    this.child = child;
    this.consume = consume;
    this.#trace = trace;
    this.#items = child.output[Symbol.asyncIterator]();
  }

  trackNodePrompt() { this.#terminal.trackNodePrompt(); }

  promptCheckpoint() { return this.#terminal.promptCheckpoint(); }

  nodePrompt(after) { return this.#terminal.nodePrompt(after); }

  #check() {
    if (this.#failure) throw this.#failure;
  }

  #read() {
    this.#pending ??= this.#items.next().then((item) => ({ kind: "output", item }));
    this.#pending.catch((error) => { this.#failure ??= error; });
    return this.#pending;
  }

  #accept(item) {
    this.#pending = undefined;
    this.#processing = (async () => {
      if (item.done) {
        this.#ended = true;
        this.#trace?.event("output-eof");
        const tail = this.#decoder.end();
        this.#terminal.push(tail);
        this.consume(tail);
        return false;
      }
      this.#trace?.bytes("output", item.value.data, item.value.lostBefore ?? 0);
      if (item.value.lostBefore > 0) throw new Error("QA terminal output bytes were lost");
      const text = typeof item.value.data === "string" ? item.value.data : this.#decoder.write(Buffer.from(item.value.data));
      const replies = this.#terminal.push(text, item.value.lostBefore ?? 0);
      // The chunk was acquired. Finish its replies before racing the operation again; never retry a write.
      for (const reply of replies) {
        this.#trace?.bytes("terminal-reply", reply);
        await this.child.write(reply);
        this.#trace?.event("terminal-reply-accepted");
      }
      this.consume(text);
      return true;
    })();
    this.#processing.catch((error) => { this.#failure ??= error; });
  }

  async #processed(until) {
    const result = await bounded(this.#processing, until);
    this.#processing = undefined;
    return result;
  }

  async more(until) {
    this.#check();
    if (this.#processing) return this.#processed(until);
    if (this.#ended) return false;
    const next = await bounded(this.#read(), until);
    this.#accept(next.item);
    return this.#processed(until);
  }

  write(data) {
    return this.#during(() => {
      this.#trace?.bytes("input", data);
      return this.child.write(data);
    }, Infinity);
  }

  wait(until) {
    return this.#during(() => this.child.wait(), until);
  }

  async #during(start, until) {
    this.#check();
    if (this.#processing) await this.#processed(until);
    let settled;
    const operation = start().then(
      (value) => (settled = { ok: true, value }),
      (error) => (settled = { ok: false, error }),
    );
    for (;;) {
      this.#check();
      const next = await bounded(this.#ended ? operation : Promise.race([operation, this.#read()]), until);
      // A previously fulfilled tagged read can win the race's microtask ordering. Keep it pending if
      // the operation has settled by this continuation, before accepting ownership of the chunk.
      if (settled) {
        if (!settled.ok) throw settled.error;
        return settled.value;
      }
      this.#accept(next.item);
      await this.#processed(until);
    }
  }
}

async function bounded(promise, until) {
  if (until === Infinity) return promise;
  const remaining = until - Date.now();
  if (remaining <= 0) throw new Error("timed out");
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("timed out")), remaining);
    })]);
  } finally {
    clearTimeout(timer);
  }
}
