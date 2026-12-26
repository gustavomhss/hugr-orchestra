// @atlas/adapter-io — src/native-bound.ts  (the installed bound-Memory entry — F3 work packages A1/A3)
//
// The host builds this exact file into @orchestra/atlas-boundary's `./native-memory` subpath; no Atlas-local
// runtime imports it. It only re-exports, so the reference-model ledger counts `createNativeMemory`'s missing in-tree
// caller on the `native-memory.ts` row (see harness/gates/reference-model-guard.mjs), not here.
//
// It exposes the bound Memory composition — recall, exact fold resolution, write and reconcile under one immutable
// `AtlasBinding` — and the types a host needs to persist its receipts. The ordinary bound door forces the owner
// and root from its binding. The additional raw readNativeTaskFold export is for trusted host-only, independently
// receipt- and grant-verified origin preparation; it is not a model tool and establishes no authorization itself.

export { createNativeMemory, decideProjectRule, proposeProjectRule } from "./native-memory.js"
export { MAX_NATIVE_TASK_LOG_BYTES, nativeTaskShardPath, parseNativeTaskFold, readNativeTaskFold } from "./native-task-fold.js"
export type {
  AtlasBinding,
  BoundEntry,
  BoundRecall,
  BoundRecallQuery,
  DecisionVerdict,
  FoldRefusal,
  FoldVerdict,
  NativeMemory,
  ProjectRuleProposal,
  ProjectRuleDecision,
  ProposalVerdict,
  ReconcileVerdict,
  RecordRef,
  ResumableList,
  ResumableRecord,
  StoreState,
  WriteVerdict,
} from "./native-memory.js"
export type { MemoryRefusal, MemoryRejected } from "./memory-emit.js"
export type {
  ClosingFold,
  MemberId,
  MemoryRecord,
  PrClosingFold,
  PrMemoryEntry,
  ProjectMemoryEntry,
  ResumeUnit,
  TaskMemoryEntry,
} from "@atlas/memory"
