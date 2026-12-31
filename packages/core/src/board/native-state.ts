import { createHash } from "node:crypto"

import path from "node:path"

import {BoardTaskPlacement} from "@orchestra/schema/board-task-placement"

import {ProjectTable,ProjectDirectoryTable} from "../project/sql"

import { and, asc, desc, eq, inArray, isNull, isNotNull, lte, sql } from "drizzle-orm"

import { Clock, DateTime, Effect, Option, Schema } from "effect"

import { Board } from "@orchestra/schema/board"

import type { Database } from "../database/database"

import { EventV2 } from "../event"

import { clarifiedPlanningPrompt, clarificationCommandID, admissionReceiptID, taskGradeProofValid, taskRepairProofValid, taskRoundCommandID, taskRoundPosition, taskRunPrompt, equal, taskAcceptedCommit, taskAcceptedRef, validateTaskGraph, taskPlacementDirectory, taskReviewSessionID, isTaskAction, wpIntegrationSessionID, wpChainPrompt, wpPromptID, validateWPAssessment, reviewTarget, wpCloseReceiptID, wpCloseStatic, refused, normalizeWPCoveragePolicy, packageObservationID, wpCoverageSatisfied, wpCoveragePolicyHash, isOwnerWPPolicyRef, ownerWPAcceptancePolicy, normalizeWPPolicySelection, wpPolicyEventID } from "./native-contracts"

import type { TaskRun, NativeState, WPChainProof, TaskAction, VerifiedResult, WPCoveragePolicy, PackageObservation, WPChainClose, ProjectProjection, CampaignScope, SprintScope, WPPolicyScope } from "./native-contracts"



export const taskAcceptanceValid=(p:typeof Board.NativeTaskAcceptanceProof.Type,r:TaskRun,authoritySessionID:string,projectID?:string)=>{
 const g=r.gradeResult,c=r.candidate?.receipt
 return !!g&&!!c&&!!r.reviewResult&&r.reviewResult.verdict==='APPROVE'&&g.proof.evaluation.outcome==='complete'&&!g.proof.evaluation.failing.length&&taskGradeProofValid(g.proof,r,authoritySessionID,projectID)&&p.candidateEventID===g.candidateEventID&&p.reviewReceiptID===g.reviewReceiptID&&p.gradeAnchor===g.proof.anchor&&p.baseSHA===c.baseSHA&&p.tree===c.tree&&p.sha256===c.sha256&&p.candidateRef===c.artifactRef&&p.policy==='local-immutable-task-v1'
}

/** Initial physical dependency qualifier: exact one accepted predecessor; multi-parent merge is not guessed. */
export function taskDependencyBasis(s:NativeState,history:readonly ProjectJournalEntry[],issueID:Board.IssueID,taskID:string):typeof Board.NativeTaskDependencyBasis.Type|undefined{
 const def=s.taskGraph?.tasks.find(t=>t.id===taskID);if(!def)throw Error('Task outside exact graph')
 if(!def.dependsOn.length)return undefined
 if(def.dependsOn.length!==1)throw Error('Multiple predecessor integration is not qualified')
 return acceptedTaskCheckpoint(s,history,issueID,def.dependsOn[0]!).basis
}

function acceptedTaskCheckpoint(s:NativeState,history:readonly ProjectJournalEntry[],issueID:Board.IssueID,dep:string){
 const prior=s.taskRuns?.[dep],priorDef=s.taskGraph?.tasks.find(t=>t.id===dep)
 if(!prior||!priorDef||prior.definitionHash!==priorDef.definitionHash||prior.phase!=='accepted'||prior.planRef!==s.planRef||!prior.acceptance||!prior.gradeResult||prior.gradeResult.proof.evaluation.outcome!=='complete')throw Error('Required Task not officially accepted')
 const p=prior.acceptance,rows=history.filter(r=>r.kind==='card'&&r.event.issueID===issueID&&r.event.commandID==='task-accepted-'+prior.mandateID&&r.event.action.kind==='task-accepted'&&r.event.action.taskID===dep&&r.event.action.mandateID===prior.mandateID&&r.event.action.planRef===prior.planRef&&r.event.action.sessionID===prior.sessionID&&r.event.action.expectedTaskRevision+1===prior.acceptanceRevision&&equal(r.event.action.proof,p)&&r.event.actor.kind==='seat'&&r.event.actor.seat==='maestro'&&r.event.actor.sessionID===s.authoritySessionID)
 if(rows.length!==1)throw Error('Exact predecessor official closure missing')
 const g=history.find(r=>r.id===p.gradeEventID&&r.seq<rows[0]!.seq)
 if(!g||g.kind!=='card'||g.event.issueID!==issueID||g.event.action.kind!=='task-grade-recorded'||g.event.action.taskID!==dep||g.event.action.mandateID!==prior.mandateID||g.event.action.planRef!==prior.planRef||g.event.actor.kind!=='seat'||g.event.actor.seat!=='maestro'||g.event.actor.sessionID!==s.authoritySessionID||!equal(g.event.action.proof,prior.gradeResult.proof)||g.event.occurredAt===undefined||taskAcceptedCommit({tree:p.tree,baseSHA:p.baseSHA,gradeEventID:g.id,occurredAt:g.event.occurredAt}).commitSHA!==p.commitSHA||taskAcceptedRef({boardProjectID:g.event.projectID,issueID,taskID:dep,mandateID:prior.mandateID,gradeEventID:g.id})!==p.acceptedRef)throw Error('Exact predecessor immutable commit differs')
 return {basis:{taskID:dep,acceptanceEventID:rows[0]!.id,commitSHA:p.commitSHA,tree:p.tree,acceptedRef:p.acceptedRef},proof:p,occurredAt:g.event.occurredAt,run:prior}
}

export function linearTaskOrder(g:Board.NativeTaskGraph){
 validateTaskGraph(g);const roots=g.tasks.filter(t=>!t.dependsOn.length),out=new Map<string,typeof g.tasks[number]>();
 if(roots.length!==1||g.tasks.some(t=>t.dependsOn.length>1||!t.executionBindingHash))throw Error('Reviewed executable linear Task chain required');
 for(const t of g.tasks){const d=t.dependsOn[0];if(d){if(out.has(d))throw Error('Branching Task integration is not qualified');out.set(d,t)}}
 const order=[roots[0]!];while(out.has(order.at(-1)!.id))order.push(out.get(order.at(-1)!.id)!);if(order.length!==g.tasks.length)throw Error('Disconnected Task chain');return order
}

