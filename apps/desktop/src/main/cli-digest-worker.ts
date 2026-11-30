import { parentPort, workerData } from "node:worker_threads"
import { verifyCliArtifact } from "./cli-artifact-integrity"

export type CliDigestWorkerInput = { directory: string; target: string }
export type CliDigestWorkerResult = {
  artifact: Awaited<ReturnType<typeof verifyCliArtifact>>
  verifiedAt: number
}

if (!parentPort) throw new Error("CLI digest must run in a worker")
const input = workerData as CliDigestWorkerInput
const artifact = await verifyCliArtifact(input.directory, input.target, undefined, 8 * 1024 * 1024)
parentPort.postMessage({ artifact, verifiedAt: Date.now() } satisfies CliDigestWorkerResult)
