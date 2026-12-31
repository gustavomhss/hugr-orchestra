import {ReviewScratch} from "@orchestra/core/review-toolkit/scratch-copy"
import {withTaskRunner,taskAnswer} from "./fixture/board-task-runner"
import {BoardNativeInsights} from "../src/v2/board-native-insights"
import {BoardNativePackage} from "../src/v2/board-native-package"
import { Git } from "@orchestra/core/git"
import { ProjectCopy } from "@orchestra/core/project-copy"
import { ProjectDirectories } from "@orchestra/core/project/directories"
import {BoardNativeTaskPlan} from "../src/v2/board-native-task-plan"
import {BoardNativePlanRead} from "../src/v2/board-native-plan-read"
import { MaestroWorkflowHostV2 } from "../src/v2/workflow/host"
import { WorkflowSettlementV2 } from "../src/v2/workflow/settlement"
import { RelayWorkflowTransition } from "@orchestra/core/relay-workflow-transition"
import { RelayWorkflowEvaluator } from "@orchestra/core/relay-workflow-evaluator"
import type { Requirements } from "@orchestra/relay/test/arm-harness"
import { SessionExecution } from "@orchestra/core/session/execution"
import { SessionRunner } from "@orchestra/core/session/runner"
import { Location } from "@orchestra/core/location"
import { Catalog } from "@orchestra/core/catalog"
import { MaestroSeats } from "../src/v2/seats-service"
import { MaestroReviewTools } from "../src/v2/tools/review"
import { BoardReviewReceipts } from "@orchestra/core/board/review-receipts"
import { BoardNativeIntegration } from "../src/v2/board-native-integration"
import { BoardNativePlanning } from "../src/v2/board-native-planning"
import { BoardNativeAdmission } from "../src/v2/board-native-admission"
import { ProjectTable,ProjectDirectoryTable } from "@orchestra/core/project/sql"
import { ToolFailure,LLMError,TransportReason,LLMEvent } from "@orchestra/llm"
import { BoardNativeEvidence } from "../src/v2/board-native-evidence"
import { BoardNativeReview } from "../src/v2/board-native-review"
import {MaestroBoardPlanningHost} from "../src/v2/board-planning-host"
import {BoardNativeTaskPreparation} from "../src/v2/board-native-task-preparation"
import { HOST_OUTCOMES, HOST_FACTS, line, eligibleEntry } from "./fixture/lucy-governed-data"
import { PermissionV2 } from "@orchestra/core/permission"
import { ToolSafety } from "@orchestra/core/tool-safety"
import { ToolSafetySandboxRuntime } from "@orchestra/core/tool-safety-sandbox-runtime"
import { GateShell } from "@orchestra/relay/gate/shell"
import { ArmCreate } from "@orchestra/relay/arm/create"
import { ArmState } from "@orchestra/relay/arm/state"
import { scratch, run, cleanup } from "@orchestra/relay/test/arm-harness"
import { RelayArm } from "@orchestra/schema/relay-arm"
import { RelayWorkflowCurrentStep } from "@orchestra/core/relay-workflow-currentstep"
import { BoardReviewSession } from "@orchestra/core/board/review-session"
import { Prompt } from "@orchestra/schema/prompt"
import { SessionEvent } from "@orchestra/schema/session-event"
import { TaskTool } from "@orchestra/core/tool/task"
import { SessionExecutionAttemptTable,SessionExecutionToolTable } from "@orchestra/core/session/recovery.sql"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { BoardTaskWorkflowMandate } from "@orchestra/core/board/task-workflow-mandate"
import { BoardWorkflowMandate } from "@orchestra/core/board/workflow-mandate"
import { BoardArmV2 } from "../src/v2/workflow/board-arm"
import { WorkflowRecordsV2 } from "../src/v2/workflow/records"
import { LogicalTaskV2 } from "../src/v2/governance/logical-task"
import { BoardNative } from "@orchestra/core/board/native"
import { BoardNativeMandate } from "../src/v2/board-native-mandate"
import { WriteRootsV2 } from "../src/v2/governance/write-roots"
import { BoardNativeTaskMandate } from "../src/v2/board-native-task-mandate"
import { MaestroReviewRecords } from "../src/v2/tools/review-records"
import { ReviewArtifactsV2 } from "../src/v2/tools/review-artifacts"
import { MaestroApprovalTools } from "../src/v2/tools/approval"
import { AbsolutePath } from "@orchestra/core/schema"
import { GovernanceDispatchV2 } from "../src/v2/governance/dispatch"
import fs from "node:fs/promises"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { Config } from "@orchestra/core/config"
import { GitCli } from "@orchestra/core/git-cli"
import { FSUtil } from "@orchestra/core/fs-util"
import { SkillV2 } from "@orchestra/core/skill"
import { AgentV2 } from "@orchestra/core/agent"
import { Tool } from "@orchestra/core/tool/tool"
import { Project } from "@orchestra/core/project"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"
import { atlas,units } from "./fixture/native-board-atlas"
import { AuthoringStore } from "@orchestra/relay/authoring/store"
import { AuthoringGraph } from "@orchestra/relay/authoring/graph"
import { MaestroAdmissionTools } from "../src/v2/tools/admission"
import { MaestroPlanningTools } from "../src/v2/tools/planning"
import { GovernanceRecordsV2 } from "../src/v2/governance/records"
import { WorkflowAdmissionV2 } from "../src/v2/governance/workflow-admission"
import { UpstreamProvenanceV2 } from "../src/v2/workflow/upstream-provenance"
import { WorkflowRelayV2 } from "../src/v2/workflow/relay"
import type { NativeAction } from "@orchestra/schema/board"
import { afterAll, expect, test } from "bun:test"
import { DateTime, Effect, Exit, Layer, Option, Schema, Stream } from "effect"
import { and, eq, inArray, sql } from "drizzle-orm"
import { AppProcess } from "@orchestra/core/process"
import { makeGlobalNode } from "@orchestra/core/effect/app-node"
import { Database } from "@orchestra/core/database/database"
import { SessionV2, SessionStore, SessionSubagentModels, SessionInput } from "@orchestra/core/session"
import {BoardPlanningSession} from "@orchestra/core/board/planning-session"
import { Board } from "@orchestra/core/board/board"
import { WorkflowReviewV2 } from "../src/v2/workflow/review"
import { BoardDependencyTable, BoardProjectTable } from "@orchestra/core/board/sql"
import { EventV2 } from "@orchestra/core/event"
import { Credential } from "@orchestra/core/credential"
import { Global } from "@orchestra/core/global"
import { NativeSession } from "@orchestra/core/board/native-session"
import type { Writer } from "@orchestra/schema/board"
import { BoardNativeSettlement } from "../src/v2/board-native-settlement"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionMessageTable, SessionInputTable, SessionTable } from "@orchestra/core/session/sql"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { TaskGovernance } from "@orchestra/core/tool/task-governance"
import { governanceLayer, boardExecutionLayer, session, worktree } from "./fixture/v2-governance"
import {reviewSkills,processNode,model,time,upstreamCard,fixtureGit} from './v2-board-formal-common'
import type {Prepared as PriorPrepared} from './v2-board-formal-outer'
import {runPhase as runChild} from './v2-board-formal-task'
import {runPhase as runFreshChain,runMatrix as runRootMatrix,runRepair as runTaskRepair} from './v2-board-formal-chain'
export const prepare=(__incoming:PriorPrepared)=>Effect.gen(function*(){
const {directory,coreProjectID,tasksV3,delegated,tasksV2,rejectOnly,planDrift,authorityRace,managed,prepareOnly,qualification,approvalFixture,entries,policyDrift}=__incoming
 if(approvalFixture==='initial-approved'&&(!tasksV2||(!delegated&&tasksV3)||rejectOnly||planDrift||qualification==='repair-proof'))return yield* Effect.die('Initial approved fixture is only for downstream Task proofs')


            const database=yield* Database.Service
            const {db}=database,
              board = yield* Board.Service,
              store = yield* SessionStore.Service,
              events = yield* EventV2.Service,
              cli = yield* GitCli.Service,
              filesystem = yield* FSUtil.Service,
              config = yield* Config.Service,
              skills = yield* SkillV2.Service,
              sessions = yield* SessionV2.Service,
              models = yield* SessionSubagentModels.Service
            yield* atlas(directory, coreProjectID)
            yield* Effect.promise(async () => {
              await fs.mkdir(path.join(directory, "docs"), { recursive: true })
              await fs.writeFile(path.join(directory, "docs/plan.md"), "Fixture CSV plan\n")
              if(tasksV3){await fs.mkdir(path.join(directory,'test'),{recursive:true});await fs.writeFile(path.join(directory,'test/board-wp-integration.test.ts'),`import { test, expect } from 'bun:test'
import { readFileSync } from 'node:fs'
test('accepted API contract',()=>{expect(readFileSync(new URL('../src/schema/contract.txt',import.meta.url),'utf8')).toBe('columns: id,name\\n')})
test('export matches accepted API',()=>{expect(readFileSync(new URL('../src/export/report.txt',import.meta.url),'utf8')).toBe('export '+readFileSync(new URL('../src/schema/contract.txt',import.meta.url),'utf8'))})
`)}
            })

            const git = Effect.fnUntraced(function* (...args: string[]) {
              const r = yield* cli.run(
                [
                  "-c",
                  "user.email=fixture@example.com",
                  "-c",
                  "user.name=Fixture",
                  "-c",
                  "commit.gpgsign=false",
                  ...args,
                ],
                { cwd: directory },
              )
              if (r.exitCode !== 0) return yield* Effect.die(r.stderr.toString())
              return r.text().trim()
            })
            yield* git("branch", "-M", "main")
            yield* git("checkout", "-b", "repair-fixture")
            yield* git("add", ".")
            yield* git("commit", "-m", "Own context fixture")
            const placementPorts=tasksV3?{copies:yield* ProjectCopy.Service,directories:yield* ProjectDirectories.Service,git:yield* Git.Service,projects:yield* Project.Service}:undefined
            if(placementPorts){
             const projectResolver=yield* Project.Service,source=yield* placementPorts.git.repo.discover(AbsolutePath.make(directory))
             if(!source)return yield* Effect.die('Fixture Git source missing')
             yield* projectResolver.commit({store:source.commonDirectory,id:coreProjectID})
             expect((yield* projectResolver.resolve(AbsolutePath.make(directory))).id).toBe(coreProjectID)
            }
            yield* db
              .insert(ProjectTable)
              .values({ id: coreProjectID, worktree: AbsolutePath.make(directory), sandboxes: [] }).onConflictDoNothing()
              .run()
              .pipe(Effect.orDie)
            const authority = yield* session({ directory, agent: "maestro" })
            yield* db
              .update(SessionTable)
              .set({ project_id: coreProjectID, model })
              .where(eq(SessionTable.id, authority))
              .run()
              .pipe(Effect.orDie)
            yield* board.project({ key: "PLN", name: "Native formal plan", repo: coreProjectID, reason: "Fixture" })
            const snap = yield* board.snapshot("PLN")
            const cap = yield* board.nativeCapture(coreProjectID, {
              projectID: snap.project.id,
              commandID: crypto.randomUUID(),
              title: "CSV export",
              body: "Create a CSV export with observable acceptance.",
              epic: null,
            })
            if (!cap.issue) return yield* Effect.die("Captured card missing")
            const pinnedFile='test/board-wp-integration.test.ts',requiredCases=[{file:pinnedFile,name:'accepted API contract',minAssertions:1},{file:pinnedFile,name:'export matches accepted API',minAssertions:1}],ownerSelection={mode:'local-maestro-linear-named-v1' as const,requiredCases}
            const setPolicy=(expectedRevision:number,selection:BoardNative.WPAcceptanceSelection|null)=>board.nativeScope(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),action:{kind:'wp-acceptance-policy-set',issueID:cap.issue!.id,expectedRevision,selection}})
            const ownerReceipt=tasksV3?yield* setPolicy(-1,ownerSelection):undefined
            const reviewedPolicy:BoardNative.WPCoveragePolicy={kind:'named-package-cases-v1',policyRef:ownerReceipt?.eventID??'unused-legacy',requiredCases}
            if(ownerReceipt){expect(ownerReceipt).toMatchObject({kind:'wp-acceptance-policy',scopeID:cap.issue.id,policyRevision:0});expect(ownerReceipt.eventID).toMatch(/^evt_board_wp_policy_[a-f0-9]{64}$/);expect(BoardNative.ownerWPAcceptancePolicy(BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(db,snap.project.id)),cap.issue.id)).toEqual(BoardNative.normalizeWPCoveragePolicy(reviewedPolicy))}

            const campaignReceipt=delegated?yield* board.nativeScope(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),action:{kind:'campaign-create',title:'Fixture delegated scope',authoritySessionID:authority,memberWPIDs:[cap.issue.id],acquiredWPIDs:[cap.issue.id],budgetUsd:null}}):undefined
            if(campaignReceipt){
              const reference=yield* board.nativeCapture(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),title:'Reference campaign owned WP',body:'Distinct fixture intention',epic:null})
              if(!reference.issue)return yield* Effect.die('Reference campaign fixture missing')
              const otherCampaign=yield* board.nativeScope(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),action:{kind:'campaign-create',title:'Reference only for first WP',authoritySessionID:authority,memberWPIDs:[cap.issue.id,reference.issue.id],acquiredWPIDs:[reference.issue.id],budgetUsd:null}})
              expect(BoardNative.taskCampaignAuthority(yield* BoardNative.readProjectJournalEntries(db,snap.project.id),cap.issue.id,authority,otherCampaign.scopeID)).toBeUndefined()
            }
            const services = { db, events, store, board, sessions, models }
            const prepared = yield* BoardNativePlanning.stage(services, {
              boardProjectID: snap.project.id,
              issueID: cap.issue.id,
              captureActivityID: cap.activity,
              authoritySessionID: authority,
              model,
              ...(tasksV2?{planningMethod:tasksV3?"tasks-v3" as const:"tasks-v2" as const}:{}),
            })
            const frame = yield* BoardNativeAdmission.stageAuthority(services, prepared.route.intent.eventID)
            const insertReply = Effect.fnUntraced(function* (
              id: SessionV2.ID,
              promptID: SessionMessage.ID,
              agent: string,
              text: string,
            ) {
              const u = yield* db
                .select()
                .from(SessionMessageTable)
                .where(eq(SessionMessageTable.id, promptID))
                .get()
                .pipe(Effect.orDie)
              if (!u) return yield* Effect.die("Actual promoted input missing")
              const reply = SessionMessage.Assistant.make({
                id: SessionMessage.ID.create(),
                type: "assistant",
                agent,
                model,
                finish: "stop",
                time,
                content: [{ type: "text", id: "txt_fixture", text }],
              })
              const { type, ...data } = Schema.encodeSync(SessionMessage.Message)(reply)
              const { id: _, ...body } = data
              yield* db
                .insert(SessionMessageTable)
                .values({
                  id: reply.id,
                  session_id: id,
                  type,
                  seq: u.seq + 1,
                  time_created: DateTime.toEpochMillis(time.created),
                  data: body,
                })
                .run()
                .pipe(Effect.orDie)
              return reply
            })
            expect(yield* SessionInput.promoteNextQueued(db, events, authority)).toBe(true)
            const assessment = {
              kind: "work",
              goal: "CSV export",
              known: [{ text: "CSV export requested", source: "stakeholder" }],
              proposals: [],
              unknowns: [],
              uncertainty: "Bounded fixture",
              activeWorkEffect: "none",
              reason: "Goal clear",
            }
            yield* insertReply(
              authority,
              frame.messageID,
              "maestro",
              ["```board-admission", JSON.stringify(assessment), "```"].join("\n"),
            )
            const admission = yield* BoardNativeAdmission.settle(services, prepared.route.intent.eventID)
            expect(admission.record.outcome).toBe("READY_TO_DRAFT")
            const authoringDirectory = yield* worktree
            const authoring = yield* AuthoringStore.open(authoringDirectory, coreProjectID)
            const draft = yield* AuthoringGraph.project("Native formal plan fixture", {
              retry_budget: 3,
              work_packages: [
                { id: "first", instructions: "Implement CSV", checklist: [{ id: "check", cmd: "true" }] },
              ],
            })
            const saved = yield* authoring.save({ body: draft })
            yield* authoring.publish(saved.id, saved.versionId)
            const port: RelayWorkflowBinding.PublicationPort & {
              readonly knowledge: NonNullable<RelayWorkflowBinding.PublicationPort["knowledge"]>
              readonly acceptance: typeof WorkflowRelayV2.ACCEPTANCE_CONTROLS
            } = {
              projectID: coreProjectID,
              acceptance: WorkflowRelayV2.ACCEPTANCE_CONTROLS,
              use: (read) => read(authoring),
              skills: () => Effect.die("no skill selected"),
              knowledge: () => Effect.die("no knowledge selected"),
            }
            const publication = () => Effect.succeed(port)
            const field = (value: string) => ({ value, source: "upstream" as const })
