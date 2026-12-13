# @orchestra/engine-gemini

## Purpose and ownership

Gemini Plugin Mode runs the standalone Antigravity CLI `agy` through its ACP subprocess protocol. The CLI owns cached native authentication, its prompt components, model requests and native conversation. Orchestra keeps the existing Core Session, canonical project context, offered tools, authorization, execution/settlement and durable delivery. The [production record](../../../docs/specs/plugin-mode/production-delivery.md) records the supported configuration and exact evidence; the [setup guide](../../../docs/guides/gemini-plugin-mode.md) describes installation and use.

## Product composition

The [host](src/host.ts) uses one [global runtime owner](src/product-runtime.ts), captures the installed executable/environment and binds each turn to its own native workspace and the canonical Core Session. The supported CLI version is **1.5.29**. Native auto-update is disabled for the owned invocation; executable identity drift refuses another handoff. The current model policy uses exact Google catalog ID/native selector equality and variantless requests; there are no inferred aliases or API option translations.

An installed host may attempt its actual managed ACP setup while authentication is unknown. The UI preserves that observed status rather than manufacturing a sign-in. Only the same bound Session's successful setup or its typed authentication-required error updates authentication. Ordinary account polling does not start ACP sessions. Native sign-in remains an external official CLI operation, and setup success is not proof of current subscription entitlement or model inference.

## Managed native context and tools

The production host always supplies the [managed v3 profile](src/instruction-profile.ts). Its stable selected primary-agent file references one explicit rule file containing the current Core instructions. The native agent retains its default prompt components and fixed customization restrictions. Its identity binds the canonical Core workspace, owned native cwd, executable, exact model mapping and policy bytes. Existing private v1 `AGENTS.md` profiles retain their original identity and behavior.

