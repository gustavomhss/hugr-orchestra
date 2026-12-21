# Atlas genesis: mine a repository's knowledge on a runner

Atlas genesis reads your repository's code index and git history, picks the files most worth explaining, and asks a
model to propose facts about them. The `atlas-genesis` workflow runs it on a GitHub runner, checks the result
automatically, and turns a run that passes every check into an Own snapshot patch. Nobody reviews file lists or facts
by hand: automated gates decide, and the snapshot reaches the repository as a pull request reviewed like any other.

The workflow is in `.github/workflows/atlas-genesis.yml`. Start it with Actions → atlas-genesis → Run workflow, or
`gh workflow run atlas-genesis.yml …`. GitHub lists it only once it is on the default branch.

**Your only step** is to give the run a model: create a token with `claude setup-token` and add it to the repository
as the Actions secret `CLAUDE_CODE_OAUTH_TOKEN` (Settings → Secrets and variables → Actions). The run uses your Claude
subscription. Everything else is automatic.

## Inputs

| input     | meaning                                                                                                     |
| --------- | ----------------------------------------------------------------------------------------------------------- |
| `budget`  | sites per arm, which bounds model spend (default `10`)                                                      |
| `arms`    | which kinds of fact to look for, run one after another (default `advisory,dependency,count`)                |
| `publish` | `true` makes the judge binding and, when everything passes, builds the Own snapshot patch (default `false`) |

## 1. A first run with no model

Before the secret exists, every visited site abstains, so the run costs nothing. It still indexes the repository,
ranks the files and runs the frontier gate. The job summary shows each index dump (TypeScript, Python, Rust) with its
document count, the exclusion rules applied, and each arm's ranked frontier, which is also in the artifact as
`frontier-<arm>.tsv` (rank, outcome, kind, path).

## 2. The frontier gate

After mining, every arm's top 200 sites (or all of them, if fewer) must be at least 85% hand-written TypeScript,
Python or Rust: not tests, fixtures, generated code, `.d.ts` declarations, build output (`node_modules/`, `dist/`,
`target/`, `build/`), stories, benchmarks, docs, JSON or lockfiles. The gate uses its
own classifier, separate from the one `atlas mine` filters with, so it checks that filter rather than repeating it.
An arm below the bar, or with an empty frontier, fails the job; the summary names the offending kinds of file with
examples. The summary also shows each language's share of the top sites. No Python or Rust site at all is a warning.

## 3. The judge

With the secret set, an independent model (Claude Opus) reviews a sample of the staged candidates. Quarantined
candidates (the model proposed them, a checker could not prove them) are never sampled and never published.

- **Sample**: every candidate when there are fewer than 20; otherwise 10%, at least 20 and at most 60, spread over
  the arms by how many each staged. The sample is fixed by the run id, so a re-run of the same run picks the same
  facts.
- **What the judge sees**: the claim, what it is about, and the cited source. It never sees how the claim was
  produced. All of that text is fenced and marked as data, so an instruction written into a claim or a source file
  is not followed. It answers `true` (the source supports it), `false` (the source contradicts it) or `unverifiable`, and
  whether the fact is non-obvious from the name and signature alone.
- **The bar**: at least 88% true, at least 40% both true and non-obvious, and at most 10% failed calls. With
  `publish=false` the result is advisory; with `publish=true` a run below the bar fails.

The summary shows the counts and the bar; `judge.jsonl` and `judge-verdict.json` are in the artifact.

## 4. Publishing

A run with `publish=true` whose frontier gate and judge both passed goes on to a publish job in the same run:

- It grants mining's scope to one fixed actor, `atlas-genesis`, and names `atlas-genesis` as the ratifier. That name
  is a fixed, self-asserted string, not a secret: the judge's verdict is what stands behind it.
- It needs the judge's complete verdicts (a pass, and one verdict per sampled fact); without them it stops.
- Every sampled fact the judge marked false or unverifiable is held; everything else staged and not quarantined is
  promoted. Every one of those must promote: any refusal, or a candidate that is not staged, fails the job.
- If the repository has no `TERRITORY-CATALOG.json`, it creates one with a single territory covering the repository.
- It exports an Own briefing for each directory a promoted fact is in. A directory the export refuses is skipped and
  listed in the summary rather than failing the run.