const fixtureTasks=[
 {key:'schema',title:'Specify CSV schema',goal:'Define accepted column order',workCard:"## Completeness Criteria\nSpecify every column.\n## Success Criteria\nColumn order exact.\n## Invariants\nExisting API preserved.\n## Quality Standards\nExplicit typed schema.\n## Definition of Done\nSchema reviewed.",dependsOn:[]},
 {key:'export',title:'Implement CSV export',goal:'Export using accepted schema',workCard:"## Completeness Criteria\nExport all rows.\n## Success Criteria\nCSV matches schema.\n## Invariants\nNo API regressions.\n## Quality Standards\nDeterministic output.\n## Definition of Done\nExport tests pass.",dependsOn:['schema']}
].map(t=>({...t,...(tasksV3?{workflow:{documentID:saved.id,parameters:{},writePaths:[t.key==="schema"?"src/schema":"src/export"]}}:{})}))

            const proposal = {
              ...(tasksV2?{tasks:fixtureTasks}:{}),
              workCard:"## Completeness Criteria\nCSV export included.\n## Success Criteria\nCSV matches accepted columns.\n## Invariants\nExisting API preserved.\n## Quality Standards\nTyped deterministic output.\n## Definition of Done\nRequired tests and receipts pass.",
              methodVersion: "plan-v1",
              goal: field("CSV export"),
              acceptance: [field("CSV downloads")],
              scope: [field("backend")],
              units: [units[0]],
              constraints: [],
              reviewRequirement: field("cold review"),
              assumptions: [],
              risks: [],
              workflow: { documentID: saved.id, parameters: {}, writePaths: ["src"] },
            }
            const correctedProposal={...proposal,acceptance:[field('CSV downloads with exact accepted column order')],workCard:proposal.workCard.replace('CSV matches accepted columns.','CSV matches accepted columns in the specified order.'),...(tasksV2?{tasks:fixtureTasks.map(t=>t.key==='export'?{...t,goal:'Export rows in explicit column order',workCard:t.workCard.replace('CSV matches schema.','CSV matches schema in the specified order.')}:t)}:{})}
            const planText = (p: unknown) =>
              [
                "Draft only.",
                "```board-plan",
                JSON.stringify(p),
                "```",
                "```upstream-result",
                JSON.stringify(upstreamCard),
                "```",
              ].join("\n")
            const child = prepared.child.id
            expect(yield* SessionInput.promoteNextQueued(db, events, child)).toBe(true)
            const assistant = yield* insertReply(
              child,
              NativeSession.promptID(prepared.route.intent),
              "archie",
              planText(approvalFixture==='initial-approved'?correctedProposal:{ ...proposal, admissionMessageID: "msg_unrelated_legacy" }),
            )
            const planServices = { ...services, atlas: { git: cli, fs: filesystem, config, skills } }
            const record = () =>
              MaestroPlanningTools.recordBoardPlan(planServices, publication, {
                eventID: prepared.route.intent.eventID,
                authorMessageID: assistant.id,
              })
            if(approvalFixture==='repair-proof'){
            expect(Exit.isFailure(yield* Effect.exit(record()))).toBe(true)
            for(const workCard of [undefined,proposal.workCard+"\n## Invariants\nDuplicate section."]){
              const malformed=SessionMessage.Assistant.make({...assistant,content:[{type:"text",id:"txt_fixture",text:planText({...proposal,workCard})}]})
              const {id:_,type:__,...data}=Schema.encodeSync(SessionMessage.Message)(malformed)
              yield* db.update(SessionMessageTable).set({data}).where(eq(SessionMessageTable.id,assistant.id)).run().pipe(Effect.orDie)
              expect(Exit.isFailure(yield* Effect.exit(record()))).toBe(true)
            }
            if(tasksV2){
              const [schemaTask,exportTask]=fixtureTasks
              const invalid=[undefined,[schemaTask,schemaTask],[schemaTask,{...exportTask,dependsOn:["missing"]}],[{...schemaTask,dependsOn:["export"]},exportTask],[{...schemaTask,workCard:schemaTask.workCard.replace("## Definition of Done","## Missing")},exportTask]]
              if(tasksV3){
                invalid.push([schemaTask,{...exportTask,workflow:undefined}],[schemaTask,{...exportTask,workflow:{documentID:saved.id,parameters:{},writePaths:["docs"]}}],[schemaTask,{...exportTask,workflow:{documentID:saved.id,parameters:{},writePaths:["../escape"]}}])
              }else invalid.push([schemaTask,{...exportTask,workflow:{documentID:saved.id,parameters:{},writePaths:["src/export"]}}])
              for(const tasks of invalid){
                const malformed=SessionMessage.Assistant.make({...assistant,content:[{type:"text",id:"txt_fixture",text:planText({...proposal,tasks})}]})
                const {id:_,type:__,...data}=Schema.encodeSync(SessionMessage.Message)(malformed)
                yield* db.update(SessionMessageTable).set({data}).where(eq(SessionMessageTable.id,assistant.id)).run().pipe(Effect.orDie)
                expect(Exit.isFailure(yield* Effect.exit(record()))).toBe(true)
              }
              for(const fake of [{...proposal,workCard:proposal.workCard+"\n\n## Task decomposition (host-bound)\nFake host content."},{...proposal,tasks:fixtureTasks.map(t=>({...t,workCard:t.workCard+"\n\n## Task decomposition (host-bound)\nFake section."}))},...(tasksV3?[{...proposal,workCard:proposal.workCard+"\n\n"+BoardNative.wpAcceptanceHeading+"\nFake policy."},{...proposal,tasks:fixtureTasks.map(t=>({...t,workCard:t.workCard+"\n\n"+BoardNative.wpAcceptanceHeading+"\nFake policy."}))}]:[])]){
                const malformed=SessionMessage.Assistant.make({...assistant,content:[{type:"text",id:"txt_fixture",text:planText(fake)}]})
                const {id:_,type:__,...data}=Schema.encodeSync(SessionMessage.Message)(malformed)
                yield* db.update(SessionMessageTable).set({data}).where(eq(SessionMessageTable.id,assistant.id)).run().pipe(Effect.orDie)
                expect(Exit.isFailure(yield* Effect.exit(record()))).toBe(true)
              }
              expect((yield* board.nativeState("PLN",cap.issue!.number))?.column).toBe("archie-plan")
            }
            // Controlled fixture correction only: replace untrusted model output with valid proposal, never used as host evidence until validation below.
            const corrected = SessionMessage.Assistant.make({
              ...assistant,
              content: [{ type: "text", id: "txt_fixture", text: planText(proposal) }],
            })
            const { id: _, type: __, ...data } = Schema.encodeSync(SessionMessage.Message)(corrected)
            yield* db
              .update(SessionMessageTable)
              .set({ data })
              .where(eq(SessionMessageTable.id, assistant.id))
              .run()
              .pipe(Effect.orDie)
            }
            const planned = yield* record()
            expect(yield* record()).toEqual(planned)
            const revision = yield* GovernanceRecordsV2.readWorkflowRevision(db, planned.record.planRevisionID)
            expect(revision.revision).toBe("v4")
            if(revision.revision!=='v4')return yield* Effect.die('Expected actual V4 plan')
            if(tasksV3){
              expect(revision.wpAcceptancePin).toEqual(BoardNative.makeWPAcceptancePin(reviewedPolicy))
              const weak={...reviewedPolicy,requiredCases:[reviewedPolicy.requiredCases[0]!]};expect(Exit.isFailure(yield* Effect.exit(MaestroPlanningTools.recordBoardPlan({...planServices,wpAcceptancePolicy:()=>Effect.succeed(weak)},publication,{eventID:prepared.route.intent.eventID,authorMessageID:assistant.id})))).toBe(true)
              const priorPins=yield* db.select({id:EventV2.EventTable.id}).from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,authority),eq(EventV2.EventTable.type,EventV2.versionedType(MaestroEvent.PlanRevision.RecordedV4.type,4)),sql`json_extract(${EventV2.EventTable.data},'$.upstreamAttribution.dispatch.eventID') = ${prepared.route.intent.eventID}`)).all().pipe(Effect.orDie)
              expect(priorPins).toEqual([{id:revision.id}])
              expect(yield* record()).toEqual(planned)
            }else expect(revision.wpAcceptancePin).toBeUndefined()

            expect(revision.admissionMessageID).toBe(admission.id)
            expect(revision.sessionID).toBe(authority)
            expect(revision.upstreamAttribution).toMatchObject({
              schema: "maestro-upstream-board-v1",
              authorSessionID: child,
              dispatch: { eventID: prepared.route.intent.eventID, issueID: cap.issue.id },
            })
            yield* WorkflowAdmissionV2.upstream(services, revision)
            expect(
              Exit.isFailure(
                yield* Effect.exit(
                  WorkflowAdmissionV2.upstream(services, { ...revision, admissionMessageID: "msg_unrelated_legacy" }),
                ),
              ),
            ).toBe(true)
            expect((yield* board.nativeState("PLN", cap.issue.number))?.column).toBe("archie-plan")
            expect(Exit.isFailure(yield* Effect.exit(sessions.resume(child)))).toBe(true)
            const governance=yield* TaskGovernance.Service,processes=yield* AppProcess.Service,noExec=yield* SessionExecution.Service
            const full={...planServices,governance,workflow:{
              observeHeld:()=>Effect.fail(new RelayWorkflowBinding.Held({reason:"No backend in repair fixture"})),
  resolveHeld:()=>Effect.fail(new RelayWorkflowBinding.Held({reason:"No backend in repair fixture"})),
              verifyResolvedHeld:()=>Effect.fail(new RelayWorkflowBinding.Held({reason:"No backend in repair fixture"})),
              verifyIntegratedCandidate:()=>Effect.fail(new RelayWorkflowBinding.Held({reason:"No backend in repair fixture"})),
            }}
            const initial=yield* BoardNativePlanning.settlePlanning(full,publication,prepared.route.intent.eventID)
            const validationID="evt_maestro_validation_"+MaestroReviewRecords.hash([authority,"board-wp-"+revision.revisionHash])
            const validation=yield* GovernanceRecordsV2.readValidation(db,validationID)
            if(!validation)return yield* Effect.die("Actual validation missing")
            const planReader={db,store,events,board}
            const pin=Effect.fnUntraced(function*(eventID:string){const j=yield* board.nativeJournal(coreProjectID,cap.issue!.id);return j.entries.find(e=>e.id===eventID)!.seq})
            const firstSeq=yield* pin(initial.eventID)
            const firstPublic=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,firstSeq)
            expect(firstPublic).toMatchObject({kind:"verified",planRef:initial.planRef,review:{status:"pending"}})
            if(firstPublic.kind!=="verified")return yield* Effect.die("Expected first public plan")
            if(tasksV2){
              const schemaID=BoardNativeTaskPlan.taskID(snap.project.id,cap.issue!.id,"schema"),exportID=BoardNativeTaskPlan.taskID(snap.project.id,cap.issue!.id,"export")
              expect(firstPublic.tasks).toMatchObject([{id:schemaID,key:"schema",definitionStatus:"proposed",dependsOn:[]},{id:exportID,key:"export",definitionStatus:"proposed",dependsOn:[schemaID]}])
              expect(validation.workCard).toContain("Task decomposition (host-bound)")
              expect(validation.checks.map(c=>c.id)).toContain("task-contracts")
              if(tasksV3){
                expect(validation.checks.map(c=>c.id)).toContain("task-execution-bindings")
                expect(validation.checks.map(c=>c.id).join(',')).toBe(BoardNative.boardPlanGateCheckIDs('tasks-v3',revision.wpAcceptancePin))
                expect(validation.workCard).toContain(BoardNative.wpAcceptanceHeading);expect(validation.workCard).toContain(revision.wpAcceptancePin!.policyHash)
                expect(BoardNative.wpAcceptanceValidationMatches(revision,validation)).toBe(true)
                expect(BoardNative.wpAcceptanceValidationMatches(revision,{...validation,workCard:validation.workCard.replace(revision.wpAcceptancePin!.policyHash,'f'.repeat(64))})).toBe(false)
                expect(firstPublic.wpAcceptancePin).toEqual(revision.wpAcceptancePin)

                expect(revision.taskWorkflowBindings?.map(b=>[b.taskID,b.definition.writePaths])).toEqual([[schemaID,["src/schema"]],[exportID,["src/export"]]])
                expect(initial.state.taskGraph?.tasks[0]?.executionBindingHash).toBeTruthy()
                expect(initial.state.taskGraph?.tasks[0]?.executionBindingHash).not.toBe(initial.state.taskGraph?.tasks[1]?.executionBindingHash)
                expect(firstPublic.tasks?.[0]?.executionWorkflow).toMatchObject({documentID:saved.id,writePaths:["src/schema"]})
              }else expect(revision.taskWorkflowBindings).toBeUndefined()
              expect(initial.state.taskGraph).toMatchObject({validationRef:validation.id,workCardHash:validation.workCardHash,tasks:[{id:schemaID,dependsOn:[]},{id:exportID,dependsOn:[schemaID]}]})
              expect(firstPublic.tasks?.map(t=>t.executionReadiness)).toEqual(["awaiting-plan-review","awaiting-plan-review"])
            }else {expect(firstPublic.tasks).toBeNull();expect(initial.state.taskGraph).toBeUndefined()}


            const reviewModel={id:ModelV2.ID.make("repair-review-fixture"),providerID:model.providerID}
            // Controlled review analyzer and assistant fixture follows. It cannot certify actual sandbox execution.
