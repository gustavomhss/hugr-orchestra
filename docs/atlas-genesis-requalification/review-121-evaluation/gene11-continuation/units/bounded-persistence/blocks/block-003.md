/** One wire entry: `[negationKey, AbstainedRecord]`, the Map as an entry-array exactly like `current`. */
export type AbstainedWire = ReadonlyArray<readonly [string, AbstainedRecord]>

/** Is `e` a well-shaped `[negationKey, AbstainedRecord]` pair (a `[string, {kind:'abstained'}]`)? Mirrors
 *  `sidecar.ts`'s `isKeyedEntry`: total over `unknown`, any bad element drops the WHOLE ledger rather than
 *  throwing at boot (safe — an abstention grants no authority; the worst case is a lost, re-derivable record). */
function isAbstainedEntry(e: unknown): e is readonly [string, AbstainedRecord] {
  if (!Array.isArray(e) || e.length !== 2) return false
  const [key, rec] = e as readonly unknown[]
  if (typeof key !== "string" || rec === null || typeof rec !== "object") return false
  return (rec as { readonly kind?: unknown }).kind === "abstained"
}

/** Rehydrate the ledger from a wire value — `{abstained}` when it is a well-shaped entry-array, `{}` otherwise
 *  (a non-array / malformed value ⇒ "no abstentions", the conservative default, NEVER a boot-bricking throw).
 *  Shaped as a spreadable fragment so `readOne` folds it into the projection exactly as it folds `builtAt`. */
export function abstainedFromWire(raw: unknown): { abstained?: ReadonlyMap<string, AbstainedRecord> } {
  return Array.isArray(raw) && raw.every(isAbstainedEntry) ? { abstained: new Map(raw as AbstainedWire) } : {}
}

/** Serialize the ledger to its wire entry-array — `{abstained}` ONLY when non-empty (so a store with no
 *  abstentions round-trips byte-identically and a pre-#99b sidecar is unrewritten), `{}` otherwise. */
export function abstainedToWire(abstained: ReadonlyMap<string, AbstainedRecord> | undefined): {
  abstained?: AbstainedWire
} {
  return abstained !== undefined && abstained.size > 0 ? { abstained: [...abstained] } : {}
}

END_LITERAL BP03-L009-L037

BEGIN_LITERAL BP04-L094-L106
{"id":"BP04-L094-L106","source_id":"BP04","lines_1based_inclusive":[94,106],"source_span":[8022,9029],"bytes":1007,"sha256":"28b0d67f641392976bffcef23854f871bafd20c67c3ac527b196d85c502e29cf"}

export const IDENTITY_SCHEMA = "atlas-identity-2026-08-02"

/** What a stored sidecar's stamp says about the schema its hashes were minted under.
 *  `current`   — the stamp equals {@link IDENTITY_SCHEMA}. Also the verdict for a store that does not exist
 *                yet: there are no hashes to judge, and a fresh install must not be refused.
 *  `unstamped` — the sidecar carries no identity stamp. It was written before stamping existed, so the
 *                schema is UNKNOWN. Never read as "the previous version" — there was no previous version.
 *  `foreign`   — it carries a stamp, and it is not ours (an older tagged schema, or a NEWER Atlas). */
export type IdentityVerdict = "current" | "unstamped" | "foreign"

/** The refusal's machine-readable DISCRIMINANT. One member today; a union so a second identity-level refusal
 *  cannot be added as a bare string. Asserted on for EQUALITY — never as a substring of the prose. */
export type IdentitySchemaReason = "identity-schema"

END_LITERAL BP04-L094-L106

BEGIN_LITERAL BP04-L116-L119
{"id":"BP04-L116-L119","source_id":"BP04","lines_1based_inclusive":[116,119],"source_span":[9469,9672],"bytes":203,"sha256":"320d6f398b17567c2e7101b8270f55cabb4d1e75cb290946dd0d67c2d52e5c4f"}

export function classifyIdentity(stamp: unknown): IdentityVerdict {
  if (typeof stamp !== "string" || stamp.length === 0) return "unstamped"
  return stamp === IDENTITY_SCHEMA ? "current" : "foreign"
}

END_LITERAL BP04-L116-L119

BEGIN_LITERAL BP04-L123-L142
{"id":"BP04-L123-L142","source_id":"BP04","lines_1based_inclusive":[123,142],"source_span":[9874,11718],"bytes":1844,"sha256":"55a30ab34c4797a86b3e201927dfcc3dda47c7bb483dffa2b0f42bdd6fc22f4c"}

