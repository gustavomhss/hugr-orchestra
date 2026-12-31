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
import { DateTime, Effect, Exit, Layer, Option, Schema, Scope, Stream } from "effect"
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
import type {Prepared as PriorPrepared} from './v2-board-formal-chain'
import {runMatrix as runMatrixRoot} from './v2-board-formal-lucy'
import {runPhase as runHappyRoot} from './v2-board-formal-lucy-happy'
import {recordReview,repairRound,acceptRepair} from './v2-board-formal-task-repair'
export const prepare=(__incoming:PriorPrepared,...__args:Parameters<Parameters<typeof withTaskRunner>[2]>)=>Effect.gen(function*(){
const {stageSvc,denied,toolChild,toolRequest,board,cap,base,coreProjectID,db,toolDirectory,relay,snap,dependent,planReader,approvedFile,fileText,foreignFile,directory,placementPorts,toolPlacement,toolMandate,cli,authorityWriter,reviewModel,sessions,models,authority,store,events,processes,newValidation,runInput,toolReserved,full,skills,database,approved,policyDrift,env,arm,port,svcTask,managed,taskExec,armServices,pinnedFile,reviewedPolicy,services,ownerSelection,requiredCases,setPolicy,ownerReceipt,campaignReceipt}=__incoming
const [runner,execution]=__args


    const op={...stageSvc,execution}
    expect(yield* denied(runner.run({sessionID:toolChild.child.id,force:false}))).toBe(true)
    expect(yield* denied(BoardNativeTaskMandate.recordLocalExecution(stageSvc,toolRequest))).toBe(true);expect(__incoming.toolCalls).toBe(0)
    const lostTurn={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='task-turn-recorded'?Effect.die('controlled lost local outcome seal'):board.nativeCommandWithHost(req,actor,ports)}
    const started=Date.now()
    expect(yield* denied(BoardNativeTaskMandate.runLocalExecution({...op,board:lostTurn},toolRequest))).toBe(true);expect(__incoming.toolCalls).toBe(2)
    expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe('queued')
    const oldThrough=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!,pendingBefore=yield* SessionInput.find(db,toolChild.bound.origin.promptID)
    expect(pendingBefore?.promotedSeq).toBeDefined()
    const queueJournal=yield* board.nativeJournal(coreProjectID,cap.issue!.id),q=queueJournal.entries.find(e=>e.kind==='task-queued'&&e.receiptRef===toolChild.bound.origin.promptID)
    const queueRun=(yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]
    if(!q||!queueRun||queueRun.phase!=='queued')return yield* Effect.die('Exact queued turn required')
    const withChild:BoardNativeTaskPreparation.Ports['withChild']=(dir,use)=>Effect.gen(function*(){expect(dir).toBe(toolDirectory);return yield* use(relay)})
    const recPorts={...stageSvc,withChild},recInput={projectID:snap.project.id,taskID:base.taskID,queueEventID:q.id,expectedTaskRevision:queueRun.revision}
    const reconcile=(i=recInput)=>BoardNativeTaskPreparation.reconcileTask(recPorts,coreProjectID,cap.issue!.id,i)
    expect(yield* denied(reconcile({...recInput,queueEventID:'evt_missing_queue'}))).toBe(true)
    expect(yield* denied(reconcile({...recInput,expectedTaskRevision:queueRun.revision+1}))).toBe(true)
    expect(yield* denied(reconcile({...recInput,taskID:dependent!.id}))).toBe(true)
    yield* board.settings('PLN',{budget_usd:0,reason:'Recorded Task cap'},'owner')
    expect(yield* denied(reconcile())).toBe(true)
    yield* board.settings('PLN',{budget_usd:null,reason:'Restore recorded Task fixture'},'owner')
    const composed=yield* reconcile();expect(composed).toMatchObject({kind:'task-turn-recorded',status:'recorded-ungraded',queueEventID:q.id,taskID:base.taskID,sessionID:toolChild.child.id})
    expect(yield* reconcile()).toEqual(composed);expect(__incoming.toolCalls).toBe(2)
    const receipt=yield* BoardNativeTaskMandate.recordLocalExecution(stageSvc,toolRequest)
    expect(receipt.eventID).toBe(composed.eventID)
    if(receipt.status!=='recorded-ungraded')return yield* Effect.die('Expected exact recorded local result')
    expect(yield* BoardNativeTaskMandate.recordLocalExecution(stageSvc,toolRequest)).toEqual(receipt)
    expect(yield* SessionInput.find(db,toolChild.bound.origin.promptID)).toEqual(pendingBefore)
    expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,oldThrough)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'queued'},{executionReadiness:'waiting-for-closure'}]})
    expect(__incoming.toolCalls).toBe(2)
    console.log('G2Z native controlled local run wall ms',Date.now()-started)
    expect(receipt.status).toBe('recorded-ungraded');expect(__incoming.toolCalls).toBe(2)
    expect(yield* Effect.promise(()=>fs.readFile(approvedFile,'utf8'))).toBe(fileText)
    expect(yield* Effect.promise(()=>fs.stat(foreignFile).then(()=>true,()=>false))).toBe(false)
    expect(yield* Effect.promise(()=>fs.stat(path.join(directory,'src/schema/contract.txt')).then(()=>true,()=>false))).toBe(false)
    expect((yield* placementPorts.git.history.head((yield* placementPorts.git.repo.discover(AbsolutePath.make(toolDirectory)))!))).toBe(toolPlacement.placement.baseSHA)
    const recorded=(yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]
    expect(recorded?.phase).toBe('turn-recorded')
    expect(recorded?.turn?.receipt.continuations?.[0]?.tools.map(x=>[x.callID,x.outcome]).sort()).toEqual([['foreign-write','failed'],['schema-write','succeeded']])
    expect(yield* BoardNativeTaskMandate.runLocalExecution(op,toolRequest)).toEqual(receipt);expect(__incoming.toolCalls).toBe(2)
    const candidate=yield* BoardNativeTaskMandate.inspectTaskCandidate(op,toolRequest)
    expect(candidate).toMatchObject({baseSHA:toolPlacement.placement.baseSHA,worktree:toolDirectory,changedPaths:['src/schema/contract.txt'],turnEventID:receipt.eventID})
    expect(candidate.tree).not.toBe(candidate.baseSHA);expect(candidate.sha256).toHaveLength(64)
    expect((yield* relay.currentStep(toolChild.bound.token,toolChild.bound.binding,toolDirectory)).ledgerSeq).toBe(-1)
    const old=fileText;yield* Effect.promise(()=>fs.writeFile(approvedFile,old+'test-only new bytes'))
    expect((yield* BoardNativeTaskMandate.inspectTaskCandidate(op,toolRequest)).tree).not.toBe(candidate.tree)
    yield* Effect.promise(()=>fs.writeFile(approvedFile,old))
    expect((yield* BoardNativeTaskMandate.inspectTaskCandidate(op,toolRequest)).tree).toBe(candidate.tree)
    // Disposable fixture-only external interference: a foreign sibling change cannot become a Task candidate.
    yield* Effect.promise(async()=>{await fs.mkdir(path.dirname(foreignFile),{recursive:true});await fs.writeFile(foreignFile,'foreign fixture bytes')})
    expect(yield* denied(BoardNativeTaskMandate.inspectTaskCandidate(op,toolRequest))).toBe(true)
    expect(yield* Effect.promise(()=>fs.readFile(foreignFile,'utf8'))).toBe('foreign fixture bytes')
    yield* Effect.promise(()=>fs.unlink(foreignFile))
    expect((yield* BoardNativeTaskMandate.inspectTaskCandidate(op,toolRequest)).tree).toBe(candidate.tree)
    const beforeCandidate=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!
    const ref=BoardNative.taskCandidateRef({boardProjectID:snap.project.id,issueID:cap.issue!.id,taskID:base.taskID,mandateID:toolMandate.id,turnEventID:receipt.eventID})
    const targetGit=Effect.fnUntraced(function*(args:string[]){const x=yield* cli.run(args,{cwd:toolDirectory});return x})
    const indexPath=(yield* targetGit(['rev-parse','--path-format=absolute','--git-path','index'])).text().trim()
    const beforeIndex=yield* Effect.promise(()=>fs.readFile(indexPath))
    const loseCandidate={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='task-candidate-recorded'?Effect.die('controlled lost candidate checkpoint'):board.nativeCommandWithHost(req,actor,ports)}
    expect(yield* denied(BoardNativeTaskMandate.freezeTaskCandidate({...op,board:loseCandidate},toolRequest))).toBe(true)
    expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe('turn-recorded')
    expect((yield* targetGit(['--no-replace-objects','rev-parse','--verify',ref])).text().trim()).toBe(candidate.tree)
    yield* Effect.promise(()=>fs.writeFile(approvedFile,old+'replacement candidate'))
    expect(yield* denied(BoardNativeTaskMandate.freezeTaskCandidate(op,toolRequest))).toBe(true)
    expect((yield* targetGit(['--no-replace-objects','rev-parse','--verify',ref])).text().trim()).toBe(candidate.tree)
    yield* Effect.promise(()=>fs.writeFile(approvedFile,old))
    const state=(yield* board.nativeState('PLN',cap.issue!.number))!,r=state.taskRuns![base.taskID]!
    const badAction={kind:'task-candidate-recorded' as const,taskID:base.taskID,expectedTaskRevision:r.revision,planRef:toolRequest.planRef,mandateID:r.mandateID,sessionID:toolChild.child.id,position:candidate.position,receipt:{turnEventID:'evt_forged_turn',placementEventID:toolPlacement.placement.placementEventID,baseSHA:candidate.baseSHA,tree:candidate.tree,sha256:candidate.sha256,changedPaths:candidate.changedPaths,artifactRef:ref}}
    expect(yield* denied(board.nativeCommandWithHost({project:'PLN',number:cap.issue!.number,commandID:'task-candidate-recorded-'+r.mandateID,expectedRevision:state.revision,action:badAction},authorityWriter,{verify:()=>Effect.fail(new Board.RefusedError({message:'No result'})),verifyTask:()=>Effect.succeed(badAction)}))).toBe(true)
    const frozen=yield* BoardNativeTaskMandate.freezeTaskCandidate(op,toolRequest)
    expect(frozen).toMatchObject({status:'candidate-recorded',receipt:{turnEventID:receipt.eventID,tree:candidate.tree,sha256:candidate.sha256,artifactRef:ref}})
    expect(yield* BoardNativeTaskMandate.freezeTaskCandidate(op,toolRequest)).toEqual(frozen)
    expect(yield* BoardNativeTaskMandate.verifyFrozenTaskCandidate(op,toolRequest)).toEqual(frozen)
    const journal=yield* board.nativeJournal(coreProjectID,cap.issue!.id)
    expect(journal.entries.filter(e=>e.kind==='task-candidate-recorded')).toHaveLength(1)
    expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,beforeCandidate)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'turn-recorded'},{executionReadiness:'waiting-for-closure'}]})
    expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,journal.through!)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'candidate-recorded',taskCandidate:{eventID:frozen.eventID,receipt:frozen.receipt}},{executionReadiness:'waiting-for-closure'}]})
    expect((yield* targetGit(['update-ref','--no-deref',ref,candidate.baseSHA,candidate.tree])).exitCode).toBe(0)
    expect(yield* denied(BoardNativeTaskMandate.verifyFrozenTaskCandidate(op,toolRequest))).toBe(true)
    expect(yield* denied(BoardNativeTaskMandate.freezeTaskCandidate(op,toolRequest))).toBe(true)
    expect((yield* targetGit(['update-ref','--no-deref',ref,candidate.tree,candidate.baseSHA])).exitCode).toBe(0)
    expect((yield* targetGit(['update-ref','--no-deref','-d',ref,candidate.tree])).exitCode).toBe(0)
    expect(yield* denied(BoardNativeTaskMandate.freezeTaskCandidate(op,toolRequest))).toBe(true)
    expect((yield* targetGit(['show-ref','--verify','--quiet',ref])).exitCode).toBe(1)
    // Test-only repair of known fixture ref, not a product retry or overwrite.
    expect((yield* targetGit(['update-ref','--no-deref',ref,candidate.tree,'0'.repeat(candidate.tree.length)])).exitCode).toBe(0)
    expect(yield* BoardNativeTaskMandate.verifyFrozenTaskCandidate(op,toolRequest)).toEqual(frozen)
    expect(yield* Effect.promise(()=>fs.readFile(indexPath))).toEqual(beforeIndex)
    expect(__incoming.toolCalls).toBe(2);expect((yield* relay.currentStep(toolChild.bound.token,toolChild.bound.binding,toolDirectory)).ledgerSeq).toBe(-1)
    const beforeReview=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!
    const reviewRequest={...toolRequest,reviewModel},reviewOp={...op,sessions,models}
    const lead=SessionV2.ID.make(BoardNative.taskReviewSessionID(frozen.eventID,reviewModel))
    const beforeLucy=(yield* sessions.list()).filter(c=>c.parentID===authority&&c.agent==='lucy').length
    const rawCreate={id:lead,parentID:authority,agent:AgentV2.ID.make('lucy'),model:reviewModel,location:(yield* store.get(authority))!.location}
    expect(yield* denied(sessions.create(rawCreate,{inheritParentPlacement:true}))).toBe(true)
    expect(yield* denied(sessions.create(rawCreate,{inheritParentPlacement:true,beforeCommit:Effect.void}))).toBe(true)
    const lostReview={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='task-review-bind'?Effect.die('controlled lost Task reviewer binding'):board.nativeCommandWithHost(req,actor,ports)}
    expect(yield* denied(BoardNativeTaskMandate.prepareTaskReview({...reviewOp,board:lostReview},reviewRequest))).toBe(true)
    expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe('candidate-recorded')
    expect((yield* sessions.list()).filter(c=>c.parentID===authority&&c.agent==='lucy')).toHaveLength(beforeLucy+1)
    const leadScope={boardProjectID:snap.project.id,issueID:cap.issue!.id,taskID:base.taskID,mandateID:toolRequest.mandateID,candidateEventID:frozen.eventID}
    const pinned=yield* BoardReviewSession.taskLeadReservation(db,leadScope)
    if(!pinned)return yield* Effect.die('Original Task review lead reservation missing')
    expect(pinned.data.sessionID).toBe(lead);expect(pinned.data.model).toEqual(reviewModel)
    const alt=SessionV2.ID.make(BoardNative.taskReviewSessionID(frozen.eventID,model))
    const deniedAlternate=yield* Effect.exit(BoardReviewSession.reserve(db,events,{...pinned.data,sessionID:alt,leadSessionID:alt,model}))
    expect(Exit.isFailure(deniedAlternate)).toBe(true)
    if(Exit.isFailure(deniedAlternate))expect(String(deniedAlternate.cause)).toContain('BOARD_TASK_REVIEW_LEAD_ALREADY_RESERVED')
    expect(yield* store.get(alt)).toBeUndefined();expect(yield* BoardReviewSession.taskLeadReservation(db,leadScope)).toEqual(pinned)
    expect(yield* denied(BoardNativeTaskMandate.prepareTaskReview(reviewOp,{...reviewRequest,reviewModel:model}))).toBe(true)
    expect((yield* sessions.list()).filter(c=>c.parentID===authority&&c.agent==='lucy')).toHaveLength(beforeLucy+1)
    const oldPolicy=yield* models.get(authority),backendOnly={mode:'allowlist' as const,models:[{providerID:model.providerID,id:model.id}]};let narrowed=0
    const raceReviewBoard={...board,nativeCommandWithHost:(cmd:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>cmd.action.kind==='task-review-bind'?board.nativeCommandWithHost(cmd,actor,{...ports,verifyTask:(req,a,state)=>ports.verifyTask!(req,a,state).pipe(Effect.tap(()=>models.set(authority,backendOnly).pipe(Effect.tap(()=>Effect.sync(()=>{narrowed++})),Effect.orDie))) }):board.nativeCommandWithHost(cmd,actor,ports)}
    expect(yield* denied(BoardNativeTaskMandate.prepareTaskReview({...reviewOp,board:raceReviewBoard},reviewRequest))).toBe(true)
    expect(narrowed).toBe(1);expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe('candidate-recorded');expect(yield* BoardReviewSession.taskLeadReservation(db,leadScope)).toEqual(pinned)
    yield* models.set(authority,oldPolicy)
    const review=yield* BoardNativeTaskMandate.prepareTaskReview(reviewOp,reviewRequest)
    expect(review).toMatchObject({status:'review-bound',reviewerSessionID:lead,candidateEventID:frozen.eventID,model:reviewModel})
    expect(yield* BoardNativeTaskMandate.prepareTaskReview(reviewOp,reviewRequest)).toEqual(review)
    const reviewer=yield* store.get(lead)
    expect<unknown>(reviewer?.location.directory).toBe(directory);expect<unknown>(reviewer?.agent).toBe('lucy');expect(reviewer?.parentID).toBe(authority)
    expect((yield* sessions.list()).filter(c=>c.parentID===authority&&c.agent==='lucy')).toHaveLength(beforeLucy+1)
    expect(yield* denied(BoardNativeTaskMandate.prepareTaskReview(reviewOp,{...reviewRequest,reviewModel:model}))).toBe(true)
    expect(yield* denied(sessions.prompt({sessionID:lead,prompt:{text:'forged raw review'},delivery:'queue',resume:false}))).toBe(true)
    expect(yield* denied(sessions.resume(lead))).toBe(true);expect(yield* denied(sessions.switchModel({sessionID:lead,model}))).toBe(true);expect(yield* denied(sessions.setPermission({sessionID:lead,permission:[]}))).toBe(true)
    const turnKey='fixture-raw-task-review',promptID=BoardReviewSession.promptID(lead,turnKey),rawPrompt={text:'exact authorized but host stage unavailable'}
    yield* BoardReviewSession.authorize(db,events,{sessionID:lead,promptID,turnKey,prompt:Prompt.make(rawPrompt),finish:false})
    expect(yield* denied(sessions.prompt({id:promptID,sessionID:lead,prompt:rawPrompt,delivery:'queue',resume:false},{beforeCommit:Effect.void,beforeReconcile:Effect.void}))).toBe(true)
    expect(yield* sessions.context(lead)).toHaveLength(0);expect(yield* SessionInput.find(db,promptID)).toBeUndefined()
    const reviewJournal=yield* board.nativeJournal(coreProjectID,cap.issue!.id)
    expect(reviewJournal.entries.filter(e=>e.kind==='task-review-bind')).toHaveLength(1)
    expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,beforeReview)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'candidate-recorded'},{executionReadiness:'waiting-for-closure'}]})
    expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,reviewJournal.through!)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'review-bound',taskReview:{eventID:review.eventID,candidateEventID:frozen.eventID,reviewerSessionID:lead,model:reviewModel}},{executionReadiness:'waiting-for-closure'}]})
    yield* Effect.promise(()=>fs.writeFile(approvedFile,old+'review candidate drift'))
    yield* Effect.scoped(Effect.gen(function*(){
     const scratch=yield* ReviewScratch.create({worktree:toolDirectory,revision:frozen.receipt.tree})
     expect(scratch.revision).toBe(frozen.receipt.tree);expect(ReviewScratch.pristine(scratch,frozen.receipt.tree)).toBe(true)
     const reviewed=path.join(scratch.root,'src/schema/contract.txt')
     expect(yield* Effect.promise(()=>fs.readFile(reviewed,'utf8'))).toBe(old)
     if(process.platform!=='win32')expect((yield* Effect.promise(()=>fs.lstat(reviewed))).mode&0o777).toBe(0o644)
    })).pipe(Effect.provideService(AppProcess.Service,processes))
    expect(yield* denied(BoardNativeTaskMandate.prepareTaskReview(reviewOp,reviewRequest))).toBe(true)
    expect(yield* denied(BoardNativeTaskMandate.verifyFrozenTaskCandidate(op,toolRequest))).toBe(true)
    yield* Effect.promise(()=>fs.writeFile(approvedFile,old))
    expect(yield* BoardNativeTaskMandate.verifyFrozenTaskCandidate(op,toolRequest)).toEqual(frozen)
    expect(yield* BoardNativeTaskMandate.prepareTaskReview(reviewOp,reviewRequest)).toEqual(review)
    // Fixture-only reserved lens, independent of the lead's future real review round.
    const lens=SessionV2.ID.make(BoardNative.taskReviewFanoutID(lead,'fixture-stage-only'))
    const taskScope={taskID:base.taskID,mandateID:toolMandate.id,definitionHash:recorded!.definitionHash,candidateEventID:frozen.eventID}
    const lensScope={sessionID:lens,leadSessionID:lead,parentSessionID:lead,authoritySessionID:authority,projectID:coreProjectID,boardProjectID:snap.project.id,issueID:cap.issue!.id,dispatchEventID:frozen.eventID,validationRecordID:newValidation.id,candidateRef:frozen.receipt.artifactRef,stage:'code' as const,model:reviewModel,task:taskScope}
    yield* BoardReviewSession.reserve(db,events,lensScope)
    const physical=BoardNativeTaskMandate.verifyFrozenTaskCandidate(op,toolRequest).pipe(Effect.asVoid,Effect.mapError(e=>new RelayWorkflowBinding.Held({reason:'BOARD_TASK_REVIEW_ARTIFACT',detail:e.message})))
    const lensSession=yield* sessions.create({id:lens,parentID:lead,agent:AgentV2.ID.make('lucy'),model:reviewModel,location:reviewer!.location},{inheritParentPlacement:true,beforeCommit:physical.pipe(Effect.orDie)})
    expect(lensSession.parentID).toBe(lead);expect<unknown>(lensSession.location.directory).toBe(directory)
    const lensKey='fixture-stage',lensPromptID=BoardReviewSession.promptID(lens,lensKey),lensPrompt=Prompt.make({text:'Inspect this exact frozen Task candidate; fixture staging only'})
    yield* BoardReviewSession.authorize(db,events,{sessionID:lens,promptID:lensPromptID,turnKey:lensKey,prompt:lensPrompt,finish:false})
    const stageOptions=yield* BoardReviewSession.authorizeTaskStage(db,lens,lensPromptID,physical)
    const lensInput={id:lensPromptID,sessionID:lens,prompt:{text:lensPrompt.text},delivery:'queue' as const,resume:false}
    expect(yield* denied(sessions.prompt(lensInput,{...stageOptions}))).toBe(true)
    expect(yield* denied(sessions.prompt({...lensInput,prompt:{text:'changed fixture'}},stageOptions))).toBe(true)
    expect(yield* denied(sessions.prompt({...lensInput,resume:true},stageOptions))).toBe(true)
    const stagedLens=yield* sessions.prompt(lensInput,stageOptions)
    expect(stagedLens.id).toBe(lensPromptID);expect((yield* sessions.prompt(lensInput,stageOptions)).id).toBe(lensPromptID)
    const lensRow=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.id,lensPromptID)).get().pipe(Effect.orDie)
    expect(lensRow).toMatchObject({session_id:lens,promoted_seq:null,wake_requested:false,prompt_context:null})
    expect(yield* denied(BoardReviewSession.checkInbox(db,lens))).toBe(true)
    expect(yield* denied(BoardReviewSession.withTurn(db,lens,lensPromptID,Effect.void))).toBe(true)
    yield* BoardReviewSession.withTurn(db,lens,lensPromptID,Effect.gen(function*(){
      expect((yield* BoardReviewSession.checkInbox(db,lens))?.turn.promptID).toBe(lensPromptID)
      expect(yield* denied(BoardReviewSession.checkTaskTransport(db,lens))).toBe(true)
    }),physical)
    yield* board.hold('PLN',cap.issue!.number,{hold:true});expect(yield* denied(BoardReviewSession.withTurn(db,lens,lensPromptID,Effect.void,physical))).toBe(true);yield* board.hold('PLN',cap.issue!.number,{hold:false})
    yield* Effect.promise(()=>fs.writeFile(approvedFile,old+'stage drift'));expect(yield* denied(BoardReviewSession.withTurn(db,lens,lensPromptID,Effect.void,physical))).toBe(true);yield* Effect.promise(()=>fs.writeFile(approvedFile,old))
    expect(yield* sessions.context(lens)).toHaveLength(0);expect((yield* SessionInput.find(db,lensPromptID))?.promotedSeq).toBeUndefined()
    // Real native Lucy runner with scripted provider and explicit controlled analyzer only.
    yield* db.update(BoardProjectTable).set({review_tier:'quick'}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie)
    const reviewLead=yield* store.get(lead);if(!reviewLead)return yield* Effect.die('Native Lucy lead missing')
    expect(yield* denied(BoardNativeTaskMandate.recordRetainedTaskReview(reviewOp,toolRequest))).toBe(true)
    let nativeCalls=0,analyzes=0,recordReturned=0
    const emit=(id:string,name:string,input:Record<string,unknown>)=>Stream.fromIterable([LLMEvent.stepStart({index:0}),LLMEvent.toolCall({id,name,input}),LLMEvent.stepFinish({index:0,reason:'tool-calls'}),LLMEvent.finish({reason:'tool-calls'})])
