import fs from "fs/promises"
import os from "os"
import path from "path"
import { Board } from "@orchestra/core/board/board"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Global } from "@orchestra/core/global"
import { makeGlobalNode } from "@orchestra/core/effect/app-node"
import { AppProcess } from "@orchestra/core/process"
import { Credential } from "@orchestra/core/credential"
import { EventV2 } from "@orchestra/core/event"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { Project } from "@orchestra/core/project"
import { ProjectTable } from "@orchestra/core/project/sql"
import { SessionV2 } from "@orchestra/core/session"
import { SessionTable } from "@orchestra/core/session/sql"
import { AbsolutePath } from "@orchestra/core/schema"
import { eq } from "drizzle-orm"
import { BoardIssueTable } from "@orchestra/core/board/sql"

import { BoardGroup } from "@orchestra/protocol/groups/board"
import { Authorization } from "@orchestra/protocol/middleware/authorization"
import { SchemaErrorMiddleware } from "@orchestra/protocol/middleware/schema-error"
import { Context, Effect, Layer, Option, Stream } from "effect"
import { HttpRouter, HttpServer } from "effect/unstable/http"
import { HttpApi, HttpApiBuilder } from "effect/unstable/httpapi"
import { ServerAuth } from "../src/auth"
import { BoardHandler } from "../src/handlers/board"
import { authorizationLayer } from "../src/middleware/authorization"
import { schemaErrorLayer } from "../src/middleware/schema-error"

const api = HttpApi.make("server").add(BoardGroup).middleware(Authorization).middleware(SchemaErrorMiddleware)
const auth = ServerAuth.headers({ username: "orchestra", password: "secret" })
const processNode = makeGlobalNode({
  service: AppProcess.Service,
  layer: Layer.mock(AppProcess.Service, {
    run: () => Effect.die("unexpected Board HTTP process"),
    runStream: () => Stream.die("unexpected Board HTTP stream"),
    spawn: () => Effect.die("unexpected Board HTTP spawn"),
  }),
  deps: [],
})
const testBoard = makeGlobalNode({
  service: Board.Service,
  layer: Board.layerWith({
    poll: false,
    nativeVerify: () => Effect.fail(new Board.RefusedError({ message: "No result verifier in read fixture" })),
  }),
  deps: [Database.node, EventV2.node, Credential.node, AppProcess.node, Global.node],
})

if (process.env.ORCHESTRA_LOCAL_TESTS !== "1" && process.env.BOARD_NATIVE_UI_FIXTURE !== "1")
  throw new Error("Native Board test fixture only")