- It builds `OWN-SNAPSHOT.json` and `.orchestra/skills/own/` at the repository root, then checks that no held,
  quarantined or judged-false fact reached them.
- It uploads the result as `atlas-own-snapshot.patch` in the `atlas-genesis-publish` artifact.

Maestro opens the snapshot as a pull request from that patch. It is reviewed by CI and by lucy like any other change.

## Reading a run

Each arm's row in the summary shows its **exit** (`0` finished; `1` stopped at the budget, with what it staged kept;
anything else fails the job), its **planned** and **visited** sites, its **candidates** and how many are
**quarantined**. A second run over the same commit stages nothing it already staged, so count from the frontier
file's `seeded` rows rather than the headline.

## Excluding files

Add `.atlas/mine-exclude` to the repository: one pattern per line, `#` for comments, and `!pattern` to bring back
something excluded by default. A pattern without `/` matches a file name anywhere; one with `/` starts at the
repository root. Commit the file: the runner only sees what is committed. The job summary lists the rules the run
applied, yours included.

## Read and publish a prepared Genesis corpus from the installed CLI

The standalone Orchestra CLI distribution also includes the pinned Atlas Genesis package runtime. It allows an operator to prepare
or publish a transport package, or to index and read its published ownership from a dedicated local corpus.
Use a separate checkout or worktree with its own Atlas state. Add the explicit opt-in to that corpus before using it.

```sh
mkdir -p /absolute/path/to/corpus/.atlas
printf 'orchestra-atlas-genesis/v1\n' > /absolute/path/to/corpus/.atlas/genesis-runtime

orchestra genesis prepare /absolute/path/to/corpus native/package.json /absolute/path/to/candidate.json
orchestra genesis publish /absolute/path/to/corpus /absolute/path/to/candidate.json native/approval.json
orchestra genesis index /absolute/path/to/corpus /absolute/path/to/index-query.json
orchestra genesis read /absolute/path/to/corpus /absolute/path/to/read-query.json
```

Publication uses the Atlas policy and exact binding approvals in the corpus. The approval file must refer to the
prepared candidate and its observed input versions. Prepare captures data in the corpus CAS. It leaves publication
to the governed publish operation. An index query has a `scope` and a `need`. A read query has a `scope`, a `key` and
`maxBytes`. The command returns JSON, with exit status 2 for a hold or a governed refusal and 1 for invalid inputs
or an installation error. Keep Git available on PATH for source and worktree observations.

The CLI package installs the Atlas Genesis executable next to `orchestra`. Maintainers regenerate its checked
source bundle with `bun apps/cli/script/genesis/generate.ts <pinned-checkout>` after running `npm ci` in that checkout's
`modules/atlas` directory. The generator verifies the checkout and the source fingerprints used by existing Genesis
bindings. The build checks the generated bundle before compiling the companion for the same target.

## Select a generation of five Genesis corpora

Use a dedicated Atlas carrier and five separate corpus roots. Keep the source and Atlas state of each mounted
corpus fixed while it is being served. Keep the preceding generation's corpora available for rollback.
Use the paths, manifest hashes and candidate IDs recorded for each approved generation.

The carrier needs its own `.atlas/cas`, Atlas policy and `.atlas/genesis-generation` file containing
`orchestra-atlas-genesis-generation/v1` followed by a newline. The selector uses the carrier's normal Atlas
operator policy. For a rehearsal, use a copy of the carrier and copies of the donor corpora.

Call `orchestra genesis <operation> <carrier> <request.json>`. The operations take the following JSON objects.

| Operation | Request | Result |
| --- | --- | --- |
| `generation-status` | `{}` | Current generation hash, or `null` before the first activation |
| `generation-stage` | `{ "mounts": [...], "selection": {...} }` | Validates the five mounted manifests and stores the candidate without switching readers |
| `generation-activate` | `{ "mounts": [...], "generation": "staged hash" }` | Switches the carrier in one governed write if the predecessor is still current |
| `generation-read` | `{ "mounts": [...] }` | Returns five live indexes from the selected generation |
| `generation-read` | `{ "mounts": [...], "query": { "scope": "...", "key": "...", "maxBytes": 16384 } }` | Reads an artifact from the selected generation |
| `generation-rollback` | `{ "mounts": [...], "generation": "current hash" }` | Restores the immediate predecessor's manifests as a new generation |

