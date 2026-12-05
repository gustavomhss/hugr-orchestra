# C2 — optional translation of original Atlas content

Status: implementation and static review complete; qualification must run in Linux Actions. No local product execution, real model call, new backend, public schema or remote mutation was performed by this agent.

## Integration contract

`RecordedContentNote` accepts optional `content: { text: string; origin: AtlasSourceReference }`. The caller supplies the exact authored fields being offered for translation, in a stable aggregation when there are several, and their actual source identity. No content preserves the existing note-only behavior. Root owns the integrations in Memory, Fact, Activity and Host.

The existing original remains in its original position. The translation component does not duplicate it in hidden DOM. Opening the original-language note exposes a second opt-in disclosure. Only opening that second disclosure mounts model/language controls. No model assessment, session creation or generation occurs until the user chooses both fields and clicks Generate translation.

The language choices reuse the application's native language labels and locale tags. They are explicitly selected; neither browser language nor the presumed language of authored content triggers a translation. A configured model is explicitly selected, then checked against the existing model-execution endpoint for the exact project, model and direct Orchestra engine. External execution hosts are refused because the existing generate endpoint uses the direct LLM resolver.

## Existing API and permissions

All contracts below were read at immutable baseline `db4b7894badbd705b116bf9501503e29cba9aacd`.

| Source | Blob | Relevant contract |
|---|---|---|
| `packages/protocol/src/groups/session.ts` | `e1eb2c953daf8022322746dfa92c17d4691f4e3d` | Existing `POST /api/session/:sessionID/generate`, payload `{prompt}`, response `{data:{text}}`; tool-less completion after that session's history, nothing recorded |
| `packages/server/src/handlers/session.ts` | `e03a7368654ee27135efa314087f3251178b8507` | Delegates generation to Session service |
| `packages/core/src/session.ts` | `db49906e278d66d48c4384994898f8bb36b1769f` | Fresh ID when no ID supplied; normal session creation runs installed session-start hooks; archive is separate from removal |
| `packages/core/src/session/runner/auxiliary.ts` | `a5ac129253c2eac2b4cbebbe4c2fa42da53ec837` | Resolves session model, asserts model policy, loads only this session's history, collects text without writing messages/events |
| `packages/llm/src/llm.ts` | `e4781d8608b0185c500866aae20fda8335640550` | Omitted tools become an empty tool list |
| `packages/core/src/session/runner/model.ts` | `bdbc5a0012afbbe8e811964b0621db7965f725e9` | Existing availability, credentials, options and model restrictions apply; explicit unavailable model does not silently fall back |
| `packages/core/src/model-execution.ts` | `682a8925426c829d0825ab878d0d9f8453a53c5d` | Existing eligibility endpoint distinguishes direct Orchestra execution from external hosts |
| `packages/client/src/generated/client.ts` | `e39b4833b48288e04fc6cb33cc1b590157cbc643` | `orchestra.sessions.create/generate/archive`; create and generate unwrap their data envelopes |

