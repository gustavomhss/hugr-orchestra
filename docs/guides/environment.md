# Environment variables

Switches that change what Orchestra does on the network or what it writes to disk. A value of `1` or `true` turns a switch on.

| Variable | Effect |
| --- | --- |
| `ORCHESTRA_DISABLE_AUTOUPDATE` | The desktop app never checks for updates: no polling, no update menu entry. |
| `ORCHESTRA_DISABLE_AUTOCOMPACT` | Orchestra never compacts a session on its own before a turn, whatever `compaction.auto` says. Compacting on request and recovering from a context overflow still work. |
| `ORCHESTRA_DISABLE_MODELS_FETCH` | The model catalog is not fetched from the network; the bundled snapshot or `ORCHESTRA_MODELS_PATH` is used. |
| `ORCHESTRA_SERVER_PASSWORD` | Basic-auth password for `serve` and `web`. Read once at startup and then removed from the process environment, so MCP servers, language servers and terminals the server starts never see it. |
| `ORCHESTRA_LOG_LEVEL` | `DEBUG`, `INFO` (default), `WARN` or `ERROR`. |

## Environment inherited by tool commands

Shell tools, tool prehooks, language servers and formatters receive a minimum environment: executable paths,
home and temporary directories, locale, terminal settings, toolchain paths and certificate settings. Generic
variables such as `DATABASE_URL`, `CONNSTR` and custom credentials are omitted unless the native host grants
their exact names. Provider adapters and the Orchestra server keep their own environment.

An embedding host can pass `ToolSafety.RuntimeProfile` with `environment: { inherit: ["DATABASE_URL"] }`
to authorize that variable for a tool execution. Grants contain at most 64 exact variable names. Wildcards and
runtime preload hooks such as `NODE_OPTIONS` or `LD_PRELOAD` are rejected. Project preferences and model tool
arguments cannot grant this capability. A project `.env` file remains a separate source that the project's own
application may read under its filesystem permissions.

Explicit values passed to `process_control` or a Relay check are scoped to that command. They do not grant access
to values in the parent environment. Runtime preload hooks are refused before any host launcher or Git preflight
runs. Grants match names exactly on Linux and macOS, and case-insensitively on Windows.

When migrating an integration, grant only the names required by the command. Debug logs list inherited grant
names and omitted names; they never print the values. Credential-bearing proxy URLs are omitted by default
and require the same explicit host grant if the command needs them.

## The .env editor

The **.env** page in the sidebar's Advanced group edits a project's `.env` file. Its description reads **Your project's environment keys. Open, edit, and download a .env file.** It is separate from the switches above: those configure Orchestra, and this page edits the file your own project reads.

Nothing is read until you open a file. Values stay in this page until you leave or reload; **Download .env** saves the edited file.

After an edit, a notice says the changes have not been downloaded. Leaving the page, using Back, changing profile,
or opening a replacement file asks whether to **Download and continue**, **Discard changes**, or **Keep editing**.
Choosing **Keep editing** preserves the current profile and cancels the requested switch.
Downloading starts the browser's save operation; Orchestra cannot verify where the browser saved the file.
A failed download keeps the document and the choice open. Reloading or closing the browser with changed values
uses its native warning. Values and their comparison baseline remain only in page memory; no draft is stored in
browser storage or sent to a server.

1. Choose **Open .env** and pick the file.
2. Read the keys. Values are masked with dots. **Show** and **Hide** reveal a value, and **Search .env** filters the list. With no keys the page says **No environment keys yet.**, and with no match **No keys match your search.**
3. Choose **Add key** to add one. The dialog **Add environment key** takes a **Key** and a **Value**. **Edit** on a row opens **Edit {key}**, and **Remove** asks **Remove {key}?** before it removes anything.
4. Choose **Download .env** to save the result. **View file** shows the file as it will be saved.

Lines the page does not understand, such as comments or unusual syntax, are kept as they are and shown read-only (**This line is preserved as read-only.**), so they survive your edits.

| Message | What to do |
| --- | --- |
| Use a valid environment key name. | Use letters, digits and underscores, and do not start with a digit. |
| This key already exists. | Edit the existing key, or choose another name. |
| Could not read this file as text. Your previous draft is still available. | Pick a text file. Your earlier draft stays on the page. |
| Could not download this file. | Try again. |
| This browser does not support local file import and download. | Open the page in a browser that does. |

Keys and values can be secrets. Keep the downloaded file out of version control unless the project already ignores it.

See [Actions](actions.md) for the secrets and variables of a repository host, which are separate from this file.

## Logs

The server writes `orchestra.log` in its log folder with owner-only permissions (0600). When the file passes 10 MB at startup the previous one is kept as `orchestra.log.1`, replacing any older copy. Logs name the executable and argument count of a command, not its arguments or working directory.

Help > Export debug logs replaces `auth_token=` values and `Authorization` header values with `[redacted]` in the log files it zips. Review the zip before you share it: prompts and file paths can still appear in logs.
