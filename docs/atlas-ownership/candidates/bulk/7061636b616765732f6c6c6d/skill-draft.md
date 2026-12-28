# packages/llm

Documentary candidate, not an activated Ownership skill.

## Working in this territory

- Schema-first LLM core. One typed request, response, event and tool language; provider differences live in adapters (protocols, routes, providers), not in calling code. Core's Session runner uses it for every model turn. For the product view of models and providers see models.
  Source: git "packages/llm/README.md" @ a3ccf1f4a07fac6d567bcd35e131e590987b984a L3–3

- The package-local 'test' script maps to 'bun test --timeout 30000 --only-failures'. This is the declared recipe, not a recorded pass.
  Source: git "packages/llm/package.json" @ 44778fe89942ba8a70dbd6b97c3da656e1e22ac0 L10–10

- The package-local 'typecheck' script maps to 'tsgo --noEmit'. This is the declared recipe, not a recorded pass.
  Source: git "packages/llm/package.json" @ 44778fe89942ba8a70dbd6b97c3da656e1e22ac0 L11–11

- Use `LLMClient.stream(request)` for incremental `LLMEvent`s; the event shape is the same across all protocols. Provide `WebSocketExecutor.layer` as well for WebSocket routes. `example/tutorial.ts` is a longer walkthrough.
  Source: git "packages/llm/README.md" @ a3ccf1f4a07fac6d567bcd35e131e590987b984a L27–27

- `packages/core` (Session runner, tool safety), `modules/maestro`, `modules/continuity`, `modules/engine-adapters` and `packages/server`.
  Source: git "packages/llm/README.md" @ a3ccf1f4a07fac6d567bcd35e131e590987b984a L7–7

## Before relying on these claims

Check the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.