return {runInput,reviewLead,toolReserved,get nativeCalls(){return nativeCalls},set nativeCalls(value){nativeCalls=value},reviewModel,get recordReturned(){return recordReturned},set recordReturned(value){recordReturned=value},frozen,toolDirectory,emit,newValidation,full,skills,sessions,database,get analyzes(){return analyzes},set analyzes(value){analyzes=value},reviewOp,reviewRequest,lead,db,taskScope,review,store,denied,authority,approved,snap,board,cap,base,relay,toolChild,toolRequest,coreProjectID,planReader,op,policyDrift,env,arm,processes,port,dependent,approvedFile,fileText,svcTask,toolMandate,targetGit,cli,indexPath,beforeIndex,directory,managed,taskExec,armServices,stageSvc,models,pinnedFile,events,authorityWriter,reviewedPolicy,services,ownerSelection,requiredCases,setPolicy,ownerReceipt,campaignReceipt}
})
export type Prepared=NonNullable<Effect.Success<ReturnType<typeof prepare>>>
const prepareHappy=(__incoming:PriorPrepared,...__args:Parameters<Parameters<typeof withTaskRunner>[2]>)=>Effect.gen(function*(){
const {stageSvc,denied,toolChild,toolRequest,board,cap,base,coreProjectID,db,toolDirectory,relay,snap,dependent,planReader,approvedFile,fileText,foreignFile,directory,placementPorts,toolPlacement,toolMandate,cli,authorityWriter,reviewModel,sessions,models,authority,store,events,processes,newValidation,runInput,toolReserved,full,skills,database,approved,policyDrift,env,arm,port,svcTask,managed,taskExec,armServices,pinnedFile,reviewedPolicy,services,ownerSelection,requiredCases,setPolicy,ownerReceipt,campaignReceipt}=__incoming
const [runner,execution]=__args
 const op={...stageSvc,execution}
 const receipt=yield* BoardNativeTaskMandate.runLocalExecution(op,toolRequest)
 if(receipt.status!=='recorded-ungraded')return yield* Effect.die('Exact actual local Task receipt required')
 expect(__incoming.toolCalls).toBe(2)
 expect(yield* Effect.promise(()=>fs.readFile(approvedFile,'utf8'))).toBe(fileText)
 expect(yield* Effect.promise(()=>fs.stat(foreignFile).then(()=>true,()=>false))).toBe(false)
 expect(yield* Effect.promise(()=>fs.stat(path.join(directory,'src/schema/contract.txt')).then(()=>true,()=>false))).toBe(false)
 const recorded=(yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]
 if(!recorded||recorded.phase!=='turn-recorded')return yield* Effect.die('Exact recorded local result required')
 expect(recorded.turn?.receipt.continuations?.[0]?.tools.map(x=>[x.callID,x.outcome]).sort()).toEqual([['foreign-write','failed'],['schema-write','succeeded']])
 const candidate=yield* BoardNativeTaskMandate.inspectTaskCandidate(op,toolRequest)
 expect(candidate).toMatchObject({baseSHA:toolPlacement.placement.baseSHA,worktree:toolDirectory,changedPaths:['src/schema/contract.txt'],turnEventID:receipt.eventID})
 const targetGit=Effect.fnUntraced(function*(args:string[]){return yield* cli.run(args,{cwd:toolDirectory})})
 const indexPath=(yield* targetGit(['rev-parse','--path-format=absolute','--git-path','index'])).text().trim()
 const beforeIndex=yield* Effect.promise(()=>fs.readFile(indexPath))
 const frozen=yield* BoardNativeTaskMandate.freezeTaskCandidate(op,toolRequest)
 expect(frozen).toMatchObject({status:'candidate-recorded',receipt:{turnEventID:receipt.eventID,tree:candidate.tree,sha256:candidate.sha256}})
 expect(yield* Effect.promise(()=>fs.readFile(indexPath))).toEqual(beforeIndex)
 const reviewRequest={...toolRequest,reviewModel},reviewOp={...op,sessions,models}
 const lead=SessionV2.ID.make(BoardNative.taskReviewSessionID(frozen.eventID,reviewModel))
 const review=yield* BoardNativeTaskMandate.prepareTaskReview(reviewOp,reviewRequest)
 expect(review).toMatchObject({status:'review-bound',reviewerSessionID:lead,candidateEventID:frozen.eventID,model:reviewModel})
 const taskScope={taskID:base.taskID,mandateID:toolMandate.id,definitionHash:recorded.definitionHash,candidateEventID:frozen.eventID}
 yield* db.update(BoardProjectTable).set({review_tier:'quick'}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie)
 const reviewLead=yield* store.get(lead);if(!reviewLead)return yield* Effect.die('Native Lucy lead missing')
 expect<unknown>(reviewLead.location.directory).toBe(directory);expect<unknown>(reviewLead.agent).toBe('lucy');expect(reviewLead.parentID).toBe(authority)
 let nativeCalls=0,analyzes=0,recordReturned=0
 const emit=(id:string,name:string,input:Record<string,unknown>)=>Stream.fromIterable([LLMEvent.stepStart({index:0}),LLMEvent.toolCall({id,name,input}),LLMEvent.stepFinish({index:0,reason:'tool-calls'}),LLMEvent.finish({reason:'tool-calls'})])
return {runInput,reviewLead,toolReserved,get nativeCalls(){return nativeCalls},set nativeCalls(value){nativeCalls=value},reviewModel,get recordReturned(){return recordReturned},set recordReturned(value){recordReturned=value},frozen,toolDirectory,emit,newValidation,full,skills,sessions,database,get analyzes(){return analyzes},set analyzes(value){analyzes=value},reviewOp,reviewRequest,lead,db,taskScope,review,store,denied,authority,approved,snap,board,cap,base,relay,toolChild,toolRequest,coreProjectID,planReader,op,policyDrift,env,arm,processes,port,dependent,approvedFile,fileText,svcTask,toolMandate,targetGit,cli,indexPath,beforeIndex,directory,managed,taskExec,armServices,stageSvc,models,pinnedFile,events,authorityWriter,reviewedPolicy,services,ownerSelection,requiredCases,setPolicy,ownerReceipt,campaignReceipt}
})
const runNativeLucy=<A,E>(__next:Prepared,finish:(p:Prepared,...args:Parameters<Parameters<typeof withTaskRunner>[2]>)=>Effect.Effect<A,E,Scope.Scope>,verdict:'APPROVE'|'FIX_FIRST'='APPROVE')=>Effect.gen(function*(){const {runInput,reviewLead,toolReserved,reviewModel,frozen,toolDirectory,emit,newValidation,full,skills,sessions,database,reviewOp,reviewRequest,lead,db,taskScope,review,store,denied,authority,approved,snap,board,cap,base,relay,toolChild,toolRequest,coreProjectID,planReader,op,policyDrift,env,arm,processes,port,dependent,approvedFile,fileText,svcTask,toolMandate,targetGit,cli,indexPath,beforeIndex,directory,managed,taskExec,armServices,stageSvc,models,pinnedFile,events,authorityWriter,reviewedPolicy,services,ownerSelection,requiredCases,setPolicy,ownerReceipt,campaignReceipt}=__next

    return yield* withTaskRunner({...runInput,child:reviewLead,commonDirectory:toolReserved.reservation.boardOrigin.placement!.commonDirectory},req=>Stream.unwrap(Effect.sync(():Stream.Stream<LLMEvent,LLMError>=>{
     __next.nativeCalls++;expect<unknown>(req.model.id).toBe(reviewModel.id);expect<unknown>(req.model.provider).toBe(reviewModel.providerID);expect(req.tools.every(t=>['code_locate','code_query','code_search','review_history','review_analyze','review_probe','maestro_record_review','skill','discover_tools'].includes(t.name))).toBe(true)
     const results=req.messages.flatMap(m=>m.role==='tool'?m.content:[]).filter(p=>p.type==='tool-result'),done=results.find(t=>t.id==='task-lucy-record')
     if(done){expect(done.result.type).not.toBe('error');expect(JSON.stringify(done.result)).toContain(verdict);__next.recordReturned++;return taskAnswer('Native Task review receipt recorded.')}
     const brief=req.messages.filter(m=>m.role==='user').at(-1)?.content.flatMap(p=>p.type==='text'?[p.text]:[]).join('\n')??''
     if(brief.includes('Stage: entry.'))return taskAnswer(eligibleEntry())
     if(!brief.includes('artifact JSON:')||brief.includes('entry stage returned no eligible record'))throw Error('Unexpected native Task review stage: '+brief.slice(0,240))
     expect(brief).toContain('Specify CSV schema');expect(brief).toContain('Schema reviewed.');expect(brief).toContain('Task decomposition (host-bound)')
     const artifact=JSON.parse(line(brief,'artifact JSON: ')!);expect(artifact).toEqual({baseSHA:frozen.receipt.baseSHA,headSHA:frozen.receipt.tree,changedPaths:frozen.receipt.changedPaths,sha256:frozen.receipt.sha256,worktree:toolDirectory})
     const marker=brief.indexOf(HOST_FACTS);if(marker<0)throw Error('Native host checks absent');expect(JSON.parse(brief.slice(marker+HOST_FACTS.length).split('\n')[0]).blockers).toEqual([])
     if(!req.tools.some(t=>t.name===MaestroReviewTools.names.review)){if(req.tools.some(t=>t.name==='discover_tools')&&!results.some(t=>t.id==='task-lucy-discover'))return emit('task-lucy-discover','discover_tools',{path:MaestroReviewTools.names.review});throw Error('Actual native finish record tool not advertised')}
     const outcomes=brief.indexOf(HOST_OUTCOMES);if(outcomes<0)throw Error('Host outcomes absent')
     return emit('task-lucy-record',MaestroReviewTools.names.review,{validationRecordID:newValidation.id,workCard:newValidation.workCard,stage:'code',verdict,findings:verdict==='APPROVE'?[]:[{id:'FIX1',path:'src/schema/contract.txt',line:1,message:'CSV schema must use an explicit delimiter.',severity:'P1',confidence:'high',lens:'correctness-logic',class:'logic.invariant',node:'lucy-review-prove-quote',rule:'logic.invariant',trigger:'Delimiter is not specified in the CSV schema contract',rungs:['quote'],evidence:{kind:'quote',path:'src/schema/contract.txt',startLine:1,endLine:1},status:'open'}],reviewMethodVersion:line(brief,'reviewMethodVersion: '),routingDigest:line(brief,'routingDigest: '),catalogDigest:line(brief,'catalogDigest: '),items:JSON.parse(brief.slice(outcomes+HOST_OUTCOMES.length).split('\n')[0]),artifact,checks:JSON.parse(line(brief,'checks JSON: ')!)})
    })),(runner,execution,ports)=>Effect.scoped(Effect.gen(function*(){return yield* finish(__next,runner,execution,ports)})),'task-review')





})