const reviewPermission=PermissionV2.Service.of({evaluate:()=>Effect.die('unused'),authorize:()=>Effect.die('unused'),askExplicit:()=>Effect.die('unused'),assert:()=>Effect.void,ask:()=>Effect.die('unused'),reply:()=>Effect.die('unused'),cancelSession:()=>Effect.void,get:()=>Effect.die('unused'),forSession:()=>Effect.die('unused'),list:()=>Effect.die('unused')})
const appendAssistant=Effect.fnUntraced(function*(sid:SessionV2.ID,msg:SessionMessage.Assistant){const entries=yield* store.entries(sid);const {id:_,type,...data}=Schema.encodeSync(SessionMessage.Message)(msg);yield* db.insert(SessionMessageTable).values({id:msg.id,session_id:sid,type,seq:(entries.at(-1)?.seq??0)+1,time_created:DateTime.toEpochMillis(time.created),data}).run().pipe(Effect.orDie)})
let reviewRuntime:ReturnType<typeof MaestroReviewTools.runtime>
let repairDrains=0
let reviewValidation=validation,reviewWorkCard=validation.workCard,reviewVerdict:'FIX_FIRST'|'APPROVE'|'REJECT'=rejectOnly?'REJECT':approvalFixture==='initial-approved'?'APPROVE':'FIX_FIRST',reviewStage:'plan'|'code'='plan'
const controlled:SessionExecution.Interface={...noExec,resume:sid=>Effect.gen(function*(){
 const pending=(yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,sid)).all().pipe(Effect.orDie)).filter(x=>x.promoted_seq===null);if(pending.length!==1)return yield* Effect.die('Expected exact controlled Lucy turn');const next=pending[0]!;repairDrains++
 expect((yield* BoardReviewSession.checkInbox(db,sid))?.turn.promptID).toBe(next.id);expect(yield* SessionInput.promoteNextQueued(db,events,sid)).toBe(true);yield* BoardReviewSession.checkPromoted(db,sid)
 const brief=next.prompt.text,messageID=SessionMessage.ID.create(),callID='call_repair_fixture_'+messageID
 if(brief.includes('artifact JSON:')&&!brief.includes('entry stage returned no eligible record')){
  const reviewInput={validationRecordID:reviewValidation.id,workCard:reviewWorkCard,stage:reviewStage,verdict:reviewVerdict,findings:reviewVerdict==='APPROVE'?[]:[{id:'Q1',path:'docs/plan.md',line:1,message:'Fixture CSV plan omits explicit column ordering.',severity:'P1',confidence:'high',lens:'correctness-logic',class:'logic.invariant',node:'lucy-review-prove-quote',rule:'logic.invariant',trigger:'Column ordering not specified',rungs:['quote'],evidence:{kind:'quote',path:'docs/plan.md',startLine:1,endLine:1},status:'open'}],reviewMethodVersion:line(brief,'reviewMethodVersion: '),routingDigest:line(brief,'routingDigest: '),catalogDigest:line(brief,'catalogDigest: '),items:JSON.parse(brief.slice(brief.indexOf(HOST_OUTCOMES)+HOST_OUTCOMES.length).split('\n')[0]),artifact:JSON.parse(line(brief,'artifact JSON: ')!),checks:JSON.parse(line(brief,'checks JSON: ')!)}
  const running=SessionMessage.Assistant.make({id:messageID,type:'assistant',agent:'lucy',model:reviewModel,time:{created:time.created},content:[{type:'tool',id:callID,name:MaestroReviewTools.names.review,time:{created:time.created},state:{status:'running',input:reviewInput,structured:{},content:[]}}]});yield* appendAssistant(sid,running)
  const out=yield* Tool.settle(reviewRuntime.toolset[MaestroReviewTools.names.review],{type:'tool-call',id:callID,name:MaestroReviewTools.names.review,input:reviewInput},{sessionID:sid,agent:AgentV2.ID.make('lucy'),assistantMessageID:messageID,toolCallID:callID,model:reviewModel})
  const done=SessionMessage.Assistant.make({id:messageID,type:'assistant',agent:'lucy',model:reviewModel,time,finish:'tool-calls',content:[{type:'tool',id:callID,name:MaestroReviewTools.names.review,time,state:{status:'completed',input:reviewInput,structured:Schema.decodeUnknownSync(Schema.Record(Schema.String,Schema.Unknown))(out.structured),content:out.content}}]});const {id:_,type,...data}=Schema.encodeSync(SessionMessage.Message)(done);yield* db.update(SessionMessageTable).set({type,data}).where(eq(SessionMessageTable.id,messageID)).run().pipe(Effect.orDie)
  yield* appendAssistant(sid,SessionMessage.Assistant.make({id:SessionMessage.ID.create(),type:'assistant',agent:'lucy',model:reviewModel,finish:'stop',time,content:[{type:'text',id:'text',text:'recorded'}]}));return
 }
 yield* appendAssistant(sid,SessionMessage.Assistant.make({id:messageID,type:'assistant',agent:'lucy',model:reviewModel,finish:'stop',time,content:[{type:'text',id:'text',text:eligibleEntry()}]}))
}).pipe(Effect.orDie)}
reviewRuntime=MaestroReviewTools.runtime({services:{...full,atlas:{...full.atlas,skills:{...skills,list:()=>Effect.succeed(reviewSkills())}}},sessions:Option.some(sessions),execution:Option.some(controlled),gate:(ctx,owner,refusal)=>ctx.agent===owner?Effect.void:Effect.fail(new Tool.Failure({message:refusal})),processes,permission:reviewPermission,analyze:step=>Effect.succeed({checks:step.packs.map(p=>({id:p.id,pack:p.id,lane:p.lane,version:'fixture-controlled-repair',status:'pass' as const,workspaceExecuted:false})),items:{},retained:{uri:'fixture:controlled-repair',total:0,unread:{}}})})
const reviewSvc={...full,sessions,models,review:reviewRuntime}
let raceReviewCommit=false,racedReviewCommits=0
const checkpointHost=MaestroBoardPlanningHost.make({...services,withLocation:()=>Effect.die('Recorded review cannot acquire model catalog'),withSettlement:(p,use)=>p.id===authority?use({...full,board:raceReviewCommit?{...board,nativeCommandWithHost:(cmd,writer,ports)=>board.nativeCommandWithHost(cmd,writer,{...ports,verify:(input,actor)=>ports.verify(input,actor).pipe(Effect.tap(()=>board.settings('PLN',{budget_usd:0,reason:'Race after actual review evidence'},'owner').pipe(Effect.orDie,Effect.tap(()=>Effect.sync(()=>{racedReviewCommits++})))) )})}:board},publication):Effect.fail('Wrong review authority')})
const reviewScope=(r:typeof initial)=>({coreProjectID,boardProjectID:snap.project.id,issueID:cap.issue!.id,eventID:r.eventID,revision:r.state.revision})
const reconcileReview=(r:typeof initial)=>Effect.acquireUseRelease(Effect.sync(()=>{const old=[process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_STAGE,process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_RECONCILE] as const;process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_STAGE='1';process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_RECONCILE='1';return old}),()=>checkpointHost.reconcile(coreProjectID,cap.issue!.id,{projectID:snap.project.id,dispatchEventID:r.eventID,expectedRevision:r.state.revision,checkpoint:'plan-review'}),old=>Effect.sync(()=>{for(const [n,v] of [['ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_STAGE',old[0]],['ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_RECONCILE',old[1]]] as const){if(v===undefined)delete process.env[n];else process.env[n]=v}}));