The explicit rule is the refreshable native context channel; the agent body stays static. Native cold resume retained an earlier dynamic agent body in the failed [49048806721](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49048806721/job/150872603264) experiment. The new carrier uses the documented [`rules:` agent field](https://antigravity.google/docs/changelog/?tab=cli) and [per-turn rule refresh](https://antigravity.google/docs/customization-discovery/#when-changes-take-effect), without inheriting ambient customizations. Instructions exceeding 24,000 UTF-8 bytes or containing native `@` references are refused before handoff; they are not truncated or expanded.

The [configuration preflight](src/native-configuration.ts) checks the applicable native global and owned-workspace sources immediately before each managed spawn. It refuses executable hooks, unsupported inherited repository/plugin discovery and invalid observations. It reads no credential files and changes no user configuration. The account route also requires native strict permissions, no explicit API model provider and no ADC opt-in.

Only the explicit current Core MCP server is attached. The [permission decoder](src/permission.ts) requires the version-bound native direct MCP identity, the correlated normalized request and an exact currently materialized Core tool. Common ACP defaults still refuse permissions. The managed decoder returns at most a one-time native transport permission during the owned active prompt; Core `turn.execute` separately owns actual authorization and settlement. Native titles, display text, lazy tool dispatchers and permission IDs do not become Core authority or fabricated MCP call IDs. Terminal turns have no admitted tools.

## Lifetime and compatibility

Each turn uses a managed process and exact recorded native resume identity. Model/mode selection must be advertised and confirmed before prompting. Current instructions are acquired before native startup; native process, MCP and instruction-file cleanup join before completed-input retirement. Ambiguous handoffs remain pending without automatic replay.

No Core schema, second registry, credential broker or alternate conversation owner is introduced. The public package entry remains the host required by product composition. Optional native compaction, background work, native shell/filesystem tools and provider usage attribution are not advertised merely because the native CLI supports them.

## Commands and evidence

Use package-native `bun run typecheck` and Linux `bun run test:ci engine-gemini --os linux`. Native executable/loopback proofs live on immutable CI snapshots outside routine package discovery. The actual permission-identity observation is [49046520319](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49046520319/job/150865134156): official 1.5.29, 43 assertions, one refused owned echo request, zero Core effects, joined process death and unchanged binary. Its predecessor remains a failed fixture attempt because the literal call omitted the newly observed required `toolSummary` field.

The managed v3 composition then passed [49049806193](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49049806193/job/150875874550): 119 assertions, exact native cold resume, only the current A/B instructions in each main request, one owned Core echo per turn, ordinary text completion, both files removed and process gone. This native fixture uses a controlled Core execution port. The separate actual product-host/Core Harness test passed [49050198315](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49050198315/job/150877185349), including pending metadata and cleanup before real Core retirement. The complete package attempt, its corrected counter and final typecheck receipts are recorded in the production record. No real account, subscription entitlement or external model inference is claimed by these fixtures.

<!-- module-contract:start (generated by script/module-readme.ts from script/module-architecture.json; do not edit) -->
## Module contract
- Package: `@orchestra/engine-gemini` at `modules/engine-adapters/gemini` (alias `engine-gemini`)
- Summary: Gemini Plugin Mode host: version-bound standalone ACP, managed native context and Core-owned tools.
- Layer: `product`; may depend on: `foundation`, `native`, `library`, `contract`, `extension-api`, `module`, `platform`, `product`
- Status: `canonical`
- Owner: Gemini engine maintainer
- Public entry: explicit `exports` in package.json
- Legacy and compatibility: none
- Enforced by `bun run check:boundaries`; exceptions in `script/boundary-ledger.json`.
<!-- module-contract:end -->

## Historical private qualification record

The archived material below records the private stages and their original limits. Statements that the host was unregistered or that all ACP permissions were refused describe those stages. Their receipts are preserved rather than promoted to real-service evidence.

<details>
<summary>Private qualification through the managed-runtime preparation</summary>

# @orchestra/engine-gemini

## Purpose and ownership

Gemini CLI harness integration for Plugin Mode. This module owns the Gemini-specific ACP entrypoints, fixed CLI command and qualification fixtures. The shared engine-common package owns the ACP transport and scoped subprocess bridge. It does not register a production execution host, install a vendor IDE, or authenticate accounts.

## Public entry points and consumers

- `./session`: one-conversation ACP transport over caller-owned byte streams, exact model/thought-level selection and cancellation.
- `./process`: scoped ACP subprocess qualification via `AppProcess` with Omni required, no shell and fixed `acp` arguments; the private instruction profile adds one explicit `--add-dir` directory.
- No production consumers until the qualification gates in the [Plugin Mode contract](../../../docs/specs/plugin-mode/contract.md) are met.

## Dependencies and boundaries

Uses the shared engine-common ACP transport (SDK 0.21.0). The private MCP bridge uses MCP SDK 1.32.0, already pinned elsewhere in the repository. The process bridge uses Orchestra’s approved process seam (`AppProcess`). No independent tool executor, credential store, or session runner.

## Assets, schemas and generated files

No generated files. The SDK handles ACP framing and notification validation.

## Persistence, identity and lifetime

The connection returns the exact native session ID, to be persisted by its future ExecutionHost. No fallback to the last session, no implicit replay or retry. Requested model and thinking IDs must be advertised and confirmed; a configuration drift or cancellation invalidates reuse. The stream owner must close the process on error or cancellation.

## Commands

- `bun run test:ci engine-gemini --os linux` from repository root.
- `bun typecheck` in this directory.

## Contracts and verification limits

Model-turn qualification remains fixture-only: real SDK connections over in-memory byte streams and an actual managed local subprocess. The client never grants permissions or offers its filesystem/terminal APIs. Native vendor tools may still act without a client permission request. Therefore this is not a sandbox or an enabled product adapter.

Google documents that hook failures may be ignored. Do not claim fail-closed enforcement until live tests establish an independent deny-by-default boundary covering missing hooks, crashes, timeouts, provider settings, and final turns. Authentication, MCP execution, tool/event mapping, model selection, cancellation and resume still need live provider evidence.



## Standalone CLI evidence (2026-12-09)

The official [ACP CLI reference](https://antigravity.google/docs/cli/acp/) documents the standalone stdio subprocess and cached Google sign-in; the [ACP integration reference](https://antigravity.google/docs/ide/extensions/acp/) documents exact model/thinking options, explicit resume, and the rule that previously allowed or denied operations need not prompt. The [CLI changelog](https://antigravity.google/docs/changelog/?tab=cli) records ACP support beginning in 1.5.0 and lifecycle fixes in 1.5.1 (2026-11-05). Treat those as documented observations, not a qualified installed version or a subscription receipt. Do not use an IDE, skip-permissions flag, or API-key fallback for Plugin Mode.

The current transport refuses requested permissions and the text projection refuses unsupported content and native tool observations. Neither establishes pre-execution enforcement for vendor-native tools; they must not be advertised as such. An authenticated real-harness test remains blocked pending independent enforcement and a version-bound entitlement check. No model prompt is submitted against a real account in CI.


## Native tool governance — source review (2026-12-11)

The current official [CLI reference](https://antigravity.google/docs/cli/reference/) and [settings reference](https://antigravity.google/docs/settings/) describe `toolPermission: "strict"` as requesting approval for every tool action, including reads and actions covered by an allow rule. The [agent-settings page](https://antigravity.google/docs/agent-settings/) instead excludes read calls. This documentation conflict is unresolved for the observed CLI 1.5.29. Strict mode is a qualification candidate, not an installed-version permission receipt.

The [CLI permissions reference](https://antigravity.google/docs/permissions/#cli-fine-grained-permissions) defines Deny-before-Ask-before-Allow rules within action namespaces, including file, command, URL and MCP operations. Wildcards close targets within a namespace; they do not establish a complete native-tool inventory. In particular, `mcp(*)` would also block Orchestra tools on that surface. The [plugin reference](https://antigravity.google/docs/build-plugins/#lifecycle-hooks) states that non-zero command-hook exits are ignored, so a successful deny hook alone cannot establish failure-closed authorization.

**Decision:** keep Gate B unqualified. Require version-bound evidence that every enabled native effect honors the existing Core `Turn.authorize` decision, replacements and settlement, or that native tools are independently closed, including restored sessions, delegated work and final turns. This review found no documented account-free, non-model command that exercises that boundary. The existing `session/new` authentication refusal does not reach it; repeating initialization, validating a plugin manifest or running a hook directly would not supply the missing evidence. See [issue #1979](https://github.com/gustavomhss/hugr-orchestra/issues/1979).

## Durable text qualification seam

Internal `src/turn.ts` uses the existing Core HostedDelivery cursor and context hash. Its default route sends a structured text envelope over the ACP user channel (not a privileged system instruction channel); the opt-in instruction profile below separates the canonical instructions from that user envelope. The actual managed peer confirms first delivery, exact resume, incremental context and refusal/interrupt/exit behavior. A host metadata marker records a pending native delivery before prompt dispatch; only a valid terminal receipt followed by scoped cleanup retires it. Unresolved delivery is blocked, not automatically replayed. The text-only `run` and `stream` entrypoints expose no tools. The separate private `streamWithTools` entrypoint adds the scoped MCP bridge described below; none is exported as a product adapter or provides a recovery override, native compaction, or credential path.

The private `GeminiTurn.stream` bridge shares the same turn executor and captures the requested selection and invocation when it is constructed. Each consumption owns a scoped producer and a pending output queue: at most 128 normal events within a 4 MiB UTF-8 budget, with one slot and enough bytes reserved for the fixed terminal emitted after the durable receipt. The ACP callback is synchronous; this is a bounded pending buffer, not transport backpressure or a bound on downstream-held batches. Overflow fails explicitly, preserves the first overflow diagnostic and leaves delivery pending after process cleanup. Accepted queued events drain before a producer failure; interruption closes the consumer and joins its managed producer.

The runner fixture in `test/runner.test.ts` exercises this incremental stream through the actual Core `SessionRunner` and an isolated in-memory SQLite database. A fixture-controlled terminal barrier proves that Core publishes `Text.Delta` while the process is still active and delivery remains pending. `Text.Delta` is live-only; the normal Core flush persists the complete value at `Text.Ended`, including the partial response retained after interruption through the Session service. The tests also cover two successful turns with exact conversation continuity and an uncertain subprocess exit. After an uncertain handoff, the pending delivery marker survives and another runner attempt cannot spawn a peer, send the input again or retire the receipt. Inbox promotion remains distinct from provider acknowledgment. `test/stream.test.ts` checks event/byte overflow while the consumer is paused, cleanup before draining, the terminal reserved behind a full normal-event queue, and selection/invocation capture before subscription. This synthetic host remains test-only and unregistered; these checks do not qualify an authenticated vendor runtime, production availability or native tool authorization.

## Private Orchestra MCP integration

`GeminiTurn.streamWithTools` supplies a real Streamable HTTP MCP endpoint through ACP's `mcpServers`. The existing ACP transport requires the server to advertise HTTP MCP support before creating or resuming a conversation. The endpoint binds only to loopback, uses an ephemeral bearer token and MCP session, and lives within the same managed turn scope. These connection credentials are never persisted in the host's durable metadata.

The MCP server lists the current turn's materialized tools and sends accepted calls exclusively to Core `Turn.execute`. It reuses Core's governed-playbook gate; only a successful skill load opens the corresponding session's governed tools. Terminal turns expose no tools. Setup can discover tools but cannot execute them: execution is activated only after the pending-delivery marker has been persisted. A terminal receipt seals admission and waits for admitted calls; cancellation revokes admission, interrupts calls and joins their cleanup before the scope returns.

MCP request identities belong to this MCP session. They are not ACP `toolCallId` values or provider execution receipts. Core records each Orchestra call and settlement; ACP tool observations from the exact native conversation remain informational and produce no duplicate tool events or acknowledgements. The permission callback continues to refuse native grants. The bridge does not establish that native vendor effects are confined, and it does not qualify an instruction channel or authenticated subscription. Production registration and capabilities remain unchanged.

The transport bounds HTTP bodies to 4 MiB, records at most 1,024 request identities per turn and admits at most 16 simultaneous tool executions. Reused request IDs are refused. Text, JSON and object-shaped structured results are delivered; unsupported media returns an explicit error. A call that fails without a Core settlement seals admission and interrupts other active calls, while a normal tool error remains a known result.

`test/mcp.test.ts` uses the real MCP HTTP client/server to exercise setup and terminal refusal, governed skill loading, result delivery, interruption, receipt barriers, owner cleanup and session isolation. The ACP subprocess and actual Core runner tests in `test/runner.test.ts` verify one persisted call/result pair with no duplicate ACP observation, and keep delivery pending when an early ACP terminal arrives before the admitted Core tool settles. These are local protocol and Core integration witnesses, not authenticated vendor execution evidence.

## Requested model identity

The private `GeminiTurn` boundary requires the Core turn's canonical provider/model/variant and one explicit trusted mapping to native ACP model/thought-level IDs. It refuses a missing or different canonical selection before process acquisition or metadata mutation; an explicit variant also needs a mapped thought level. Native IDs are copied from that mapping rather than inferred from names or supplied as independent turn options. The existing ACP transport checks that the exact requested selectors are advertised and confirmed before sending a prompt, and rejects later configuration drift. Runner and subprocess fixtures exercise the binding and refusal paths. This establishes requested intent only, not which model served an authenticated inference request.

## Private isolated instruction profile

The private turn API accepts an optional `instructionProfile` with an explicit absolute, caller-owned `root` outside the canonical project. It derives an auxiliary directory from the Core Session and unchanged primary cwd, exclusively owns an `AGENTS.md` there, and supplies it as `agy acp --add-dir <directory>`. The supported [customization discovery](https://antigravity.google/docs/customization-discovery/) includes additional workspace folders and rereads rules before each turn; [rules semantics](https://antigravity.google/docs/rules/) treat this Markdown file as cumulative always-on instructions alongside the native prompt. This is a file-source composition, not a custom primary-agent replacement or a command hook.

Core HostedDelivery supplies the current seat instructions and complete recalled context. The ACP user envelope carries history without duplicating those instructions. The temporary file is a projection, not a second context store. The profile does not change HOME, copy credentials, modify global/project instruction files, or rewrite the primary cwd. It does add the owned auxiliary directory to the native workspace list; callers must account for that documented behavior.

The profile binds the trusted root, primary cwd, executable, canonical/native model selection and Core Session, then binds the exact native Session after ACP creation. Caller options and environment are copied before deferred execution. Changing, removing or introducing a profile on an existing native conversation is refused before file preparation or another process. Instruction-content changes keep the binding stable. Creation uses exclusive `0600` file permissions and newly created `0700` directories. Process and MCP cleanup join before the file is released and before Core delivery acknowledgment; release checks the owned device/inode. Setup failures leave the input available, while an uncertain dispatched turn retains the existing pending-delivery hold and refuses automatic replay.

The adapter rejects text above **24,000 UTF-8 bytes** before writing, and refuses text that cannot round-trip through UTF-8. It also conservatively rejects `@` immediately followed by a non-whitespace character, covering native include/file-reference syntax whose meaning would otherwise change relative to the auxiliary directory. This includes email/package-like text; callers receive an explicit error instead of silent rewriting or truncation. The official rules engine additionally applies a **20,000-token aggregate budget** across global/always-on rules and can demote large rules to pointers. The byte limit does not establish that the full instructions reached a native model request when other rules consume that budget.

The integration is qualified only against managed ACP peers and the actual Core runner. Those checks establish file projection, stable conversation binding, cleanup, receipt ordering and refusal behavior; they do not establish native rule loading, native request content, aggregate-budget behavior, authenticated inference or native-effect confinement for the installed CLI. The previous official 1.5.29 unauthenticated startup receipt below retains its original scope. Public registration and the original A–E admission requirements remain unchanged.

[PR #2002](https://github.com/gustavomhss/hugr-orchestra/pull/2002), product candidate `c1e0c5d2390bab377e95631e3f96bdd69c6b78f2`: the [complete Gemini Linux suite](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49036442733/job/150832315992) passed **71 tests, 0 failures, 674 assertions** in 7 files, with 49 Omni spawns and no delegated processes. The [package-native typecheck](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49036505175/job/150832520589) exited 0. The actual Core cases cover three cold turns with changed and then retained instructions, cleanup before the real acknowledgment write, a held response, cancellation/exit with preserved pending state, profile compatibility refusal and pre-spawn size/reference rejection. The unchanged default-route tests run in the same package suite.

## Native installation and managed-session account observation

Internal `GeminiAccount.make` resolves an owner-supplied executable or absolute owner PATH entries and performs one bounded `--version` observation through AppProcess/Omni. A missing executable, invalid override and installed executable with an unreadable version remain distinct. Account polling reads the owner's last managed-session observation; it never starts disposable ACP conversations or treats quota JSON shape as authentication.

The process observer binds the captured executable, cwd, environment and Core Session to the actual native new/resume operation. Successful setup records access to that exact native session. Only the SDK's typed, wrapped `-32000 Authentication required` setup error records signed out; unrelated errors remain unknown. Setup success is not evidence of a paid tier, live quota, model inference or continued validity of a token. After owner closure the account is unknown.

Internal `GeminiRuntime.make` reads only the documented nonsecret account-route and permission fields in `~/.gemini/antigravity-cli/settings.json`. Each managed handoff rechecks an account route and explicit `toolPermission: "strict"`; API-key mode, explicit ADC configuration, missing strict configuration or invalid settings refuse before process startup. It preserves native HOME and credentials and reuses the existing optional Session instruction profile. Native permission requests remain refused, and this runtime adds no production registration or qualified tool capability.

The official [ACP login guide](https://antigravity.google/docs/cli/acp/) documents interactive CLI sign-in or `agy acp --login`. The private account port reports integrated login unsupported because Orchestra has no qualified machine-readable completion contract for that flow. It does not invent a URL, code or account receipt. See the [native settings reference](https://antigravity.google/docs/settings/) and [authentication reference](https://antigravity.google/docs/install/).

## Exact-version report observations (2026-12-12)

Two CI-only observations of official standalone CLI **1.5.29** remain failed evidence, not readiness certificates:

- [Initial run 49040966042](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49040966042): read reports did not provide usable schemas, four bounded commands timed out, and the executable digest changed during the run.
- [Corrected run 49042157700](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49042157700/job/150850893727): the documented `AGY_CLI_DISABLE_AUTO_UPDATE=true` setting and per-command digests kept the executable unchanged through all nine commands. Both model/agent JSON flags were rejected as unsupported. Four headless reports entered native authentication and hit the bounded timeout; `usage --json` explicitly required sign-in. The run failed with 44 assertions and 11 Omni spawns.

The implementation therefore does not invent decoders for those missing report forms. The source of session authentication is actual managed ACP setup. Full product execution still requires a native Core-MCP attachment and permission-target contract that distinguishes owned Core tools before execution; generic ACP display metadata alone does not establish that integration.

## Native CLI without an account (2026-12-11)

[Linux CI run 48854352684](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48854352684) executed the official standalone CLI 1.5.29 through the existing AppProcess/Omni and NDJSON transport. The pinned archive matched the vendor manifest's SHA-512; the executable SHA-256 remained unchanged after execution. ACP initialization reported protocol 1 and server version 1.5.29. `session/new` returned `Authentication required` (`-32000`) with no login or model prompt. Both the process used for setup and a separately interrupted idle ACP process were observed gone after scoped cleanup. The focused test passed with 25 assertions and six Omni spawns.

This establishes the pinned binary and unauthenticated process behavior only. It does not establish subscription entitlement, actual inference identity, pre-effect native-tool enforcement, active-turn cancellation, resume, or termination of unobserved descendants. The commands used fresh HOME/XDG directories and an explicit environment; vendor networking and telemetry were not disabled. Gemini remains private and unregistered. [Issue #1979](https://github.com/gustavomhss/hugr-orchestra/issues/1979) retains the exact digests, snapshot, original failed attempts and remaining admission gates.

</details>
