// Common public consumer. The control invokes Node twice, including in each fresh caller.
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { backend, cli, describe, failure, tasks } from "./workload.mjs";

export async function consumer(probe) {
  const { filter } = await import(pathToFileURL("lean/dist/core/index.js").href);
  assert(["node", "omni"].includes(probe));
  const executors = { node: backend("node"), probe: backend(probe) };
  async function consume(execute, argv) {
    const raw = await execute(argv);
    const result = filter({ source: "shell", command: argv.join(" "), output: raw.stdout.toString("utf8"),
      termination: { kind: "exited", code: raw.code }, completeness: "complete", presentation: "unknown" });
    const shown = result.replacement === undefined ? raw.stdout : Buffer.from(result.replacement);
    return { ...raw, shown, status: result.status, profile: result.profile ?? null };
  }

  const reference = [];
  for (const [i, task] of [...tasks, failure].entries()) {
    console.log("Checking", task.join(" "));
    const expected = await consume(executors.node, task);
    const actual = await consume(executors.probe, task);
    assert.deepEqual(actual, expected);
    assert.notEqual(expected.status, "failed_open");
    if (task === failure) {
      assert.equal(expected.code, 128);
      assert.match(expected.stderr.toString(), /missing-HuGR-real-host-ref/);
      assert.equal(expected.status, "passthrough");
      assert.deepEqual(expected.shown, expected.stdout);
    } else {
      assert.equal(expected.code, 0);
      assert.equal(expected.stderr.length, 0);
      assert(expected.stdout.length > 0);
    }
    if (i === 0 || i === 2) {
      assert.equal(expected.status, "reduced", task.join(" ") + " did not reduce");
      assert.equal(expected.profile, i === 0 ? "git-status" : "rg");
      assert(expected.shown.length > 0 && expected.shown.length < expected.stdout.length);
    }
    if (i === 0 || i === 1) assert.match(expected.shown.toString(), /README\.md/);
    if (i === 2) assert.match(expected.shown.toString(), /readonly/);
    const output = describe(expected);
    let cliOutput;
    for (const run of Object.values(executors)) {
      const view = await cli(run, task);
      if (i === 0 || i === 2 || task === failure) assert.deepEqual(describe(view), output);
      cliOutput ??= describe(view);
      assert.deepEqual(describe(view), cliOutput);
    }
    reference.push({ argv: task, status: expected.status, profile: expected.profile, output, cliOutput });
  }

  async function measured(scenario, arm) {
    assert(arm === "node" || arm === "probe");
    const run = executors[arm];
    const start = process.hrtime.bigint();
    let response;
    if (scenario === "fresh-search-cli") {
      const child = await executors.node([process.execPath, fileURLToPath(new URL("./fresh.mjs", import.meta.url)), arm === "node" ? "node" : probe], undefined, process.cwd());
      assert.equal(child.code, 0, child.stderr.toString());
      assert.equal(child.stderr.length, 0);
      response = child.stdout;
    } else if (scenario === "parallel") {
      response = await Promise.all(tasks.map((task) => consume(run, task)));
    } else {
      response = [];
      for (const task of tasks) response.push(await consume(run, task));
    }
    const duration = Number(process.hrtime.bigint() - start);
    if (scenario === "fresh-search-cli") {
      assert.deepEqual(JSON.parse(response), reference[2].output);
    } else {
      for (const [i, value] of response.entries()) {
        assert.deepEqual(describe(value), reference[i].output);
        assert.equal(value.status, reference[i].status);
        assert.equal(value.profile, reference[i].profile);
      }
    }
    return duration;
  }
  return { reference, measured };
}