export function wpChainSkeleton(s:NativeState,history:readonly ProjectJournalEntry[],issueID:Board.IssueID,campaignID:string|null,baseSHA:string,sourceDirectory:string,commonDirectory:string){
 if(!s.taskGraph||!s.planRef||!s.planReviewRef||!s.mandateRequired||s.mandate||s.template!=='standard'||!path.isAbsolute(sourceDirectory)||!path.isAbsolute(commonDirectory))throw Error('Exact Task WP required');
 const order=linearTaskOrder(s.taskGraph);if(Object.keys(s.taskRuns??{}).length!==order.length)throw Error('Exact Task closure set required');let predecessor:ReturnType<typeof acceptedTaskCheckpoint>|undefined;
 const checkpoints=order.map(t=>{const entry=acceptedTaskCheckpoint(s,history,issueID,t.id),r=entry.run,p=entry.proof;
  if(!r.placement||!r.gradeResult||!taskAcceptanceValid(p,r,s.authoritySessionID)||r.campaignID!==campaignID||r.placement.sourceDirectory!==sourceDirectory||r.placement.commonDirectory!==commonDirectory||r.placement.baseSHA!==(predecessor?.proof.commitSHA??baseSHA)||p.baseSHA!==r.placement.baseSHA||!equal(r.basis,predecessor?.basis))throw Error('Task chain custody or predecessor differs');predecessor=entry;return entry});
 const last=checkpoints.at(-1)!;return {skeleton:{planRef:s.planRef,validationRef:s.taskGraph.validationRef,planReviewRef:s.planReviewRef,campaignID,baseSHA,headSHA:last.proof.commitSHA,tree:last.proof.tree,sourceDirectory,commonDirectory,acceptances:checkpoints.map(x=>({...x.basis,gradeEventID:x.proof.gradeEventID})),policy:'general-after-reviewed-deltas-v1' as const},artifacts:checkpoints.map(x=>({worktree:sourceDirectory,commonDirectory,proof:x.proof,occurredAt:x.occurredAt}))}
}

export const wpChainRef=(projectID:string,issueID:string,p:WPChainProof)=>'wp-chain-'+createHash('sha256').update(JSON.stringify([projectID,issueID,Schema.encodeSync(Board.NativeWPChainProof)(p)]),'utf8').digest('hex')