Links: [Session protocol](https://github.com/gustavomhss/hugr-orchestra/blob/db4b7894badbd705b116bf9501503e29cba9aacd/packages/protocol/src/groups/session.ts), [Session creation](https://github.com/gustavomhss/hugr-orchestra/blob/db4b7894badbd705b116bf9501503e29cba9aacd/packages/core/src/session.ts), [Actual generation](https://github.com/gustavomhss/hugr-orchestra/blob/db4b7894badbd705b116bf9501503e29cba9aacd/packages/core/src/session/runner/auxiliary.ts), [Model resolver](https://github.com/gustavomhss/hugr-orchestra/blob/db4b7894badbd705b116bf9501503e29cba9aacd/packages/core/src/session/runner/model.ts).

Each attempt creates a fresh session with explicit model and directory and no supplied session ID, parent or prompt admission. The UI never calls prompt, switch-model, set-permission, remove, or an Atlas mutation. Only the ID returned by this create is archived in finally. Creation is intentionally not aborted, so a late creation response still provides the ID for cleanup. Generation and preflight are abortable. Completion is invalidated on cancellation, origin/text change, directory/server change, connection/catalog invalidation, model/language change and unmount. A completion also rechecks ownership after waiting for archive.

Cleanup errors belong to the exact attempt and directory; cancellation retains that attempt's cleanup identity, while a retry or departure clears it. Explicit cancellation returns keyboard focus to the persistent retry action. Errors are visible and logged. A retry always starts another dedicated empty session.

### Scope limits that must remain explicit

- The **generation call** is tool-less and does not persist a chat message or translated fact. Normal **session creation still runs installed start hooks**. The opt-in copy states that configured start actions may run; no hook bypass was introduced. Hook notes returned by this create path are discarded, but user-installed hook side effects are not claimed absent.
- Source text and hashes are not written as Atlas evidence. The result lives only in component state; it is labelled machine translation and may contain errors. The SHA-256 is of the exact authored text sent, distinct from the recorded native digest, manifest or revision.
- The original record remains unchanged. The technical empty session has durable metadata and is archived; it is not deleted. If creation loses its response before returning an ID, this API cannot identify that technical session for cleanup. No user session is guessed or removed.
- Cancelling suppresses local output and aborts transport. It does not promise that a provider has stopped processing or charging.
- The 64 KiB UTF-8 bound refuses oversized content intact before any request. No truncation, guessed translation, fake success or automatic inference is used.
- Existing model configuration and credentials are required. Models supported only by external execution hosts are not silently rerouted through a different backend.

## Qualification authored

Run through Linux Actions only:

- `packages/app-shell/src/orchestra/chapters/atlas/v2/original-content-translation-data.test.ts`: **8 tests** for exact payload/hash/identity, empty and oversized content, unavailable/substituted/externally hosted/wrong-project model refusal, cancellation during creation, late output after origin departure/abort, departure during cleanup, provider error and empty provider output. All clients are explicit synthetic test seams; no model call.
- `packages/app-shell/e2e/orchestra/atlas-v2-translation.spec.ts`: **3 production-bundle journeys at 390×844**, English UI with Portuguese authored source. Six screenshots cover opted-in result, cancellation, new origin, model refusal, HTTP503 failure, successful explicit retry. Network responses are explicitly synthetic and do not establish model quality or native evidence.
- Re-run existing English default/switch/persistence test and the relevant full Atlas UI lane. Its original-note summary selectors now target `:scope > summary` to avoid the nested translation disclosure. Root owns further corrections from C1.
- Typecheck app-shell and run normal locale/palette qualification against final source. `knowledge.css` changed; generated palettes, if affected, must be regenerated on CI rather than edited manually.

Independent read-only review by navigation_usability found and verified fixes for late cleanup association, explicit cancel focus and negative HTTP/eligibility UI coverage. No local test/build/typecheck was run.

## Localization evidence

New EN/PT-BR copy was authorized by the UX task. Recurring translation, language, model, retry and cancellation vocabulary was checked against two independent maintained corpora:

- [Mozilla Firefox pt-BR translations UI](https://github.com/mozilla-l10n/firefox-l10n/blob/main/pt-BR/browser/browser/translations.ftl), blob `0bab972fcb08c7042b54de978aa2b334a178fdcf`: Translate, Translate into, Choose a language, Translation in progress, Try again, Cancel and Show original concepts in their actual UI context.
- [Microsoft VS Code pt-BR](https://github.com/microsoft/vscode-loc/blob/main/i18n/vscode-language-pack-pt-BR/translations/main.i18n.json), blob `3e4c746290abe00635cb6564ffdcb2dac53f7c7c`: model selection, language selection, retry, cancellation, original source and developer terminology.
- [Priberam — tradução](https://dicionario.priberam.org/tradu%C3%A7%C3%A3o) and [arquivar](https://dicionario.priberam.org/arquivar) were checked for semantic separation: translating does not replace the original record; archiving does not mean deleting.

SHA-256, KiB, paths, model/provider identities and manifest values are preserved technical tokens. `hash` and `digest` follow the existing developer-facing terminology and are distinguished by the adjacent explanation. Native language labels are reused from the shared application locale catalog. No locale-dependent grammar or plural-category selection was added to the feature.

Static checks assert EN/PT key parity, duplicate-key absence and matching placeholders. Receipts and exact file hashes are in `translation-ready.json`; they are not test results.
