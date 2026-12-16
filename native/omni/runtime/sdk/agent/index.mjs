// Projection over an authorized SDK. It neither creates a grant nor keeps a second execution registry.
import { Buffer } from "node:buffer";

const beforeStart = new Set(["INVALID_CWD", "NOT_FOUND", "NOT_EXECUTABLE", "INVALID_ARGUMENT", "INCOMPATIBLE_ABI"]);

// Bound by actual encoded bytes, including binary data. A cut never breaks a UTF-8 code point.
function excerpt(data, limit) {
  if (data == null) return null;
  if (typeof data !== "string") return { bytes: data.byteLength, binary: true };
  const bytes = Buffer.byteLength(data);
  if (bytes <= limit) return { text: data };
  const target = new Uint8Array(limit);
  const { read, written } = new TextEncoder().encodeInto(data, target);
  return { text: data.slice(0, read), omittedBytes: bytes - written };
}

function capture(result, limit) {
  if (!result) return {};
  const stdout = excerpt(result.stdout, limit);
  if (!result.stages) return { stdout, stderr: excerpt(result.stderr, limit) };
  const index = result.stages.findIndex(s => s.error || s.exit?.success === false || s.launch !== "started");
  const stage = result.stages[index];
  const failure = stage && { position: index + 1, code: stage.error?.code ?? stage.exit?.exitCode ?? null,
    stderr: excerpt(stage.stderr, limit), lostBefore: stage.lostBefore?.toString() ?? null };
  const stages = result.stages.map(s => ({
    execution: s.execution, launch: s.launch, exitCode: s.exit?.exitCode, error: s.error?.code, cleanup: s.cleanup,
  }));
  return { stdout, integrity: result.integrity, stages, failure };
}

function summarize(ref, view, limit) {
  const r = view.request;
  if (!r || r.origin !== ref.origin || r.key !== ref.key) {
    return { ref, state: "unknown", read: r ? "mismatch" : view.read, gap: view.gap };
  }
  return { ref, read: view.read, gap: view.gap, state: r.state, target: r.target, execution: r.execution,
    reason: r.reason, result: r.result, cleanup: r.cleanup, exitCode: r.exit?.exitCode,
    ...capture(r.capture, limit) };
}

export function agent(sdk, { bytesPerStream = 1024, measure, countTokens } = {}) {
  if (!Number.isSafeInteger(bytesPerStream) || bytesPerStream < 0) throw new RangeError("bytesPerStream");

  async function call(action, ref, invoke, project) {
    let answer;
    try {
      answer = project(await invoke());
    } catch (error) {
      const code = error?.code ?? "UNAVAILABLE";
      answer = { ref, state: (action === "run" || action === "pipe") && beforeStart.has(code) ? "not_started" : "unknown", code,
        ...capture(error?.result, bytesPerStream) };
    }
    // Telemetry is optional. A broken meter must not turn an outcome into a retry.
    try {
      if (measure) {
        const payload = JSON.stringify(answer);
        const tokens = await countTokens?.(payload);
        await measure({ action, bytes: Buffer.byteLength(payload), tokens, code: answer.code });
      }
    } catch { /* A client owns its own measurement sink. */ }
    return answer;
  }

  function identify(client, reference) {
    const ref = Object.freeze({ origin: reference.origin, key: reference.key });
    if (!ref.origin || !ref.key) throw new TypeError("missing request identity");
    if (client.origin !== ref.origin) throw new TypeError("wrong origin for this request");
    return ref;
  }

  function read(origin, reference, options) {
    const ref = identify(origin, reference);
    return call("read", ref, () => origin.status(ref.key, options), view => summarize(ref, view, bytesPerStream));
  }

  return {
    run(command, args, options) {
      return call("run", undefined, () => sdk.run(command, args, options), result => ({
        state: "finished", success: result.success, reason: result.reason, exitCode: result.exitCode,
        ...capture(result, bytesPerStream),
      }));
    },
    pipe(stages, options) {
      return call("pipe", undefined, () => sdk.pipe(stages, options), result => ({
        state: "finished", success: result.success, reason: result.reason, cleanup: result.cleanup,
        ...capture(result, bytesPerStream),
      }));
    },
    // The caller retains this exact reference before calling submit. Losing the response only enables a read.
    submit(session, reference, command, args, options) {
      const ref = identify(session, reference);
      return call("submit", ref, () => session.run(ref.key, command, args, options),
        view => summarize(ref, view, bytesPerStream));
    },
    submitPipeline(session, reference, stages, options) {
      const ref = identify(session, reference);
      return call("submit", ref, () => session.pipe(ref.key, stages, options),
        view => summarize(ref, view, bytesPerStream));
    },
    cancel(origin, reference) {
      const ref = identify(origin, reference);
      return call("cancel", ref, () => origin.cancel(ref.key), view => summarize(ref, view, bytesPerStream));
    },
    // The integration retains positions as opaque bytes and controls how much detail to read.
    output(origin, observation, stream, { stage, ...options } = {}) {
      identify(origin, observation.ref);
      const execution = stage === undefined ? observation.execution : observation.stages?.[stage - 1]?.execution;
      if (!execution || !observation.target) throw new TypeError("missing observed execution");
      return origin.output({ target: observation.target, execution, stream }, options);
    },
    resume(origin, ref) { return read(origin, ref); },
    wait(origin, ref, waitMs, signal) { return read(origin, ref, { until: "final", waitMs, signal }); },
  };
}