export const taskTransition=(s:NativeState,a:TaskAction,commandID:string):TaskRun=>{
 const old=s.taskRuns?.[a.taskID],def=s.taskGraph?.tasks.find(t=>t.id===a.taskID)
 if(!def||s.planRef!==a.planRef||s.column!=='backend'||!s.planReviewRef||!s.taskGraph||(old?.revision??-1)!==a.expectedTaskRevision)throw Error('Stale Task scope')
 if(a.kind==='task-place-request'){
  if(!old||old.phase!=='proposed'||old.mandateID!==a.mandateID||!def.executionBindingHash||a.placement.directory!==taskPlacementDirectory(a.placement.sourceDirectory,a.mandateID))throw Error('Stale Task placement request')
  return {...old,revision:old.revision+1,phase:'placement-reserved',placementRequest:a.placement}
 }
 if(a.kind==='task-placed'){
  if(!old||old.phase!=='placement-reserved'||old.mandateID!==a.mandateID||!old.placementRequest||a.placement.workspaceID!==null)throw Error('Stale Task placement receipt')
  const {registrationID:_,requestEventID:__,workspaceID:___,...request}=a.placement
  if(!equal(old.placementRequest,request))throw Error('Task placement request differs')
  return {...old,revision:old.revision+1,phase:'placed',placement:a.placement,placementRevision:old.revision+1}
 }
 if(a.kind==='task-accepted'){
  if(!old||old.phase!=='grade-recorded'||old.mandateID!==a.mandateID||old.sessionID!==a.sessionID||!taskAcceptanceValid(a.proof,old,s.authoritySessionID))throw Error('Stale Task official acceptance')
  return {...old,revision:old.revision+1,phase:'accepted',acceptance:a.proof,acceptanceRevision:old.revision+1}
 }
 if(a.kind==='task-repair-prepared'){
  if(!old||old.phase!=='review-recorded'||old.mandateID!==a.mandateID||old.sessionID!==a.sessionID||!old.turn?.receipt.continuations?.length||!old.placement||!old.candidate||!old.review||!old.reviewResult||old.reviewResult.verdict!=='FIX_FIRST'||old.review.candidateEventID!==a.candidateEventID||old.reviewResult.reviewReceiptID!==a.reviewReceiptID||!equal(old.reviewResult.settlement,a.settlement)||commandID!==taskRoundCommandID('task-repair-prepared',old)||!taskRepairProofValid(a.proof,old,s.authoritySessionID)||!equal(a.cursor,{position:a.settlement.expected.position,attempt:a.settlement.expected.attempt+1,ledgerSeq:a.proof.evaluation.ledgerSeq})||Buffer.byteLength(a.prompt)>256*1024)throw Error('Stale or unsigned Task FIX_FIRST repair')
  // The same mandate, arm, grant, placement and original base remain current. Only the active round is reset.
  return {...old,revision:old.revision+1,phase:'repair-prepared',repair:{action:a,revision:old.revision+1,candidate:old.candidate.receipt,history:[...(old.repair?.history??[]),{prompt:taskRunPrompt(old),receipt:old.turn.receipt}]},promptID:undefined,admittedSeq:undefined,workflowEventID:undefined,turn:undefined,turnRevision:undefined,held:undefined,heldRevision:undefined,candidate:undefined,candidateRevision:undefined,review:undefined,reviewRevision:undefined,reviewBlocked:undefined,reviewBlockedRevision:undefined,reviewResult:undefined,reviewResultRevision:undefined,gradeResult:undefined,gradeResultRevision:undefined}
 }
 if(a.kind==='task-grade-recorded'){
  if(!old||old.phase!=='review-recorded'||old.mandateID!==a.mandateID||old.sessionID!==a.sessionID||!old.placement||!old.review||old.review.candidateEventID!==a.candidateEventID||!old.reviewResult||old.reviewResult.verdict!=='APPROVE'||old.reviewResult.reviewReceiptID!==a.reviewReceiptID||!equal(old.reviewResult.settlement,a.settlement)||!taskGradeProofValid(a.proof,old,s.authoritySessionID))throw Error('Stale Task signed grade')
  return {...old,revision:old.revision+1,phase:'grade-recorded',gradeResult:{candidateEventID:a.candidateEventID,reviewEventID:a.reviewEventID,reviewReceiptID:a.reviewReceiptID,settlement:a.settlement,proof:a.proof},gradeResultRevision:old.revision+1}
 }
 if(a.kind==='task-review-blocked'){
 if(!old||old.phase!=='review-bound'||old.reviewBlocked||old.reviewResult||old.mandateID!==a.mandateID||old.sessionID!==a.sessionID||!old.candidate||!old.review||!old.turn||old.review.candidateEventID!==a.candidateEventID||old.review.reviewerSessionID!==a.reviewerSessionID)throw Error('Stale Task blocked review')
 return {...old,revision:old.revision+1,reviewBlocked:{candidateEventID:a.candidateEventID,reviewerSessionID:a.reviewerSessionID,receipt:a.receipt},reviewBlockedRevision:old.revision+1}
}
 if(a.kind==='task-review-recorded'){
  if(!old||old.phase!=='review-bound'||old.reviewBlocked||old.mandateID!==a.mandateID||old.sessionID!==a.sessionID||!old.candidate||!old.review||!old.turn||old.review.candidateEventID!==a.candidateEventID||old.review.reviewerSessionID!==a.reviewerSessionID||!equal(a.settlement,{assistantMessageID:old.turn.receipt.replyID,expected:taskRoundPosition(old,old.candidate.position)}))throw Error('Stale Task review result')
  return {...old,revision:old.revision+1,phase:'review-recorded',reviewResult:{reviewReceiptID:a.reviewReceiptID,verdict:a.verdict,settlement:a.settlement,receipt:a.receipt},reviewResultRevision:old.revision+1}
 }
 if(a.kind==='task-review-bind'){
  if(!old||old.phase!=='candidate-recorded'||old.mandateID!==a.mandateID||old.sessionID!==a.sessionID||!old.candidate||a.reviewerSessionID!==taskReviewSessionID(a.candidateEventID,a.model)||a.reviewerSessionID===a.sessionID)throw Error('Stale Task reviewer binding')
  return {...old,revision:old.revision+1,phase:'review-bound',review:{candidateEventID:a.candidateEventID,reviewerSessionID:a.reviewerSessionID,model:a.model},reviewRevision:old.revision+1}
 }
 if(a.kind==='task-candidate-recorded'){
  if(!old||old.phase!=='turn-recorded'||old.mandateID!==a.mandateID||old.sessionID!==a.sessionID||!old.placement||!old.turn?.receipt.continuations?.length||!def.executionBindingHash||a.position!==old.turn.position||a.receipt.baseSHA!==old.placement.baseSHA||old.repair?.candidate.tree===a.receipt.tree)throw Error('Stale or unchanged Task candidate receipt')
  return {...old,revision:old.revision+1,phase:'candidate-recorded',candidate:{position:a.position,receipt:a.receipt},candidateRevision:old.revision+1}
 }
 if(a.kind==='task-turn-recorded'||a.kind==='task-turn-held'){
  if(!old||old.phase!=='queued'||old.mandateID!==a.mandateID||old.sessionID!==a.sessionID||!old.placement||!def.executionBindingHash||old.promptID!==a.receipt.promptID||old.admittedSeq!==a.receipt.admittedSeq||a.receipt.promotedSeq<=a.receipt.admittedSeq||!a.position.trim()||old.repair&&a.position!==old.repair.action.cursor.position)throw Error('Stale Task turn receipt')
  return a.kind==='task-turn-recorded'?{...old,revision:old.revision+1,phase:'turn-recorded',turn:{position:a.position,receipt:a.receipt},turnRevision:old.revision+1}:{...old,revision:old.revision+1,phase:'turn-held',held:{position:a.position,receipt:a.receipt},heldRevision:old.revision+1}
 }
 if(a.kind==='task-queued'){
  if(!old||(old.phase!=='bound'&&old.phase!=='repair-prepared')||old.mandateID!==a.mandateID||old.sessionID!==a.sessionID||commandID!==taskRoundCommandID('task-queued',old))throw Error('Stale Task queue checkpoint')
  return {...old,revision:old.revision+1,phase:'queued',promptID:a.promptID,admittedSeq:a.admittedSeq,workflowEventID:a.workflowEventID}
 }
 if(a.kind==='task-bind'){
  if(!old||old.phase!=='authorized'||old.mandateID!==a.mandateID||old.sessionID!==a.sessionID||!equal(old.model,a.model))throw Error('Stale Task bind')
  return {...old,revision:old.revision+1,phase:'bound'}
 }
 if(a.kind==='task-authorize'){
  if(!old||(old.phase!=='proposed'&&old.phase!=='placed')||old.mandateID!==a.mandateID)throw Error('Stale Task reservation')
  return {...old,revision:old.revision+1,phase:'authorized',authorizationRevision:old.revision+1,authorizationID:a.authorizationID,sessionID:a.sessionID,reservationID:a.reservationID}
 }
 if(a.kind==='task-revoke'){
  if(!old||old.phase==='revoked'||old.phase==='accepted'||old.mandateID!==a.mandateID||!a.reason.trim())throw Error('Stale Task mandate revocation')
  return {...old,revision:old.revision+1,phase:'revoked'}
 }
 if(a.validationRef!==s.taskGraph.validationRef||a.reviewRef!==s.planReviewRef||a.definitionHash!==def.definitionHash||(old&&old.phase!=='revoked')||def.dependsOn.length>1||def.dependsOn.length===0&&a.basis!==undefined||def.dependsOn.length===1&&(!a.basis||a.basis.taskID!==def.dependsOn[0])||Object.entries(s.taskRuns??{}).some(([id,r])=>id!==a.taskID&&r.phase!=='revoked'&&r.phase!=='accepted'))throw Error('Task prerequisites or exclusive initial WP lease absent')
 if(a.basis){const prev=s.taskRuns?.[a.basis.taskID];if(prev?.phase!=='accepted'||prev.planRef!==a.planRef||!prev.acceptance||prev.acceptance.commitSHA!==a.basis.commitSHA||prev.acceptance.tree!==a.basis.tree||prev.acceptance.acceptedRef!==a.basis.acceptedRef)throw Error('Exact accepted sibling basis required')}
 return {revision:a.expectedTaskRevision+1,phase:'proposed',mandateID:commandID,mandateRevision:a.expectedTaskRevision+1,planRef:a.planRef,definitionHash:a.definitionHash,campaignID:a.campaignID,model:a.model,prompt:a.prompt,...(a.basis?{basis:a.basis}:{})}
}

