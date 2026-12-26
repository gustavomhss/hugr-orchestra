import { and, asc, desc, eq, inArray, isNull, ne } from "drizzle-orm"
import { Effect, Option, Schema } from "effect"
import type { BoardCi } from "./ci"
import {
  BoardAttemptTable,
  BoardBundleMemberTable,
  BoardBundleTable,
  BoardIssueTable,
  BoardQueueTable,
} from "./sql"
import { RivetAtlas } from "../rivet-atlas"
import { BoardSnapshot } from "./snapshot"
import { changed, log } from "./shared"
import type { IssueRow, ProjectRow } from "./shared"
import { AUTHOR, affected, decodeRollup, dispatched, dispatchRollup, insertNote, judge, place, release } from "./queue-shared"
import type { Context } from "./queue-shared"
import type { makeRecord } from "./queue-record"
import { baseStillCurrent, canonicalBase, effectivePushDestination, markedSettlement, readMarker, rivetGitEnv } from "./queue-rivet"
import type { makeRed } from "./queue-red"

const decodeAttempt = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Struct({ attempt: Schema.Number, status: Schema.String })))

/** Settling and closing a bundle: merge when green, give the members back when red. The red path and the record helpers come in from their modules. */
export function makeSettle(
  ctx: Context &
    Pick<ReturnType<typeof makeRecord>, "head" | "moved" | "note" | "describe"> &
    Pick<ReturnType<typeof makeRed>, "failures" | "baseState" | "scope" | "tryOn" | "isolate" | "bisect" | "fixCard" | "probe" | "flaky">,
) {
  const deps = ctx.deps
  const git = ctx.git
  const head = ctx.head
  const moved = ctx.moved
  const note = ctx.note
  const describe = ctx.describe
  const failures = ctx.failures
  const baseState = ctx.baseState
  const scope = ctx.scope
  const tryOn = ctx.tryOn
  const isolate = ctx.isolate
  const bisect = ctx.bisect
  const fixCard = ctx.fixCard
  const probe = ctx.probe
  const flaky = ctx.flaky

  /** The open bundle's next step: wait, merge when green, or give its members back when red. */
  const settle = Effect.fnUntraced(function* (
    row: ProjectRow,
    repo: string,
    directory: string,
    contract: BoardCi.Contract,
    bundle: typeof BoardBundleTable.$inferSelect,
  ) {
    if (!bundle.pr_number) return yield* dissolve(row, bundle, "The bundle PR was not opened.")
    const viewed = yield* deps.gh(["pr", "view", String(bundle.pr_number), "--repo", repo, "--json", "statusCheckRollup,headRefOid"])
    const viewedRollup = viewed.exitCode === 0 ? Option.getOrUndefined(decodeRollup(viewed.stdout)) : undefined
    if (!viewedRollup) return
    if (viewedRollup.headRefOid !== bundle.head_sha) return yield* dissolve(row, bundle, "Someone pushed to the bundle branch.")
    const rollup = dispatched(bundle, contract)
      ? { ...viewedRollup, statusCheckRollup: yield* dispatchRollup(deps, repo, bundle.branch, bundle.head_sha) }
      : viewedRollup
    const judged = judge(rollup.statusCheckRollup, contract)
    if (judged === "pending") return
    // Section 6.8: the fix card rides alone and is judged only on F, so a gate red elsewhere on base does not block it.
    const fixed =
      judged === "red" && bundle.failing && bundle.fix_issue_id && contract.scoped.tests !== null
        ? yield* tryOn(directory, contract.scoped.tests, bundle, bundle.failing, [bundle.head_sha])
        : undefined
    if (judged === "red" && bundle.failing && bundle.fix_issue_id && contract.scoped.tests !== null && fixed === undefined) return
    // Section 6.4: Maestro accepted this flaky bundle, so its red gate ships as tested.
    const verdict = bundle.status === "accepted" || fixed === true ? "green" : judged
    const members = yield* deps.quiet((tx) =>
      tx
        .select({ member: BoardBundleMemberTable, issue: BoardIssueTable })
        .from(BoardBundleMemberTable)
        .innerJoin(BoardIssueTable, eq(BoardIssueTable.id, BoardBundleMemberTable.issue_id))
        .where(eq(BoardBundleMemberTable.bundle_id, bundle.id))
        .orderBy(asc(BoardBundleMemberTable.position))
        .all(),
    )
    // A bundle with no members is a base probe: it never merges, it only says whether base is green. A red probe or safety
    // run (section 7.3, packages set) is read like any base red, so only the lanes touching its failing packages pause.
    if (members.length === 0 && verdict === "green")
      return yield* close(row, repo, bundle, `probed ${contract.base} at ${bundle.base_sha.slice(0, 10)}`, "probe-green")
    if (members.length === 0) return yield* safety(row, repo, directory, contract, bundle, rollup.statusCheckRollup)
    if (fixed === false) {
      yield* eject(row, bundle, members.map((item) => item.issue), `Bundle ${row.key}-B${bundle.n} carried this fix alone and ${bundle.failing?.flatMap((group) => group.files).join(", ")} still fail; it is back in Review.`, "fix did not turn its tests green")
      return yield* close(row, repo, bundle, "is red; the fix did not turn its tests green", "base-red")
    }
    if (verdict === "red") {
      const found = yield* failures(repo, rollup.statusCheckRollup, contract)
      const cause = found.files.length > 0 ? ` Failing: ${found.files.join(", ")}.` : ""
      const paused = Effect.gen(function* () {
        yield* Effect.forEach(
          members,
          (item) => note(row, item.issue, `Bundle ${row.key}-B${bundle.n} failed on infrastructure twice; the ${row.key} queue is paused until Maestro retries it, and this card stays queued.`),
          { discard: true },
        )
        yield* Effect.logWarning(`integration: ${row.key} queue paused, bundle ${row.key}-B${bundle.n} failed on infrastructure twice`)
        return yield* close(row, repo, bundle, "failed on infrastructure twice; the queue is paused", "paused")
      })
      // An infrastructure red reruns only its failed jobs, in the same runs, so the green jobs stand and the bundle stays
      // open. A run already on its second attempt failed on infrastructure twice. A red whose runs cannot be read or
      // rerun falls back to rebuilding the bundle.
      const attempts = found.infra
        ? yield* Effect.forEach(found.runs, (run) =>
            deps
              .gh(["run", "view", run, "--repo", repo, "--json", "attempt,status"])
              .pipe(Effect.map((read) => (read.exitCode === 0 ? Option.getOrUndefined(decodeAttempt(read.stdout)) : undefined))),
          )
        : []
      const rerunnable = attempts.length > 0 && attempts.every((attempt) => attempt !== undefined)
      // GitHub can still report the last attempt's jobs for a moment after a rerun starts.
      if (rerunnable && attempts.some((attempt) => attempt?.status !== "completed")) return
      if (rerunnable && attempts.some((attempt) => (attempt?.attempt ?? 1) > 1)) return yield* paused
      const rerun = rerunnable ? yield* Effect.forEach(found.runs, (run) => deps.gh(["run", "rerun", run, "--failed", "--repo", repo])) : []
      if (rerunnable && rerun.every((result) => result.exitCode === 0)) {
        yield* Effect.forEach(
          members,
          (item) => note(row, item.issue, `Bundle ${row.key}-B${bundle.n} failed on infrastructure, not code; the queue reruns its failed jobs once and this card stays queued.`),
          { discard: true },
        )
        return
      }
      // A red the gate cannot pin on a failing test, on a base that is red too, has nothing to wait for: base-red would
      // hold the queue until base turns green on its own. Read it as infrastructure instead: rebuild once, then pause.
      const infra = Effect.gen(function* () {
        const previous = yield* deps.quiet((tx) =>
          tx
            .select({ status: BoardBundleTable.status })
            .from(BoardBundleTable)
            .where(and(eq(BoardBundleTable.project_id, row.id), ne(BoardBundleTable.status, "open"), ne(BoardBundleTable.id, bundle.id)))
            .orderBy(desc(BoardBundleTable.n))
            .get(),
        )
        if (previous?.status === "infra") return yield* paused
        yield* Effect.forEach(
          members,
          (item) => note(row, item.issue, `Bundle ${row.key}-B${bundle.n} failed on infrastructure, not code; the queue reruns it once and this card stays queued.`),
          { discard: true },
        )
        yield* deps.quiet((tx) =>
          tx.update(BoardQueueTable).set({ flush: true }).where(inArray(BoardQueueTable.issue_id, members.map((item) => item.issue.id))).run(),
        )
        return yield* close(row, repo, bundle, "failed on infrastructure; the queue reruns it", "infra")
      })
      if (found.infra) return yield* infra
      const sha10 = bundle.base_sha.slice(0, 10)
      const scoped = runnable(contract, found) && contract.scoped.tests !== null ? yield* scope(directory, contract.scoped.tests, bundle, found.groups) : undefined
      if (scoped === "flaky") return yield* flaky(row, bundle, members.map((item) => item.issue), found.groups.flatMap((group) => group.files))
      const based = scoped ? (scoped === "base" ? "red" : "green") : yield* baseState(row, repo, directory, bundle.base_sha, contract)
      if (based === "unknown") {
        yield* Effect.forEach(
          members,
          (item) => note(row, item.issue, `Bundle ${row.key}-B${bundle.n} went red and ${contract.base} at ${sha10} has no checks; the queue tests ${contract.base} alone first and this card stays queued.`),
          { discard: true },
        )
        yield* deps.quiet((tx) =>
          tx.update(BoardQueueTable).set({ flush: true }).where(inArray(BoardQueueTable.issue_id, members.map((item) => item.issue.id))).run(),
        )
        yield* close(row, repo, bundle, `is red; the queue tests ${contract.base} alone first`, "probing")
        return yield* probe(
          row,
          repo,
          directory,
          contract,
          bundle.base_sha,
          `Bundle ${row.key}-B${bundle.n} went red and ${contract.base} at ${sha10} has no checks; this runs the full gate on ${contract.base} alone.`,
          null,
        )
      }
      if (based === "red" && found.groups.length === 0) return yield* infra
      if (based === "red") {
        // Section 6.8: F fails on base itself, so its culprit is bisected and a fix card opens; the bundle is not blamed.
        if (scoped === "base" && contract.scoped.tests !== null) {
          const culprit = yield* bisect(row, directory, contract.scoped.tests, bundle, found.groups)
          const fix = yield* fixCard(row, contract.base, culprit, found.groups)
          yield* deps.quiet((tx) => tx.update(BoardBundleTable).set({ culprit: culprit ?? null, failing: found.groups, fix_issue_id: fix }).where(eq(BoardBundleTable.id, bundle.id)).run())
          yield* Effect.logWarning(`integration: ${row.key} ${contract.base} is red at ${sha10}${culprit ? `, first failing at ${culprit.slice(0, 10)}` : ""}; ${pausing(contract, found.groups)}`)
        }
        yield* Effect.forEach(
          members,
          (item) =>
            note(row, item.issue, `Bundle ${row.key}-B${bundle.n} went red, and so does ${contract.base} at ${sha10}; this card stays queued until ${contract.base} is green.`),
          { discard: true },
        )
        return yield* close(row, repo, bundle, `is red because ${contract.base} at ${sha10} is red`, "base-red")
      }
      // Section 6.3 steps 3-6: a code red that ran scoped is searched with scoped runs, not halved through full gates.
      if (scoped === "code" && members.length > 1 && contract.scoped.tests !== null) {
        if (bundle.rebuilds >= 2) return yield* hold(row, repo, bundle, members, "went red after two rebuilds")
        const isolated = yield* isolate(directory, contract.scoped.tests, bundle, found.groups, members)
        if (isolated?.culprits.length === 0) return yield* hold(row, repo, bundle, members, "went red and halving found no culprit")
        if (isolated) {
          const culprits = isolated.culprits
          const fileList = found.groups.flatMap((group) => group.files).join(", ")
          // A culprit found by halving fails only once merged after earlier members, never alone.
          const where =
            isolated.after.length > 0
              ? `once merged after ${isolated.after.map((issue) => `${row.key}-${issue.number}`).join(", ")}`
              : `on ${contract.base} alone`
          yield* eject(
            row,
            bundle,
            culprits,
            `Bundle ${row.key}-B${bundle.n} went red, and this card fails ${fileList} ${where}; it is back in Review.`,
            isolated.after.length > 0 ? "failed its scoped tests after earlier members" : "failed its scoped tests alone",
          )
          const keys = culprits.map((issue) => `${row.key}-${issue.number}`).join(", ")
          const rest = members.filter((item) => !culprits.some((culprit) => culprit.id === item.issue.id))
          yield* deps.quiet((tx) =>
            tx
              .update(BoardQueueTable)
              .set({ flush: true })
              .where(inArray(BoardQueueTable.issue_id, rest.map((item) => item.issue.id)))
              .run(),
          )
          yield* Effect.forEach(
            rest,
            (item) => note(row, item.issue, `Bundle ${row.key}-B${bundle.n} went red; ${keys} failed alone and left it, and the queue rebuilds it with this card.`),
            { discard: true },
          )
          return yield* close(row, repo, bundle, `is red; ${keys} ejected, the queue rebuilds it`, "isolated")
        }
      }
      if (members.length > 1) {
        yield* Effect.forEach(
          members,
          (item) => note(row, item.issue, `Bundle ${row.key}-B${bundle.n} went red on its full gate; the queue splits it to find the cause and this card stays queued.${cause}`),
          { discard: true },
        )
        // Flush keeps the surviving half due next tick, even after its first half merges and the rest is below full size.
        yield* deps.quiet((tx) =>
          tx.update(BoardQueueTable).set({ flush: true }).where(inArray(BoardQueueTable.issue_id, members.map((item) => item.issue.id))).run(),
        )
        return yield* close(row, repo, bundle, "is red; the queue splits it to find the cause", "red")
      }
      yield* eject(row, bundle, members.map((item) => item.issue), `Bundle ${row.key}-B${bundle.n} went red with only this card on ${contract.base} at ${sha10}; it is back in Review.${cause}`, "red alone on the full gate")
      return yield* close(row, repo, bundle, "is red", "red")
    }
    // Section 6.6: a member head that moved since assembly dequeues that member and the bundle is rebuilt.
    const heads = yield* Effect.forEach(members, (item) =>
      head(directory, repo, item.issue.pr_number ?? 0).pipe(
        Effect.map((current) => ({ item, sha: current.sha as string | undefined })),
        Effect.orElseSucceed(() => ({ item, sha: undefined })),
      ),
    )
    const stale = heads.filter((entry) => entry.sha !== entry.item.member.head_sha)
    if (stale.length > 0) {
      yield* Effect.forEach(stale, (entry) => moved(row, entry.item.issue, entry.sha), { discard: true })
      return yield* dissolve(row, bundle, `${stale.map((entry) => `${row.key}-${entry.item.issue.number}`).join(", ")} moved after assembly.`)
    }
    // No remote/commit body or credential-bearing error may be printed.
    // Keep the open bundle retryable and distinguish unreadable Git objects
    // from a successfully read but malformed publication trailer.
    const held = (reason: string) => Effect.logWarning("integration: bundle settlement held", { reason })
    const label = `${row.key}-B${bundle.n}`
    let mark = yield* readMarker(ctx, directory, bundle.head_sha, label)
    if (mark.status === "invalid") return yield* held("bundle-marker-malformed")
    const restoring = mark.status === "unavailable"
    const exact = mark.status === "marked" || restoring ? yield* canonicalBase(ctx, directory, repo, contract.base) : undefined
    let tip: string
    if (mark.status === "marked" || restoring) {
      if (!exact) return yield* held("canonical-base-unavailable")
      tip = exact.tip
      if (restoring) {
        // A cold checkout may not contain the candidate. Fetch only the
        // canonical base and try the same exact immutable SHA again.
        mark = yield* readMarker(ctx, directory, bundle.head_sha, label)
        if (mark.status === "unavailable") return yield* held("bundle-marker-unavailable")
        if (mark.status === "invalid") return yield* held("bundle-marker-malformed")
      }
    } else {
      // The ordinary, locally readable, unmarked path retains its existing
      // noncanonical origin semantics. It is never a private proof.
      yield* git(directory, ["fetch", "--quiet", "--no-tags", "origin", contract.base])
      tip = (yield* git(directory, ["rev-parse", "--verify", "--quiet", `refs/remotes/origin/${contract.base}`])).out
    }
    if (!tip) return
    const marked = mark.status === "marked"
    // Section 8.5: an already-landed candidate needs bookkeeping only.
    // A missing candidate recovered from base is never newly published.
    const ancestry = tip !== bundle.base_sha ? yield* git(directory,
      ["merge-base", "--is-ancestor", bundle.head_sha, tip], exact ? rivetGitEnv : undefined) : undefined
    if (exact && ancestry && ancestry.code !== 0 && ancestry.code !== 1)
      return yield* held("canonical-ancestry-unavailable")
    const already = ancestry?.code === 0
    if (restoring && !already) return yield* held("restored-candidate-not-landed")
    let destination: string | undefined
    if (!already && mark.status === "marked") {
      if (tip !== bundle.base_sha) return yield* dissolve(row, bundle, "A private context bundle must be rebuilt and retested on the new base.")
      const permitted = yield* markedSettlement(ctx, row, directory, bundle, mark.digest)
      if (!permitted || (yield* effectivePushDestination(ctx, directory, permitted.grant.repo)) !== permitted.destination ||
          !(yield* permitted.current) || !(yield* permitted.authorize()) || !RivetAtlas.granted(permitted.grant))
        return yield* dissolve(row, bundle, "Private context publication no longer has its exact live authorization.")
      destination = permitted.destination
    }
    const landed = already
      ? { target: tip, on: null }
      : tip === bundle.base_sha
        ? { target: bundle.head_sha, on: null }
        : yield* skew(directory, contract, bundle, tip, row)
    if (!landed) return yield* dissolve(row, bundle, `${contract.base} moved to ${tip.slice(0, 10)}; the bundle is rebuilt and retested.`)
    // A bookkeeping-only recovery still needs its fresh read proof.
    // New publication has its own terminal authorization plus exact remote
    // lease above; introducing another awaited Git read there would reopen
    // the consent window after the final live check.
    if (already && exact && !(yield* baseStillCurrent(ctx, directory, repo, exact)))
      return yield* held("canonical-base-proof-changed")
    const pushed = already
      ? { code: 0 }
      : yield* git(directory, [
          "push",
          "--quiet",
          `--force-with-lease=refs/heads/${contract.base}:${landed.on ?? bundle.base_sha}`,
          destination ?? "origin",
          `${landed.target}:refs/heads/${contract.base}`,
        ], marked ? rivetGitEnv : undefined)
    if (pushed.code !== 0) return
    const shipped = yield* deps.quiet((tx) =>
      Effect.gen(function* () {
        yield* tx
          .update(BoardBundleTable)
          .set({ status: "merged", merged_on: landed.on })
          .where(eq(BoardBundleTable.id, bundle.id))
          .run()
        return yield* Effect.forEach(members, (item) =>
          Effect.gen(function* () {
            yield* tx.delete(BoardQueueTable).where(eq(BoardQueueTable.issue_id, item.issue.id)).run()
            const moving = yield* place(tx, row, item.issue, "shipped")
            const activity = yield* log(tx, {
              project: row.id,
              issue: item.issue.id,
              actor: "github",
              action: "bundle.merge",
              before: moving.before,
              after: { ...moving.after, bundle: bundle.n, merged: landed.target, ...(landed.on ? { on: landed.on } : {}) },
            })
            return changed(row.id, activity, item.issue.id)
          }),
        )
      }),
    )
    yield* Effect.forEach(shipped, deps.publish, { discard: true })
    const cleanup = restoring ? yield* effectivePushDestination(ctx, directory, repo) : "origin"
    if (cleanup) yield* git(directory, ["push", "--quiet", cleanup, "--delete", bundle.branch], restoring ? rivetGitEnv : undefined)
    else yield* held("restored-bundle-cleanup-destination-unavailable")
    // Snapshot refs go only once the merge is on the remote, and only for shipped cards.
    yield* Effect.forEach(
      members,
      (item) =>
        Effect.gen(function* () {
          const remote = restoring ? contract.snapshots.remote === "origin" && cleanup ? cleanup : undefined : contract.snapshots.remote
          if (remote) {
            const refs = (yield* git(directory, ["ls-remote", remote, `refs/orchestra/wip/${row.key}-${item.issue.number}/*`],
              restoring ? rivetGitEnv : undefined)).out
              .split("\n")
              .map((line) => line.split("\t")[1])
              .filter((name): name is string => Boolean(name))
            if (refs.length > 0) yield* git(directory, ["push", "--quiet", remote, "--delete", ...refs], restoring ? rivetGitEnv : undefined)
          }
          yield* describe(row, item.issue.id, contract.base)
        }),
      { discard: true },
    )
  })

  /**
   * Section 6.5 `merge-if-disjoint`: the merge commit of the tested head onto the new tip, when the two merge clean and
   * what moved base does not overlap what the bundle changed. Undefined means retest. A lane bundle always takes this
   * path (section 7.3): lanes in flight are disjoint by construction, so retesting every lane behind the first to land
   * would serialize them again.
   */
  const skew = Effect.fnUntraced(function* (
    directory: string,
    contract: BoardCi.Contract,
    bundle: typeof BoardBundleTable.$inferSelect,
    tip: string,
    row: ProjectRow,
  ) {
    if (contract.bundle.onBaseMoved !== "merge-if-disjoint" && bundle.packages === null) return undefined
    const merged = yield* git(directory, ["merge-tree", "--write-tree", tip, bundle.head_sha])
    if (merged.code !== 0) return undefined
    // Every bundle's record commit appends to the union-merged logs under `.atlas/`, so two lanes always share those
    // paths; a clean merge-tree already proves they combine, and they hold no code.
    const paths = (range: string) =>
      git(directory, ["diff", "--name-only", range]).pipe(
        Effect.map((diffed) => diffed.out.split("\n").filter((file) => file && !file.startsWith(".atlas/"))),
      )
    const theirs = yield* paths(`${bundle.base_sha}..${tip}`)
    const ours = yield* paths(`${bundle.base_sha}..${bundle.head_sha}`)
    if (theirs.some((file) => ours.includes(file))) return undefined
    const graph = (yield* git(directory, ["cat-file", "-e", `${tip}:turbo.json`])).code === 0
    if (graph) {
      const left = yield* affected(deps, directory, bundle.base_sha, tip)
      const right = yield* affected(deps, directory, bundle.base_sha, bundle.head_sha)
      if (!left || !right || left.some((name) => right.includes(name))) return undefined
    }
    const commit = yield* git(directory, [
      ...AUTHOR,
      "commit-tree",
      merged.out.split("\n")[0] ?? "",
      "-p",
      tip,
      "-p",
      bundle.head_sha,
      "-m",
      `Merge bundle ${row.key}-B${bundle.n} onto ${contract.base}\n\nTested on ${bundle.base_sha}, merged on ${tip}.`,
    ])
    if (commit.code !== 0 || !commit.out) return undefined
    return { target: commit.out, on: tip }
  })

  /** Closes the bundle PR and branch; its members stay queued and the next tick cuts again. */
  const dissolve = Effect.fnUntraced(function* (row: ProjectRow, bundle: typeof BoardBundleTable.$inferSelect, reason: string) {
    const published = yield* deps.quiet((tx) =>
      Effect.gen(function* () {
        const members = yield* tx
          .select({ issue: BoardBundleMemberTable.issue_id })
          .from(BoardBundleMemberTable)
          .where(eq(BoardBundleMemberTable.bundle_id, bundle.id))
          .all()
        return yield* Effect.forEach(members, (member) =>
          log(tx, { project: row.id, issue: member.issue, actor: "github", action: "bundle.dissolve", reason, after: { bundle: bundle.n } }).pipe(
            Effect.map((activity) => changed(row.id, activity, member.issue)),
          ),
        )
      }),
    )
    yield* Effect.forEach(published, deps.publish, { discard: true })
    if (row.github_repo) yield* close(row, row.github_repo, bundle, "dissolved")
  })

  /**
   * Section 7.3: a red base probe or safety run. Infrastructure closes it as `infra`; F that passes on base when rerun
   * closes it green; F that fails on base is bisected and gets a fix card, and only the lanes touching F's packages pause.
   * A red whose failures are not scoped tests pauses the whole project until Maestro retries it.
   */
  const safety = Effect.fnUntraced(function* (
    row: ProjectRow,
    repo: string,
    directory: string,
    contract: BoardCi.Contract,
    bundle: typeof BoardBundleTable.$inferSelect,
    rollup: Parameters<typeof failures>[1],
  ) {
    const found = yield* failures(repo, rollup, contract)
    const sha10 = bundle.base_sha.slice(0, 10)
    if (found.infra) return yield* close(row, repo, bundle, `failed on infrastructure on ${contract.base} at ${sha10}`, "infra")
    const template = contract.scoped.tests
    const scoped = runnable(contract, found) && template !== null ? yield* scope(directory, template, bundle, found.groups) : undefined
    if (scoped === "flaky" || scoped === "code")
      return yield* close(row, repo, bundle, `found ${found.files.join(", ")} passing on ${contract.base} at ${sha10} when rerun`, "probe-green")
    // A red with no scoped failing tests has no fix card to cut, and a `base-red` without one waits for a base that only
    // the queue moves, so it pauses for Maestro instead.
    if (scoped === undefined || template === null) {
      yield* Effect.logWarning(`integration: ${row.key} probe found ${contract.base} red at ${sha10}, and its failures are not scoped tests; the queue is paused until Maestro retries it`)
      return yield* close(row, repo, bundle, `found ${contract.base} red at ${sha10}; the queue is paused`, "paused")
    }
    const culprit = yield* bisect(row, directory, template, bundle, found.groups)
    const fix = yield* fixCard(row, contract.base, culprit, found.groups)
    yield* deps.quiet((tx) => tx.update(BoardBundleTable).set({ culprit: culprit ?? null, failing: found.groups, fix_issue_id: fix }).where(eq(BoardBundleTable.id, bundle.id)).run())
    yield* Effect.logWarning(`integration: ${row.key} safety run found ${contract.base} red at ${sha10}${culprit ? `, first failing at ${culprit.slice(0, 10)}` : ""}; ${pausing(contract, found.groups)}`)
    return yield* close(row, repo, bundle, `found ${contract.base} red at ${sha10}`, "base-red")
  })

  const close = Effect.fnUntraced(function* (
    row: ProjectRow,
    repo: string,
    bundle: typeof BoardBundleTable.$inferSelect,
    why: string,
    status: typeof BoardBundleTable.$inferSelect.status = "dissolved",
  ) {
    yield* deps.quiet((tx) => tx.update(BoardBundleTable).set({ status }).where(eq(BoardBundleTable.id, bundle.id)).run())
    if (bundle.pr_number)
      yield* deps.gh(["pr", "close", String(bundle.pr_number), "--repo", repo, "--delete-branch", "--comment", `Bundle ${row.key}-B${bundle.n} ${why}.`])
  })

  /** Gives each issue back to Review with `text` and releases its queue row; the caller decides the bundle's fate. */
  const eject = Effect.fnUntraced(function* (row: ProjectRow, bundle: typeof BoardBundleTable.$inferSelect, issues: ReadonlyArray<IssueRow>, text: string, reason: string) {
    const back = yield* deps.quiet((tx) =>
      Effect.forEach(issues, (issue) =>
        Effect.gen(function* () {
          yield* insertNote(tx, row, issue, text)
          yield* tx
            .update(BoardAttemptTable)
            .set({ outcome: "ejected" })
            .where(and(eq(BoardAttemptTable.issue_id, issue.id), isNull(BoardAttemptTable.outcome)))
            .run()
          yield* BoardSnapshot.dispatch(tx, issue, { cause: `ejected:${row.key}-B${bundle.n}` })
          return yield* release(tx, row, issue, "github", "bundle.dissolve", reason)
        }),
      ),
    )
    yield* Effect.forEach(back, deps.publish, { discard: true })
  })

  /** Section 6.3: a dissolved bundle's cards stay held until Maestro releases them one at a time with `board_bundle`. */
  const hold = Effect.fnUntraced(function* (
    row: ProjectRow,
    repo: string,
    bundle: typeof BoardBundleTable.$inferSelect,
    members: ReadonlyArray<{ readonly member: typeof BoardBundleMemberTable.$inferSelect; readonly issue: IssueRow }>,
    why: string,
  ) {
    yield* deps.quiet((tx) =>
      tx
        .update(BoardQueueTable)
        .set({ hold: "held" })
        .where(inArray(BoardQueueTable.issue_id, members.map((item) => item.issue.id)))
        .run(),
    )
    yield* Effect.forEach(
      members,
      (item) => note(row, item.issue, `Bundle ${row.key}-B${bundle.n} ${why}; it dissolved and this card is held until Maestro releases it with board_bundle.`),
      { discard: true },
    )
    yield* Effect.logWarning(`integration: ${row.key}-B${bundle.n} ${why}; its cards are held. Release them one at a time with board_bundle, dequeue a suspect, or send F to jimmy.`)
    return yield* close(row, repo, bundle, why)
  })

  return { settle, dissolve, close }
}

// F runs scoped only when every failing file is a bun test file under a package group; otherwise base is judged by its checks or a probe.
function runnable(
  contract: BoardCi.Contract,
  found: { readonly files: ReadonlyArray<string>; readonly groups: ReadonlyArray<{ readonly files: ReadonlyArray<string> }> },
) {
  return (
    contract.scoped.tests !== null &&
    found.groups.length > 0 &&
    found.files.every((file) => found.groups.some((group) => group.files.includes(file.replaceAll("\\", "/"))))
  )
}

// Section 7.3: with lanes a base red pauses only the lanes whose packages overlap the failing ones.
function pausing(contract: BoardCi.Contract, groups: ReadonlyArray<{ readonly package: string }>) {
  if (!contract.lanes) return "only its fix card is cut until it is green"
  return `lanes touching ${[...new Set(groups.map((group) => group.package))].join(", ")} pause until its fix card lands; disjoint lanes keep landing`
}
