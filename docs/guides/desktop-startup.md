# Desktop startup errors

When the desktop app cannot start, it now says why instead of showing an empty window or nothing at all.

## The CLI already has a session server

On macOS, opening the installed app while the CLI is running can produce an `owner-live` message. In the default startup mode, Orchestra checks whether the registered local server is healthy and uses the same version and database. If those checks pass, the app connects to that server. Quitting the app leaves the CLI server running. Features that require a Desktop-owned process, including private activity approvals, remain unavailable in shared mode.

Explicit server choices and launches that require activity custody never switch automatically. If the server belongs to another version or the registration cannot be verified, finish any active CLI work before closing the server and reopening the app. Keep the database and its execution lock in place.

## The local server does not come up

Orchestra starts its own local server when it opens. If that server exits, the start screen shows the reason at once, followed by the last lines the server printed (for example a database or permission error). A server that is still running but has not answered yet gets up to two minutes before the app gives up on it. Before, you only saw that the server could not be reached. A database written by a newer Orchestra is not retried: the message says to update the app, and the server is not started again.

After a server has run for a minute, an unexpected exit starts a fresh restart attempt. Repeated early crashes use increasing delays and eventually stop retrying. Startup checks end when startup finishes or the app stops.

Quitting during startup cancels pending CLI verification and service-discovery commands. The app waits for those commands to stop and releases resources that arrive during shutdown. An existing shared background service keeps running. If a helper's termination cannot be confirmed, the shutdown diagnostics retain that failure.

A server program that cannot start reports its start error immediately. If its process supervisor is lost later, Orchestra closes that connection and reports the failure; it does not treat a lost connection as proof that every child process was reaped.

The first launch after you install or update an unsigned build is slower: macOS scans the new server program before its first run, which can take about half a minute. Later launches skip that scan.

The app limits Chromium's disk cache to 256 MiB. After verifying its current server program, it can remove verified older copies from its cache when the registered services are inactive. A running service, an unreadable registration or a cleanup failure leaves those copies in place. JavaScript and CSS debug maps are omitted from the installer; runtime source files, native resources and language packs are retained. Packaged stack traces may therefore refer to compiled positions.

If you have a healthy remote server configured, the app connects to it instead and keeps the failure in its diagnostics.

If the selected server cannot be reached, the recovery screen keeps retry, server selection, and the add/edit form available. Long server names wrap without pushing the controls off screen.

## The server's own folder

The local server runs in a folder of its own, `global` inside the app's data folder, which stays empty. Requests that name no project, such as the provider and model lists Home shows first, use that folder. The server used to run in your home folder, so every start booted a workspace for your whole home: it watched every file under it and took about three seconds longer. Projects and sessions are unaffected; they always name their own folder.

## What happens first

The window paints before the app looks for updates or tidies its saved window data; both now wait until the first window is shown. While the local server starts, the app already loads the Home and session screens, and it does not ask the server whether it is up a second time once the server has answered the app's own startup check.

On macOS the app checks its bundled components while it loads the shell environment. When the local server starts listening, the app can immediately retry its authenticated health check. It still requires a healthy response with the expected version before proceeding. The offline model catalog loads when first needed.

## The app itself fails before a window opens

If the app fails very early (for example an unreadable settings file), it shows a dialog titled "HuGR Orchestra could not start" with a short message and the log folder, then exits. The log folder is `logs` inside the app's data folder; each run has its own timestamped folder, and `main.log` has the full error.

Send that folder, or use Help > Export debug logs when the app does open, when you report the problem.