export const fold = (s: NativeState | undefined, e: Board.NativeEventData): NativeState => {
  const a = e.action
  if (a.kind === "adopt") {
    if (s || e.from !== null || e.revision !== 0 || !e.actor.sessionID) throw new Error("Invalid native adoption")
    return {
      template: a.template ?? "standard",
      policyDecisionID: a.policyDecisionID,
      revision: e.revision,
      column: e.to,
      authoritySessionID: e.actor.sessionID,
      bindings: {},
      bindingModels: {},
      reservedSeats: {},
    }
  }
  if (!s || e.from !== s.column || e.revision !== s.revision + 1) throw new Error("Invalid native history")
  if(a.kind==="result"&&a.taskGraph&&a.outcome!=="plan-ready")throw Error("Task graph outside plan-ready")
  const next: NativeState = { ...s, revision: e.revision, column: e.to }
  if(isTaskAction(a)){
    const maestro=e.actor.kind==='seat'&&e.actor.seat==='maestro'&&e.actor.sessionID===s.authoritySessionID
    if(e.from!==e.to||!(maestro||(a.kind==='task-revoke'&&e.actor.kind==='owner')))throw Error('Invalid Task journal actor or transition')
    return {...next,taskRuns:{...s.taskRuns,[a.taskID]:taskTransition(s,a,e.commandID)}}
  }
  switch (a.kind) {
    case 'wp-chain-ready':{
      const p=a.proof,order=s.taskGraph?linearTaskOrder(s.taskGraph):[];
      if(e.actor.kind!=='seat'||e.actor.seat!=='maestro'||e.actor.sessionID!==s.authoritySessionID||e.from!=='backend'||e.to!=='integration'||s.wpChain||s.mandate||p.planRef!==s.planRef||p.validationRef!==s.taskGraph?.validationRef||p.planReviewRef!==s.planReviewRef||a.chainRef!==wpChainRef(e.projectID,e.issueID,p)||order.length!==p.acceptances.length||Object.keys(s.taskRuns??{}).length!==order.length||!order.length)throw Error('Invalid WP chain event');
      let base=p.baseSHA;
      for(let i=0;i<order.length;i++){const t=order[i]!,row=p.acceptances[i]!,r=s.taskRuns?.[t.id],q=r?.acceptance;if(!r||r.phase!=='accepted'||!q||!taskAcceptanceValid(q,r,s.authoritySessionID)||row.taskID!==t.id||row.commitSHA!==q.commitSHA||row.tree!==q.tree||row.gradeEventID!==q.gradeEventID||row.acceptedRef!==q.acceptedRef||q.baseSHA!==base||r.campaignID!==p.campaignID)throw Error('Invalid accepted Task chain');base=q.commitSHA}
      if(base!==p.headSHA||p.tree!==p.acceptances.at(-1)!.tree)throw Error('WP chain terminal identity differs');
      return {...next,wpChain:{chainRef:a.chainRef,proof:p,revision:e.revision},candidateRef:a.chainRef,integrationRef:undefined}
    }
    case 'wp-chain-bind':{
      const c=s.wpChain,leaf=c&&s.taskRuns?.[c.proof.acceptances.at(-1)!.taskID];
      if(e.actor.kind!=='seat'||e.actor.seat!=='maestro'||e.actor.sessionID!==s.authoritySessionID||e.from!=='integration'||e.to!=='integration'||!c||c.chainRef!==a.chainRef||s.wpChainGeneral||s.bindings.general||!leaf||leaf.phase!=='accepted'||leaf.gradeResult?.proof.anchor!==a.terminalGradeAnchor||a.sessionID!==wpIntegrationSessionID(a.chainRef,a.model))throw Error('Invalid WP General binding');
      wpChainPrompt(c.proof,a);return {...next,bindings:{...s.bindings,general:a.sessionID},bindingModels:{...s.bindingModels,general:a.model},wpChainGeneral:{action:a,revision:e.revision}}
    }
    case 'wp-chain-queued':{
      const g=s.wpChainGeneral;if(e.actor.kind!=='seat'||e.actor.seat!=='maestro'||e.actor.sessionID!==s.authoritySessionID||e.from!=='integration'||e.to!=='integration'||!s.wpChain||s.wpChain.chainRef!==a.chainRef||!g||g.queued||g.action.sessionID!==a.sessionID||g.action.chainRef!==a.chainRef||a.promptID!==wpPromptID(a.bindEventID,a.sessionID))throw Error('Invalid WP General queue');
      return {...next,wpChainGeneral:{...g,queued:{action:a,revision:e.revision}}}
    }
    case 'wp-chain-assessment':{const c=s.wpChain,g=s.wpChainGeneral,q=g?.queued;if(e.actor.kind!=='seat'||e.actor.seat!=='general'||e.actor.sessionID!==a.sessionID||!equal(e.actor.model,g?.action.model)||e.actor.messageID!==a.receipt.turn.replyID||e.actor.callID!==null||e.from!=='integration'||e.to!=='integration'||!c||c.chainRef!==a.chainRef||!g||!q||g.assessment||g.action.sessionID!==a.sessionID||q.action.bindEventID!==a.bindEventID||q.action.promptID!==a.receipt.turn.promptID||q.action.admittedSeq!==a.receipt.turn.admittedSeq||a.receipt.turn.continuations!==undefined)throw Error('Invalid native General assessment');validateWPAssessment(c.chainRef,c.proof,a.receipt.report);return {...next,wpChainGeneral:{...g,assessment:{action:a,revision:e.revision}}}}
    case "admission-clarified": {
      const reserved=s.reservedSeats.archie
      if(e.actor.kind!=='owner'||e.from!=='archie-plan'||e.to!==e.from||s.template!=='standard'||s.planRef||s.decisionID||Object.keys(s.bindings).length!==1||Object.keys(s.reservedSeats).length!==1||!reserved||s.bindings.archie!==a.priorSessionID||reserved.sessionID!==a.priorSessionID||a.priorReceiptID!==admissionReceiptID(a.priorDispatchEventID)||e.commandID!==clarificationCommandID(e.projectID,e.issueID,s.revision,a.priorReceiptID)||!a.clarification.trim())throw Error('Invalid native clarification history')
      const base=s.admissionReframe?.base??{captureActivityID:reserved.captureActivityID,model:reserved.model,prompt:reserved.prompt}
      if(!equal(base,{captureActivityID:reserved.captureActivityID,model:reserved.model,prompt:reserved.prompt}))throw Error('Native clarification changed frozen planning reservation')
      return {...next,bindings:{},bindingModels:{},reservedSeats:{},admissionReframe:{base,rounds:[...(s.admissionReframe?.rounds??[]),{commandID:e.commandID,priorDispatchEventID:a.priorDispatchEventID,priorReceiptID:a.priorReceiptID,clarification:a.clarification}]}}
    }
    case "reserve-seat":
      return {...next,reservedSeats:{...s.reservedSeats,[a.seat]:{sessionID:a.sessionID,model:a.model,captureActivityID:a.captureActivityID,prompt:a.prompt}}}
    case "bind":
      return {
        ...next,
        bindings: { ...s.bindings, [a.seat]: a.sessionID },
        bindingModels: { ...s.bindingModels, [a.seat]: a.model },
        ...(a.seat === "lucy" ? { reviewCandidate: reviewTarget(s) } : {}),
      }
    case "mandate":
      return {
        ...next,
        mandateRequired: true,
        mandate: {
          id: e.commandID,
          revision: e.revision,
          planRef: a.planRef,
          validationRef: a.validationRef,
          reviewRef: a.reviewRef,
          model: a.model,
          prompt: a.prompt,
        },
        candidateRef: undefined,
        reviewCandidate: undefined,
        backendRef: undefined,
        reviewedRef: undefined,
        integrationRef: undefined,
      }
    case "mandate-authorize":
      if (!s.mandate) throw new Error("No native mandate to authorize")
      return { ...next, mandate: { ...s.mandate, authorizationID: a.authorizationID, sessionID: a.sessionID } }
    case "mandate-revoke":
      if (!s.mandate) throw new Error("No native mandate to revoke")
      return { ...next, mandate: { ...s.mandate, revoked: true } }
    case "message":
      return s.column==="integration"&&a.toSeat==="general"?{...next,integrationRef:undefined}:next
    case "decision-request":
      return { ...next, decisionID: a.questionID }
    case "decision-resolve":
      return { ...next, decisionID: undefined, resolvedDecisionID: a.decisionID }
    case 'wp-chain-close':{if(e.actor.kind!=='seat'||e.actor.seat!=='maestro'||e.actor.sessionID!==s.authoritySessionID||e.actor.messageID!==null||e.actor.callID!==null||!e.actor.model||e.from!=='integration'||e.to!=='finished'||e.commandID!==a.receiptRef||a.receiptRef!==wpCloseReceiptID(e.projectID,e.issueID,a.chainRef,a.proof)||!wpCloseStatic(s,a))throw Error('Invalid official WP chain closure');return {...next,wpChainClosure:{action:a,revision:e.revision},integrationRef:a.receiptRef,closureRef:a.receiptRef}}
    case "close":
      return { ...next, closureRef: a.receiptRef }
    case "result":
      if (a.outcome === "plan-ready")
        return {
          ...next,
          planRef: a.candidateRef,
          taskGraph:a.taskGraph?validateTaskGraph(a.taskGraph):undefined,
          taskRuns:undefined,
          mandateRequired: s.mandateRequired || a.requiresMandate === true,
          planReviewRef: undefined,
          mandate: undefined,
          candidateRef: undefined,
          reviewCandidate: undefined,
          backendRef: undefined,
          reviewedRef: undefined,
          integrationRef: undefined,
        }
      if (a.outcome === "review-pass" && s.column === "lucy-plan") return { ...next, planReviewRef: a.receiptRef }
      if (a.outcome === "discovery-ready" && s.template === "report-test-only")
        return { ...next, candidateRef: a.candidateRef, discoveryRef: a.receiptRef }
      if (a.outcome === "backend-ready")
        return {
          ...next,
          candidateRef: a.candidateRef,
          backendRef: a.receiptRef,
          reviewedRef: undefined,
          integrationRef: undefined,
        }
      if (a.outcome === "review-pass" && s.column === "lucy-code") return { ...next, reviewedRef: a.receiptRef }
      if (a.outcome === "integration-ready") return { ...next, integrationRef: a.receiptRef }
      return next
    default:
      return next
  }
}