export const REJECTED_FOREIGN_IDENTITY_SCHEMA =
  "identity-schema: the durable Atlas store under `.atlas/` was written under a DIFFERENT identity schema " +
  "than this build computes. Every stored anchor names a structural unit by a key and a subtree hash, and " +
  "both are produced by rules that have changed: the Merkle fold now commits to a node's own content and " +
  "to its child NAMES, and a sub-file anchor is now keyed `<parent>::<kind>:<ordinal>[:<name>]` instead of " +
  "by the symbol's byte offset. So every fact in that store reads DRIFTED against this build — not because " +
  "the code changed, but because the hash function did, and nothing in the store could tell you which."

/** What to do about it. Separated from the head because it is the half a user actually acts on. */
const REMEDIATION =
  "This CANNOT be migrated automatically and that is a limit, not a shortcut: re-minting an anchor needs " +
  "the SOURCE at the revision the fact was grounded against (which the store does not keep) and needs to " +
  "know which past schema wrote the old key (which nothing recorded) — and the two key formats are " +
  "transpositions of each other, so a wrong guess silently re-anchors a fact at a different symbol. " +
  "RE-DERIVE instead: the source is right here and re-deriving needs no guess. Move the old store aside " +
  "(`mv .atlas/projection*.json .atlas/staging*.json /tmp/`, keeping `.atlas/policy.json` and `.atlas/cas` " +
  "— the CAS blobs are content-addressed and are NOT affected, so nothing you wrote is lost), then re-mine " +
  "and re-emit against the current tree. Nothing was written and nothing was deleted by this refusal. " +
  "The rules that define a schema, and why re-deriving is the only honest answer, are written out in " +
  "packages/adapter-io/src/identity-schema.ts."

END_LITERAL BP04-L123-L142

BEGIN_LITERAL BP04-L152-L169
{"id":"BP04-L152-L169","source_id":"BP04","lines_1based_inclusive":[152,169],"source_span":[12179,13328],"bytes":1149,"sha256":"7e11c20fabd5da3db320e62dee1da19e7643e7a48c805f7430ae5083a7e157cf"}

export function identitySchemaText(verdict: IdentityVerdict, found?: string | undefined): string | undefined {
  if (verdict === "current") return undefined
  const middle =
    verdict === "unstamped"
      ? "This store carries no identity stamp at all, so the schema it was written under is UNKNOWN — " +
        "stamping did not exist before this build, and no past release was ever tagged, so there is no " +
        "version to name and none is claimed here. It may have been written by any Atlas older than this one."
      : `This store is stamped \`${String(found)}\`, which this build does not speak — it was written by ` +
        "an Atlas with a different (older or newer) identity schema."
  return `${REJECTED_FOREIGN_IDENTITY_SCHEMA} ${middle} This build speaks \`${IDENTITY_SCHEMA}\`. ${REMEDIATION}`
}

/** The shape this module needs from a sidecar read — structural, so `sidecar.ts` can depend on this module
 *  without this module depending back on it (no import cycle, and no fs in here at all). */
export interface IdentityBearing {
  readonly identity: IdentityVerdict
  readonly identityFound?: string | undefined
}

END_LITERAL BP04-L152-L169

BEGIN_LITERAL BP04-L210-L226
{"id":"BP04-L210-L226","source_id":"BP04","lines_1based_inclusive":[210,226],"source_span":[15986,16690],"bytes":704,"sha256":"03eea81ba18ce361460e6061080a99796f7e4a9fab6e0e56eaa4f1184a85ac1d"}

export class IdentitySchemaError extends Error {
  readonly reason: IdentitySchemaReason = "identity-schema"
  constructor(
    readonly verdict: Exclude<IdentityVerdict, "current">,
    readonly found: string | undefined,
  ) {
    super(identitySchemaText(verdict, found))
    this.name = "IdentitySchemaError"
  }
}

/** Refuse a WRITE over a store whose schema is not this build's. Throws {@link IdentitySchemaError};
 *  otherwise returns. Total: a `current` verdict (which includes "no store yet") is a no-op. */
export function refuseForeignIdentityWrite(read: IdentityBearing): void {
  if (read.identity === "current") return
  throw new IdentitySchemaError(read.identity, read.identityFound)
}

END_LITERAL BP04-L210-L226

