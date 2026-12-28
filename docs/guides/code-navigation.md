# Code navigation

Use `read` to inspect a file or declaration. A path-only read of a substantial, well-structured source file may automatically return a symbol outline without bodies. Use `read({path,offset:1})` to force literal source lines; explicit offsets, limits and supplied refs never switch to auto-outline. Its `select: { outline: true }` view discovers symbols, and `select: { symbol: "Service.run" }` opens a known declaration. Copy a returned read reference to open an ambiguous candidate or continue a bounded result.

Use the native `lsp` tool to follow a symbol in the current working tree:

```json
{"operation":"references","path":"src/service.ts","line":24,"character":17}
```

Both coordinates are **1-based**. Characters count UTF-16 units, matching the source coordinates used by the language server. For example, an emoji before the symbol occupies two units. A coordinate outside the captured source or inside a surrogate pair is refused.

| Operation | Returned locations |
| --- | --- |
| `definition` | The selected symbol's definition |
| `references` | References, including its declaration when the server supplies it |
| `implementation` | Implementations reported by the server |
| `callers` | Definitions of callers reported by call hierarchy |
| `callees` | Definitions of callees reported by call hierarchy |

The optional `limit` defaults to 50 and accepts up to 200. Results contain authorized paths and ranges. Open those locations with `read` before changing code. No function body, hover documentation or arbitrary language-server payload is copied into the response.

## Behavior and limits

An explicit `lsp` call may start the configured language server through Orchestra's existing process lifecycle. Project trust, process confinement and Omni rules remain in force. Small, explicitly paged and ordinary literal `read` calls do not require a language server. Automatic structural detection prefers the local parser; a partial parse may consult the existing configured LSP fallback.

Before acquisition or startup, the call follows native source-path policy and requires both `lsp` and `read` permission for the source, plus `external_directory` approval for an external source. The UTF-8 acquisition is bounded to 4 MiB and uses the existing credential-output inspector. The client synchronizes that captured text under its existing document lock before requesting navigation. The response identifies the capture's SHA-256 revision.

Returned locations are canonicalized and checked against native read-path policy and current `read` permission. External results additionally require an already-allowed external-directory scope. Results that would require another approval are omitted; navigation does not open a permission prompt for every result. Non-file URIs, remote file hosts, malformed coordinates and paths that cannot be verified do not become readable locations. Omitted paths, names and server error messages are not returned.

| Status | Meaning |
| --- | --- |
| `ok` | At least one eligible server answered successfully; an empty location list is a successful empty answer from that server |
| `partial` | Results were limited, filtered or malformed, or another participating server failed |
| `unsupported` | No participating server advertises the operation and compatible UTF-16 document synchronization |
| `unavailable` | No usable server response, including a busy or unverified document, missing server or request failure |
| `timeout` | Participating navigation requests exceeded their deadline |

Each navigation request has a three-second budget after client acquisition; cold server startup follows the existing LSP startup lifecycle and can take longer. At most eight prepared call-hierarchy items and 1,000 response entries are inspected per call, with incompleteness reported. The canonical tool registry remains responsible for final model-output bounding and retention.

This is **live navigation**, not an immutable project snapshot or a proof that no other references exist. The synchronized source capture is identified, but dependencies and target files remain live. Servers without compatible text synchronization or UTF-16 coordinates are explicitly unsupported by this route.

## Existing indexed navigation and remaining operations

The research and review seats already have `code_query`, `code_search` and `code_locate`. These retain their seat permissions and source-binding rules. `code_query` provides indexed definitions, references, callers, callees, implementations, imports, importers, symbols and a repository map. This tool adds live working-tree navigation and does not create another parser or index.

File symbols remain in `read`; existing write/edit diagnostic reporting and review diagnostics keep their current routes. The first native navigation surface does not expose arbitrary hover text, workspace-wide diagnostics, declaration/type-definition requests or rename. Cross-file rename requires a separately qualified mutation path and is not approximated with text replacement.