if(planDrift){
 const weaker=yield* setPolicy(0,{...ownerSelection,requiredCases:[requiredCases[0]!]})
 expect(weaker.policyRevision).toBe(1)
 const obsolete=yield* Effect.exit(BoardNativeReview.settle(reviewSvc,{eventID:initial.eventID,validationRecordID:validation.id,model:reviewModel,tier:'quick'}));expect(Exit.isFailure(obsolete)).toBe(true);if(Exit.isFailure(obsolete))expect(String(obsolete.cause)).toContain('WORKFLOW_WP_POLICY_PIN_CHANGED')
 expect(repairDrains).toBe(0);expect((yield* board.nativeState('PLN',cap.issue!.number))?.column).toBe('lucy-plan')
 expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,firstSeq)).toEqual(firstPublic)
 const restored=yield* setPolicy(1,ownerSelection);expect(restored.eventID).not.toBe(ownerReceipt!.eventID)
 expect(Exit.isFailure(yield* Effect.exit(BoardNativeReview.settle(reviewSvc,{eventID:initial.eventID,validationRecordID:validation.id,model:reviewModel,tier:'quick'})))).toBe(true)
 expect(repairDrains).toBe(0);expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,firstSeq)).toEqual(firstPublic)
 return
}

const seeded=yield* BoardNativeReview.request(reviewSvc,{eventID:initial.eventID,validationRecordID:validation.id,model:reviewModel,tier:'quick'})
const drains=repairDrains,inputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)
if(rejectOnly){
 expect(seeded.disposition).toBe('escalate');if(seeded.disposition!=='escalate')return yield* Effect.die('Exact controlled reject required')
 const rejected=yield* reconcileReview(initial);expect(rejected).toMatchObject({kind:'plan-review-recorded',disposition:'rejected',receiptID:seeded.receiptID})
 if(rejected.kind!=='plan-review-recorded')return yield* Effect.die('Exact rejected checkpoint required')
 expect(yield* reconcileReview(initial)).toEqual(rejected)
 const rejectSeq=yield* pin(rejected.eventID)
 expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,rejectSeq)).toMatchObject({kind:'verified',planRef:initial.planRef,review:{status:'rejected',receiptID:seeded.receiptID,findings:[{path:'docs/plan.md',line:1,message:'Fixture CSV plan omits explicit column ordering.',severity:'P1'}]}})
 const rejectedState=yield* board.nativeState('PLN',cap.issue!.number);expect(rejectedState?.column).toBe('lucy-plan');expect(rejectedState?.planReviewRef).toBeUndefined();expect(rejectedState?.mandate).toBeUndefined();expect(rejectedState?.decisionID).toBeUndefined()
 expect(repairDrains).toBe(drains);expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual(inputs);return
}
 if(approvalFixture==='initial-approved'){
  expect(seeded.disposition).toBe('pass')
  if(seeded.disposition!=='pass')return yield* Effect.die('Exact controlled initial native approval required')
  const approvedDTO=yield* reconcileReview(initial)
  expect(approvedDTO).toMatchObject({kind:'plan-review-recorded',disposition:'pass',receiptID:seeded.receiptID})
  const approved=yield* BoardNativeReview.readRecordedPlanOutcome(full,yield* BoardNativeReview.recordedPlanSource(full,reviewScope(initial)))
  if(!approved||approved.disposition!=='pass'||!('state' in approved))return yield* Effect.die('Expected actual initial native approval')
  expect(yield* reconcileReview(initial)).toEqual(approvedDTO)
  expect(repairDrains).toBe(drains)
  expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual(inputs)
  expect(approved.state.column).toBe('backend');expect(approved.state.mandate).toBeUndefined();expect(approved.actor.sessionID).not.toBe(child)
  const passSeq=yield* pin(approved.eventID),approvedPublic=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,passSeq)
  expect(approvedPublic).toMatchObject({kind:'verified',planRef:initial.planRef,review:{status:'recorded-approval',receiptID:approved.receiptID,findings:[]}})
  expect(firstPublic.sections.find(s=>s.title==='Success Criteria')?.body).toContain('specified order')
  expect(firstPublic.tasks?.find(t=>t.key==='export')?.goal).toBe('Export rows in explicit column order')
  expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,firstSeq)).toEqual(firstPublic)
  return {tasksV2,approvedPublic,approved,nextPlan:initial,authority,board,cap,newValidation:validation,full,models,placementPorts,directory,coreProjectID,authorityRace,tasksV3,delegated,ownerReceipt,campaignReceipt,db,get repairDrains(){return repairDrains},set repairDrains(value){repairDrains=value},managed,setPolicy,ownerSelection,requiredCases,events,sessions,store,planReader,passSeq,prepareOnly,qualification,nextRevision:revision,snap,publication,initial,planServices,port,services,appendAssistant,database,entries,policyDrift,cli,reviewModel,processes,skills,pinnedFile,reviewedPolicy,firstSeq,firstPublic,fixSeq:undefined,fixedPublic:undefined,nextSeq:firstSeq,newPublic:firstPublic}
 }
