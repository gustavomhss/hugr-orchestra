// #2042 replay. Pin the reviewed *bytes*, not HEAD or a few keywords. This module has
// no write/publish operation and never reads .atlas or the private Genesis archive.
import { createHash } from "node:crypto"
import { lstatSync, readFileSync } from "node:fs"
import { join } from "node:path"

const anchors = {
  "apps/cli/src/services/daemon.ts": "26c254f193256403ce42394ec6bceba5e0bfc969",
  "apps/desktop/src/main/background-cli.ts": "6e61a88e0662f8347d6e069b48dc58d5fda04ecc",
  "apps/desktop/src/main/desktop-main.ts": "96e0b41a0ae5e3ff3996efe8eec31150c5d28874",
  "docs/guides/desktop-startup.md": "4913425ce65ca24ff0c08b44d5204b661c38aa89",
}

export const pilotPaths = Object.freeze(Object.keys(anchors))

const decisions = [
  {
    id: "apps/cli",
    nodeId: "candidate:2042:cli",
    role: "Validate registered local CLI service identity",
    claim: "CLI retains lifecycle control on shared recovery. daemon.ts matchesDesktopOwner requires an id, matching version and exact absolute database path. Only a healthy registered server may be reused. Quitting Desktop leaves the CLI service running.",
  },
  {
    id: "apps/desktop",
    nodeId: "candidate:2042:desktop",
    role: "Select and recover the installed macOS Desktop service",
    claim: "Try a Desktop-owned sidecar first. Only on owner-live in default installed macOS startup, after stopping that attempt, may Desktop reuse a verified healthy same-version CLI server via service status --same-database. Never start or replace a service on this path. Explicit choices or required custody forbid fallback; private activity approvals stay unavailable in shared mode.",
  },
]

export function pilot2042(repoRoot, revision) {
  if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error("missing pilot Git revision")
  const sources = pilotPaths.map((path) => {
    const file = path.split("/").reduce((dir, part) => {
      const next = join(dir, part)
      if (lstatSync(next).isSymbolicLink()) throw new Error("pilot symlink: " + path)
      return next
    }, repoRoot)
    if (!lstatSync(file).isFile()) throw new Error("missing pilot file: " + path)
    const raw = readFileSync(file)
    const blob = createHash("sha1").update("blob " + raw.length + "\0").update(raw).digest("hex")
    if (blob !== anchors[path]) throw new Error("pilot source drift: " + path)
    return { path, blob }
  })
  return {
    status: "HOLD",
    reviewedSourceRevision: "0bd38d75de14573af074d1fa05457e7341f1c5ea",
    sourceRevision: revision,
    units: decisions.map((entry) => ({
      ...entry, sources, owner: null, ratification: null,
      pending: ["live-store-admission", "territory-decision", "graph-review"],
    })),
  }
}

// In-memory test input only. No committed ownership, catalog, receipt or authority.
// Native tests use the real renderer and pass this back through the host verifier.
export function pilotSnapshot(repoRoot, revision) {
  const result = pilot2042(repoRoot, revision)
  return {
    schemaVersion: 1,
    snapshot: "fixture:2042:" + revision,
    sourceRevision: revision,
    units: result.units.map(({ id, nodeId, role, claim, sources }) => ({
      unit: { level: "module", id, grounding: null },
      sourceBlobs: Object.fromEntries(sources.map(({ path, blob }) => [path, blob])),
      pack: {
        unit: role, invariants: [], gotchas: [], memory: null,
        shape: { owner: "", tier: "T2", contents: pilotPaths.filter((path) => path.startsWith(id + "/")) },
        edges: {
          dependencies: id === "apps/desktop" ? ["apps/cli"] : [],
          dependents: id === "apps/cli" ? ["apps/desktop"] : [],
        },
        drill: { finer: [], refresh: { pull: "atlas own " + id }, complement: { pull: "atlas query " + id } },
        grounding: { source: "tree" },
        tokenEstimate: claim.length,
        manifest: { pointers: [], truncated: false }, pullReachable: [], advisoryDropped: 0,
        advisory: [{ nodeId, claim, tier: "T2", freshness: "FRESH" }],
      },
    })),
  }
}
