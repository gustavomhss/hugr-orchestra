import { AsyncLocalStorage } from "node:async_hooks"
import type { StoreProjection } from "../packages/knowledge/src/index.ts"

// The pinned governed emitter invokes the fence inside every projection CAS attempt.
export const generationFence = new AsyncLocalStorage<(projection: StoreProjection) => boolean>()
