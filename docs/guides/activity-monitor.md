# Activity monitor

In the Orchestra window, open **Extensions → Monitor**. The page belongs to the selected server and opens in **Trees**, even when no project is selected. Each other tab loads when you select it. The tabs and filter stay visible as you scroll. Every tab keeps its own filter while the page is open. The arrow keys, Home, and End move between tabs.

**Worktrees** reads that server’s registered Git project directories. Only entries
recorded with the `git_worktree` strategy appear. It lists registered checkouts with an on-demand disk reading beside each row. Expand **Registration and use check** for the full path, project ID, and use proof;
the count is the number of registrations, not a scan of the machine. Worktrees
created outside this registry are not included. A registration can outlive its
directory.

Use **Filter** to search a full path or project ID. Opening the tab, **Refresh**
and the ten-second visible-tab refresh read registry metadata and cached readings
only. Select a row's **Read disk usage** button to start its bounded metadata walk.
Each row can be read independently; occupied server capacity produces an explicit
error beside that row and can be retried. A partial read shows the observed bytes and entry count immediately.

**Logical** shows only the last complete logical-path byte reading, with source
`node.fs.lstat`. **Age** compares server timestamps and then advances with the
client's monotonic clock. A first partial read shows **No complete reading** beside its observed bytes and entry count.
A successfully measured empty directory can show zero. Expand the attempt details
for observed bytes, entry count, separate attempt age and unread scopes. A partial
retry retains the earlier complete value and its original timestamp. The limits
and gap semantics are the same as Cache, Temporary and Logs below.

Failed inventory or manual reads show errors while retaining prior readings and
timestamps. Server or category changes retire pending requests; older/equal
snapshots cannot erase newer readings. A removed/replaced registration starts a
new unread row. This registry has no recorded session owner: Owner stays empty
even when a session is selected. Unique is **not collapsed** and Use check is
**unproved**. These rows offer no cleanup actions.

### Attest landed commits

In the owned Linux Desktop with a configured custody service, **Attest landed commits** lists administrator-registered checkout pairs. Select **Read checkout pairs**, choose a pair, and enter one to eight full commit IDs separated by spaces or commas. **Check claim** reads the current pair and commit objects without recording an attestation. Review the exact statement and select **Open native confirmation**. The native dialog defaults to Cancel and shows the refreshed binding; only an affirmative confirmation can record a receipt. If the pair or its evidence changes, repeat the check. The attestation records your claim that those commits landed; finding commit objects alone does not prove that claim.

To register a pair, the custody administrator sets the same `copyPairID` on exactly two distinct project, repository and worktree registrations in `registrations.json`. Both checkouts must satisfy the custody service's independent checkout and use checks.

## Worktree API

Authenticated API clients can request `GET /api/activity/worktrees` to reconcile
registered Git worktrees and retrieve cached readings. This does not walk their
directories. Each row contains a project ID, registered directory, persisted
registration ID and an opaque observation `recordID`. Owner is empty. A new row
has no attempt or logical reading.

Use `POST /api/activity/worktrees/:recordID/read` to request one row's bounded
metadata walk. It uses the same limits and logical-path byte semantics described
below for Cache, Temporary and Logs. A partial attempt retains the last complete
logical value and its timestamp. The server rechecks the registration before
walking and before publishing; a replaced registration cannot inherit the old
reading. Concurrent requests for one row share a walk; at most four rows can
have reads pending at once.

Unknown or retired IDs return 400; occupied read capacity returns 409; registry
or collection failures return 503 without a successful empty inventory. A client
cannot supply another path. Responses contain full snapshots with `instanceID`
and an exact decimal-string `snapshotRevision`; retain only newer revisions
within an instance. A server-observer restart changes its instance and observation
IDs and starts readings unread. On an instance change, retire outstanding requests
and establish the replacement through a fresh inventory request. Compare revisions
exactly without converting them to JavaScript Number. These IDs grant no cleanup
or process action.

### Worktree use evidence

Select **Read use proof** on a registered worktree to run the available check for that row. On Linux the server can detect a current working directory whose filesystem identity matches the registered directory. The report shows **Held** and lists each method. An unavailable or incomplete check stays unproved. The report carries no process ID or path from the check and offers no cleanup action.

## Trees

**Trees** reads the ledger of pipe processes observed through this server process’s Fabric spawner since startup. It refreshes the ledger and host CPU reading every two seconds while visible, without querying OS process membership. The initial inventory does not include processes already running before this server started, native collection calls, terminals or desktop processes.

If the first snapshot has no CPU percentage, Trees requests one more snapshot after a short sampling interval. This can display host CPU while the process ledger is still empty.