expect(seeded.disposition).toBe('repair');if(seeded.disposition!=='repair')return yield* Effect.die('Exact controlled repair required')
if(tasksV2&&!delegated){
 raceReviewCommit=true
 const raced=yield* Effect.exit(reconcileReview(initial));expect(Exit.isFailure(raced)).toBe(true);if(Exit.isFailure(raced))expect(String(raced.cause)).toContain('Recorded plan review resource or campaign authority changed')
 expect(racedReviewCommits).toBe(1);expect((yield* board.nativeState('PLN',cap.issue!.number))?.column).toBe('lucy-plan')
 raceReviewCommit=false;yield* board.settings('PLN',{budget_usd:null,reason:'Restore review race cap'},'owner')
}
const repairDTO=yield* reconcileReview(initial);expect(repairDTO).toMatchObject({kind:'plan-review-recorded',disposition:'repair',receiptID:seeded.receiptID})
const repair=yield* BoardNativeReview.readRecordedPlanOutcome(full,yield* BoardNativeReview.recordedPlanSource(full,reviewScope(initial)))
if(!repair||repair.disposition!=='repair'||!('action' in repair)||!repair.action)return yield* Effect.die('Controlled exact FIX_FIRST required')
expect(repairDrains).toBe(drains);expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual(inputs)
expect(repair.state.column).toBe('archie-plan');expect(repair.action.feedback).toContain('Column ordering not specified');expect(repair.actor.sessionID).not.toBe(child)
const fixSeq=yield* pin(repair.eventID)
const fixedPublic=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,fixSeq)
expect(fixedPublic).toMatchObject({kind:'verified',planRef:initial.planRef,review:{status:'changes-requested',receiptID:repair.receiptID,findings:[{path:'docs/plan.md',line:1,message:'Fixture CSV plan omits explicit column ordering.',severity:'P1'}]}})
if(tasksV2&&fixedPublic.kind==='verified'){expect(fixedPublic.tasks?.map(t=>t.definitionStatus)).toEqual(['repair-requested','repair-requested']);expect(fixedPublic.tasks?.map(t=>t.executionReadiness)).toEqual(['changes-required','changes-required']);expect(repair.state.taskGraph).toEqual(initial.state.taskGraph)}

expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,firstSeq)).toEqual(firstPublic)

const beforeReworkDrains=repairDrains
const againReview=yield* reconcileReview(initial)
expect(againReview).toEqual(repairDTO);expect(repairDrains).toBe(beforeReworkDrains)
// Verify the actual retained repair through the normal planning-start host on
// this existing focused controlled FIX_FIRST fixture. No model/network or
// sandbox claim; all revision, journal, admission and permit checks are real.
const hostRepair=qualification==='repair-proof'&&tasksV2&&!tasksV3&&!delegated
const repairCheckpoint={projectID:snap.project.id,dispatchEventID:repair.eventID,expectedRevision:repair.state.revision}
const withRepairFlags=<A,E>(use:Effect.Effect<A,E>)=>Effect.acquireUseRelease(Effect.sync(()=>{const names=['ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_STAGE','ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_RECONCILE','ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_PLANNING'] as const;const saved=names.map(n=>[n,process.env[n]] as const);for(const n of names)process.env[n]='1';return saved}),()=>use,saved=>Effect.sync(()=>{for(const [n,v] of saved){if(v===undefined)delete process.env[n];else process.env[n]=v}}))
let repairReply:Effect.Success<ReturnType<typeof insertReply>>|undefined,repairRuns=0
let clarifiedRun:{child:SessionV2.ID;framePrompt:SessionMessage.ID;planPrompt:SessionMessage.ID;ready:boolean}|undefined,clarifyRuns=0
const repairHost=hostRepair?yield* Effect.gen(function*(){
 const agents=yield* AgentV2.Service
 yield* agents.transform(d=>{for(const id of ['maestro','archie'])d.update(AgentV2.ID.make(id),a=>{a.native=true;a.engine='orchestra'})})
 const location=Location.Service.of({directory:AbsolutePath.make(directory),project:{id:coreProjectID,directory:AbsolutePath.make(directory)}})
 const catalogModel=ModelV2.Info.make({...ModelV2.Info.empty(model.providerID,model.id),api:{type:'aisdk',package:'@ai-sdk/openai',id:model.id}})
 const catalog=Layer.mock(Catalog.Service,{provider:{get:()=>Effect.succeed(undefined),all:()=>Effect.succeed([]),available:()=>Effect.succeed([])},model:{get:()=>Effect.succeed(catalogModel),all:()=>Effect.succeed([catalogModel]),available:()=>Effect.succeed([catalogModel]),default:()=>Effect.succeed(catalogModel),small:()=>Effect.succeed(catalogModel)}})
 const withLocation:Parameters<typeof MaestroBoardPlanningHost.make>[0]['withLocation']=(ref,use)=>ref.directory!==location.directory?Effect.fail('Unexpected repair placement'):use.pipe(Effect.provideService(Location.Service,location),Effect.provideService(AgentV2.Service,agents),Effect.provideService(MaestroSeats.Service,MaestroSeats.make(['archie'])),Effect.provide(catalog))
 const execution:SessionExecution.Interface={...noExec,withRunner:(id,use)=>id!==child&&(!clarifiedRun||(id!==authority&&id!==clarifiedRun.child))?Effect.die('Unexpected planning seat'):Effect.gen(function*(){const runner=yield* SessionRunner.Service;return yield* use(runner)}).pipe(Effect.provide(Layer.mock(SessionRunner.Service,{run:({sessionID,force})=>Effect.gen(function*(){
  if(clarifiedRun&&(sessionID===authority||sessionID===clarifiedRun.child)){
   expect(force).toBe(false);clarifyRuns++
   const permit=yield* BoardPlanningSession.checkRun(db,sessionID),isFrame=sessionID===authority
   expect(permit?.promptID).toBe(isFrame?clarifiedRun.framePrompt:clarifiedRun.planPrompt)
   expect(yield* SessionInput.promoteNextQueued(db,events,sessionID)).toBe(true)
   yield* BoardPlanningSession.checkRun(db,sessionID)
   yield* insertReply(sessionID,SessionMessage.ID.make(permit!.promptID),isFrame?'maestro':'archie',isFrame?['```board-admission',JSON.stringify(clarifiedRun.ready?assessment:{...assessment,unknowns:['Still missing confirmed access'],reason:'Access remains unconfirmed'}),'```'].join('\n'):planText(correctedProposal))
   return
  }
  expect(sessionID).toBe(child);expect(force).toBe(false);repairRuns++
  const permit=yield* BoardPlanningSession.checkRun(db,child);expect(permit?.promptID).toBe(NativeSession.promptID((yield* BoardNativePlanning.inspectRework(services,repair.eventID)).route.intent))
  expect(yield* SessionInput.promoteNextQueued(db,events,child)).toBe(true)
  yield* BoardPlanningSession.checkRun(db,child)
  repairReply=yield* insertReply(child,SessionMessage.ID.make(permit!.promptID),'archie',planText(correctedProposal))
 }).pipe(Effect.orDie)})))}
 return MaestroBoardPlanningHost.make({...services,execution,withLocation,withSettlement:(parent,use)=>parent.id===authority?use(full,publication):Effect.fail('Wrong repair authority')})
}):undefined
if(repairHost){
 const priorInputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)
 const options=yield* withRepairFlags(repairHost.options(coreProjectID,cap.issue!.id))
 expect(options).toMatchObject({availability:'available',preparation:{planningStatus:'not-prepared',authorityStatus:'promoted',admissionOutcome:'READY_TO_DRAFT',startCheckpoint:{dispatchEventID:repair.eventID,expectedRevision:repair.state.revision}}})
 expect(Exit.isFailure(yield* Effect.exit(withRepairFlags(repairHost.startPlanning(coreProjectID,cap.issue!.id,{...repairCheckpoint,expectedRevision:repairCheckpoint.expectedRevision-1}))))).toBe(true)
 expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual(priorInputs);expect(repairRuns).toBe(0)
}
const repairStage=yield* BoardNativePlanning.stageRework(services,repair.eventID)
expect(repairStage.child.id).toBe(child);expect(repairStage.child.model).toEqual(prepared.child.model);expect(repairStage.logical).toEqual(prepared.logical);expect(repairStage.route.intent.body).toContain(repair.receiptID);expect(repairStage.route.intent.body).toContain('Column ordering not specified')
const oldPrompt=NativeSession.promptID(prepared.route.intent),newPrompt=NativeSession.promptID(repairStage.route.intent)
expect(newPrompt).not.toBe(oldPrompt);expect((yield* SessionInput.find(db,oldPrompt))?.promotedSeq).not.toBeUndefined();expect((yield* SessionInput.find(db,newPrompt))?.promotedSeq).toBeUndefined()
expect((yield* BoardNativePlanning.stageRework(services,repair.eventID)).admitted.id).toBe(newPrompt)
expect(Exit.isFailure(yield* Effect.exit(sessions.prompt({sessionID:child,id:oldPrompt,prompt:{text:prepared.route.intent.body},delivery:'queue',resume:false})))).toBe(true)
expect(Exit.isFailure(yield* Effect.exit(sessions.prompt({sessionID:child,id:newPrompt,prompt:{text:'forged feedback'},delivery:'queue',resume:false})))).toBe(true)
expect(Exit.isFailure(yield* Effect.exit(sessions.resume(child)))).toBe(true)
const repairedProposal=correctedProposal
const repaired=repairHost?yield* Effect.gen(function*(){
 const result=yield* withRepairFlags(repairHost.startPlanning(coreProjectID,cap.issue!.id,repairCheckpoint))
 expect(result).toMatchObject({kind:'plan-ready',dispatchEventID:repair.eventID,revision:repair.state.revision});expect(repairRuns).toBe(1)
 expect(yield* withRepairFlags(repairHost.startPlanning(coreProjectID,cap.issue!.id,repairCheckpoint))).toEqual(result);expect(repairRuns).toBe(1)
 if(!repairReply)return yield* Effect.die('Controlled repair reply missing')
 return repairReply
}):yield* Effect.gen(function*(){expect(yield* SessionInput.promoteNextQueued(db,events,child)).toBe(true);return yield* insertReply(child,newPrompt,'archie',planText(repairedProposal))})
const nextPlan=yield* BoardNativePlanning.settlePlanning(full,publication,repair.eventID)
expect(nextPlan.state.column).toBe('lucy-plan');expect(nextPlan.planRef).not.toBe(initial.planRef)
const nextRevision=yield* GovernanceRecordsV2.readWorkflowRevision(db,nextPlan.planRef)
expect(nextRevision.admissionMessageID).toBe(admission.id);expect(nextRevision.upstreamAttribution).toMatchObject({authorSessionID:child,authorMessageID:repaired.id,logicalTaskID:prepared.logical.taskId,dispatch:{eventID:repair.eventID,promptID:newPrompt}})
yield* WorkflowAdmissionV2.upstream(services,nextRevision)
expect((yield* sessions.list()).filter(x=>x.parentID===authority&&x.agent==='archie')).toHaveLength(1)
const nextSeq=yield* pin(nextPlan.eventID)
const newPublic=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,nextSeq)
expect(newPublic).toMatchObject({kind:'verified',planRef:nextPlan.planRef,review:{status:'pending'}})
if(newPublic.kind!=='verified')return yield* Effect.die('New exact plan missing')
expect(newPublic.sections.find(s=>s.title==='Success Criteria')?.body).toContain('specified order')
if(tasksV2){
 expect(newPublic.tasks?.map(t=>t.id)).toEqual(firstPublic.tasks?.map(t=>t.id))
 expect(newPublic.tasks?.map(t=>t.definitionStatus)).toEqual(['proposed','proposed'])
 const a=initial.state.taskGraph,b=nextPlan.state.taskGraph
 if(!a||!b)return yield* Effect.die('Expected immutable graph revisions')
 expect(a.validationRef).not.toBe(b.validationRef);expect(a.workCardHash).not.toBe(b.workCardHash)
 expect(a.tasks.map(t=>[t.id,t.dependsOn])).toEqual(b.tasks.map(t=>[t.id,t.dependsOn]))
 expect(a.tasks[0]!.definitionHash).toBe(b.tasks[0]!.definitionHash)
 if(tasksV3)expect(a.tasks.map(t=>t.executionBindingHash)).toEqual(b.tasks.map(t=>t.executionBindingHash))
 expect(a.tasks[1]!.definitionHash).not.toBe(b.tasks[1]!.definitionHash)
 expect(newPublic.tasks?.map(t=>t.executionReadiness)).toEqual(['awaiting-plan-review','awaiting-plan-review'])
 expect(newPublic.tasks?.find(t=>t.key==='export')?.goal).toBe('Export rows in explicit column order')
 expect(newPublic.tasks?.find(t=>t.key==='export')?.sections.find(x=>x.title==='Success Criteria')?.body).toContain('specified order')
}else expect(newPublic.tasks).toBeNull()

expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,firstSeq)).toEqual(firstPublic)
expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,fixSeq)).toEqual(fixedPublic)

// Controlled second reviewer/analyzer only: actual native APPROVE receipt in fixture, not real sandbox qualification.
// The real host already committed plan-ready; its exact replay deliberately
// omits the fresh-only validationRef. The independently verified plan read
// and immutable Task graph both bind the same actual validation.
const repairValidationRef="validationRef" in nextPlan?nextPlan.validationRef:repairHost?newPublic.readiness.validationID:undefined
if(!repairValidationRef)return yield* Effect.die("Exact repaired plan validation reference missing")
if(repairHost)expect(nextPlan.state.taskGraph?.validationRef===repairValidationRef).toBe(true)
const newValidation=yield* GovernanceRecordsV2.readValidation(db,EventV2.ID.make(repairValidationRef))
if(!newValidation)return yield* Effect.die("Second exact validation missing")
if(tasksV3){if(nextRevision.revision!=='v4')return yield* Effect.die('Expected actual repaired V4 revision');expect(nextRevision.wpAcceptancePin).toEqual(BoardNative.makeWPAcceptancePin(reviewedPolicy));expect(newPublic.wpAcceptancePin).toEqual(nextRevision.wpAcceptancePin);expect(newValidation.checks.map(c=>c.id).join(',')).toBe(BoardNative.boardPlanGateCheckIDs('tasks-v3',nextRevision.wpAcceptancePin));expect(BoardNative.wpAcceptanceValidationMatches(nextRevision,newValidation)).toBe(true)}