export const runPhase=(...args:Parameters<typeof prepare>)=>Effect.gen(function*(){
 const prepared:Prepared=yield* prepareHappy(...args)
 yield* runNativeLucy(prepared,runHappyRoot)
})
export const runMatrix=(...args:Parameters<typeof prepare>)=>Effect.gen(function*(){
 const prepared=yield* prepare(...args)
 if(!prepared)return
 yield* runNativeLucy(prepared,runMatrixRoot)
})

export const runRepair=(...args:Parameters<typeof prepare>)=>Effect.gen(function*(){
 const first:Prepared=yield* prepareHappy(...args)
 const reviewed=yield* runNativeLucy(first,recordReview,'FIX_FIRST')
 const flags=['STAGE','RECONCILE','TASK_PREPARE','TASK_RECONCILE','START_TASK','TASK_REVIEW_PREPARE','TASK_REVIEW_RECONCILE','TASK_GRADE_RECONCILE','START_TASK_GRADE','TASK_ACCEPT'].map(key=>'ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_'+key)
 yield* Effect.acquireUseRelease(Effect.sync(()=>{
  const prior=flags.map(key=>process.env[key])
  flags.forEach(key=>{process.env[key]='1'})
  return prior
 }),()=>Effect.gen(function*(){
  const {second,repair}=yield* repairRound(first,reviewed)
  const approved=yield* runNativeLucy(second,recordReview)
  yield* acceptRepair(second,approved,repair)
  expect(args[0].toolCalls).toBe(4)
 }),prior=>Effect.sync(()=>flags.forEach((key,i)=>{if(prior[i]===undefined)delete process.env[key];else process.env[key]=prior[i]})))
})
