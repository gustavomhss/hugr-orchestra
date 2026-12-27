import {isDeepStrictEqual as same} from "node:util"

import path from 'node:path'

import {ProjectCopy} from '@orchestra/core/project-copy'

import {KeyedMutex} from '@orchestra/core/effect/keyed-mutex'

import {AbsolutePath} from '@orchestra/core/schema'

import {FSUtil} from '@orchestra/core/fs-util'

import {BoardTaskPlacement} from '@orchestra/schema/board-task-placement'

import {ProjectDirectoryTable} from '@orchestra/core/project/sql'

import {Effect,Exit,Option,Schema,Stream} from "effect"

import {eq} from "drizzle-orm"

import {BoardNative} from "@orchestra/core/board/native"

import {GovernanceRecordsV2} from "./governance/records"

import { refuse, derive, noResult, boardRefused } from "./board-native-task-mandate-context"

import type { Services, Input } from "./board-native-task-mandate-context"



const placementLocks=KeyedMutex.makeUnsafe<string>()

const physicalError=(e:unknown)=>refuse('Task worktree custody unavailable: '+String(e))

const readPlacement=Effect.fn('BoardNativeTaskMandate.readPlacement')(function*(s:Services,d:Effect.Success<ReturnType<typeof derive>>){
 const v=d.v,ports=s.placementPorts
 if(!v.validation.contextRecordID)return yield* refuse('Exact clean grounded Task source and host worktree ports required')
 const c=yield* GovernanceRecordsV2.readContext(s.db,v.validation.contextRecordID)
 if(!ports||!v.revision.taskWorkflowBindings||!v.revision.grounding||!c||c.mode!=='GROUNDED'||c.changedPaths.length||c.sourceIdentityHash!==v.revision.grounding.sourceIdentityHash||c.directory!==v.parent.location.directory||!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(c.headSHA)||v.parent.location.workspaceID!==undefined)return yield* refuse('Exact clean grounded Task source and host worktree ports required')
 const fs=s.atlas.fs,source=yield* ports.git.repo.discover(AbsolutePath.make(c.directory))
 if(!source||(yield* fs.realPath(source.worktree).pipe(Effect.mapError(physicalError)))!==source.worktree||(yield* fs.realPath(source.commonDirectory).pipe(Effect.mapError(physicalError)))!==source.commonDirectory||(yield* ports.git.history.head(source))!==c.headSHA)return yield* refuse('Grounded source commit changed')
 const resolved=yield* ports.projects.resolve(source.worktree)
 if(resolved.id!==v.parent.projectID||resolved.directory!==source.worktree||resolved.vcs?.type!=='git'||resolved.vcs.store!==source.commonDirectory)return yield* refuse('Task source project identity changed')
 const status=yield* s.atlas.git.run(['status','--porcelain=v1','--untracked-files=all','-z'],{cwd:source.worktree})
 if(status.exitCode!==0||status.truncated||status.text()!=='')return yield* refuse('Initial Task source must be clean')
 const basis=d.frozen.action.basis
 if(basis){
  const prior=v.state.taskRuns?.[basis.taskID],history=yield* BoardNative.readProjectJournalEntries(s.db,v.project.id),g=history.find(x=>x.id===prior?.acceptance?.gradeEventID)
  if(!prior?.acceptance||prior.phase!=='accepted'||!g||g.kind!=='card'||g.event.occurredAt===undefined||prior.acceptance.commitSHA!==basis.commitSHA||prior.acceptance.acceptedRef!==basis.acceptedRef)return yield* refuse('Exact accepted predecessor Git basis missing')
  yield* BoardNative.verifyTaskAcceptedArtifact(s.atlas.git,{worktree:source.worktree,commonDirectory:source.commonDirectory,proof:prior.acceptance,occurredAt:g.event.occurredAt}).pipe(Effect.mapError(e=>refuse(e.message)))
 }
 const request=Schema.decodeUnknownSync(BoardTaskPlacement.Request)({sourceDirectory:source.worktree,commonDirectory:source.commonDirectory,directory:BoardNative.taskPlacementDirectory(source.worktree,d.frozen.id),baseSHA:basis?.commitSHA??c.headSHA})
 return {request,source,ports}
})