BEGIN_LITERAL BP05-L054-L054
{"id":"BP05-L054-L054","source_id":"BP05","lines_1based_inclusive":[54,54],"source_span":[4665,4734],"bytes":69,"sha256":"43cd6f95247fa230a102ddf7e7fda5ad94dcc59219af972e82dc10dfc9285fa9"}

import type { CurrentNode, StoreProjection } from "@atlas/knowledge"

END_LITERAL BP05-L054-L054

BEGIN_LITERAL BP05-L068-L084
{"id":"BP05-L068-L084","source_id":"BP05","lines_1based_inclusive":[68,84],"source_span":[5533,6360],"bytes":827,"sha256":"b9ba38407c8383fee9d92a7d9c2534c204d303d06efce75a50f4821c48c91734"}

export function stampGeneration(
  next: StoreProjection["current"],
  prev: StoreProjection["current"] | undefined,
  builtAt: string | undefined,
): (readonly [string, CurrentNode])[] {
  const out: (readonly [string, CurrentNode])[] = []
  for (const [key, row] of next) {
    const before = prev?.get(key)
    // Carried forward iff the SAME key still addresses the SAME bytes. `undefined !== undefined` can never
    // fire here: `contentHash` is a required field of `CurrentNode`, so both sides are strings.
    const carried = before !== undefined && before.contentHash === row.contentHash
    const stamp = carried ? (row.derivedAt ?? before.derivedAt) : builtAt
    const { derivedAt: _dropped, ...rest } = row
    out.push([key, { ...rest, ...(stamp !== undefined ? { derivedAt: stamp } : {}) }])
  }
  return out
}

END_LITERAL BP05-L068-L084

BEGIN_LITERAL BP06-L049-L059
{"id":"BP06-L049-L059","source_id":"BP06","lines_1based_inclusive":[49,59],"source_span":[3474,4074],"bytes":600,"sha256":"a44f5bd50f649892bccbcabb2f5a0f70d2eac0ce7fe79f01e6954f1818a52349"}

import { dirname, join } from "node:path"
import type { Hash } from "@atlas/contracts"
import { asHash, id } from "@atlas/kernel"
import type { CasObject, StoreApi } from "@atlas/kernel"
import { emptyStore } from "@atlas/knowledge"
import type { StoreProjection } from "@atlas/knowledge"
import { isContainedIn } from "./containment.js"
import { readSidecarSet } from "./sidecar.js"
import type { SidecarTrust } from "./store-provenance.js"
import { commitSidecar, persistSidecar } from "./sidecar-commit.js"
import type { CommitDecision, CommitResult, SidecarBase, SidecarCtx } from "./sidecar.js"

END_LITERAL BP06-L049-L059

BEGIN_LITERAL BP06-L073-L074
{"id":"BP06-L073-L074","source_id":"BP06","lines_1based_inclusive":[73,74],"source_span":[4916,5010],"bytes":94,"sha256":"e6dc178f829d68e06efda6b1a431968b7f5637ebce52ea291525cde95cc54353"}

const PROJECTION_BASE: SidecarBase = "projection"
const STAGING_BASE: SidecarBase = "staging"

END_LITERAL BP06-L073-L074

BEGIN_LITERAL BP06-L098-L112
{"id":"BP06-L098-L112","source_id":"BP06","lines_1based_inclusive":[98,112],"source_span":[6667,7212],"bytes":545,"sha256":"b7f4013e322b035a017365bdebc41e7d8a2dd6c7de77fb9467d9e31973c11dbe"}

function sidecarDir(casPath: CasPath): string {
  return dirname(casPath)
}

/** The commit CONTEXT for one sidecar family: where it lives, which family it is, the N11 watermark seam,
 *  and the CAS write door the commit must run BEFORE it publishes (see `CommitDecision.put`). */
function ctxFor(
  casPath: CasPath,
  base: SidecarBase,
  headSha: (() => string | undefined) | undefined,
  put: (o: unknown) => unknown,
  trusted: SidecarTrust | undefined,
): SidecarCtx {
  return { dir: sidecarDir(casPath), base, headSha, put, trusted }
}

END_LITERAL BP06-L098-L112

