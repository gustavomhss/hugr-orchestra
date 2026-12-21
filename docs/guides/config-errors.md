# Config errors

If an Orchestra config file is invalid, Orchestra now stops with an error instead of skipping the file. Before, a broken file was ignored and you ran on defaults without knowing.

This covers `orchestra.json` and `orchestra.jsonc` in your global config folder, in the project, and under `.orchestra/`.

## What the error shows

The error names the file and what is wrong:

- A syntax error gives the file path, the kind of problem (for example a missing comma) and where in the file it is.
- A value that does not match the schema gives the file path and the key that is wrong, for example that `model` must be a string.

## How to fix it

1. Open the file named in the error.
2. Fix the syntax or the value it points to. Comments and trailing commas are allowed in `.jsonc` and in `.json`.
3. Start again. If you want to run without the file for now, rename or move it.

Duplicate properties in any object are errors, including nested objects. Orchestra reports their offsets rather than silently using the last value. Current-format configuration rejects unknown properties; named provider options and other explicitly extensible records remain supported. The retired `share` and `enterprise` keys are accepted only for compatibility and generate a warning. They have no effect in the current config runtime; do not rely on them as access controls. Legacy configuration is migrated only after it passes strict legacy-schema validation. Unknown top-level or nested legacy properties are rejected without echoing their values; known-field type errors retain their diagnostics. The retired `autoshare` key is accepted for migration and dropped, not used to grant access. Valid current `permissions` and `trusted_projects` fields are preserved during migration where supported. A project's own `trusted_projects` cannot approve that project.

When Orchestra next reads global settings, it detects external edits even if your editor preserves the file size and modification time. If both global files exist, `orchestra.jsonc` takes precedence over `orchestra.json`.