Each mount contains `scope`, `manifest`, `candidate` and the absolute `root`. For rollback, pass the
predecessor's mounts. The selection contains `kind: "genesis-root-generation"`, `version: 1`,
`runtime_revision`, `parent` (the current generation hash or `null`) and `domains` (the five mount identities without
their paths, in S1–S5 order). The selector reuses governed manifests and returns a nonzero status when a
manifest is unavailable or the predecessor has changed.

## Browse approved Genesis knowledge in Desktop

Open **Atlas → Library** and search by title, source path, observation or artifact key.
Open an observation to inspect its source record and the preserved excerpts. Document links let you follow
references to other approved results. **Code map** opens the repository structure. **Facts** reads the
workspace fact projection and **Memory** shows project rules and task checkpoints for the selected agent. **Activity** shows the project delivery log.

The Library reads its configured Genesis corpus independently of the workspace fact projection. If the projection
is unavailable, approved Genesis documents can still be read with their original generation, source and approval
receipts. Facts and the code map still depend on the project projection and report its failures separately.
If Genesis itself cannot be verified, the Library reports that failure and lets you retry; an unavailable source
never means an empty verified corpus.

Set `ORCHESTRA_ATLAS_GENESIS_CONFIG` to the absolute path of a JSON file in the environment of the Desktop
process. If Desktop connects to a separately managed server, set it in that server's environment. The config
selects one project and uses the same carrier and mount request as the native `generation-read` command.

```json
{
  "project": "/absolute/path/to/project",
  "generation": "<active-generation-digest>",
  "carrier": "/absolute/path/to/carrier",
  "executable": "/absolute/path/to/orchestra-genesis",
  "request": "/absolute/path/to/generation-read.json"
}
```

Atlas verifies the active generation and builds its search results from the content-addressed manifests,
approved bodies and review receipts. Update the generation and request together when switching generations.
The Atlas refresh control reads the newly selected generation.

### Install an already governed bundle for Desktop

A portable bundle is an operator-approved directory with exactly three entries:
`bundle.json`, `carrier/`, and `stores/`. The stores are five directories named
`orchestra.s1`, `orchestra.interfaces`, `orchestra.s3.agents`,
`atlas-continuity-rag-genesis`, and `s5-isolated-20261129`. Preserve their
native Atlas state and any source data needed for native verification. The manifest has
`schema: "orchestra-atlas-genesis-bundle/v1"`, the approved `generation`, and five
`mounts` (each containing only the `scope`, `manifest` and `candidate` identities).
The installer generates absolute mount paths itself; the bundle must not contain a reader executable.

From an installed standalone CLI that includes its Genesis companion:

```sh
orchestra genesis install-bundle /absolute/project /absolute/bundle /absolute/desktop/userData
```

Use the existing Electron userData directory for the installed Desktop channel.
The command copies the bundle into an isolated directory, reads the generation and every
document through the governed reader, and atomically replaces only the selected project's
entry in `atlas-genesis/registry.json` under userData after verification succeeds.
A failed install leaves the prior registry untouched. Previous bundles are retained.
The installer does not create approvals, change an active carrier generation, or make
unreviewed documents authoritative. The actual native reader must accept the relocated
copy; a nonportable carrier/store is refused. Desktop's owned server discovers this registry
by default; an explicitly configured `ORCHESTRA_ATLAS_GENESIS_CONFIG` still takes precedence.
Desktop builds also carry their target-specific, manifest-pinned Genesis companion. The Desktop-owned CLI (`orchestra-<target>`, with `.exe` on Windows) can run the same install command; no separate standalone CLI is required. On Linux and Windows, the owned CLI is installed into the Desktop userData CLI cache when Desktop starts. On macOS, it is in the app's `Contents/Resources/cli` directory. Invoke the owned binary by its absolute path, followed by `genesis install-bundle` and the three absolute paths above.

An installation made by the Desktop-owned CLI retains its verified reader with the private generation. The registry pins its SHA-256, so a Desktop update, app relocation or CLI cache cleanup cannot invalidate an otherwise readable generation. Reader tampering is refused before executing the governed read. This does not publish or activate an unapproved corpus.
