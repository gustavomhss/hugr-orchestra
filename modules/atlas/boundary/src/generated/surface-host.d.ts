
type Hash = string & {
	readonly __brand: "Hash";
};
type SubtreeHash = string & {
	readonly __brand: "SubtreeHash";
};
type NodeKey = string & {
	readonly __brand: "NodeKey";
};
interface StructRef {
	readonly kind: "symbol" | "block" | "file" | "repo" | "project" | "directory";
	/**
	 * A REPO-RELATIVE PATH, and — since #155 — only ever that. **ONE FORM. There is no union.**
	 *
	 * Written down because the failure was SILENCE, not complexity (task #159). This field was an UNSTATED
	 * union: `adapter-io/src/git-history.ts` `fileRef` put a repo-relative path here, while
	 * `genesis/src/seeds.ts` `structuralFrontier` put a DEPENDENCY-GRAPH NODE-IDENTITY HASH here. Every
	 * reader — `createFileSourceReader`, `filePathOf`, `bucketOf` — assumed a path, so on a thin-history
	 * repository every site threw `source-unreadable`. The type said `string` and both producers were
	 * type-correct; nothing could have caught it.
	 *
	 * #155 (D5 REJECT) fixed it AT THE PRODUCER: `structuralFrontier` now resolves the node-identity key
	 * back to a path through the index correspondence and DROPS any dep-graph node with no spatial
	 * counterpart (counted out as `StructuralFrontier.droppedNoPath`, never silently). So the second form
	 * was ELIMINATED rather than taught to consumers.
	 *
	 * WHAT A READER MAY ASSUME, therefore: a repo-relative path, usable as a filesystem path after the
	 * containment checks, and as a resolution key into the spatial/territory axes. For `symbol`/`block` the
	 * path is extended by the `::`-separated unit chain (`file::item::block`, `adapter-io/src/ast.ts`) — the
	 * FILE portion is the prefix up to the first `::`. A reader that needs the file must take that prefix
	 * (`filePathOf`), never the whole string.
	 *
	 * WHAT A PRODUCER OWES: a path that exists in the repository, or nothing at all. A producer that holds
	 * only a node identity MUST resolve it or drop the site — it may NOT widen this field back into a union.
	 */
	readonly qualifiedPath: string;
	readonly subtreeHash: SubtreeHash;
}
type Tier = "T0" | "T1" | "T2";
type Status = "HOLDS" | "BROKEN" | "NA" | "advisory";
interface Territory {
	readonly name: string;
	readonly owner: string;
	readonly tier: Tier;
	readonly globs: readonly string[];
}
interface Event$1 {
	readonly id: Hash;
	readonly seq: number;
	readonly nodeKey?: NodeKey;
	readonly contentHash: Hash;
	readonly fresh: boolean;
	readonly supersedes: readonly Hash[];
	readonly payload: unknown;
}
type ClaimEntry = Event$1;
interface Grounding {
	readonly entries: readonly GroundingEntry[];
}
interface GroundingEntry {
	readonly anchor: StructRef;
	readonly path: string;
	readonly displayLines?: string;
	readonly span?: GroundingSpan;
}
interface GroundingSpan {
	readonly contentHash: Hash;
	readonly start: number;
	readonly end: number;
}
interface NegationNode {
	readonly kind: "negation";
	readonly id: NodeKey;
	readonly tier: Tier;
	readonly relationKind: RelationKind;
	readonly target: string;
	readonly scope: string;
	readonly grounding: Grounding;
	readonly edgeModel: string;
	readonly freshness: KnowledgeFreshness;
	readonly claims: readonly ClaimEntry[];
	readonly authoring: "NEGATED" | "SUPERSEDED";
	readonly obviousness?: ObviousnessScore;
	readonly seal?: Seal;
	/**
	 * THE AUTHZ SCOPE (F3 — WP-96-N, owner-ratified 2026-08-11, amends #99b/ADR-0015 D3). ADDITIVE + OPTIONAL.
	 * The scope the DOOR's authz gate binds instead of the witness `scope`, when present. It is NEVER an
	 * identity leg: `negationKey` is `(relationKind, target, scope)` over the WITNESS directory and does NOT
	 * read this field, so two negations differing only in `authzScope` are the SAME node. It is also NOT read
	 * by the honest-abstention law (scope-open / target-not-global / scope-empty / target-unresolvable), which operates on the
	 * witness `scope` — the assertion is still ABOUT that scope.
	 *   - ABSENT ⇒ authz binds the witness `scope` EXACTLY as before (human-emitted negations UNCHANGED, the
	 *     back-compat floor: an `atlas emit --negation` over `src/pay` still needs authority over `src/pay`).
	 *   - PRESENT ⇒ authz binds `authzScope`. This is what lets a MINED negation carry its WITNESS directory as
	 *     identity (so it is the real, groundable scoped-negative) while being authorized by the orchestrator's
	 *     `atlas:mined` grant — the split #99b's single-scope shape could not express (a miner holds no
	 *     authority over an arbitrary source directory it happened to prove closed).
	 */
	readonly authzScope?: string;
}
interface TransitionNode {
	readonly kind: "transition";
	readonly id: NodeKey;
	readonly tier: Tier;
	readonly unitKey: string;
	readonly shaBefore: string;
	readonly shaAfter: string;
	readonly grounding: Grounding;
	readonly freshness: KnowledgeFreshness;
	readonly claims: readonly ClaimEntry[];
	readonly authoring: "TRANSITIONED" | "SUPERSEDED";
	readonly seal?: Seal;
	readonly derivation?: string;
	readonly scope?: string;
	readonly obviousness?: ObviousnessScore;
}
type TestVacuityShape = "assertion-only-in-catch" | "no-assertion-in-test" | "assertion-never-invoked";
interface TestVacuityNode {
	readonly kind: "test-vacuity";
	readonly id: NodeKey;
	readonly tier: Tier;
	readonly unitKey: string;
	readonly testName: string;
	readonly shape: TestVacuityShape;
	readonly grounding: Grounding;
	readonly freshness: KnowledgeFreshness;
	readonly claims: readonly ClaimEntry[];
	readonly authoring: "PROVEN" | "SUPERSEDED";
	readonly seal?: Seal;
	readonly witness?: TestVacuityWitness;
	readonly scope?: string;
	readonly obviousness?: ObviousnessScore;
}
interface TestVacuityWitness {
	readonly shape: TestVacuityShape;
	readonly testName: string;
}
type KnowledgeFreshness = "FRESH" | "DRIFTED";
interface ClaimProvenance {
	readonly source: string;
	readonly trusted: boolean;
	readonly sha?: string;
}
type Check = {
	readonly kind: "index-query";
	readonly query: string;
} | {
	readonly kind: "assertion";
	readonly expr: string;
};
type GroundedFact = AdvisoryNode | PredicateNode | RelationNode | NegationNode | TransitionNode | TestVacuityNode;
type RelationKind = "depends-on" | "calls";
interface RelationNode {
	readonly kind: "relation";
	readonly id: NodeKey;
	readonly tier: Tier;
	readonly relationKind: RelationKind;
	readonly endpointA: string;
	readonly endpointB: string;
	readonly grounding: Grounding;
	readonly freshness: KnowledgeFreshness;
	readonly claims: readonly ClaimEntry[];
	readonly authoring: "RELATED" | "SUPERSEDED";
	readonly scope?: string;
	readonly obviousness?: ObviousnessScore;
	readonly seal?: Seal;
	readonly witness?: RelationWitness;
}
type ObviousnessRank = "obvious" | "non-obvious";
type Seal = "proven" | "justified";
interface PredicateWitness {
	readonly slot: PredicateSlot;
	readonly target: string;
	readonly scope: string;
	readonly atLeast?: number;
}
interface RelationWitness {
	readonly relationKind: RelationKind;
	readonly target: string;
	readonly sourceScope: string;
}
interface ObviousnessScore {
	readonly rank: ObviousnessRank;
	/** Provenance. The harness's predicate over the SOURCE BYTES — never a field the proposer wrote. */
	readonly by: "harness-predicate";
}
interface AdvisoryNode {
	readonly kind: "advisory";
	readonly id: NodeKey;
	readonly tier: Tier;
	readonly claimNorm: string;
	readonly grounding: Grounding;
	readonly freshness: KnowledgeFreshness;
	readonly claims: readonly ClaimEntry[];
	readonly provenance?: ClaimProvenance;
	readonly authoring: "ADVISORY" | "SUPERSEDED";
	readonly scope?: string;
	readonly predicateSlot?: PredicateSlot;
	/** ADR-0012 — the stored obviousness score. ADDITIVE + absent-tolerant, exactly as the N11 `builtAt` /
	 *  `sameAs` widening (task #75): old data stays readable, no migration, no default fabricated. TOTALITY
	 *  ("every emitted fact carries a score") is enforced BEHAVIOURALLY at the emit path + its goldens, the
	 *  same way KNOW-11's "every fact MUST carry a scope" is — not by the type, because ~17 merged
	 *  `GroundedFact` literals predate the field and a required field would make them unreadable. */
	readonly obviousness?: ObviousnessScore;
	readonly seal?: Seal;
	readonly witness?: PredicateWitness;
	/** ADR-0017 CORRECTION 5 (196b) — the `justified` seal's own carried derivation: the compact, contestable
	 *  chain from the cited bytes that leads a reader to the SAME conclusion (genesis-epistemic-contract.md
	 *  §JUSTIFIED). It is the model's grounds, NOT its free scratch reasoning (that stays parsed-away). Prose,
	 *  provenance only — never a `nodeKey`/route/authz leg. ADDITIVE + absent-tolerant, same discipline as
	 *  `witness`; a `proven` fact carries `witness`, a `justified` fact carries `derivation`. */
	readonly derivation?: string;
	/** [GENESIS-HARDENING A8, owner decision D1] Set when the fact was admitted ONLY because a sound oracle
	 *  ABSTAINED (ADR-0017's abstain ⇒ justified fallback for the dependency/count/definition arms). Such a
	 *  fact is staged and counted but QUARANTINED: `atlas promote` refuses it, so it never reaches the
	 *  projection (and therefore never `own-export`). Carried on the fact bytes, so it survives staging; NOT a
	 *  `nodeKey` leg, and ABSENT on every other fact, whose bytes and hash are unchanged. */
	readonly quarantine?: Quarantine;
}
type Quarantine = "abstained-proof";
interface PredicateNode {
	readonly kind: "predicate";
	readonly id: NodeKey;
	readonly tier: Tier;
	readonly check: Check;
	readonly grounding: Grounding;
	readonly status: Status;
	readonly freshness: KnowledgeFreshness;
	readonly claims: readonly ClaimEntry[];
	readonly provenance?: ClaimProvenance;
	readonly authoring: "PREDICATED" | "SUPERSEDED";
	readonly scope?: string;
	readonly predicateSlot?: PredicateSlot;
	readonly obviousness?: ObviousnessScore;
	readonly seal?: Seal;
}
type PredicateSlot = "invariant" | "contract" | "precondition" | "postcondition" | "sideeffect" | "ownership" | "perf-bound" | "security-property" | "gotcha" | "rationale" | "dependency" | "count" | "definition";
interface ManifestPointer {
	readonly kind: "pack" | "memory" | "knowledge" | "drill";
	readonly name: string;
	readonly digest: string;
	readonly pull: string;
	readonly hits: number;
}
declare const OWN_ARTIFACT_SCHEMA = 1;
type OwnGraphCoverage = "COMPLETE" | "UNDER_APPROX";
export interface StaticOwnReceipt {
	readonly schemaVersion: typeof OWN_ARTIFACT_SCHEMA;
	readonly unit: string;
	readonly skillName: string;
	readonly snapshot: string;
	readonly sourceRevision: string;
	readonly graphCoverage: OwnGraphCoverage;
	readonly sourceBlobs: Readonly<Record<string, string>>;
	readonly factIds: readonly string[];
	readonly drillUnits: readonly string[];
	readonly contentHash: string;
}
interface StaticOwnFile {
	readonly path: string;
	readonly content: string;
}
export declare function parseStaticOwnReceipt(content: string): StaticOwnReceipt | undefined;
declare const HOST_CONTEXT_VERSION = 1;
interface VerifiedOwnUnit {
	readonly unit: string;
	readonly skillName: string;
	readonly path: string;
	readonly content: string;
	readonly receipt: StaticOwnReceipt;
	readonly tokenEstimate: number;
	readonly pointers: readonly ManifestPointer[];
	readonly pullReachable: readonly string[];
	readonly advisoryDropped: number;
	readonly truncated: boolean;
}
interface VerifiedHostContext {
	readonly version: typeof HOST_CONTEXT_VERSION;
	readonly projectId: string;
	readonly catalogVersion: string;
	readonly snapshot: string;
	readonly sourceRevision: string;
	readonly territories: readonly Territory[];
	readonly units: readonly VerifiedOwnUnit[];
}
type WorkspaceOwn = {
	readonly state: "ready";
	readonly context: VerifiedHostContext;
	readonly files: readonly StaticOwnFile[];
} | {
	readonly state: "blocked";
	readonly reason: string;
	readonly details: readonly string[];
};
/** Exact native validation, with current working bytes for every declared source anchor. */
export declare function prepareWorkspaceOwn(input: {
	readonly root: string;
	readonly projectId: string;
	readonly scope: string;
	readonly mode: "context" | "ownership";
}): WorkspaceOwn;
type MemberId = string;
type MemoryKind = "task" | "pr" | "project" | "logbook";
type Ref = StructRef | string;
interface ProjectMemoryEntry {
	readonly rule: string;
	readonly scope: string;
	readonly grounding?: Ref;
	readonly frecency: number;
}
interface TaskMemoryEntry {
	readonly taskId: string;
	readonly attempted: readonly string[];
	readonly failedWith: readonly string[];
	readonly stoppedAt: string;
	readonly lesson: string;
	readonly ref?: Ref;
}
interface PrMemoryEntry {
	readonly prId: string;
	readonly decisions: readonly string[];
	readonly reviewOutcomes: readonly string[];
	readonly knowledgeDelta: readonly GroundedFact[];
	readonly ref?: Ref;
}
interface LogbookEntry {
	readonly prId: string;
	readonly at: string;
	readonly territories: readonly string[];
	readonly shipped: string;
	readonly decisions: string;
	readonly tradeoffs: string;
	readonly risks: string;
	readonly openThreads: string;
	readonly links: readonly Ref[];
}
type MemoryEntry = ProjectMemoryEntry | TaskMemoryEntry | PrMemoryEntry | LogbookEntry;
interface MemoryRecord {
	readonly owner: MemberId;
	readonly kind: MemoryKind;
	readonly entry: MemoryEntry;
}
/** Inspect a captured record through the native template and identity seams; no store or current memory is read. */
export declare function inspectCapturedMemoryRecord(value: unknown): {
	readonly record: MemoryRecord;
	readonly eventId: string;
	readonly contentHash: string;
} | undefined;
