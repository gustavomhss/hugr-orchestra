// Every action carries a previously observed version. Never repeat a write on
// a stale control version, even when the same participant still has control.
import { Buffer } from "node:buffer";

export function terminalActions({ link, origin, check, submit, checked, literal }) {
  async function inspect(key, signal, output, after) {
    check(literal(key, "key").length > 0, "A request key is required");
    const q = { origin, key, condition: 0, cancel: false, output, terminal: !output, after };
    return checked(await submit(signal, (api, id) => api.inspect(id, link, q)));
  }

  async function change(verb, state, details) {
    const { target, execution, terminal, version } = state;
    for (const field of [target, execution, terminal, version]) literal(field, "terminal version or identity");
    const action = { target, execution, terminal, version, ...details };
    return checked(await submit(undefined, (api, id) => api.control(id, link, verb, action)));
  }

  return {
    async terminal(key, { signal } = {}) {
      const reply = await inspect(key, signal, false);
      return { control: reply.control ?? null, attention: reply.attention ?? null, gap: Boolean(reply.gap) };
    },
    async take(state, notice) {
      return (await change("take", state, { notice })).control;
    },
    async transfer(state, recipient, notice) {
      check(recipient, "Expected a terminal control recipient");
      return (await change("transfer", state, { recipient, notice })).control;
    },
    async ask(state, notice, prompt) {
      return (await change("ask", state, { notice: literal(notice, "notice"), prompt })).attention;
    },
    async resolve(state, notice, decision) {
      return (await change("resolve", state, { notice: literal(notice, "notice"), decision })).attention;
    },
    async write(state, data, notice) {
      check(typeof data === "string" || data instanceof Uint8Array, "Expected string or Uint8Array");
      await change("write", state, { data: Buffer.from(data), notice });
    },
    async *output(key, { after, signal } = {}) {
      if (after !== undefined) check(after instanceof Uint8Array, "Invalid output position");
      const opened = await inspect(key, signal, true, after === undefined ? undefined : Buffer.from(after));
      const cursor = opened.handle;
      try {
        for (;;) {
          const item = checked(await submit(signal, (host, id) => host.childCall(id, cursor, "read")));
          if (item.end) return;
          const stream = [null, "stdout", "stderr", "pty"][item.stream];
          check(stream && item.position, "Invalid cursor response");
          yield {
            stream, data: item.stdout, position: item.position,
            lostBefore: item.lostBefore === undefined ? undefined : BigInt(item.lostBefore),
          };
        }
      } finally {
        cursor.close();
      }
    },
  };
}

export function sessionActions(client, binding) {
  const { link, check, submit, checked, literal, program, dimension, receipt } = client;
  return {
    async terminal(key, command, args = [], options = {}) {
      check(literal(key, "key").length > 0, "A request key is required");
      const open = {
        owner: { ...binding, key }, program: program(command, args, options),
        cols: dimension(options.cols ?? 80), rows: dimension(options.rows ?? 24),
      };
      const response = checked(await submit(options.signal, (api, id) => api.terminal(id, link, open)));
      return receipt(response, false);
    },
  };
}