export function deliveryBody(eventID: string, event: Board.NativeEventData, state: NativeState) {
  const action = event.action
  if(action.kind==="wp-chain-bind"){if(!state.wpChain)throw Error("WP chain missing");return wpChainPrompt(state.wpChain.proof,action)}
  if(action.kind==="bind"&&action.seat==="archie"&&state.reservedSeats.archie)return clarifiedPlanningPrompt(state.reservedSeats.archie.prompt,state.admissionReframe?.rounds)
  if (action.kind === "bind" && action.seat === "backend" && state.mandateRequired) {
    if (!state.mandate) throw new Error("No current backend mandate")
    return state.mandate.prompt
  }
  // Provider role=user is transport only; event origin is enforced by host.
  const dispatch =
    action.kind === "message"
      ? action.text
      : action.kind === "result"
        ? `Prior committed result ${action.outcome}; receipt ${action.receiptRef}; candidate ${action.candidateRef ?? "none"}.${action.feedback?"\nVerified Lucy findings (repair only, not new authority):\n"+action.feedback:""}`
        : action.kind === "decision-resolve"
          ? `Recorded owner decision ${action.decisionID}: ${action.text}.`
          : `Proceed with assigned column ${event.to}.`
  return `[Board-host work context; event ${eventID}; actor ${event.actor.kind}:${event.actor.seat ?? "owner"}; card ${event.issueID}; column ${event.to}; not new user authorization]\nPlan ${state.planRef ?? "none"}; candidate ${state.candidateRef ?? "none"}.\n${dispatch}`
}

export function planningDispatches(history:ReadonlyArray<{id:string;seq:number;event:Board.NativeEventData}>,issueID:Board.IssueID,sessionID:string){
  let state:NativeState|undefined
  const result:{eventID:string;seq:number;revision:number;body:string;kind:"bind"|"repair"}[]=[]
  for(const row of history){
    if(row.event.issueID!==issueID)continue
    state=fold(state,row.event)
    const a=row.event.action
    if(state.bindings.archie!==sessionID||state.column!=="archie-plan")continue
    const kind=a.kind==="bind"&&a.seat==="archie"&&a.sessionID===sessionID?"bind":a.kind==="result"&&a.outcome==="review-fix"&&row.event.from==="lucy-plan"&&a.feedback?"repair":undefined
    if(kind)result.push({eventID:row.id,seq:row.seq,revision:row.event.revision,body:deliveryBody(row.id,row.event,state),kind})
  }
  return result
}

