export * as BoardIssueContent from "./issue-content"

import fs from "fs/promises"
import path from "path"
import { and, eq } from "drizzle-orm"
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors"
import { Effect } from "effect"
import type { SqlError } from "effect/unstable/sql/SqlError"
import { Board } from "@orchestra/schema/board"
import { Integration } from "@orchestra/schema/integration"
import type { Credential } from "../credential"
import { CredentialTable } from "../credential/sql"
import type { Global } from "../global"
import { BoardAttachmentTable, BoardNoteTable } from "./sql"
import { NotFoundError, RefusedError, changed, loadIssue, loadProject, log } from "./shared"
import type { Changed, Tx } from "./shared"
import type { Interface } from "./service-contract"

export function make(
  write: <A extends { readonly changed: Changed }, E>(
    work: (tx: Tx) => Effect.Effect<A, E>,
  ) => Effect.Effect<A, Exclude<E | SqlError | EffectDrizzleQueryError, Extract<E | SqlError | EffectDrizzleQueryError, SqlError | EffectDrizzleQueryError>>>,
  credentials: Credential.Interface,
  global: Global.Interface,
): Pick<Interface, "note" | "attach" | "editNote" | "deleteNote" | "removeAttachment"> {
  return {
    note: Effect.fn("Board.note")(function* (key, number, input) {
      const done = yield* write((tx) =>
        Effect.gen(function* () {
          const project = yield* loadProject(tx, key)
          const issue = yield* loadIssue(tx, project, number)
          const id = Board.NoteID.create()
          yield* tx.insert(BoardNoteTable).values({ id, issue_id: issue.id, author: "owner", body: input.body }).run()
          const activity = yield* log(tx, {
            project: project.id,
            issue: issue.id,
            actor: "owner",
            action: "note.add",
            after: { id, author: "owner", body: input.body },
          })
          return { result: { activity }, changed: changed(project.id, activity, issue.id) }
        }),
      )
      return done.result
    }),

    // A secret's value goes only to the credential store, inside the same transaction; the board keeps its label.
    attach: Effect.fn("Board.attach")(function* (key, number, input) {
      const id = Board.AttachmentID.create()
      const content = input.kind === "secret" ? input.value : input.data
      if (!content)
        return yield* new RefusedError({
          message: input.kind === "secret" ? "A secret needs a `value`." : "A file needs base64 `data`.",
        })
      const file =
        input.kind === "secret"
          ? undefined
          : { bytes: Buffer.from(content, "base64"), path: path.join(global.data, "board", id, path.basename(input.name)) }
      const done = yield* write((tx) =>
        Effect.gen(function* () {
          const project = yield* loadProject(tx, key)
          const issue = yield* loadIssue(tx, project, number)
          if (input.kind === "secret") {
            const credential = yield* credentials.create({
              integrationID: Integration.ID.make("board"),
              label: input.name,
              value: { type: "key", key: content },
            })
            yield* tx
              .insert(BoardAttachmentTable)
              .values({ id, issue_id: issue.id, kind: "secret", name: input.name, credential_id: credential.id })
              .run()
          }
          if (input.kind !== "secret" && file) {
            yield* Effect.promise(() => Bun.write(file.path, file.bytes))
            yield* tx
              .insert(BoardAttachmentTable)
              .values({
                id,
                issue_id: issue.id,
                kind: input.kind,
                name: input.name,
                mime: input.mime ?? null,
                size: file.bytes.length,
                path: file.path,
              })
              .run()
          }
          const activity = yield* log(tx, {
            project: project.id,
            issue: issue.id,
            actor: "owner",
            action: "attachment.add",
            after: { id, kind: input.kind, name: input.name },
          })
          return { result: { activity }, changed: changed(project.id, activity, issue.id) }
        }),
      )
      return done.result
    }),

    editNote: Effect.fn("Board.editNote")(function* (key, number, id, input) {
      const done = yield* write((tx) =>
        Effect.gen(function* () {
          const found = yield* ownerNote(tx, key, number, id, "edited")
          if (found.note.body === input.body) return yield* new RefusedError({ message: "That note already says this." })
          yield* tx.update(BoardNoteTable).set({ body: input.body }).where(eq(BoardNoteTable.id, found.note.id)).run()
          const activity = yield* log(tx, {
            project: found.project.id,
            issue: found.issue.id,
            actor: "owner",
            action: "note.edit",
            before: { id: found.note.id, body: found.note.body },
            after: { id: found.note.id, body: input.body },
          })
          return { result: { activity }, changed: changed(found.project.id, activity, found.issue.id) }
        }),
      )
      return done.result
    }),

    deleteNote: Effect.fn("Board.deleteNote")(function* (key, number, id) {
      const done = yield* write((tx) =>
        Effect.gen(function* () {
          const found = yield* ownerNote(tx, key, number, id, "deleted")
          yield* tx.delete(BoardNoteTable).where(eq(BoardNoteTable.id, found.note.id)).run()
          const activity = yield* log(tx, {
            project: found.project.id,
            issue: found.issue.id,
            actor: "owner",
            action: "note.delete",
            before: { id: found.note.id, body: found.note.body },
          })
          return { result: { activity }, changed: changed(found.project.id, activity, found.issue.id) }
        }),
      )
      return done.result
    }),

    // The activity row keeps the label only; a secret's value never leaves the credential store, which loses it here.
    removeAttachment: Effect.fn("Board.removeAttachment")(function* (key, number, id) {
      const done = yield* write((tx) =>
        Effect.gen(function* () {
          const project = yield* loadProject(tx, key)
          const issue = yield* loadIssue(tx, project, number)
          const attachment = yield* tx
            .select()
            .from(BoardAttachmentTable)
            .where(and(eq(BoardAttachmentTable.id, id as Board.AttachmentID), eq(BoardAttachmentTable.issue_id, issue.id)))
            .get()
          if (!attachment) return yield* new NotFoundError({ message: `Attachment ${id} is not on ${key}-${number}.` })
          yield* tx.delete(BoardAttachmentTable).where(eq(BoardAttachmentTable.id, attachment.id)).run()
          if (attachment.credential_id)
            yield* tx.delete(CredentialTable).where(eq(CredentialTable.id, attachment.credential_id)).run()
          const activity = yield* log(tx, {
            project: project.id,
            issue: issue.id,
            actor: "owner",
            action: "attachment.remove",
            before: { id: attachment.id, kind: attachment.kind, name: attachment.name },
          })
          return { result: { activity }, changed: changed(project.id, activity, issue.id), file: attachment.path }
        }),
      )
      const file = done.file
      if (file) yield* Effect.promise(() => fs.rm(path.dirname(file), { recursive: true, force: true }))
      return done.result
    }),
  }

  function ownerNote(tx: Tx, key: string, number: number, id: string, verb: "edited" | "deleted") {
    return Effect.gen(function* () {
      const project = yield* loadProject(tx, key)
      const issue = yield* loadIssue(tx, project, number)
      const note = yield* tx
        .select()
        .from(BoardNoteTable)
        .where(and(eq(BoardNoteTable.id, id as Board.NoteID), eq(BoardNoteTable.issue_id, issue.id)))
        .get()
      if (!note) return yield* new NotFoundError({ message: `Note ${id} is not on ${key}-${number}.` })
      if (note.author !== "owner")
        return yield* new RefusedError({ message: `Only your own notes can be ${verb}; GitHub and Maestro notes stay as written.` })
      return { project, issue, note }
    })
  }
}