BEGIN_LITERAL BP06-L302-L327
{"id":"BP06-L302-L327","source_id":"BP06","lines_1based_inclusive":[302,327],"source_span":[20799,21858],"bytes":1059,"sha256":"3dc53610961efb66469d1def538b4bde0e3d4cc794bd3c2e37cef14e0bf528e0"}

    commitProjection<T>(decide: (projection: StoreProjection) => CommitDecision<T>): CommitResult<T> {
      // The CAS door handed to the commit is THIS store's own `put`, so the bytes a decision depends on are
      // durable before the generation that references them is linked into existence.
      return commitSidecar(
        ctxFor(casPath, PROJECTION_BASE, headSha, (o) => store.put(o as CasObject), trusted),
        decide,
      )
    },

    commitStaging<T>(decide: (projection: StoreProjection) => CommitDecision<T>): CommitResult<T> {
      return commitSidecar(
        ctxFor(casPath, STAGING_BASE, headSha, (o) => store.put(o as CasObject), trusted),
        decide,
      )
    },

    persistProjection(projection: StoreProjection): void {
      persistSidecar(
        ctxFor(casPath, PROJECTION_BASE, headSha, (o) => store.put(o as CasObject), trusted),
        projection,
      )
    },

    loadProjection(): StoreProjection | undefined {
      return readSidecarSet(sidecarDir(casPath), PROJECTION_BASE, trusted).projection
    },

END_LITERAL BP06-L302-L327

BEGIN_LITERAL BP06-L334-L338
{"id":"BP06-L334-L338","source_id":"BP06","lines_1based_inclusive":[334,338],"source_span":[22032,22352],"bytes":320,"sha256":"811b407bacea5e552a8dc82431ba7abefc627386a816c0dee93db9ef3e050e3f"}

export function rehydrateProjection(store: DiskStore): StoreProjection {
  // pure read-back: reconstruct the projection from the durable sidecar, minting nothing — NEITHER
  // routeWrite/upsert NOR put. Missing sidecar ⇒ the empty projection (adapt-store-3, 12b).
  return store.loadProjection() ?? emptyStore()
}

END_LITERAL BP06-L334-L338

BEGIN_LITERAL BP07-L039-L040
{"id":"BP07-L039-L040","source_id":"BP07","lines_1based_inclusive":[39,40],"source_span":[3418,3531],"bytes":113,"sha256":"faeded840358a58e57dc8ad986221d98864ece418ddb96506d0fc8196a06be54"}

import type { WriteRequest, CurrentNode } from "./projection-types.js"
export type { WriteRequest, CurrentNode }

END_LITERAL BP07-L039-L040

BEGIN_LITERAL BP07-L043-L064
{"id":"BP07-L043-L064","source_id":"BP07","lines_1based_inclusive":[43,64],"source_span":[3633,5288],"bytes":1655,"sha256":"babf90e831c2c154321bf99ae8d1fa99b6c30be796f0106ca394abd45c475898"}

export interface StoreProjection {
  readonly current: ReadonlyMap<string, CurrentNode> // nodeKey → the ONE current node
  readonly cas: ReadonlySet<string> // retained contentHashes — prior versions stay addressable
  // ── ABSTENTION ledger (ADDITIVE, OPTIONAL — ADR-0015 D3 / #99b) — the N2↔N3 SEAM (frozen commit 1be6ea6).
  //    An `AbstainedRecord` is NOT a fact (asserts nothing) so it must NOT enter `current`; it lives here,
  //    keyed by `negationKey` (the address the negation would take, §2). Writer (N2 door) writes via
  //    `commitProjection` NOT `upsert`, deletes the key on a later admitted negation (§2 supersede), and
  //    round-trips it in adapter-io store.ts (else #202's observability fails). Reader (N3) folds
  //    `abstained.values()`. Additive/optional (the `builtAt` discipline); absent ⇒ none; never a nodeKey.
  readonly abstained?: ReadonlyMap<string, AbstainedRecord>
  // ── freshness watermark (ADDITIVE, OPTIONAL — N11) — the git HEAD sha this projection's stored per-fact
  //    freshness was last computed against (stamped at persist). A query cheaply compares it to current HEAD:
  //    if they differ, the read is BEHIND HEAD ⇒ its freshness is unverified ⇒ honestly `stale` (never a
  //    silent "fresh"). Absent (old projections / never-persisted) ⇒ "unknown", treated conservatively by the
  //    reader (it only asserts behind-HEAD when it can PROVE it: both this AND live HEAD are known and differ).
  readonly builtAt?: string
}

/** An empty store projection. */
export function emptyStore(): StoreProjection {
  return { current: new Map(), cas: new Set() }
}

END_LITERAL BP07-L043-L064

END UNIT B1.BOUNDED-PERSISTENCE — preparation only; no dispatch or decision asserted.
