import {isDeepStrictEqual as same} from "node:util"

import {Git} from '@orchestra/core/git'

import {Project} from '@orchestra/core/project'

import {ProjectCopy} from '@orchestra/core/project-copy'

import {ProjectDirectories} from '@orchestra/core/project/directories'

import {Effect,Exit,Option,Schema,Stream} from "effect"

import {WriteRootsV2} from "./governance/write-roots"

import {ToolFailure} from "@orchestra/llm"

import {Board} from "@orchestra/core/board/board"

import {BoardNative} from "@orchestra/core/board/native"

import {SessionV2,SessionInput,type SessionSubagentModels} from "@orchestra/core/session"

import type {Model} from "@orchestra/schema/model"

import {Board as BoardSchema,type Writer} from "@orchestra/schema/board"

import {BoardNativeMandate} from "./board-native-mandate"



export type Services=Omit<BoardNativeMandate.Services,"board">&{board:Board.Interface;models:Pick<SessionSubagentModels.Interface,"assertChild">;placementPorts?:{copies:ProjectCopy.Interface;directories:ProjectDirectories.Interface;git:Git.Interface;projects:Pick<Project.Interface,'resolve'>}}

export type Input={planRef:string;validationRef:string;taskID:string;model:Model.Ref}

export const refuse=(message:string)=>new ToolFailure({message:"Task mandate HOLD: "+message})

export const boardRefused=(e:{readonly message:string})=>new Board.RefusedError({message:e.message})

export const noResult=()=>Effect.fail(new Board.RefusedError({message:"Task proposal cannot settle a WP result"}))

export const derive=Effect.fn("BoardNativeTaskMandate.derive")(function*(s:Services,input:Input){
  const v=yield* BoardNativeMandate.loadTaskPlan(s,input.planRef,input.validationRef)
  const graph=v.state.taskGraph,def=graph?.tasks.find(t=>t.id===input.taskID),old=v.state.taskRuns?.[input.taskID]
  if(old?.phase==="accepted")return yield* refuse("Officially accepted Task is immutable")
  if(!graph||!def||!v.parent.model||!input.model.id||!input.model.providerID)return yield* refuse("Exact reviewed Task and model required")
  const basis=def.dependsOn.length?yield* Effect.gen(function*(){const history=yield* BoardNative.readProjectJournalEntries(s.db,v.project.id);return yield* Effect.try({try:()=>BoardNative.taskDependencyBasis(v.state,history,v.issue.id,input.taskID),catch:()=>refuse('Required predecessor Task not officially accepted or composition unavailable')})}):undefined
  yield* s.models.assertChild(v.parent.id,input.model).pipe(Effect.mapError(e=>refuse(String(e))))
  const project=yield* s.board.nativeProject(v.parent.projectID).pipe(Effect.mapError(e=>refuse(e.message)))
  if(project.kind!=="bound"||project.project.id!==v.project.id||project.project.budgetUsd!==null)return yield* refuse("Selected resource authorization is unavailable")
  const claim=project.campaigns.find(c=>c.activeWPIDs.includes(v.issue.id))
  if(claim&&(claim.budgetUsd!==null||claim.authoritySessionID!==v.parent.id))return yield* refuse("Current campaign authority or resource limit is unavailable")
  if(Object.entries(v.state.taskRuns??{}).some(([id,r])=>id!==input.taskID&&r.phase!=="revoked"&&r.phase!=="accepted"))return yield* refuse("Initial WP lease occupied by another Task")
  const workflow=yield* Effect.try({try:()=>BoardNative.taskWorkflowBinding(v.revision,graph,input.taskID),catch:()=>refuse("Exact Task workflow binding required")})
  if(v.revision.taskWorkflowBindings)yield* WriteRootsV2.verifySubset(s.atlas.fs,s.location,v.revision.workflowBinding.writePaths,workflow.writePaths)
  const expectedTaskRevision=old&&old.phase!=="revoked"?old.mandateRevision-1:old?.revision??-1
  const frozen=BoardNative.taskMandateIntent({projectID:v.project.id,issueID:v.issue.id,taskID:input.taskID,expectedTaskRevision,campaignID:claim?.campaignID??null,graph,reviewRef:v.review.id,plan:v.revision,workCard:v.validation.workCard,model:input.model,basis})
  if(old&&old.phase!=="revoked"&&(old.mandateID!==frozen.id||old.prompt!==frozen.action.prompt||!same(old.model,input.model)))return yield* refuse("Revoke prior Task mandate before changing it")
  const writer:Writer={kind:"seat",seat:"maestro",sessionID:v.parent.id,messageID:null,callID:null,model:v.parent.model}
  return {v,frozen,writer,workflow,replayed:!!old&&old.phase!=="revoked"}
})