const physicalTarget=Effect.fn('BoardNativeTaskMandate.physicalTarget')(function*(s:Services,x:Effect.Success<ReturnType<typeof readPlacement>>,writePaths?:readonly string[]){
 const fs=s.atlas.fs,p=x.request,git=x.ports.git,target=yield* git.repo.discover(p.directory)
 if(!target||target.worktree!==p.directory||target.commonDirectory!==p.commonDirectory||(yield* fs.realPath(p.directory).pipe(Effect.mapError(physicalError)))!==p.directory||(yield* git.history.head(target))!==p.baseSHA||(yield* git.history.branch(target))!==undefined)return yield* refuse('Task target is not the exact detached worktree')
 const listed=yield* git.worktree.list(x.source).pipe(Effect.mapError(physicalError));if(!listed.some(t=>t.kind==='linked'&&t.directory===p.directory))return yield* refuse('Task worktree linkage absent')
 const status=yield* s.atlas.git.run(['status','--porcelain=v1','--untracked-files=all','--no-renames','-z'],{cwd:p.directory})
 if(status.exitCode!==0||status.truncated)return yield* refuse('Task status unavailable')
 if(status.text()!==''){
  if(!writePaths)return yield* refuse('Task worktree is not pristine; no reset or deletion')
  for(const row of status.text().split('\0').filter(Boolean)){
   const file=row.slice(3)
   if(row[2]!==' '||!file||path.isAbsolute(file)||path.win32.isAbsolute(file)||file.split(/[\\/]/).includes('..')||!writePaths.some(root=>FSUtil.contains(path.resolve(p.directory,root),path.resolve(p.directory,file))))return yield* refuse('Task worktree changed outside approved write scope')
  }
 }
})

const managedParent=Effect.fn('BoardNativeTaskMandate.managedParent')(function*(s:Services,x:Effect.Success<ReturnType<typeof readPlacement>>,create:boolean){
 const fs=s.atlas.fs,p=x.request,parent=path.dirname(p.directory),entries=yield* fs.readDirectoryEntries(p.sourceDirectory).pipe(Effect.mapError(physicalError)),entry=entries.find(e=>e.name==='.worktrees')
 if(!entry&&!create)return false
 if(entry&&entry.type!=='directory')return yield* refuse('Managed worktree parent is not a directory')
 if(!entry)yield* fs.makeDirectory(parent,{recursive:true}).pipe(Effect.mapError(physicalError))
 if((yield* fs.realPath(parent).pipe(Effect.mapError(physicalError)))!==parent)return yield* refuse('Managed worktree parent is not canonical')
 const existing=yield* fs.readDirectoryEntries(parent).pipe(Effect.mapError(physicalError)),ignore=existing.find(e=>e.name==='.gitignore'),ignorePath=path.join(parent,'.gitignore')
 if(ignore&&(ignore.type!=='file'||(yield* fs.readFileStringSafe(ignorePath).pipe(Effect.mapError(physicalError)))!=='*\n'))return yield* refuse('Managed worktree ignore differs; no overwrite')
 if(!ignore&&create)yield* fs.writePhysical(ignorePath,'*\n',{exclusive:true}).pipe(Effect.mapError(physicalError))
 const candidate=existing.find(e=>e.name===path.basename(p.directory));if(candidate&&candidate.type!=='directory')return yield* refuse('Task destination is not a directory')
 return !!candidate
})

export const placementOrigin=Effect.fn('BoardNativeTaskMandate.placementOrigin')(function*(s:Services,d:Effect.Success<ReturnType<typeof derive>>,allowOutput=false){
 const v=d.v,run=v.state.taskRuns?.[d.frozen.action.taskID]
 if(!v.revision.taskWorkflowBindings)return undefined
 if(!run||run.phase==='revoked'||!run.placement)return yield* refuse('Exact isolated Task worktree checkpoint required')
 const history=yield* BoardNative.readProjectJournalEntries(s.db,v.project.id),origin=yield* Effect.try({try:()=>BoardNative.taskPlacementOrigin(history,v.issue.id,d.frozen.action.taskID,run),catch:physicalError})
 if(!origin)return yield* refuse('Exact placement receipt missing')
 const x=yield* readPlacement(s,d)
 if(!same(x.request,{sourceDirectory:origin.sourceDirectory,directory:origin.directory,commonDirectory:origin.commonDirectory,baseSHA:origin.baseSHA})||!(yield* managedParent(s,x,false)))return yield* refuse('Task worktree placement changed')
 yield* physicalTarget(s,x,allowOutput?d.workflow.writePaths:undefined)
 const resolved=yield* x.ports.projects.resolve(origin.directory)
 if(resolved.id!==v.parent.projectID||resolved.directory!==origin.directory||resolved.vcs?.type!=='git'||resolved.vcs.store!==origin.commonDirectory)return yield* refuse('Task target project identity changed')
 yield* BoardNative.verifyTaskPlacementRegistration(s.db,v.parent.projectID,origin).pipe(Effect.mapError(e=>refuse(e.message)))
 return origin
})

