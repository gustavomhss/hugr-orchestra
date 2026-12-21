# Git reference recovery

Orchestra keeps a tracking checkout for each Git reference and branch under `repos` in its data directory. Use a separate working copy for edits. A first-time reference can show its configured path while the initial clone is pending. If a checkout already exists, the reference stays hidden during the background refresh. It appears once Orchestra verifies the checkout or its replacement. When the network is unavailable, a verified offline copy can appear even though its content may be out of date.

On refresh, Orchestra fetches the tracked branch. A clean checkout can advance in place. If the index is incomplete, local edits are present, the checkout has unpublished commits, or the remote differs, Orchestra stages a fresh checkout separately. It verifies the replacement before moving the previous directory aside. Concurrent refreshes for the same path use a shared lock.

## Find your previous files

Look for **Replaced reference cache and preserved the previous checkout** in the server log. The `preservedPath` field identifies a hidden sibling directory named `.orchestra-preserved-…`. Review that directory, including untracked files, before reclaiming any space. Copy work you want to keep to your own repository. Orchestra does not automatically delete preserved directories.

## If recovery stops

- A failed replacement clone leaves the previous directory in place. Check the remote, branch, network access and available storage.
- If publication fails after moving the previous directory, Orchestra tries to put it back. If the app or computer stops between the two moves, check for the preserved sibling before making changes.
- A linked cache path, junction or linked Git metadata directory is refused. Use an ordinary cache directory. To work against a directory you manage yourself, configure a local reference.
- When a local cache operation fails, Orchestra removes the affected entry from the current reference listing. Reload project configuration after correcting the problem.