When the ledger is empty, **Read cache usage** opens Cache and measures the selected server’s declared Orchestra cache directory. Opening Cache through its tab still shows the last reading until you explicitly request a new one.

On Linux Desktop, an owned sidecar with the protected custody service and an isolated executable profile can offer **Stop matching isolated trees…** for a nonempty name filter. The action covers the current sidecar's isolated cohort. A native confirmation shows which members will stop and which will keep running. Cancel leaves both groups running. The action requires a current sidecar and a live custody service. If Fabric cannot confirm an exit, Trees reports an uncertain outcome.

The table opens with live observations and shows the root PID beside each process name. Select **Include recent history** to see finished or unconfirmed observations. Select **Technical columns** for the native tree ID, memory-ceiling evidence, source and sample age. **What Trees covers** explains the data sources and their limits. Select **Read members** to open the row and request PIDs and names from the supervisor. The manual read takes priority over a pending refresh. The row reports when a read returns an empty membership or fails to return a new sample. Automatic refresh keeps the last sample and its age. Membership comes from the supervisor. The monitor uses the binding's observation request, whose timeout leaves the supervisor running. An empty sample can be refreshed while its observation handle is available. Root exit alone does not mean the tree is gone. After root exit, a reading with live members reports **alive**. An empty sample leaves the state **unknown** because the observation does not confirm that the supervisor retired the tree.

Expanding a row shows **Hypothesis: insufficient** and **Reachability: unread** while these measurements are unavailable. Expanding alone does not read members; use **Read members** for that explicit request.

The spawner reads the stored session title at process creation through the tool registry’s captured session store and records that name with the process. Later selection or renaming does not rewrite the recorded owner. Without recorded provenance, Owner stays empty.

On macOS, **Read members** can also measure the sum of the live tree members' physical footprints through Fabric. The **Footprint** column shows the value, source `omni.darwin.phys-footprint`, and its own reading age. The sum is not a deduplicated total. Linux, Windows, and older bindings leave footprint **unread**. A failed or incomplete repeat preserves the last complete value and its timestamp.

When Fabric confirms a tree stopped after exceeding its memory ceiling, Trees shows the sampled resident bytes, the configured ceiling, and the sample time. The resident sum counts shared pages per process. The ceiling applies to process trees, and its reading stays separate from physical footprint and leak hypotheses.

The hypothesis is **insufficient** until there is a baseline for the same set of processes, a rise after the associated tool's recorded completion, and two further readings without a decrease. A complete series can show **compatible with a logical leak**. Missing evidence or a changed set of processes makes the hypothesis insufficient. Per-process CPU and machine memory pressure remain unread.

The **Tree id** column shows the native identity when the installed binding exposes it. A missing identity stays **unread**. Root PID, native tree ID and observation UUID remain separate. The API identifies the server observation lifetime with `instanceID`, so a host restart cannot reuse an old address unnoticed. An older binding without the observation request leaves membership unavailable. Inspection failure preserves previous members and labels them as the last recorded members. Failed HTTP refreshes preserve the previous snapshot. The observer keeps the last 32 finished or unavailable observations and reports how many older records it retired.

### Linux member suspension

On a Linux installation with a provisioned Fabric isolation supervisor, **Read members** can offer **Suspend member…** for an eligible process. The Desktop confirmation shows the tree, member identity, owner and generation. After confirmation, Fabric freezes the selected member and the server records the suspension. **Resume member…** requires a new confirmation for the same member and matching suspension record. Other reasons a process is paused can still apply. An unresolved control attempt is blocked for inspection.

The Linux Desktop keeps its regular supervisor. An administrator can provision a separate systemd socket and a Fabric supervisor for single-task commands. The desktop account keeps its normal permissions. The isolated commands run as a dedicated non-root identity and need access to their working directories under that identity. Existing processes, terminals, shell commands and commands that need threads or subprocesses use the regular profile or are outside the isolated profile.

### Enable Linux member suspension on a provisioned host

Use Linux with a unified cgroup v2 mount that has the `pids` controller and supports `SO_PEERPIDFD` (Linux 6.5 or later, or a distribution backport). The supervisor and addon must both support isolated socket activation. Choose a workload UID and GID dedicated to one desktop account. Keep the workload group out of the desktop account’s primary and supplementary groups. The workload identity must have no privileged group or other sensitive files.

Install the matching `hugr-fabric-supervisor` in a root-owned directory where desktop users cannot replace it. Provision an empty root-owned cgroup below `/sys/fs/cgroup` with `pids` enabled for its children. Keep all cgroup ancestors protected from non-root writes. Arrange for the host's service setup to recreate the empty cgroup at boot before any isolated processes are started.