export const resultDestination = (s: NativeState, a: VerifiedResult): Board.NativeColumn | undefined => {
  switch (s.column) {
    case "archie-plan":
      return a.outcome === "discovery-request"
        ? "jimmy-discovery"
        : s.template === "standard" && a.outcome === "plan-ready" && a.candidateRef && a.candidateRef !== s.planRef
          ? "lucy-plan"
          : undefined
    case "jimmy-discovery":
      return a.outcome !== "discovery-ready"
        ? undefined
        : s.template === "report-test-only"
          ? a.candidateRef
            ? "integration"
            : undefined
          : "archie-plan"
    case "lucy-plan":
      return s.planRef && a.candidateRef === s.planRef && s.reviewCandidate === s.planRef
        ? a.outcome === "review-fix"
          ? "archie-plan"
          : a.outcome === "review-pass"
            ? "backend"
            : undefined
        : undefined
    case "backend":
      return a.outcome === "backend-ready" && a.candidateRef && a.candidateRef !== s.candidateRef
        ? "lucy-code"
        : undefined
    case "lucy-code":
      return s.candidateRef && a.candidateRef === s.candidateRef && s.reviewCandidate === s.candidateRef
        ? a.outcome === "review-fix"
          ? "backend"
          : a.outcome === "review-pass"
            ? "integration"
            : undefined
        : undefined
    case "integration":
      return a.outcome === "integration-ready" &&
        (s.template === "report-test-only" ? s.discoveryRef : s.reviewedRef) &&
        !s.integrationRef &&
        a.candidateRef === s.candidateRef
        ? "integration"
        : undefined
    default:
      return undefined
  }
}

export const readProjectJournalEntries = Effect.fnUntraced(function* (
  db: Pick<Database.Interface['db'],'select'>,
  projectID: Board.ProjectID,
  through?: number,
) {
  const aggregateID = `board-native:${projectID}`
  const rows = yield* db
    .select()
    .from(EventV2.EventTable)
    .where(
      through === undefined
        ? eq(EventV2.EventTable.aggregate_id, aggregateID)
        : and(eq(EventV2.EventTable.aggregate_id, aggregateID), lte(EventV2.EventTable.seq, through)),
    )
    .orderBy(asc(EventV2.EventTable.seq))
    .all()
    .pipe(Effect.orDie)
  return rows.map((row, i) => {
    if(row.seq!==i)throw new Error("Unknown or incomplete native journal history")
    if(row.type===EventV2.versionedType(Board.Event.NativeEvent.type,1)){
      const event=Schema.decodeUnknownSync(Board.Event.NativeEvent.data)(row.data)
      if(event.aggregateID!==aggregateID||event.projectID!==projectID)throw new Error("Invalid native journal scope")
      return {kind:"card" as const,id:row.id,seq:row.seq,event}
    }
    if(row.type===EventV2.versionedType(Board.Event.NativeScopeEvent.type,1)){
      const event=Schema.decodeUnknownSync(Board.Event.NativeScopeEvent.data)(row.data)
      if(event.action.kind==='wp-acceptance-policy-set')Schema.decodeUnknownSync(Board.Event.NativeScopeEvent.data)(row.data,{onExcessProperty:'error'})
      if(event.aggregateID!==aggregateID||event.projectID!==projectID)throw new Error("Invalid native journal scope")
      return {kind:"scope" as const,id:row.id,seq:row.seq,event}
    }
    throw new Error("Unknown or incomplete native journal history")
  })
})

export type ProjectJournalEntry=Effect.Success<ReturnType<typeof readProjectJournalEntries>>[number]

export function taskPlacementOrigin(history:readonly ProjectJournalEntry[],issueID:Board.IssueID,taskID:string,run:TaskRun):BoardTaskPlacement.Origin|undefined{
 if(!run.placement||run.placementRevision===undefined)return undefined
 const matches=history.filter(r=>r.kind==='card'&&r.event.issueID===issueID&&r.event.commandID==='task-placed-'+run.mandateID&&r.event.action.kind==='task-placed'&&r.event.action.taskID===taskID&&r.event.action.mandateID===run.mandateID&&r.event.action.expectedTaskRevision+1===run.placementRevision&&equal(r.event.action.placement,run.placement))
 if(matches.length!==1)throw Error('Exact Task placement receipt missing')
 return {...run.placement,placementEventID:matches[0]!.id,placementRevision:run.placementRevision}
}

export const verifyTaskPlacementRegistration=Effect.fnUntraced(function*(db:Database.Interface['db'],projectID:typeof ProjectTable.$inferSelect.id,placement:BoardTaskPlacement.Origin){
 const registrations=yield* db.select().from(ProjectDirectoryTable).where(eq(ProjectDirectoryTable.directory,placement.directory)).limit(2).all().pipe(Effect.orDie);const r=registrations[0]
 if(registrations.length!==1||!r||r.project_id!==projectID||r.registration_id!==placement.registrationID||r.strategy!=='git_worktree'||placement.workspaceID!==null)return yield* refused('Exact Task placement registration changed')
})

