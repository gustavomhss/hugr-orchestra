import { createHash } from "node:crypto"

import { and, asc, desc, eq, inArray, isNull, isNotNull, lte, sql } from "drizzle-orm"

import { Clock, DateTime, Effect, Option, Schema } from "effect"

import { Board } from "@orchestra/schema/board"

import { Project as CoreProject } from "@orchestra/schema/project"

import type { Database } from "../database/database"

import { EventV2 } from "../event"

import { SessionTable, SessionMessageTable, SessionInputTable } from "../session/sql"

import { BoardActivityTable, BoardAttemptTable, BoardIssueTable, BoardProjectTable, BoardDependencyTable, BoardQuestionTable, BoardDecisionTable } from "./sql"

import type { NativeCommandSessionLookup } from "./native-task-command"

import { planningMethod, refused, normalizeWPPolicySelection, wpPolicyEventID, equal } from "./native-contracts"

import type { ProjectProjection } from "./native-contracts"

import { readProjectJournalEntries, projectedProject, unique } from "./native-state"



export function makeScopeCommands(db:Database.Interface["db"],events:EventV2.Interface,session:NativeCommandSessionLookup){
 const capturedIntentRow=(r:typeof BoardActivityTable.$inferSelect)=>{const m=r.after?.nativeIntent;return r.issue_id!==null&&typeof m==='object'&&m!==null&&'commandID' in m&&typeof m.commandID==='string'}
  const policyEligibility=(p:ProjectProjection,card:typeof BoardIssueTable.$inferSelect,captures:readonly (typeof BoardActivityTable.$inferSelect)[],attempted:boolean)=>{
    const state=p.cards.get(card.id),deny=(reason:string)=>({canSet:false,canRevoke:false,reason}),cap=captures[0]
    if(state?.column==='finished'||(state&&state.template!=='standard'))return deny('Exact open captured WP required')
    if(captures.length!==1||!cap||typeof cap.after?.title!=='string'||typeof cap.after?.body!=='string'||cap.after.title!==card.title||cap.after.body!==card.body||(state?.reservedSeats.archie&&state.reservedSeats.archie.captureActivityID!==cap.id))return deny('Exact captured intention required for WP acceptance policy')
    if(!state&&(card.stage!=='backlog'||card.seat!==null||card.session_id!==null||card.branch!==null||card.pr_number!==null||card.attempts!==0||card.record!==null||attempted))return deny('Existing legacy execution cannot receive native WP acceptance policy')
    const reserved=state?.reservedSeats.archie,incompatible=state&&(reserved?planningMethod(cap.after.title,cap.after.body,reserved.prompt)!=='tasks-v3':state.column!=='archie-plan'||!!state.bindings.archie||!!state.planRef||!!state.mandate)
    return {canSet:!incompatible,canRevoke:!!p.wpPolicies.get(card.id)?.selection,reason:incompatible?'Owner WP policy requires exact Task execution plan':null}
  }
  const scopeCandidates=Effect.fnUntraced(function*(projectID:Board.ProjectID,p:ProjectProjection,rows:readonly (typeof BoardIssueTable.$inferSelect)[]){
   const attempts=yield* db.select({id:BoardAttemptTable.issue_id}).from(BoardAttemptTable).innerJoin(BoardIssueTable,eq(BoardAttemptTable.issue_id,BoardIssueTable.id)).where(eq(BoardIssueTable.project_id,projectID)).all().pipe(Effect.orDie)
   const attempted=new Set(attempts.map(a=>a.id))
   const captures=(yield* db.select().from(BoardActivityTable).where(and(eq(BoardActivityTable.project_id,projectID),eq(BoardActivityTable.actor,'owner'),eq(BoardActivityTable.action,'issue.create'),isNull(BoardActivityTable.undone_by))).all().pipe(Effect.orDie)).filter(capturedIntentRow)
   const byIssue=Map.groupBy(captures,r=>r.issue_id!)
   return rows.map(card=>{const claimCampaignID=p.claims.get(card.id)??null,original=byIssue.get(card.id)??[];const reason=claimCampaignID?'Already claimed by an active campaign.':p.cards.has(card.id)?'Existing native work is reference only.':card.stage!=='backlog'||card.seat!==null||card.session_id!==null||card.branch!==null||card.pr_number!==null||card.attempts!==0||card.record!==null||attempted.has(card.id)?'Existing legacy execution is reference only.':original.length!==1||original[0]!.after?.title!==card.title||original[0]!.after?.body!==card.body?'Exact captured intention required.':null;return {issueID:card.id,claimable:reason===null,reason,claimCampaignID,wpPolicy:policyEligibility(p,card,original,attempted.has(card.id))}})
  })
  const scopeOptions=Effect.fnUntraced(function*(coreProjectID:string){return yield* db.transaction(()=>Effect.gen(function*(){
   const unavailable=(reason:string,projectID:Board.ProjectID|null=null,through:number|null=null):Board.NativeScopeOptions=>({coreProjectID,projectID,through,availability:'unavailable',reason,authorities:[],candidates:[]})
   if(!coreProjectID||coreProjectID===CoreProject.ID.global)return unavailable('Select an exact Orchestra project.')
   const projects=yield* db.select().from(BoardProjectTable).where(eq(BoardProjectTable.repo_project_id,CoreProject.ID.make(coreProjectID))).limit(2).all().pipe(Effect.orDie);const project=projects[0];if(projects.length!==1||!project)return unavailable('No unique selected Board association.')
   const history=yield* readProjectJournalEntries(db,project.id),p=projectedProject(history),through=history.at(-1)?.seq??null
   if(project.status!=='active'||project.github_repo!==null)return unavailable('Project not eligible for scope changes.',project.id,through)
   const roots=yield* db.select({sessionID:SessionTable.id,title:SessionTable.title,model:SessionTable.model}).from(SessionTable).where(and(eq(SessionTable.project_id,CoreProject.ID.make(coreProjectID)),eq(SessionTable.agent,'maestro'),isNull(SessionTable.parent_id),isNull(SessionTable.time_archived))).orderBy(asc(SessionTable.id)).all().pipe(Effect.orDie)
   const rows=yield* db.select().from(BoardIssueTable).where(eq(BoardIssueTable.project_id,project.id)).all().pipe(Effect.orDie)
   return {coreProjectID,projectID:project.id,through,availability:'available' as const,reason:null,authorities:roots.filter(r=>r.model?.id&&r.model.providerID).map(({sessionID,title})=>({sessionID,title})),candidates:yield* scopeCandidates(project.id,p,rows),wpPolicies:[...p.wpPolicies.values()]} satisfies Board.NativeScopeOptions
  })).pipe(Effect.catchTag('SqlError',Effect.die))})
  const scopeCommand=Effect.fnUntraced(function*(coreProjectID:string,input:Board.NativeScopeWriteInput){
   const decoded=Schema.decodeUnknownOption(Board.NativeScopeWriteInput)(input);if(Option.isNone(decoded))return yield* refused('Invalid native scope command')
   const x=decoded.value,a=x.action,commandID='scope-'+x.commandID
   if(!coreProjectID||coreProjectID===CoreProject.ID.global)return yield* refused('Exact selected Orchestra project required')
   const outcome=yield* events.transact(Effect.gen(function*(){
    const projects=yield* db.select().from(BoardProjectTable).where(eq(BoardProjectTable.repo_project_id,CoreProject.ID.make(coreProjectID))).limit(2).all().pipe(Effect.orDie);const project=projects[0]
    if(projects.length!==1||!project||project.id!==x.projectID)return yield* refused('Selected Board association changed')
    const history=yield* readProjectJournalEntries(db,project.id),p=projectedProject(history),aggregateID='board-native:'+project.id
    const idHash=createHash('sha256').update(JSON.stringify([project.id,commandID,a.kind])).digest('hex')
    const wanted:Board.NativeScopeAction=a.kind==='campaign-create'?{...a,campaignID:Board.CampaignID.make('bcp_'+idHash)}:a.kind==='sprint-set'?{kind:'sprint-set',sprintID:a.sprintID??Board.SprintID.make('bsp_'+idHash),revision:a.expectedRevision+1,title:a.title,memberWPIDs:a.memberWPIDs}:yield* Effect.try({try:()=>{if(!Number.isSafeInteger(a.expectedRevision)||a.expectedRevision< -1||!Number.isSafeInteger(a.expectedRevision+1))throw Error();return {kind:'wp-acceptance-policy-set' as const,issueID:a.issueID,revision:a.expectedRevision+1,selection:normalizeWPPolicySelection(a.selection)}},catch:()=>refused('Invalid explicit WP acceptance policy')})
    const policyEventID=wanted.kind==='wp-acceptance-policy-set'?wpPolicyEventID(project.id,commandID,wanted):undefined
    const writer:Board.Writer={kind:'owner',seat:null,sessionID:null,messageID:null,callID:null,model:null}
    const receipt=(eventID:string,through:number):Board.NativeScopeReceipt=>({coreProjectID,projectID:project.id,eventID,through,...(wanted.kind==='campaign-create'?{scopeID:wanted.campaignID,kind:'campaign' as const}:wanted.kind==='sprint-set'?{scopeID:wanted.sprintID,kind:'sprint' as const}:{scopeID:wanted.issueID,kind:'wp-acceptance-policy' as const,policyRevision:wanted.revision})})
    const prior=history.find(r=>r.event.commandID===commandID);if(prior){if(prior.kind!=='scope'||!equal(prior.event.actor,writer)||!equal(prior.event.action,wanted)||(policyEventID!==undefined&&prior.id!==policyEventID))return yield* refused('Conflicting scope command id');return {receipt:receipt(prior.id,prior.seq),changed:false}}
    if(project.status!=='active'||project.github_repo!==null)return yield* refused('Project is not eligible for native scope writes')
    if(wanted.kind==='wp-acceptance-policy-set'){
      if(a.kind!=='wp-acceptance-policy-set')return yield* refused('Scope kind mismatch')
      const old=p.wpPolicies.get(wanted.issueID)
      if(a.expectedRevision!==(old?.revision??-1))return yield* refused('WP acceptance policy revision changed')
      if((!old&&wanted.selection===null)||(old&&equal(old.selection,wanted.selection)))return yield* refused('WP acceptance policy selection unchanged')
      const issue=yield* db.select().from(BoardIssueTable).where(and(eq(BoardIssueTable.project_id,project.id),eq(BoardIssueTable.id,wanted.issueID))).get().pipe(Effect.orDie)
      if(!issue)return yield* refused('Exact open captured WP required')
      const captures=(yield* db.select().from(BoardActivityTable).where(and(eq(BoardActivityTable.project_id,project.id),eq(BoardActivityTable.issue_id,issue.id),eq(BoardActivityTable.actor,'owner'),eq(BoardActivityTable.action,'issue.create'),isNull(BoardActivityTable.undone_by))).all().pipe(Effect.orDie)).filter(capturedIntentRow)
      const attempted=!p.cards.has(issue.id)&&!!(yield* db.select({id:BoardAttemptTable.issue_id}).from(BoardAttemptTable).where(eq(BoardAttemptTable.issue_id,issue.id)).get().pipe(Effect.orDie))
      const eligibility=policyEligibility(p,issue,captures,attempted)
      if(wanted.selection===null?!eligibility.canRevoke:!eligibility.canSet)return yield* refused(eligibility.reason??'WP acceptance policy selection unchanged')
    }else{
    if(a.kind==='wp-acceptance-policy-set')return yield* refused('Scope kind mismatch')
    if(!unique(a.memberWPIDs))return yield* refused('Duplicate WP in scope')
    const rows=yield* db.select().from(BoardIssueTable).where(eq(BoardIssueTable.project_id,project.id)).all().pipe(Effect.orDie);const byID=new Map(rows.map(row=>[row.id,row]));if(a.memberWPIDs.some(id=>!byID.has(id)))return yield* refused('Scope contains WPs outside selected project')
    if(wanted.kind==='campaign-create'){
     const authority=yield* session(wanted.authoritySessionID);if(!authority||authority.parent_id!==null||authority.agent!=='maestro'||authority.time_archived!==null||authority.project_id!==project.repo_project_id||!authority.model?.id||!authority.model.providerID)return yield* refused('Exact active project Maestro with recorded model required')
     if(!wanted.acquiredWPIDs.length||!unique(wanted.acquiredWPIDs)||wanted.acquiredWPIDs.some(id=>!wanted.memberWPIDs.includes(id)||p.claims.has(id)||p.cards.has(id)))return yield* refused('Campaign acquisition conflict; refresh frozen selection')
     const candidates=new Map((yield* scopeCandidates(project.id,p,rows)).map(c=>[c.issueID,c]))
     for(const id of wanted.acquiredWPIDs){const candidate=candidates.get(id);if(!candidate?.claimable)return yield* refused(candidate?.reason??'Exact eligible WP required')}
    }else{if(a.kind!=='sprint-set')return yield* refused('Scope kind mismatch');const old=p.sprints.get(wanted.sprintID);if(a.sprintID===null?(a.expectedRevision!==-1||old!==undefined):(!old||old.revision!==a.expectedRevision))return yield* refused('Sprint revision changed')}
    }
    const event={aggregateID,projectID:project.id,commandID,actor:writer,action:wanted,occurredAt:yield* Clock.currentTimeMillis} satisfies Board.NativeScopeEventData
    const published=policyEventID?yield* events.publish(Board.Event.NativeScopeEvent,event,{id:EventV2.ID.make(policyEventID)}):yield* events.publish(Board.Event.NativeScopeEvent,event);const seq=(published.durable?.seq);if(seq===undefined||seq!==(history.at(-1)?.seq??-1)+1||(policyEventID!==undefined&&published.id!==policyEventID))return yield* Effect.die('Scope event was not durably committed in project sequence')
    return {receipt:receipt(published.id,seq),changed:true}
   }))
   if(outcome.changed)yield* events.publish(Board.Event.Changed,{project:outcome.receipt.projectID,activity:outcome.receipt.eventID})
   return outcome.receipt
  })
 return {scopeCommand,scopeOptions}
}