/** Commit intent before creating any worktree. Retry only exact managed pristine target. */
export const place=Effect.fn('BoardNativeTaskMandate.place')(function*(s:Services,input:Input&{mandateID:string}){
 const first=yield* derive(s,input)
 if(first.frozen.id!==input.mandateID)return yield* refuse('Current Task mandate required for placement')
 const initial=yield* readPlacement(s,first)
 return yield* placementLocks.withLock(initial.request.directory)(Effect.gen(function*(){
  let d=yield* derive(s,input),v=d.v,run=v.state.taskRuns?.[input.taskID],x=yield* readPlacement(s,d)
  if(!run||run.mandateID!==input.mandateID||!same(x.request,initial.request)||run.phase==='revoked')return yield* refuse('Current exact placement intent changed')
  if(run.placement){const origin=yield* placementOrigin(s,d);if(!origin)return yield* refuse('Placement receipt missing');return {state:v.state,placement:origin}}
  if(run.phase==='proposed'){
   if(yield* managedParent(s,x,false))return yield* refuse('Task destination existed before request; cannot adopt')
   const existing=yield* s.db.select().from(ProjectDirectoryTable).where(eq(ProjectDirectoryTable.directory,x.request.directory)).limit(1).get().pipe(Effect.orDie);if(existing)return yield* refuse('Task destination registration already exists')
   const action={kind:'task-place-request' as const,taskID:input.taskID,expectedTaskRevision:run.revision,planRef:input.planRef,mandateID:input.mandateID,placement:x.request}
   yield* s.board.nativeCommandWithHost({project:v.project.key,number:v.issue.number,commandID:'task-place-request-'+run.mandateID,expectedRevision:v.state.revision,action},d.writer,{verify:noResult,verifyTask:(req,actor)=>Effect.gen(function*(){const now=yield* derive(s,input),p=yield* readPlacement(s,now);if(!same(req.action,action)||!same(actor,now.writer)||!same(p.request,action.placement)||(yield* managedParent(s,p,false)))return yield* refuse('Task placement intent changed');return action}).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
  }
  d=yield* derive(s,input);v=d.v;run=v.state.taskRuns?.[input.taskID];x=yield* readPlacement(s,d)
  if(!run||run.phase!=='placement-reserved'||run.mandateID!==input.mandateID||!same(run.placementRequest,x.request))return yield* refuse('Committed placement request absent')
  const requests=(yield* BoardNative.readJournalEntries(s.db,v.project.id)).filter(r=>r.event.issueID===v.issue.id&&r.event.commandID==='task-place-request-'+input.mandateID&&r.event.action.kind==='task-place-request'&&same(r.event.action.placement,x.request));if(requests.length!==1)return yield* refuse('Unique exact placement request missing')
  const already=yield* managedParent(s,x,true);if(already)yield* physicalTarget(s,x)
  const copy=yield* x.ports.copies.create({strategy:ProjectCopy.StrategyID.make('git_worktree'),sourceDirectory:x.request.sourceDirectory,directory:AbsolutePath.make(path.dirname(x.request.directory)),name:path.basename(x.request.directory),projectID:v.parent.projectID},{exactName:true,pinnedCommit:x.request.baseSHA,reconcile:already}).pipe(Effect.mapError(physicalError))
  if(copy.directory!==x.request.directory)return yield* refuse('ProjectCopy destination differs')
  yield* physicalTarget(s,x)
  const registration=yield* x.ports.directories.getRegistration({projectID:v.parent.projectID,directory:x.request.directory});if(!registration||registration.strategy!=='git_worktree')return yield* refuse('Task worktree registration absent')
  const placement={...x.request,registrationID:registration.registrationID,requestEventID:requests[0]!.id,workspaceID:null}
  const action={kind:'task-placed' as const,taskID:input.taskID,expectedTaskRevision:run.revision,planRef:input.planRef,mandateID:input.mandateID,placement}
  const state=yield* s.board.nativeCommandWithHost({project:v.project.key,number:v.issue.number,commandID:'task-placed-'+run.mandateID,expectedRevision:v.state.revision,action},d.writer,{verify:noResult,verifyTask:(req,actor)=>Effect.gen(function*(){const now=yield* derive(s,input),p=yield* readPlacement(s,now);if(!same(req.action,action)||!same(actor,now.writer)||!same(p.request,x.request))return yield* refuse('Task placement changed');yield* physicalTarget(s,p);return action}).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
  const now=yield* derive(s,input),origin=yield* placementOrigin(s,now);if(!origin)return yield* refuse('Placement receipt missing');return {state,placement:origin}
 }))
})
