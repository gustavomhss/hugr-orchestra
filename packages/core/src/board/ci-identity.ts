import { createHash } from "node:crypto"

export function scope(input: {
  readonly workflow: string; readonly source: string; readonly tree: string; readonly requestInput: string;
  readonly inputs: Readonly<Record<string, string>>; readonly jobs: ReadonlyArray<string>;
}) {
  const inputs = Object.fromEntries(Object.entries(input.inputs).sort(([left], [right]) => left.localeCompare(right)))
  const expectedJobs = [...new Set(input.jobs)].sort()
  const scopeSha = createHash("sha256").update(JSON.stringify({
    workflow: input.workflow, source: input.source, tree: input.tree, requestInput: input.requestInput, inputs, expectedJobs,
  })).digest("hex")
  return { scopeSha, inputs, expectedJobs }
}

export function artifact(requestId: string, scopeSha: string, attempt: number) {
  return `orchestra-ci-${requestId}-${scopeSha}-attempt-${attempt}`
}

/** Called by the workflow with its effective inputs, never with the caller's claimed scope hash. */
export function completion(input: Parameters<typeof scope>[0] & { readonly request: string; readonly runId: number; readonly attempt: number }) {
  const match = /^orchestra-ci:([A-Za-z0-9_-]+):([a-f0-9]{64})$/.exec(input.request)
  if (!match || !/^[a-f0-9]{40}$/.test(input.source) || !/^[a-f0-9]{40}$/.test(input.tree) ||
      !Number.isSafeInteger(input.runId) || input.runId < 1 || !Number.isSafeInteger(input.attempt) || input.attempt < 1)
    throw new Error("CI_RECEIPT_IDENTITY_INVALID")
  const measured = scope(input)
  if (measured.scopeSha !== match[2]) throw new Error("CI_RECEIPT_INPUT_SCOPE_MISMATCH")
  const receipt = { schemaVersion: 1, requestId: match[1]!, ...measured, workflow: input.workflow, sourceSha: input.source,
    treeSha: input.tree, requestInput: input.requestInput, runId: input.runId, runAttempt: input.attempt }
  return { name: artifact(receipt.requestId, receipt.scopeSha, receipt.runAttempt), receipt }
}