For example, for desktop UID `1000` and dedicated workload UID `62000` and GID `62001`, use an administrator-managed socket unit named `orchestra-omni-1000.socket` and its matching service template. Substitute the accounts, binary path and cgroup for your host.

```ini
[Socket]
ListenStream=/run/orchestra/omni/1000.sock
SocketUser=1000
SocketMode=0600
DirectoryMode=0755
Accept=yes
MaxConnections=4
RemoveOnStop=yes

[Install]
WantedBy=sockets.target
```

```ini
# orchestra-omni-1000@.service
[Service]
Type=exec
User=root
ExecStart=/usr/local/libexec/hugr-fabric-supervisor --isolated-peer-uid 1000
StandardInput=socket
StandardOutput=journal
StandardError=journal
NoNewPrivileges=yes
Environment=HUGR_FABRIC_ISOLATION_ROOT=/sys/fs/cgroup/orchestra-omni-1000
Environment=HUGR_FABRIC_ISOLATION_UID=62000
Environment=HUGR_FABRIC_ISOLATION_GID=62001
Environment=HUGR_FABRIC_ISOLATION_EXECUTABLES=/usr/bin/cat
```

The supervisor accepts requests only from the configured desktop UID. Processes under that account can request these approved executables with arguments and a working directory. Authorize only commands safe to expose under the dedicated workload identity. The supervisor's list is colon-separated and accepts root-owned executable paths with protected directories and no symlinks. The supervisor starts commands with a fixed `PATH` and `LANG`.

Use a root-owned `/run/orchestra/omni` directory with mode `0755`, then start the socket unit. Launch the packaged Desktop with `ORCHESTRA_ACTIVITY_ISOLATED_EXECUTABLES` set to a JSON array of exact absolute executable paths, such as `["/usr/bin/cat"]`. The setting applies to direct standard commands admitted by the owned sidecar's Fabric spawner. The selected commands require the authenticated supervisor and fail if it is unavailable. An empty array leaves the profile unused. To enable Stop by query, use the trusted Desktop launcher and custody service described below. The custody service consumes each approval once and ties it to the current sidecar's process identity. When isolated processes start together, the sidecar queues their verification reads and makes a process eligible for Stop after its membership is verified.

The category names stay in English in both supported languages. Tab through the category strip once, then use Left/Right, Home or End to select a category.

## IN/OUT and Quarantine

The web app shows the Desktop requirement in **Quarantine** and leaves its controls unavailable.

**IN/OUT** reads the plan ledger. It displays qualified objects, arm receipts, and any receipts whose recorded evidence has changed. An empty ledger describes what the server has recorded. A partial read leaves the total open.

On a provisioned Linux Desktop, **Move files** lists registered PDF and XLSX files from the custody service. Select **Move** or **Restore** for an eligible file; a native confirmation shows its identity, generation, source and destination. Cancel leaves the file unchanged. The service retries interrupted claimant scans within its verification deadline. It verifies the result, and the list can be refreshed after an uncertain outcome. Moving a file does not reclaim storage, and its receipt reports zero bytes reclaimed. This section is unavailable without the owned sidecar and custody service.

In the owned Linux Desktop, select **Verify objects** to check direct `.turbo` and `node_modules` directories in registered Git worktrees. A candidate needs a complete process reading, a clean tracked worktree, and an ignored copy on a supported local filesystem. Verification requires visibility from the host's initial Linux PID namespace. A standard Desktop account can receive only a partial result when Linux denies access to other processes. Links, active use and incomplete evidence keep the object out of **Ready**. Opening IN/OUT and selecting **Refresh** read the recorded plan.

Select **Arm quarantine…** on a verified **Ready** row. The Desktop opens a native dialog with the exact object and generation. After you confirm, the sidecar checks the object again and records an **Armed** receipt if the evidence still matches. The object stays in its original location. If its evidence changes, verify it again before selecting **Arm quarantine…**.

**Apply quarantine…** appears for an eligible **Armed** object managed by a dedicated Linux custody service. Desktop opens a second native confirmation with the exact object and destination. After approval, the service revalidates the protected source and Fabric moves it into custody. IN/OUT shows **Out** once a second reading confirms the same object at the destination and its absence at the origin. An inconclusive attempt shows **Unknown** and requires inspection. Use a regular Desktop account. The custody service is provisioned separately by an administrator.

### Provision Linux custody

If **Quarantine** reports a ledger read failure, check that the Linux custody service is running, then select **Refresh** in the affected section. In **IN/OUT → Move files**, use **Refresh files**.

