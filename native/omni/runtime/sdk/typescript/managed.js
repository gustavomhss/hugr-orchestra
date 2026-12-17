// Every action carries a previously observed version. Never repeat a write on
// a stale control version, even when the same participant still has control.
import { Buffer } from "node:buffer";

export function terminalActions({ link, origin, FabricError, check, submit, checked, literal }) {
  async function change(verb, state, details) {
    const { target, execution, terminal, version } = state;
    for (const field of [target, execution, terminal, version]) literal(field, "terminal version or identity");
    const action = { target, execution, terminal, version, ...details };
    return checked(await submit(undefined, (api, id) => api.control(id, link, verb, action)));
  }

  return {
    async terminal(key, { signal } = {}) {
      check(literal(key, "key").length > 0, "A request key is required");
      const q = { origin, key, condition: 0, cancel: false, terminal: true };
      const reply = checked(await submit(signal, (api, id) => api.inspect(id, link, q)));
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
    async *output(source, { after, signal } = {}) {
      const { target, execution, terminal, stream } = source ?? {};
      const id = [null, "stdout", "stderr", "pty"].indexOf(stream);
      check(id > 0, "Expected stdout, stderr or pty");
      check(literal(target, "target").length && literal(execution, "execution").length, "Missing execution identity");
      check(stream === "pty" ? literal(terminal, "terminal").length : terminal === undefined, "Invalid terminal identity");
      if (after !== undefined) check(after instanceof Uint8Array && after.length, "Invalid output position");
      const query = { target, execution, terminal, stream: id, after: after === undefined ? undefined : Buffer.from(after) };
      const { handle: cursor } = checked(await submit(signal, (api, tag) => api.openOutput(tag, link, query)));
      try {
        for (;;) {
          const item = checked(await submit(signal, (host, tag) => host.childCall(tag, cursor, "read")));
          if (item.end) return;
          if (item.stream !== id || !item.position?.length) {
            throw new FabricError("INCOMPATIBLE_ABI", "Missing output position or mismatched stream");
          }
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
  const { link, check, submit, checked, literal, program, dimension, receipt, count, cleanups } = client;
  function probe(options) {
    if (options === undefined) return undefined;
    const kind = [null, "http", "tcp", "file", "output"].indexOf(options.kind);
    check(kind > 0, "Invalid service check");
    const stream = options.stream === "stderr" ? 2 : 1;
    check(options.stream === undefined || ["stdout", "stderr"].includes(options.stream), "Invalid service stream");
    const criterion = kind === 2 ? "" : options.criterion;
    check(typeof criterion === "string" || (kind === 4 && criterion instanceof Uint8Array), "Missing criterion");
    return { kind, criterion: Buffer.from(criterion), stream: kind === 4 ? stream : 0,
      status: kind === 1 ? count(options.status ?? 200, "HTTP status", 599) : 0 };
  }
  function describe(service) {
    const { name, command, args, cwd, env, ready, health, port, dependencies = [], restarts } = service;
    check(Array.isArray(dependencies), "Invalid dependencies");
    return { name: literal(name, "service name"), program: program(command, args, { cwd, env }),
      ready: probe(ready), health: probe(health), dependencies: Array.from(dependencies, d => literal(d, "dependency")),
      port: port && count(port.number ?? 0, "port", 65535), portEnv: port?.env, http: Boolean(port?.http),
      restarts: count(restarts, "restarts", 0xffffffff) };
  }
  return {
    async up(key, services, options = {}) {
      check(literal(key, "key").length > 0 && Array.isArray(services) && services.length, "Expected services");
      const owner = { ...binding, key, wait: count(options.waitMs, "waitMs", 0xffffffff) };
      const plan = { owner, definitions: Array.from(services, describe), timeout: count(options.timeoutMs, "timeoutMs", 0xffffffff) };
      return receipt(checked(await submit(options.signal, (api, id) => api.up(id, link, plan))), false);
    },
    async stopService(service) {
      check(service.origin === binding.origin && service.session === binding.session, "Service belongs to another session");
      return cleanups[checked(await submit(undefined, (api, id) => api.stopService(id, link, service))).cleanup] ?? "unknown";
    },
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