export function wpClosureOrigins(s:NativeState,history:readonly ProjectJournalEntry[],issueID:Board.IssueID){
 const c=s.wpChain,g=s.wpChainGeneral,x=g?.assessment,q=g?.queued,last=c?.proof.acceptances.at(-1),leaf=last?s.taskRuns?.[last.taskID]:undefined,grade=leaf?.gradeResult,accepted=leaf?.acceptance;
 if(!c||!g||!x||!q||!last||!leaf||leaf.phase!=='accepted'||!leaf.sessionID||!leaf.placement||!leaf.candidate||!grade||!accepted||x.action.receipt.report.verdict!=='ready')throw Error('Exact ready General and terminal Task evidence required');
 const rows=cardJournalEntries(history).filter(r=>r.event.issueID===issueID),chainRows=rows.filter(r=>r.event.action.kind==='wp-chain-ready'&&r.event.revision===c.revision&&r.event.action.chainRef===c.chainRef&&equal(r.event.action.proof,c.proof)),assessments=rows.filter(r=>r.event.action.kind==='wp-chain-assessment'&&r.event.revision===x.revision&&equal(r.event.action,x.action)),grades=rows.filter(r=>r.id===accepted.gradeEventID&&r.event.action.kind==='task-grade-recorded'&&r.event.action.taskID===last.taskID&&r.event.action.mandateID===leaf.mandateID&&equal(r.event.action.proof,grade.proof)&&equal(r.event.action.settlement,grade.settlement));
 if(chainRows.length!==1||assessments.length!==1||grades.length!==1||grades[0]!.seq>=chainRows[0]!.seq||chainRows[0]!.seq>=assessments[0]!.seq||rows.some(r=>r.seq>assessments[0]!.seq&&((r.event.action.kind==='message'&&r.event.action.toSeat==='general')||r.event.action.kind==='decision-request'||r.event.action.kind==='decision-resolve')))throw Error('Historical WP closure origins differ or General was subsequently steered');
 const pkgs=grade.proof.checklist.filter(k=>k.host_check==='package-verification'&&k.verdict==='pass'),packageObservationID=pkgs[0]?.event_id;
 if(pkgs.length!==1||!packageObservationID||!/^evt_board_package_[a-f0-9]{64}$/.test(packageObservationID))throw Error('Named terminal package observation unavailable');
 return {c,g,x,q,last,leaf,grade,accepted,chainRow:chainRows[0]!,assessmentRow:assessments[0]!,gradeRow:grades[0]!,packageObservationID}
}

export function wpClosureAction(s:NativeState,history:readonly ProjectJournalEntry[],issueID:Board.IssueID,policyInput:WPCoveragePolicy,o:PackageObservation):WPChainClose{
 const x=wpClosureOrigins(s,history,issueID),{c,leaf,grade,accepted,chainRow,assessmentRow,gradeRow,last}=x,policy=normalizeWPCoveragePolicy(policyInput),projectID=chainRow.event.projectID,candidate=leaf.candidate!.receipt;
 if(packageObservationID(o)!==x.packageObservationID||o.boardProjectID!==projectID||o.issueID!==issueID||o.sessionID!==s.authoritySessionID||o.executionSessionID!==leaf.sessionID||o.taskID!==last.taskID||o.mandateID!==leaf.mandateID||o.definitionHash!==leaf.definitionHash||o.planRevisionID!==c.proof.planRef||o.validationRecordID!==c.proof.validationRef||o.reviewReceiptID!==grade.reviewReceiptID||o.candidateEventID!==grade.candidateEventID||o.candidateRef!==candidate.artifactRef||o.baseSHA!==candidate.baseSHA||o.tree!==candidate.tree||o.tree!==c.proof.tree||o.sha256!==candidate.sha256||!equal(o.settlement,grade.settlement)||!wpCoverageSatisfied(policy,o))throw Error('Exact named package coverage not demonstrated');
 const proof={chainEventID:chainRow.id,assessmentEventID:assessmentRow.id,assessmentReplyID:x.x.action.receipt.turn.replyID,assessmentHash:x.x.action.receipt.reportHash,gradeEventID:gradeRow.id,gradeAnchor:grade.proof.anchor,packageObservationID:x.packageObservationID,packageReportHash:o.reportHash,commitSHA:accepted.commitSHA,tree:accepted.tree,acceptedRef:accepted.acceptedRef,policy,policyHash:wpCoveragePolicyHash(policy)},a={kind:'wp-chain-close' as const,chainRef:c.chainRef,receiptRef:wpCloseReceiptID(projectID,issueID,c.chainRef,proof),proof};if(!wpCloseStatic(s,a))throw Error('Exact WP closure state differs');return a
}

export function cardJournalEntries(history:readonly ProjectJournalEntry[]){return history.flatMap(row=>row.kind==="card"?[{id:row.id,seq:row.seq,event:row.event}]:[])}

export const readJournalEntries=Effect.fnUntraced(function*(db:Pick<Database.Interface["db"],"select">,projectID:Board.ProjectID,through?:number){return cardJournalEntries(yield* readProjectJournalEntries(db,projectID,through))})

export const readJournal = Effect.fnUntraced(function* (db: Pick<Database.Interface['db'],'select'>, projectID:Board.ProjectID, through?:number){return (yield* readJournalEntries(db,projectID,through)).map(row=>row.event)})

export function projectedStates(history:ReadonlyArray<{readonly event:Board.NativeEventData}>){const states=new Map<Board.IssueID,NativeState>();for(const row of history){const event=row.event;states.set(event.issueID,fold(states.get(event.issueID),event))}return states}

export const unique=(ids:readonly string[])=>new Set(ids).size===ids.length

