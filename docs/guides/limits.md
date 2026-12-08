# Maturity and limits

Orchestra is an early release. This page lists what is not built, is opt-in, or is not yet proven in CI, so you know what to expect before you rely on it.

| Area | Limit |
| --- | --- |
| Seats | Frontend (`patty`), security review (`billy`), documentation (`rosie`) and process audit (`frankie`) have definitions and prompts but are unstaffed and cannot take work. Code review (`lucy`) is staffed and declares packaged review, lens and audit skill trees and the shared stack skill. |
| Signing | Desktop 0.3.9 macOS installers are signed and notarized on Apple Silicon and Intel ([producer verification](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46486365294)). Windows installers are unsigned. Users moving from an older unsigned macOS build must manually install the first signed release. Future candidates must qualify their own signing and update behavior. |
| Omni | Pre-release. Guarantees hold only where the conformance scenario is green in CI, and only in builds that include omni for their platform. |
| Providers | The native session core routes Anthropic Messages, OpenAI Responses, OpenAI-compatible chat and Google AI Studio Gemini. Bedrock Converse and OpenAI Chat are implemented in the model layer but are not yet routed by the native session core. Native Vertex is also unsupported. See [Models and engines](models.md). |
| Agent terminal | Opt-in, with shell integration; not on Windows. |
| Seat confinement | As described, on macOS and Linux. |
| Workflows | Steps that wait for human approval cannot run yet; four templates are read-only. |
| Hooks | Whole project only; cannot be imported. |
| Sessions | One process, no clustering; provider work is not retried automatically after a crash. |
| Atlas | Activity shows code rows; agent events are not served to it yet. |
| Meetings | Overlay hiding from screen sharing checked with Google Meet in Chrome only. |
| MCP Dock | The Linux desktop needs Docker. |
| Server requests | The server refuses a request body over 16 MiB with 413. Prompt, command and board attachment requests, which carry files, allow 64 MiB. The file viewer reads files up to 25 MiB; a larger file is not served. |