await Effect.runPromise(
  Effect.scoped(
    Effect.gen(function* () {
      const directory = yield* Effect.acquireRelease(
        Effect.promise(() => fs.mkdtemp(path.join(os.tmpdir(), "orchestra-server-board-"))),
        (directory) => Effect.promise(() => fs.rm(directory, { recursive: true, force: true })),
      )
      const context = yield* Layer.build(
        AppNodeBuilder.build(LayerNode.group([Board.node, Database.node]), [
          [Database.node, Database.layerFromPath(":memory:")],
          [Global.node, Global.layerWith({ config: directory })],
          [Board.node, testBoard],
          [AppProcess.node, processNode],
        ]),
      )
      const routes = HttpApiBuilder.layer(api).pipe(
        Layer.provide(BoardHandler),
        Layer.provide(Layer.succeedContext(context)),
        Layer.provide(authorizationLayer),
        Layer.provide(schemaErrorLayer),
        Layer.provide(ServerAuth.Config.configLayer({ username: "orchestra", password: Option.some("secret") })),
        Layer.provide(HttpServer.layerServices),
      )
      const web = yield* Effect.acquireRelease(
        Effect.sync(() => HttpRouter.toWebHandler(routes, { disableLogger: true })),
        (web) => Effect.promise(() => web.dispose()),
      )

      const board = Context.get(context, Board.Service)
      const db = Context.get(context, Database.Service).db
      const projA = Project.ID.make("compact-project"),
        projB = Project.ID.make("compact-project-b")
      yield* db
        .insert(ProjectTable)
        .values([
          { id: projA, worktree: AbsolutePath.make(path.join(directory, "a")), sandboxes: [] },
          { id: projB, worktree: AbsolutePath.make(path.join(directory, "b")), sandboxes: [] },
        ])
        .run()
        .pipe(Effect.orDie)
      yield* board.project({ key: "NAT", name: "Native delivery", repo: projA, reason: "Fixture" })
      yield* board.project({ key: "OTH", name: "Other delivery", repo: projB, reason: "Fixture" })
      const card = (yield* board.issue({ project: "NAT", title: "Canonical native WP", reason: "Fixture" })).issue!
      const entry = (yield* board.issue({ project: "NAT", title: "Waiting intention", reason: "Fixture" })).issue!
      const legacy = (yield* board.issue({ project: "NAT", title: "Old shipped legacy", reason: "Fixture" })).issue!
      const interleaved = (yield* board.issue({ project: "NAT", title: "Other native WP", reason: "Fixture" })).issue!
      const foreign = (yield* board.issue({ project: "OTH", title: "Never shown in NAT", reason: "Fixture" })).issue!
      yield* db
        .update(BoardIssueTable)
        .set({ stage: "shipped" })
        .where(eq(BoardIssueTable.id, legacy.id))
        .run()
        .pipe(Effect.orDie)
      const authority = SessionV2.ID.make("ses_native_http_authority")
      yield* db
        .insert(SessionTable)
        .values({
          id: authority,
          project_id: projA,
          slug: authority,
          directory: path.join(directory, "a"),
          title: "Fixture authority",
          version: "test",
          agent: "maestro",
        })
        .run()
        .pipe(Effect.orDie)
      const writer = {
        kind: "seat",
        seat: "maestro",
        sessionID: authority,
        messageID: null,
        callID: null,
        model: null,
      } as const
      yield* board.nativeCommand(
        {
          project: "NAT",
          number: card.number,
          commandID: "read-adopt",
          expectedRevision: -1,
          action: { kind: "adopt" },
        },
        writer,
      )
      for (let i = 0; i < 66; i++) {
        if (i === 3)
          yield* board.nativeCommand(
            {
              project: "NAT",
              number: interleaved.number,
              commandID: "read-adopt-other",
              expectedRevision: -1,
              action: { kind: "adopt" },
            },
            writer,
          )
        yield* board.nativeCommand(
          {
            project: "NAT",
            number: card.number,
            commandID: "read-message-" + i,
            expectedRevision: i,
            action: { kind: "message", toSeat: "archie", text: "Explicit Board message " + i },
          },
          writer,
        )
      }

      // Use the same persisted Session and native command authority checks as ordinary Board planning.
      // The question belongs to the other adopted WP so the canonical WP's 67-entry journal is unchanged.
      const seat = SessionV2.ID.make("ses_native_ui_decision_archie")
      const model = { providerID: ProviderV2.ID.make("fixture-provider"), id: ModelV2.ID.make("fixture-model") }
      yield* db.insert(SessionTable).values({
        id: seat,
        parent_id: authority,
        project_id: projA,
        slug: seat,
        directory: path.join(directory, "a"),
        title: "Fixture planning seat",
        version: "test",
        agent: "archie",
        model,
      }).run().pipe(Effect.orDie)
      yield* board.nativeCommand({
        project: "NAT",
        number: interleaved.number,
        commandID: "read-bind-decision",
        expectedRevision: 0,
        action: { kind: "bind", seat: "archie", sessionID: seat, model },
      }, writer)
      yield* board.question({
        action: "ask",
        project: "NAT",
        issue: interleaved.number,
        text: "Which integration approach should this work package use?",
        options: [
          { id: "existing", label: "Use the existing service", consequence: "Keep the existing integration contract." },
          { id: "new", label: "Create a new adapter", consequence: "Introduce a separate integration boundary." },
        ],
        recommended: "existing",
        blocking: true,
        reason: "Fixture owner decision",
      })
      const question = (yield* board.snapshot("NAT")).questions.find(q => q.issue === interleaved.number)
      if (!question) return yield* Effect.die("Missing persisted Board question")
      yield* board.nativeCommand({
        project: "NAT",
        number: interleaved.number,
        commandID: "read-request-decision",
        expectedRevision: 1,
        action: { kind: "decision-request", questionID: question.id, text: question.text },
      }, { ...writer, seat: "archie", sessionID: seat, model })
      const snapshot = yield* board.nativeProject(projA)
      if (snapshot.kind !== "bound" ||
        snapshot.cards.find(c => c.issue.id === interleaved.id)?.native?.decisionID !== question.id ||
        !snapshot.questions.some(q => q.id === question.id && q.status === "open" && q.blocking))
        return yield* Effect.die("Missing actual native pending decision in selected snapshot")

      const server = yield* Effect.acquireRelease(
        Effect.sync(() =>
          Bun.serve({
            hostname: "127.0.0.1",
            port: Number(process.env.BOARD_NATIVE_UI_PORT ?? "4398"),
            fetch: (req) => web.handler(req),
          }),
        ),
        (s) => Effect.sync(() => s.stop(true)),
      )
      console.log("NATIVE_BOARD_UI_READY", server.port)
      yield* Effect.never
    }),
  ),
)
