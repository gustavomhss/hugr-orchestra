# Tools

Everything an agent can call: the built-in file, shell and web tools, Maestro's own tools, the MCP Dock, the pinned toolkit, skills, plugins and hooks. Read this to know what an agent can do in your project and where each power comes from.

## Built-in tools

| Tool | What it does |
| --- | --- |
| `read` | Native text, recoverable source pages, directory listings and images up to 20 MB. [Details](#read) |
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

A normal call still needs only `path`; `offset` and `limit` remain optional. Text reaches the model directly, while structured source metadata remains available for inspection.

| Input | Behavior |
| --- | --- |
| Small UTF-8 file | Returned whole when it fits the configured output budget, without line numbers or JSON escaping around the text. |
| Paged file | Uses 1-based source-line `offset` and `limit`, up to the requested limit and the effective output budget. The normal cap remains 2,000 lines / 50 KiB, with room reserved for continuation. |
| Long source line in a page, or a line exceeding its available byte budget | Labeled JSONL records `{line, part, text}` preserve the selected source. Concatenating the decoded `text` fields in order restores the selection, including Unicode, BOM and line endings. |
| Final response exceeds the output budget | The normal output store retains the complete response and returns its managed path. Read that path with `offset`/`limit`; fragment records are sized to remain recoverable under the same budget. |
| Directory | Lists one level, directories first, with entry-based pagination. Names containing control characters are quoted/escaped so one filename remains one entry. |
| Image (JPEG, PNG, GIF, WebP, up to 20 MiB) | Detected from its bytes and sent as an attachment; existing image normalization remains in effect. |
| Binary, PDF, invalid UTF-8 | Refused with the specific actionable error. PDF/document adapters are not part of this corrective increment. |
| Path outside the working directory | Asks for external-directory permission first; relative paths resolve from the working directory. |

The continuation identifies the next source offset. When it includes a complete call, reuse that call; a very long source path uses a compact instruction to keep the same path and advance the offset. The compact header occupies at most one line.

Recoverable pagination requires at least two output lines and 512 bytes. A smaller configured budget produces an explicit pagination-budget error when paging is required. A complete small result may still fit a smaller budget.

Successful file reads acquire and hash the same bytes up to 4 MiB. The overwrite guard is committed only after the canonical tool result settles successfully; a failed read, output-retention failure or interruption preserves the previous guard. A full-source digest used to protect a partial read does not claim the entire file was shown to the model. Larger sources keep the existing untracked overwrite policy.

An acquisition that grows past the tracking cap, or an individual requested source line above 4 MiB, is refused explicitly. Large files with bounded source lines remain pageable in streaming mode.

*Example:* for a large test log, use `grep` to locate the failure, then `read` with that source-line offset. Follow the returned continuation when more source lines are needed; a managed recovery path refers to the retained response, not to the original source path.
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
