# Tools

Everything an agent can call: the built-in file, shell and web tools, Maestro's own tools, the MCP Dock, the pinned toolkit, skills, plugins and hooks. Read this to know what an agent can do in your project and where each power comes from.

## Built-in tools

| Tool | What it does |
| --- | --- |
| `read` | Native text, structural selections, recoverable pages, directory listings and images up to 20 MB. [Details](#read) |
| `write`, `edit` | Write and change files; return the language server's diagnostics for the changed file |
| `apply_patch` | Multi-file patches with tolerant hunk matching; validates every file before writing any |
| `bash` | Commands with a timeout (2 minutes default, 10 at most) and a 1 MB output cap; background jobs through `process_get`, `process_wait`, `process_cancel` |
| `glob`, `grep` | File and content search |
| `webfetch`, `websearch` | Fetch pages (5 MB, converted to Markdown) and search the web. `webfetch` follows up to 5 redirects and asks permission again when one leaves the origin. It refuses a redirect from a public site to a local or private address, and any redirect to a link-local address such as a cloud metadata endpoint, and the error names the blocked target |
| `task` | Delegates to a child session: durable, resumable, can run in the background, up to eight levels deep |
| `todowrite`, `question`, `skill` | Task lists, structured questions to you, skill loading |
| `team_message` | Channel between Maestro and the meeting copilot |
| `context_recall`, `context_compact`, `lean_recall` | [Continuity](context.md#context-continuity) and [Lean](context.md#lean) recall |

Every tool result goes through safety inspection and the size bound before the model sees it.

Fallback file-name search refreshes its cached file and directory list on a search after two seconds, waits for the refresh, and may report an indexing failure.

When you refuse a tool call, the agent is told why. If you wrote feedback in the permission dock, the agent gets your words; if a deny rule blocked the call, it gets the rule (action and resource), so it can choose another route instead of retrying blindly.

`bash` keeps both ends of long output. Past 1 MB the start and the end are kept and the middle is marked as omitted, so the error at the bottom of a long build is still visible. A command that times out returns what it printed before the limit, with the timeout notice. `write` refuses to overwrite a tracked file that changed after the agent's last successful read; the agent has to read it again first. Source tracking is bounded to 4 MiB. A new file, or one the agent never read, is written as before.

### Redirect checks are not a network sandbox

The redirect guard checks the addresses a target name resolves to before the next request. On top of that, each redirect hop dials through a guarded client that re-resolves the target name when the socket connects and dials only an address allowed for that hop's origin — a public origin never dials loopback, private or link-local — and link-local is refused from anywhere on redirect hops. The initial fetch is always the `direct` policy, including for a public URL: it dials the first resolved address and does not apply the public-origin refusal. A local URL on that first hop is a permission decision, so link-local is not refused for a direct fetch — the same as the direct read of a local file. These checks are not a replacement for network isolation.

## `read`

Read a file or list one directory with `read({ path, offset?, limit?, select? })`. Structural selection uses `select` without `offset`; ordinary reads require no extra argument. When a result supplies a prepared reference, copy `read({ ref })` exactly. A reference is used alone: it already fixes its source, revision, representation, position and maximum requested budget. Current permissions and output limits are checked again.

| Situation | Result |
|---|---|
| Small UTF-8 file | Native text, without a fixed action menu or an extra required argument. |
| Paged text | One-based source-line offset/limit; ordinary text pages normalize line separators. Follow the supplied continuation. |
| Long source line | Labeled JSONL records `{line, part, text}` preserve the selected source, including Unicode, BOM and original line endings. Concatenate the decoded text fields. |
| Output exceeds the final budget | The usual managed output path remains available, and a prepared replay recovers the exact retained rendering. Replay emits one JSON object with a text field per response; decode and concatenate those fields in order. |
| Directory | One level, directories first, with a trailing separator. Offset/limit count entries. Names containing control characters are quoted as one entry. |
| Supported image | JPEG, PNG, GIF and WebP up to 20 MiB return as attachments. Other binary formats and malformed UTF-8 are refused. |

### Structural selections

| Request | Result |
|---|---|
| `read({path:"packages/core/src/tool/read.ts", select:{symbol:"retainedFragment"}})` | A literal definition when the available symbol set identifies it unambiguously. A qualified name can distinguish nested symbols. |
| `read({path:"README.md", select:{heading:"Configuration"}})` | The exact document-level heading section, including subsections, ending before the next heading of equal or shallower depth. Match literal inline text, including markup and case. |
| `read({path:"package.json", select:{pointer:"/scripts/test"}})` | The literal JSON value, without reserialization. RFC 6901 escaping uses `~0` for `~` and `~1` for `/`; the empty pointer selects the root. Null, missing values and invalid array indexes have different outcomes. |
| `read({path:"README.md", select:{outline:true}, limit:10})` | A bounded navigation page with ready references. Markdown outlines list document-level headings, JSON outlines list immediate root entries, and code outlines list discovered symbols. |

Known targets need no preliminary outline call. Duplicate headings, symbols or JSON members return candidates with exact span references; no first match is chosen silently. Each candidate and continuation verifies the original source revision and reauthorizes the source. A candidate from an outline preserves the original requested limit; generated navigation lines never claim to be literal source bytes.

Structural capture is bounded to 4 MiB of UTF-8, hashed from the same bytes used for selection. Markdown supports ATX/Setext headings and excludes headings inside code, HTML, quotes and list items. JSON Pointer requires strict JSON. Markdown/JSON parsing has explicit depth, token and candidate limits; unsupported or oversized input offers a line-read fallback.

Symbols reuse already-running LSP clients that advertise text synchronization, synchronized to the captured text and checked for UTF-16 source coordinates, with a three-second request budget. Failed synchronization makes that document ineligible for snapshot reuse for the life of the client. Hierarchical document symbols provide definition ranges; legacy flat locations are treated as partial and sent through the parser fallback. They do not start a server. If no usable result is available, the existing Tree-sitter grammars load lazily for TypeScript/TSX/JavaScript, Python, Go and Rust, within their 2 MiB parser cap. Partial indexes can supply a labeled outline; they cannot prove a unique direct selection. First parser-load latency and actual-model task efficiency are not yet separately benchmarked.

Selected content preserves original bytes, including Unicode and CR/LF/CRLF. Limit counts logical source lines; a byte limit can split within a long line, and its supplied continuation remains inside the selected span. A two-line output budget uses a labeled JSON text fragment: decode and concatenate. A structural receipt's `scope` is the full selected UTF-16 span; `delivered.complete` concerns only the current rendered page and can be true while `more:true`. The recorded delivered byte ranges identify exactly which source content survived final bounding.

### Continuation and coverage

A source continuation and a retained replay have different guarantees. A continuation verifies the expected digest against the same acquisition used to render the next page; if the source or its kind changed, it refuses and supplies a fresh path-read action. A replay reads the previously retained representation and can therefore recover it after the source changes. It always reauthorizes the original source, including external-directory permission; an opaque reference grants no access.

References are local to the current Location and Session. Another agent in that Session still needs permission. Cross-session sharing is not implemented. References expire after 15 minutes and may be evicted under bounded retention: at most 256 references, 32 MiB of retained bytes and 8 MiB of operation metadata per Location. A retained artifact is limited to 16 MiB to allow escaped renderings of bounded source content. Failed and unreferenced artifacts remain charged until cleanup proves their removal; cleanup runs on later reference admission or explicitly, with the existing output-store cleanup as a fallback. Expired, evicted, malformed or changed references fail explicitly.

Files up to 4 MiB are acquired and hashed from the same bytes. This identifies the acquired sequence; it is not an atomic filesystem snapshot. Larger files remain streaming and untracked, and their path continuations explicitly say that they read current bytes. They do not receive a versioned source-continuation reference. A directory reference verifies the complete visible listing.

The structured read receipt separates source identity, revision, requested scope, acquired coverage, representation and final delivered coverage. Delivered ranges are derived after generic bounding and the context-pressure nudge, so a retained head and tail never imply that the middle was shown. A cut JSONL record does not certify delivery of its complete source fragment. Normalized text lines, literal UTF-8 and JSONL source fragments are distinct representations. Receipt completeness concerns the selected rendering; it does not certify whole-source coverage or presence in a later model request.

Successful native file reads confirm the whole-file overwrite guard only after canonical settlement succeeds. Failure, late retention failure or interruption preserves the prior guard. Replaying old retained content does not replace a newer overwrite guard. Localized edit and patch conflict rules remain unchanged.

An individual source line over 4 MiB is refused. Recoverable pagination requires at least two lines and 512 bytes; a smaller complete ordinary file may still fit. Prepared replay respects both its original maximum and the current budget, including reductions, and can advance through a long line without another recursive artifact.

Comparisons, format adapters and cross-session shared evidence remain later increments. Structural selection and prepared references have deterministic regression coverage; actual-model usability evaluation is recorded separately in the read specification.

## Maestro's tools

| Group | What it holds |
| --- | --- |
| Planning arsenal | 26 deterministic tools with validated schemas and declared effects: compile a plan, build its dependency graph, map file conflicts between work packages, freeze shared contracts and generate stubs, judge sliceability, map a repository, check symbol flow, schedule waves, keep a wave ledger. Side effects need explicit authorization. Also served as a standalone MCP server. |
| Governance | Results accepted only on evidence from the real session events, with red-then-green acceptance for tests. Spending metered in token budgets; a model with an unknown price stops the work and asks. |
| Board tools | Read and change projects, epics, issues, steps, questions, decisions and settings; run checks and the merge queue. |
| Decision records | Admissions, plan revisions, approvals, reviews, validations and result decisions as structured records; approvals appear as cards in the chat. |

## MCP Dock

Turns each interface open in the app into an MCP server agents can use.

- Each browser tab is its own server (`dock-<site>`); an isolated Linux desktop is `dock-linux` (runs in a Docker container by default; a native backend also exists).
- Tools: `look`, `find`, `act`, `wait`, `navigate`. They read the accessibility tree, not screenshots: no vision model, no image in the context.
- `act` returns only what changed. Caps: 40,000 characters for the `look` outline, 20,000 for page text. Each server also exposes its outline as an MCP resource.

## Toolkit

Specialists use real engines, not reimplementations. Pinned, checksummed versions are fetched once per machine (`orchestra toolkit status`, `orchestra toolkit prefetch`); the Agents screen shows each version.

| For | Engines |
| --- | --- |
| Backend | ast-grep, buf, gitleaks, sqlc, sqlx, squawk, openapi-generator, orval, kiota, kubeconform and others; Go, Java, Node, Python and Rust runtimes |
| Research | rust-analyzer, SCIP indexers, a tree-sitter and SCIP code index |

## Skills

- Loaded from the project (`.orchestra/skills`, `.claude/skills`, `.agents/skills`), your global folder, configured paths, remote indexes and built-in modules.
- A seat's own tree loads level by level from an index that names the next level, so it reads only the depth it needs. A seat's skills are hidden from other agents and embedded in compiled builds.
- The list in the system prompt is bounded: each description is cut at 300 characters, and once the list reaches about 12,000 characters the remaining skills are named without descriptions. The skill tool still loads any of them by exact name.

<img src="../images/readme/skills.jpg" alt="The Skills screen: the skills available in the project, grouped by where they were loaded from, with a description for each.">

## Plugins, MCP servers and hooks

| | |
| --- | --- |
| Plugins | Add tools and lifecycle hooks (Promise or Effect APIs) and can extend the terminal UI. Packages have size and entry limits. |
| MCP servers | From the project or your config; start only after you trust the project folder. Sign-ins are stored encrypted. |
| Hooks | "When this happens, if this holds, then": block the action, ask you, remind the agent, require a repair or run a check. Each firing is logged. |
