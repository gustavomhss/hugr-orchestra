# Edit a declaration by its symbol

Use the existing `read` and `edit` tools to discover and change a specific declaration. Ordinary exact-text edits keep their existing contract.

```json
{"path":"src/pricing.ts","select":{"outline":true}}
```

The outline contains qualified names, kinds, nesting depth, literal source signatures when the parser supports them, and revision-bound expansion references. It omits implementation bodies. Long signatures are bounded and explicitly marked as truncated; an unavailable signature is never reconstructed from language-server prose.

Read the chosen declaration to understand its behavior and preserve any documentation you need:

```json
{"path":"src/pricing.ts","select":{"symbol":"Pricing.total"}}
```

Then replace it without repeating the old body:

```json
{"path":"src/pricing.ts","select":{"symbol":"Pricing.total"},"newString":"/** Total after discount. */\n  total(amount: number): number {\n    return amount * 0.9\n  }"}
```

The selection includes the exact source span returned by `read` and attached contiguous documentation, decorators or attributes supported by the parser. For a standalone definition this is the full declaration. Replacement replaces the attached material too. Internal comments are original source, not generated summaries. Preserve comments in `newString` when they should remain.

In a multi-binding declaration such as `const left = () => 1, right = () => 2`, selecting `left` returns only `left = () => 1`. Replace it with a compatible fragment such as `left = () => 3`; including a new `const` would invalidate the surrounding declaration. The tool preserves the unselected binding. This is another reason to read the selected span before replacing it.

## Insert before or after

`placement` defaults to `"replace"`. `"before"` and `"after"` insert literal text at the selected declaration's boundaries without resending its body:

```json
{"path":"src/pricing.ts","select":{"symbol":"Pricing"},"placement":"before","newString":"const DEFAULT_DISCOUNT = 0.1\n\n"}
```

Include the indentation, newlines and separators you intend. Unlike Serena's line-oriented insertion helpers, these operations do not guess blank lines, move to column zero, or reindent replacement text. Existing line endings and a UTF-8 byte-order mark are preserved; the ordinary configured formatter still runs through the existing mutation service.

## Revision and authorization rules

The current Session must have a verified observation of the file revision, obtained through `read` (including an outline) or a successful tracked write. A file digest proves which bytes were observed; it does not prove that the complete symbol body was delivered to the model. Reading the selected declaration first remains the recommended workflow.

The operation checks the prior observation, resolves the symbol from the same captured source, and conditionally writes through `FileMutation`. It refuses a changed file rather than using old source positions. Another Session's observation does not authorize this one. Existing process-local mutation locks coordinate native writes; this does not promise filesystem transactions against every external process.

Both native read and edit permissions and the existing ToolSafety read/write policies apply. A symbol edit internally captures source, so a profile allowing only corpus slices refuses it. External paths retain the existing external-directory authorization. The tool never silently widens write scope.

## Supported boundaries and recovery

- A unique qualified name selects one declaration. Duplicate short names and overloaded declarations require a more specific selector or an ordinary exact-text edit.
- Symbol mutation requires a complete Tree-sitter parse. An LSP location alone cannot prove the full declaration and attached documentation and is insufficient for mutation.
- The current grammars are the existing JavaScript, TypeScript, TSX, Python, Go and Rust grammars. Coverage and grammar support remain explicit; large or malformed sources can require an ordinary edit.
- Documentation attachment is conservative: contiguous comments at the declaration's indentation are included; unrelated banners, file licenses and separated comments are not attached indiscriminately.
- The bounded UTF-8 acquisition is at most 4 MiB, and the existing source-parser limit is 2 MiB. These are acquisition limits, distinct from the smaller model-output budget.
- Do not mix `oldString`/`replaceAll` with `select`/`placement`. Unknown fields fail validation so an ignored guard cannot silently turn into a different edit.

An empty replacement removes the selected text. This is a literal edit, not a semantic safe-delete operation: it does not establish that references or dynamic callers are absent. Likewise, replacing an identifier's declaration does not rename references throughout a project. Use live navigation and inspect affected code before making those changes.

See [live code navigation](code-navigation.md), [structural read design](../specs/read/design.md), and the [upstream capability inventory](../specs/code-intelligence/upstream-inventory.md).
