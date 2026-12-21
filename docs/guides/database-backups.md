# Database backups and restore

Orchestra keeps sessions, projects and settings in one SQLite file. Print its location with:

```bash
orchestra db path
```

`ORCHESTRA_DB` overrides it. An absolute path or `:memory:` is used as is; a relative name is placed in Orchestra's data directory.

## Automatic backup before every migration

When a new version opens a database that still has pending migrations, it first writes a consistent copy next to the database with SQLite `VACUUM INTO`:

```
<database>.backup-<attempt-uuid>
```

The entire migration batch and journal conversion run in one transaction. A failed batch rolls back, and each retry captures the latest live data again.

- Backups already present when this safety protocol first runs are retained. The protocol also keeps three recent attempts and the current recovery point; references to the same file count once. Failed attempts cannot prune the original backups.
- A sidecar `<database>.migration-backups.json` and private `<database>.migration-work` directory track publication and cleanup across process crashes. Keep them with the database; do not edit them or place files in the private directory.
- On ordinary opens, Orchestra checks backup filenames, file types and sizes. It verifies their contents before a migration or interrupted backup recovery.
- Publication refuses to overwrite an existing file. A damaged sidecar, unexpected private file or failed cleanup stops migration so existing data and recovery points remain available.
- If the backup cannot be written (full disk, read-only folder), the migration does not run and nothing is changed. Free space and start the app again.
- An in-memory database is never backed up.

## A database from a newer version

If the database has migrations this build does not know, Orchestra refuses to open it with "This database was created by a newer Orchestra version… Update the app before opening it." Both the current and older Drizzle journals are checked completely before any migration or backup starts. This protects data written by a newer release from being read with the wrong schema. Update the app; do not downgrade over a newer database.

## Check the recovery point first

Restoring returns the database to the moment the copy was taken. Later messages may be absent. Files written to your project and actions taken by external services are independent of the database. An older backup may predate an action that already took effect.

Record the expected project, session, last message and any pending work before switching copies. Preserve the project files separately. For a rehearsal, use a disposable environment without access to the original project, credentials or external services. Give it a copy of the verified backup as a fresh database. Changing `ORCHESTRA_DB` alone does not isolate the project paths saved in sessions. Opening a database in Orchestra can wake previously admitted work.

## Restore a backup

1. Quit Orchestra (desktop app and any `orchestra` CLI or server).
2. Run `orchestra db verify-backup "orchestra.db.backup-<attempt-uuid>"` with the chosen backup's filename. If verification fails, leave the database in place and choose a verified copy.
3. Move the current database and any `-wal`, `-shm` and `-journal` files together to a separate recovery folder. Keep their original names. Do not mix these files with the restored copy.
4. Copy the verified backup file to the database path.
5. Keep the backup itself and its safety sidecar/private directory intact.
6. Start the version of Orchestra that matches the backup, or a newer one. A newer one migrates it again and takes a fresh backup first.

## Check the restored session

Compare the project and transcript with the expected recovery point. Check the actual files and external records before repeating any instruction, even if its message is missing.

If **Execution paused for review** appears, compare each unresolved tool call with its observed result. Record the evidence and choose **Unknown** when the outcome cannot be verified. Choose **Stop here** to end the interrupted attempt without another provider call. **Summarize reviewed evidence** requests a single summary with tools disabled. Both choices keep your review in the conversation and leave queued prompts pending.

Inspect pending instructions before resuming. A new prompt can cause pending work to run. If the project or transcript differs from what you expected, keep both copies and investigate before continuing.