Use a trusted Wayland session with Chromium sandboxing enabled and without X11 or input-injection interfaces available to delegated commands. Launch the owned, packaged Desktop with `XDG_SESSION_TYPE=wayland` and `WAYLAND_DISPLAY` set and `DISPLAY` unset. The operating system must prevent other processes from tracing Desktop during its launch.

Install the matching Orchestra CLI and Fabric files in an administrator-owned location. Create a separate root-owned directory with mode `0700` on a supported local disk filesystem. Under that root, create private `repositories`, `worktrees` and `quarantine` directories. Add each managed Git worktree from a primary checkout in `repositories`. Keep the checkout, worktree, Git metadata and eligible cache directories under administrator control. Declare the registrations in `registrations.json` as entries such as `{"projectID":"example","repository":"repo","worktree":"copy"}`. The directory names are single components under their respective directories. Use a separate custody root for a different registration set once this ledger contains evidence.

Run `orchestra-activity-custody --root <root> --socket /run/<service>/custody.sock` as a dedicated root service under the host's initial PID namespace. Put the socket in a protected runtime directory that the service manager cleans on exit. The executable reads one credential frame from standard input. Create a fresh root-owned `0600` credential file for every broker launch. The frame is the ASCII line `ORCHESTRA-ACTIVITY-APPROVAL-V1` including its newline, followed by 32 cryptographically random bytes. The trusted launcher opens that file before dropping privileges to the Desktop account and gives Desktop the open descriptor as `ORCHESTRA_ACTIVITY_CUSTODY_FD`. Set `ORCHESTRA_ACTIVITY_CUSTODY_SOCKET` to the same socket path. Desktop closes the descriptor after reading and keeps the credential outside its renderer and ordinary sidecar. Launch a new Desktop session with the new credential after restarting the broker.

Provision one broker per custody root. It acquires an exclusive lease before opening its socket. Give that broker exclusive control of the protected quarantine directory throughout its lifetime.

**Quarantine** in the owned Linux Desktop shows objects the custody service recorded as **Out**. It reads the ledger on entry and on refresh. Select **Restore…** to open a new native confirmation showing the custody and original paths. Fabric checks the current identity and requires the original path to be free. The row shows **Restored** after a second reading finds the same object at the original path and confirms that the custody path is absent. An occupied original path shows **Occupied** and keeps the object in custody. Refresh after the path is free to make Restore available. **Unknown** means the service could not verify the outcome and blocks a retry. The original **Out** receipt remains in IN/OUT as history.

**Empty quarantine** opens a separate native confirmation for every active Linux custody entry, including entries hidden by the filter. The broker accepts a complete batch of up to 16 objects and checks the live identities and claims again. It records completion after Fabric rereads every custody path and finds it absent. A refused or unresolved entry prevents emptying the batch.

**Quarantine** in the owned Windows Desktop shows archives the server kept after installing pinned tools. A verified archive enters custody after the installation publishes the completed tool directory. The list shows its owner, original path, and status. Refresh and filtering read the custody ledger. **Empty quarantine** opens a native confirmation for the entire batch, including entries hidden by the filter, once the running sidecar has verified custody of every archive. Entries retained from another sidecar instance remain visible for inspection.

The installer keeps eligible compressed archives up to 16 MiB each while the ledger has capacity for up to 16 objects. It leaves other tool installation cleanup unchanged. If any object cannot be reserved, the batch is refused before removal. Exit or loss of a receipt after a possible effect leaves an unresolved record for inspection.

In Trees on Windows, **Stop members…** on a row with a live member reading shows a native confirmation in the Desktop app. The owned sidecar rereads the supervisor's list and presents the exact member identities and generation. A changed list requires a fresh confirmation. After approval, the supervisor stops only those members. If the supervisor cannot confirm an exit, the outcome stays unconfirmed and you can read the members again.

## Docker

Open **Docker** in the Monitor to view the selected server's container inventory.
The tab loads the cached inventory when it opens. Use **Refresh cache** to
reload it or **Read containers** to ask Docker for a fresh inventory. The tab
shows the state of that request, including when the inventory is ready and
sizes are still being read. Filtering searches container names and full IDs.
Ages advance locally while the tab is open.

The table shows the size reported by Docker. Expand **Details** for the command,
coverage, and technical fields. Logical bytes and owner stay unread, Unique
shows **não colapsei**, and the use check stays unproved. The latest attempt has
its own status, age and gaps. A partial, failed or unavailable attempt preserves
the last complete container list and its age. A complete reading with zero
containers shows an explicit empty state.

## Docker API