export function projectedProject(history:readonly ProjectJournalEntry[]):ProjectProjection{
 const cards=new Map<Board.IssueID,NativeState>(),campaigns=new Map<Board.CampaignID,CampaignScope>(),sprints=new Map<Board.SprintID,SprintScope>(),claims=new Map<Board.IssueID,Board.CampaignID>(),wpPolicies=new Map<Board.IssueID,WPPolicyScope>(),commands=new Set<string>()
 for(const row of history){if(!row.event.commandID.trim()||commands.has(row.event.commandID))throw Error('Conflicting project journal command');commands.add(row.event.commandID)
  if(row.kind==='card'){const a=row.event.action,before=cards.get(row.event.issueID),claim=claims.get(row.event.issueID),owner=claim?campaigns.get(claim):undefined
   if(claim&&!owner)throw Error('Missing campaign claim')
   if(a.kind==='adopt'&&owner&&row.event.actor.sessionID!==owner.authoritySessionID)throw Error('Campaign claim authority differs')
   if(a.kind==='wp-chain-ready'){
    if(!before||(claim??null)!==a.proof.campaignID||(owner&&row.event.actor.sessionID!==owner.authoritySessionID))throw Error('WP chain campaign authority differs');
    const {sha256,changedPaths,...skeleton}=a.proof,x=wpChainSkeleton(before,history.filter(r=>r.seq<row.seq),row.event.issueID,a.proof.campaignID,a.proof.baseSHA,a.proof.sourceDirectory,a.proof.commonDirectory);if(!equal(skeleton,x.skeleton))throw Error('WP chain journal proof differs')
   }
   if(a.kind==='wp-chain-bind'){const ready=history.find(r=>r.kind==='card'&&r.id===a.chainEventID&&r.seq<row.seq&&r.event.issueID===row.event.issueID&&r.event.action.kind==='wp-chain-ready'&&r.event.action.chainRef===a.chainRef);if(!ready||(claim??null)!==before?.wpChain?.proof.campaignID)throw Error('WP chain bind origin differs')}
   if(a.kind==='wp-chain-queued'){const bind=history.find(r=>r.kind==='card'&&r.id===a.bindEventID&&r.seq<row.seq&&r.event.issueID===row.event.issueID&&r.event.action.kind==='wp-chain-bind'&&r.event.action.chainRef===a.chainRef&&r.event.action.sessionID===a.sessionID);if(!bind||bind.kind!=='card'||bind.event.revision!==before?.wpChainGeneral?.revision)throw Error('WP chain queue origin differs')}
   if(a.kind==='wp-chain-assessment'){const q=before?.wpChainGeneral?.queued,queue=history.filter(r=>r.kind==='card'&&r.id===a.queueEventID&&r.seq<row.seq&&r.event.issueID===row.event.issueID&&r.event.action.kind==='wp-chain-queued'&&r.event.revision===q?.revision&&equal(r.event.action,q?.action));if(queue.length!==1||!q||q.action.bindEventID!==a.bindEventID||(claim??null)!==before?.wpChain?.proof.campaignID)throw Error('WP General assessment queue origin differs')}
   if(a.kind==='wp-chain-close'){if(isOwnerWPPolicyRef(a.proof.policy.policyRef)&&!equal(ownerWPAcceptancePolicy({cards,campaigns,sprints,claims,wpPolicies},row.event.issueID),a.proof.policy))throw Error('Closed WP owner policy origin differs');if(!before||(claim??null)!==before.wpChain?.proof.campaignID||(owner&&row.event.actor.sessionID!==owner.authoritySessionID))throw Error('WP closure campaign authority differs');const prefix=history.filter(r=>r.seq<row.seq),x=wpClosureOrigins(before,prefix,row.event.issueID),adoption=cardJournalEntries(prefix).find(r=>r.event.issueID===row.event.issueID&&r.event.action.kind==='adopt');if(!adoption||adoption.event.actor.sessionID!==row.event.actor.sessionID||!equal(adoption.event.actor.model,row.event.actor.model)||a.proof.chainEventID!==x.chainRow.id||a.proof.assessmentEventID!==x.assessmentRow.id||a.proof.gradeEventID!==x.gradeRow.id||a.proof.packageObservationID!==x.packageObservationID)throw Error('WP closure origins differ')}
   if(a.kind==='task-mandate'&&((claim??null)!==a.campaignID||(owner&&row.event.actor.sessionID!==owner.authoritySessionID)))throw Error('Task campaign scope differs')
   if((isTaskAction(a)&&a.kind!=='task-mandate')&&(before?.taskRuns?.[a.taskID]?.campaignID!==(claim??null)))throw Error('Task revoke campaign scope differs')
   const next=fold(before,row.event);cards.set(row.event.issueID,next)
   if((a.kind==='close'||a.kind==='wp-chain-close')&&owner){if(next.column!=='finished'||!next.closureRef||next.authoritySessionID!==owner.authoritySessionID)throw Error('Campaign closure proof binding differs');claims.delete(row.event.issueID)}
   continue
  }
  const e=row.event
  if(e.actor.kind!=='owner'||e.actor.seat!==null||e.actor.sessionID!==null||e.actor.messageID!==null||e.actor.callID!==null||e.actor.model!==null)throw Error('Unsupported scope writer')
  const a=e.action
  if(a.kind==='wp-acceptance-policy-set'){
   const old=wpPolicies.get(a.issueID)
   if(!Number.isSafeInteger(a.revision)||a.revision!==(old?old.revision+1:0)||cards.get(a.issueID)?.column==='finished'||(!old&&a.selection===null)||(old&&equal(old.selection,a.selection))||!equal(a.selection,normalizeWPPolicySelection(a.selection))||row.id!==wpPolicyEventID(e.projectID,e.commandID,a))throw Error('Invalid owner WP acceptance policy revision')
   wpPolicies.set(a.issueID,{issueID:a.issueID,revision:a.revision,eventID:row.id,selection:a.selection});continue
  }
  if(!a.title.trim()||!unique(a.memberWPIDs))throw Error('Invalid scope selection')
  if(a.kind==='campaign-create'){
   if(campaigns.has(a.campaignID)||!a.acquiredWPIDs.length||!unique(a.acquiredWPIDs)||a.acquiredWPIDs.some(id=>!a.memberWPIDs.includes(id)||cards.has(id)||claims.has(id)))throw Error('Invalid campaign acquisition')
   const campaign={...a,createdSeq:row.seq};campaigns.set(a.campaignID,campaign);for(const id of a.acquiredWPIDs)claims.set(id,a.campaignID)
  }else{const prior=sprints.get(a.sprintID);if(a.revision!==(prior?prior.revision+1:0))throw Error('Invalid sprint revision');sprints.set(a.sprintID,a)}
 }
 return {cards,campaigns,sprints,claims,wpPolicies}
}

export function taskCampaignAuthority(history:readonly ProjectJournalEntry[],issueID:string,authoritySessionID:string,campaignID:string){
 const p=projectedProject(history),cid=Board.CampaignID.make(campaignID),wp=Board.IssueID.make(issueID),c=p.campaigns.get(cid)
 if(!c||p.claims.get(wp)!==cid||c.authoritySessionID!==authoritySessionID||c.budgetUsd!==null||!c.acquiredWPIDs.includes(wp))return undefined
 const rows=history.filter(r=>r.kind==='scope'&&r.event.action.kind==='campaign-create'&&r.event.action.campaignID===cid)
 if(rows.length!==1)return undefined;const r=rows[0]!
 if(r.kind!=='scope'||r.event.action.kind!=='campaign-create'||r.event.actor.kind!=='owner'||r.seq!==c.createdSeq||!r.event.action.acquiredWPIDs.includes(wp)||r.event.action.authoritySessionID!==authoritySessionID)return undefined
 return r
}

export const taskDelegatedAuthorizationID=(mandateID:string,scopeEventID:string)=>'evt_maestro_board_task_authorization_'+createHash('sha256').update(JSON.stringify([mandateID,scopeEventID,'board-task-delegation-v1']),'utf8').digest('hex')