reviewValidation=newValidation;reviewWorkCard=newValidation.workCard;reviewVerdict="APPROVE"
const seededApproval=yield* BoardNativeReview.request(reviewSvc,{eventID:nextPlan.eventID,validationRecordID:newValidation.id,model:reviewModel,tier:"quick"})
expect(seededApproval.disposition).toBe('pass');if(seededApproval.disposition!=='pass')return yield* Effect.die('Exact controlled approval required')
const approvalDrains=repairDrains,approvalInputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)
const approvedDTO=yield* reconcileReview(nextPlan);expect(approvedDTO).toMatchObject({kind:'plan-review-recorded',disposition:'pass',receiptID:seededApproval.receiptID})
const approved=yield* BoardNativeReview.readRecordedPlanOutcome(full,yield* BoardNativeReview.recordedPlanSource(full,reviewScope(nextPlan)))
if(!approved||approved.disposition!=="pass"||!("state" in approved))return yield* Effect.die("Expected controlled native approval")
expect(yield* reconcileReview(initial)).toEqual(repairDTO);expect(yield* reconcileReview(nextPlan)).toEqual(approvedDTO)
expect(repairDrains).toBe(approvalDrains);expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual(approvalInputs)
expect(approved.state.mandate).toBeUndefined()
expect(approved.state.column).toBe("backend");expect(approved.actor.sessionID).not.toBe(repair.actor.sessionID)
if(!tasksV3){expect(Exit.isFailure(yield* Effect.exit(setPolicy(-1,ownerSelection)))).toBe(true);expect((yield* board.nativeState('PLN',cap.issue!.number))?.column).toBe('backend')}
const passSeq=yield* pin(approved.eventID)
const approvedPublic=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,passSeq)
expect(approvedPublic).toMatchObject({kind:"verified",planRef:nextPlan.planRef,review:{status:"recorded-approval",receiptID:approved.receiptID,findings:[]}})
// Same existing focused, controlled fixture: a different captured WP needs
// material clarification. The actual stored assessment, not a UI guess, is
// returned by the read-only normal planning options and cannot authorize work.
if(repairHost){
 const clarifying=yield* board.nativeCapture(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),title:'CSV delivery requiring access',body:'CSV export requiring the destination schema',epic:null})
 if(!clarifying.issue)return yield* Effect.die('Missing controlled clarification WP')
 const staged=yield* BoardNativePlanning.stage(services,{boardProjectID:snap.project.id,issueID:clarifying.issue.id,captureActivityID:clarifying.activity,authoritySessionID:authority,model,planningMethod:'tasks-v2'})
 const frame=yield* BoardNativeAdmission.stageAuthority(services,staged.route.intent.eventID)
 expect(yield* SessionInput.promoteNextQueued(db,events,authority)).toBe(true)
 const materialAssessment={...assessment,unknowns:['Missing destination schema','Missing API access'],reason:'Required destination information is absent'}
 yield* insertReply(authority,frame.messageID,'maestro',['```board-admission',JSON.stringify(materialAssessment),'```'].join('\n'))
 const admitted=yield* BoardNativeAdmission.settle(services,staged.route.intent.eventID)
 expect(admitted.record.outcome).toBe('CLARIFY')
 const prior=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)
 const nativeOptions=yield* withRepairFlags(repairHost.options(coreProjectID,clarifying.issue.id))
 expect(nativeOptions).toMatchObject({availability:'available',preparation:{authorityInputID:frame.messageID,authorityStatus:'promoted',admissionOutcome:'CLARIFY',admissionClarification:{receiptID:admitted.id,reason:'material-blocker',explanation:materialAssessment.reason,unknowns:materialAssessment.unknowns}}})
 const held=yield* withRepairFlags(repairHost.startPlanning(coreProjectID,clarifying.issue.id,{projectID:snap.project.id,dispatchEventID:staged.route.intent.eventID,expectedRevision:staged.route.scope.revision}))
 expect(held).toMatchObject({kind:'admission-recorded',outcome:'CLARIFY',receiptID:admitted.id});expect(repairRuns).toBe(1)
 expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual(prior)
 expect((yield* SessionInput.find(db,NativeSession.promptID(staged.route.intent)))?.promotedSeq).toBeUndefined()
 expect((yield* board.nativeState('PLN',clarifying.issue.number))?.column).toBe('archie-plan')
 const checkpoint=nativeOptions.preparation?.clarifyCheckpoint
 if(!checkpoint)return yield* Effect.die('Exact owner clarification checkpoint missing')
 const clarifyInput={projectID:snap.project.id,...checkpoint,clarification:'Destination schema: id,name in that order. The fixture access is confirmed.'}
 const clarify=(input:typeof clarifyInput)=>withRepairFlags(repairHost.clarify(coreProjectID,clarifying.issue!.id,input))
 expect(Exit.isFailure(yield* Effect.exit(clarify({...clarifyInput,priorReceiptID:admission.id})))).toBe(true)
 expect(Exit.isFailure(yield* Effect.exit(clarify({...clarifyInput,expectedRevision:checkpoint.expectedRevision-1})))).toBe(true)
 expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual(prior)
 const reframe=yield* clarify(clarifyInput)
 expect(reframe).toMatchObject({kind:'admission-clarified',priorReceiptID:admitted.id,revision:checkpoint.expectedRevision+1})
 expect(yield* clarify(clarifyInput)).toEqual(reframe)
 expect(Exit.isFailure(yield* Effect.exit(clarify({...clarifyInput,clarification:'Different clarification'})))).toBe(true)
 expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual(prior)
 const after=yield* board.nativeState('PLN',clarifying.issue.number)
 expect(after).toMatchObject({column:'archie-plan',revision:reframe.revision,bindings:{},reservedSeats:{}})
 expect(after?.planRef).toBeUndefined();expect(clarifyRuns).toBe(0)
 expect((yield* board.nativeJournal(coreProjectID,clarifying.issue.id)).entries.filter(e=>e.kind==='admission-clarified')).toMatchObject([{id:reframe.eventID,text:clarifyInput.clarification,receiptRef:admitted.id}])
 expect(yield* BoardNativeAdmission.readRecorded(services,staged.route.intent.eventID)).toEqual(admitted)
 expect(Exit.isFailure(yield* Effect.exit(withRepairFlags(repairHost.startPlanning(coreProjectID,clarifying.issue.id,{projectID:snap.project.id,dispatchEventID:staged.route.intent.eventID,expectedRevision:staged.route.scope.revision}))))).toBe(true)
 expect(Exit.isFailure(yield* Effect.exit(sessions.resume(staged.child.id)))).toBe(true)
 expect(Exit.isFailure(yield* Effect.exit(BoardPlanningSession.checkPrompt(db,{sessionID:staged.child.id,messageID:NativeSession.promptID(staged.route.intent),prompt:Prompt.make({text:staged.route.intent.body}),delivery:'queue',resume:false})))).toBe(true)
 const stageInput={projectID:snap.project.id,authoritySessionID:authority}
 const fresh=yield* withRepairFlags(repairHost.stage(coreProjectID,clarifying.issue.id,stageInput))
 expect(fresh.sessionID).not.toBe(staged.child.id);expect(fresh.dispatchEventID).not.toBe(staged.route.intent.eventID);expect(fresh.authorityInputID).not.toBe(frame.messageID);expect(fresh.status).toBe('queued');expect(fresh.admissionOutcome).toBeNull()
 expect(yield* withRepairFlags(repairHost.stage(coreProjectID,clarifying.issue.id,stageInput))).toEqual(fresh)
 for(const id of [fresh.inputID,fresh.authorityInputID]){
  const row=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.id,SessionMessage.ID.make(id))).get().pipe(Effect.orDie)
  expect(row?.wake_requested).toBe(false);expect(row?.promoted_seq).toBeNull();expect(JSON.stringify(row?.prompt)).toContain(clarifyInput.clarification)
 }
 expect(Exit.isFailure(yield* Effect.exit(BoardNativeAdmission.verifyForDispatch(services,fresh.dispatchEventID,admitted.id)))).toBe(true)
 expect(clarifyRuns).toBe(0)
 const current=yield* withRepairFlags(repairHost.options(coreProjectID,clarifying.issue.id)),start=current.preparation?.startCheckpoint
 if(!start)return yield* Effect.die('Fresh prepared checkpoint missing')
 clarifiedRun={child:SessionV2.ID.make(fresh.sessionID),framePrompt:SessionMessage.ID.make(fresh.authorityInputID),planPrompt:SessionMessage.ID.make(fresh.inputID),ready:false}
 const runInput={projectID:snap.project.id,...start}
 const heldAgain=yield* withRepairFlags(repairHost.startPlanning(coreProjectID,clarifying.issue.id,runInput))
 expect(heldAgain).toMatchObject({kind:'admission-recorded',outcome:'CLARIFY',dispatchEventID:fresh.dispatchEventID})
 expect(clarifyRuns).toBe(1);expect(yield* withRepairFlags(repairHost.startPlanning(coreProjectID,clarifying.issue.id,runInput))).toEqual(heldAgain);expect(clarifyRuns).toBe(1)
 const round2=(yield* withRepairFlags(repairHost.options(coreProjectID,clarifying.issue.id))).preparation?.clarifyCheckpoint
 if(!round2)return yield* Effect.die('Second exact CLARIFY missing')
 const nextClarification={projectID:snap.project.id,...round2,clarification:'Access evidence is available in the fixture project.'}
 const reframe2=yield* clarify(nextClarification);expect(reframe2.priorReceiptID).not.toBe(admitted.id)
 expect(yield* clarify(clarifyInput)).toEqual(reframe);expect(yield* clarify(nextClarification)).toEqual(reframe2)
 const next=yield* withRepairFlags(repairHost.stage(coreProjectID,clarifying.issue.id,stageInput))
 expect(next.sessionID).not.toBe(fresh.sessionID);expect(next.dispatchEventID).not.toBe(fresh.dispatchEventID)
 expect((yield* SessionInput.find(db,SessionMessage.ID.make(fresh.inputID)))?.promotedSeq).toBeUndefined()
 for(const id of [next.inputID,next.authorityInputID]){
  const row=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.id,SessionMessage.ID.make(id))).get().pipe(Effect.orDie)
  expect(row?.wake_requested).toBe(false);expect(row?.promoted_seq).toBeNull();expect(JSON.stringify(row?.prompt)).toContain(clarifyInput.clarification);expect(JSON.stringify(row?.prompt)).toContain(nextClarification.clarification)
 }
 const nextStart=(yield* withRepairFlags(repairHost.options(coreProjectID,clarifying.issue.id))).preparation?.startCheckpoint
 if(!nextStart)return yield* Effect.die('Second prepared checkpoint missing')
 clarifiedRun={child:SessionV2.ID.make(next.sessionID),framePrompt:SessionMessage.ID.make(next.authorityInputID),planPrompt:SessionMessage.ID.make(next.inputID),ready:true}
 const nextRunInput={projectID:snap.project.id,...nextStart}
 const planned=yield* withRepairFlags(repairHost.startPlanning(coreProjectID,clarifying.issue.id,nextRunInput))
 expect(planned).toMatchObject({kind:'plan-ready',dispatchEventID:next.dispatchEventID})
 expect(clarifyRuns).toBe(3);expect(yield* withRepairFlags(repairHost.startPlanning(coreProjectID,clarifying.issue.id,nextRunInput))).toEqual(planned);expect(clarifyRuns).toBe(3)
 const latest=yield* BoardNativeAdmission.verifyForDispatch(services,next.dispatchEventID)
 expect(latest.id).not.toBe(admitted.id);expect(latest.record.outcome).toBe('READY_TO_DRAFT')
 expect((yield* SessionInput.find(db,NativeSession.promptID(staged.route.intent)))?.promotedSeq).toBeUndefined()
 expect((yield* board.nativeState('PLN',clarifying.issue.number))?.column).toBe('lucy-plan')
 expect((yield* board.nativeJournal(coreProjectID,clarifying.issue.id)).entries.filter(e=>e.kind==='result')).toHaveLength(1)
}
return {tasksV2,approvedPublic,approved,nextPlan,authority,board,cap,newValidation,full,models,placementPorts,directory,coreProjectID,authorityRace,tasksV3,delegated,ownerReceipt,campaignReceipt,db,get repairDrains(){return repairDrains},set repairDrains(value){repairDrains=value},managed,setPolicy,ownerSelection,requiredCases,events,sessions,store,planReader,passSeq,prepareOnly,qualification,nextRevision,snap,publication,initial,planServices,port,services,appendAssistant,database,entries,policyDrift,cli,reviewModel,processes,skills,pinnedFile,reviewedPolicy,firstSeq,firstPublic,fixSeq,fixedPublic,nextSeq,newPublic}
})
export type Prepared=NonNullable<Effect.Success<ReturnType<typeof prepare>>>
export const runPhase=(...args:Parameters<typeof prepare>)=>Effect.gen(function*(){const __next=yield* prepare(...args);if(!__next)return;const {tasksV2,approvedPublic,approved,nextPlan,authority,board,cap,newValidation,full,models,placementPorts,directory,coreProjectID,authorityRace,tasksV3,delegated,ownerReceipt,campaignReceipt,db,managed,setPolicy,ownerSelection,requiredCases,events,sessions,store,planReader,passSeq,prepareOnly,qualification,nextRevision,snap,publication,initial,planServices,port,services,appendAssistant,database,entries,policyDrift,cli,reviewModel,processes,skills,pinnedFile,reviewedPolicy,firstSeq,firstPublic,fixSeq,fixedPublic,nextSeq,newPublic}=__next

 if(qualification!=='repair-proof'&&tasksV2&&approvedPublic.kind==="verified"){
 if(tasksV3&&delegated&&!authorityRace&&!prepareOnly&&qualification!=='admission-matrix'){
  if(qualification==='root-evidence-matrix'){if(!(yield* runRootMatrix(__next)))return}
  else if(qualification==='task-repair-proof'){if(!(yield* runTaskRepair(__next)))return}
  else if(!(yield* runFreshChain(__next)))return
 }
 else if(!(yield* runChild(__next)))return
}

expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,firstSeq)).toEqual(firstPublic)
if(fixSeq!==undefined)expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,fixSeq)).toEqual(fixedPublic)
else expect(fixedPublic).toBeUndefined()
expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,nextSeq)).toEqual(newPublic)


})