Use authenticated `GET /api/activity/docker` to read the server's cache. Before
the first attempt, revision `"0"` has no inventory or attempt. GET reads the
latest published revision.

Send an authenticated `POST /api/activity/docker/read` with an empty body to
request a bounded inventory of containers. The server uses Fabric to run
`docker container ls --all --no-trunc --format json` and returns the full IDs
and names when that command completes. A complete empty response includes
`inventory.containers: []`. For a nonempty inventory, the same manual request
starts a second Fabric command with `--size` in the background. The inventory
command has a 12-second deadline. The background size calculation allows up
to 150 seconds, including time for Docker Desktop to wake its virtual machine.
Both commands limit stdout to 256 KiB and stderr to
16 KiB. Concurrent POSTs share the same reading through both commands.

While the size command runs, `inventory.sizeState` is `pending`. When it
settles, the server publishes a new cache revision with `complete` or
`unavailable`. Sizes attach by full container ID and preserve the original
inventory sample time. The Docker tab polls the cache while sizes are pending
and keeps the inventory visible if sizes are unavailable.

Partial, failed and unavailable attempts return their status and gaps in the
snapshot and retain the last complete inventory and its original sample time.
The server returns a typed HTTP 503 when the collector service itself is
unavailable. Responses carry the server's `instanceID` and exact decimal-string
`snapshotRevision`. Docker's formatted size is optional source text, and
logical bytes stay unread.

## Host CPU

The reading above Trees shows the fraction of reported logical-CPU time spent outside idle between two samples, with source `node.os.cpus`, the actual sample window and reading age. It normalizes the summed time counters, not per-core percentages. The first sample, an empty CPU list, zero counter progress, topology changes and counter resets do not produce a new numeric reading. The server retains the last valid reading with its timestamp and enforces a minimum 250 ms sample window across concurrent readers.

On macOS the bundled server takes an initial counter sample when it starts listening. If you open Monitor within five seconds, the first reading can use that sample once at least 250 ms have elapsed. If the sample is older, Monitor starts a fresh measurement and shows the number when it has enough data.

These counters are the operating system values returned by [Node’s `os.cpus()` API](https://nodejs.org/api/os.html#oscpus). This is host activity, not per-process or per-session attribution, CPU pressure, a cgroup capacity estimate, or memory pressure. A stale reading remains visible with increasing age. Process reading ages compare server timestamps to each other and then advance using the client’s monotonic clock, avoiding clock offsets between remote servers and the app.

## Cache, Temporary and Logs

These tabs list the server's declared Orchestra cache directory, temporary directory (`os.tmpdir()/orchestra`, never the whole system temporary directory) and log directory. Opening a tab reads cached metadata only. Switching servers retires the previous reading and opens the new server’s cached directory information. Select **Read disk usage** to start a bounded metadata walk of that named root. The API accepts the three root identifiers, not an arbitrary path. Both cached reads and explicit measurements require server authentication.

Each walk admits up to 10,000 entries, depth 64 and a cooperative two-second budget. Filesystem calls can take longer; the walk checks elapsed time between operations and marks an exceeded budget as partial. Symbolic links, unsupported entries, failures, detected path changes and numeric overflow leave explicit unread scopes. The details list the first 32 scopes and the full issue count. A limit recorded at the root covers all descendants the walk could not finish.

**Logical** holds only the last complete sum of regular-file lengths per path; hardlink paths each contribute their length. Empty, successfully read directories can produce zero. A partial read shows its observed bytes and entry count in the **State** column and preserves the prior complete value with its original age. Before any complete reading, Logical and Age remain **unread**. These are metadata reading windows, not atomic filesystem snapshots or cleanup proofs. Changes racing metadata calls cannot be treated as a stable file identity for an action.

Owner stays empty, Unique stays **not collapsed** and Use check stays **unproved**. These measurements do not establish allocated, unique or reclaimable space. They do not cover external caches, unregistered roots or other temporary files, and do not offer cleanup. The memory ceiling does not see these paths.

### External caches

Set `ORCHESTRA_ACTIVITY_EXTERNAL_CACHES` on the server host before launching Orchestra to declare up to 16 local cache directories. Use a JSON array with a `name` and an absolute `directory` per entry. For example, `[{"name":"Build cache","directory":"/srv/tooling/build-cache"}]` declares one dedicated cache directory. An unset or invalid declaration shows that the server needs a valid external cache configuration. Use `[]` to declare an empty inventory.

The Cache tab shows each declared name with an unread size until you select **Read disk usage** for that cache. Each reading measures only the selected directory. A partial attempt preserves the last complete logical size and its original age. Unique space is uncollapsed, and use remains unproved.
