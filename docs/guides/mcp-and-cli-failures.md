# MCP and CLI: what failures look like

## MCP server status

- **A server that connects but cannot list its tools** is `failed`, with the reason (`Listing tools failed: ...`). It is no longer shown as `connected` with no tools.
- **A local server that exits or crashes** is `failed` with `Connection closed` (or the connect error), followed by `Last stderr lines:` and the last 20 lines it wrote. Use them to find why it stopped.
- **`orchestra mcp logout <server>`** removes the stored OAuth credentials, disconnects the server and sets its status to `needs_auth`. Run `orchestra mcp auth <server>` to sign in again. Servers without OAuth are not changed.

A fatal stdio output error, including exceeding the SDK's 10 MiB read-buffer limit, closes the local connection and stops its owned process tree rather than waiting for the server to exit on its own.

## MCP tool deadline

The configured request timeout is a maximum for the client wait. Progress notifications cannot extend it. A timeout does not prove that a remote tool stopped or that a mutation did not occur; verify its outcome before retrying.

## MCP slash-command preflight

Model execution preflight can inspect slash-command metadata once its MCP server is connected. Before the server connects, `/api/model/execution` returns HTTP 400 for its commands. If a listing fails and preflight cannot confirm the command, the endpoint returns HTTP 503. Cancelling the check cancels the pending MCP prompt-list request.

## OAuth authority changes

Each remote server's stored login is bound to its resource URL and the authorization server discovered during sign-in. Older logins without that binding, or a changed authorization server, show `needs_auth`. Authenticate that server again; other servers keep their logins.

Starting a new sign-in disconnects the server and clears its previous credentials. Cancelling or failing that attempt leaves it needing authentication. An earlier browser callback cannot overwrite a newer sign-in.

A configured `oauth.client_id` is also bound to its authorization server. To change that ID or server, run `orchestra mcp logout <server>` and then authenticate again. Editing project config or merely starting another sign-in does not approve the change. The configured client secret stays in config and is not copied into the stored login file.

## MCP tool identity failures

A server can stay connected while some tools cannot be registered. Its accepted tools and resources remain available; refused tools are omitted from the catalog. Orchestra reports a bounded `MCP tool registration refused` warning with the server and refused count.

MCP identities use a private random key stored as a sealed `mcp-tool-identity.key` in Orchestra's data directory. This key is independent of OAuth tokens and is encrypted using the existing credential key. An empty, corrupt, linked or unreadable identity file is refused and left untouched. Restore the matching identity file and credential key rather than replacing a damaged record with guessed contents.

If the identity file is lost, a fresh key produces new tool identifiers and existing exact approvals no longer match. Back up and restore it with the matching credential keychain entry or credential key file. On systems using the credential-file fallback, that existing fallback remains the protection boundary. Windows inherits the data directory's existing ACL; POSIX mode bits are not a new Windows ACL guarantee.

## Overlapping MCP tool names

Different MCP server/tool pairs use separate opaque identifiers even when their display labels or sanitized names coincide. Execution and approvals use the captured authority and effective identifier; a legacy alias cannot choose another server's tool. Configuration changes that change authority require a newly authorized identity rather than transferring an old approval.

## OAuth callback port

The browser sign-in for a remote server returns to `http://127.0.0.1:19876/mcp/oauth/callback`. If another program holds the port, starting the sign-in fails at once with `OAuth callback port <port> is already in use`. Close the program, or set `oauth.callback_port` (or `oauth.redirect_uri`) in the server's MCP config.

The ChatGPT browser sign-in uses port 1455 and fails with a clear message when it is taken. An unrelated or malformed callback does not consume the pending login. Listener cleanup remains bounded even if another local request is incomplete. Closing the connect dialog, or going back from it, cancels the sign-in and releases the port.

## CLI

- `orchestra serve` without `--port` tries 4096 and up, moving on only when a port is taken. Any other bind error (for example a permission error) is reported.
- `orchestra run "message"` does not read stdin when a message argument is given, so it no longer waits on an open pipe. Pipe the text with no message argument to use it as the message.
- `orchestra api` prints the response body, then exits non-zero when the status is not 2xx.
- `orchestra run --continue` with no earlier session in the directory prints `No earlier session to continue in <dir>; started a new session.` to stderr, then runs the prompt in a new session. Pass `--session <id>` to require an existing one.
- A headless `orchestra run` that needs a permission cannot ask anyone. It prints `auto-rejecting. Pass --auto to allow it.` to stderr, rejects the request, and exits non-zero even when the agent finishes. Pass `--auto` to allow it. With `--format json` the warning is not printed; only the exit code reports it.
- If the CLI temporarily cannot read a subagent's Session ancestry, it retries that read while the turn remains active. A failed read does not permanently hide the subagent's permission requests or classify them as belonging to another Session.
- `orchestra mcp add`, `mcp auth`, `mcp logout` and `agent create` print a one-line error and exit non-zero instead of a stack dump.

## Removing an archive installation

`orchestra uninstall` recognizes the versioned prefix created by the archive installer and removes only its owned launcher, current link and selected payload. Other installed versions remain. Dry-run and data/config retention flags still apply. A standalone executable or an unproven npm layout is refused with instructions rather than targeting another installation.
