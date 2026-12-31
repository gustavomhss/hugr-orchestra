export * as BoardNativePackage from './board-native-package'
import path from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import {Effect,Schema} from 'effect'
import {eq} from 'drizzle-orm'
import {BoardNative} from '@orchestra/core/board/native'
import {BoardTaskWorkflowMandate} from '@orchestra/core/board/task-workflow-mandate'
import type {Database} from '@orchestra/core/database/database'
import type {GitCli} from '@orchestra/core/git-cli'
import {EventV2} from '@orchestra/core/event'
import {RelayWorkflowBinding} from '@orchestra/core/relay-workflow-binding'
import {MaestroEvent} from '@orchestra/schema/maestro-event'
import {WorkflowReviewV2} from './workflow/review'
import type {WorkflowSettlementV2} from './workflow/settlement'
type Report=NonNullable<Effect.Success<ReturnType<typeof WorkflowSettlementV2.parsePackageReport>>['report']>
const held=(detail:string)=>new RelayWorkflowBinding.Held({reason:'WORKFLOW_TASK_PACKAGE_CASE_EVIDENCE_UNAVAILABLE',detail})
function relative(root:string,value:string){if(!value||/[\u0000-\u001f\u007f]/.test(value)||value.split(/[\\/]/).some(p=>p==='..'||p.toLowerCase()==='.git')||(process.platform!=='win32'&&(value.includes('\\')||/^[a-z]:/i.test(value))))throw Error('Noncanonical package file');const r=(path.isAbsolute(value)?path.relative(root,value):value).split(path.sep).join('/').replace(/^(?:\.\/)+/,'');if(!BoardNative.packageCasePath(r))throw Error('Package file is outside frozen tree');return r}
export const inventory=Effect.fnUntraced(function*(git:GitCli.Interface,directory:string,tree:string,report:Report){
 if(!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(tree)||!path.isAbsolute(directory)||!report.cases.length||report.cases.length>4096||report.cases.some(c=>c.status!=='pass'))return yield* held('Complete passing case inventory required');
 const cases=yield* Effect.try({try:()=>report.cases.map(c=>({file:relative(directory,c.file),name:c.name,assertions:c.assertions})).sort(BoardNative.packageCaseCompare),catch:()=>held('Invalid report file identity')});if(cases.some((c,i)=>!BoardNative.packageCaseName(c.name)||(i>0&&BoardNative.packageCaseCompare(cases[i-1]!,c)>=0)))return yield* held('Ambiguous package case identities');
 const files=[...new Set(cases.map(c=>c.file))],blobs=new Map<string,string>(),literal=WorkflowReviewV2.literalGit(git);
 for(let i=0;i<files.length;i+=64){const batch=files.slice(i,i+64),wanted=new Set(batch),result=yield* literal.run(['--literal-pathspecs','ls-tree','-r','-z','--full-tree',tree,'--',...batch],{cwd:directory,maxOutputBytes:512*1024});if(result.exitCode||result.truncated)return yield* held('Frozen package test files unavailable');const entries=yield* Effect.try({try:()=>{const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(result.stdout);if(!text.endsWith('\0'))throw Error();return text.slice(0,-1).split('\0')},catch:()=>held('Malformed frozen Git listing')});for(const entry of entries){const m=/^(100644|100755) blob ([a-f0-9]{40}|[a-f0-9]{64})\t([^\0]+)$/.exec(entry);if(!m||m[2]!.length!==tree.length||!wanted.delete(m[3]!)||blobs.has(m[3]!))return yield* held('Case file is not an exact regular frozen blob');blobs.set(m[3]!,m[2]!)}if(wanted.size)return yield* held('Missing tracked case file')}
 return cases.map(c=>({...c,blobSHA:blobs.get(c.file)!}))
},Effect.catchDefect(()=>Effect.fail(held('Package case inventory acquisition failed'))))
export const record=Effect.fnUntraced(function*(s:{db:Database.Interface['db'];events:EventV2.Interface;git:GitCli.Interface},bound:BoardTaskWorkflowMandate.Bound,scope:BoardNative.PackageObservationScope,directory:string,report:Report,mode:'approval'|'repair'='approval'){
 const gradeInput={token:bound.token,binding:bound.binding,settlement:scope.settlement,agentID:bound.executionSessionID};
 const check=Effect.gen(function*(){const current=yield* BoardTaskWorkflowMandate.current(s.db,bound),r=current.run;if(r.phase!=='review-recorded'||!r.candidate||!r.review||!r.reviewResult||!r.placement||r.reviewResult.verdict!==(mode==='repair'?'FIX_FIRST':'APPROVE')||directory!==r.placement.directory||!same(scope,BoardNative.packageObservationScope(bound,r.review.candidateEventID,r.candidate.receipt,r.reviewResult.reviewReceiptID,r.reviewResult.settlement)))return yield* held('Current package observation authority differs');const proof=yield* BoardNative.taskReviewNativeProof(s.db,r.reviewResult.reviewReceiptID).pipe(Effect.mapError(e=>held(e.message)));if(!same(proof,r.reviewResult.receipt))return yield* held('Current package review evidence differs')});
 yield* BoardTaskWorkflowMandate.requireGrade(gradeInput);yield* check;const caseInventory=yield* inventory(s.git,directory,scope.tree,report);yield* BoardTaskWorkflowMandate.requireGrade(gradeInput);
 const body=Schema.decodeUnknownSync(MaestroEvent.Task.PackageObserved.data)({...scope,runner:'bun-test-junit-unfiltered-v1',reportHash:report.sha256,caseInventory}),id=EventV2.ID.make(BoardNative.packageObservationID(body));
 yield* s.events.transact(Effect.gen(function*(){yield* check;const old=yield* s.db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.id,id)).get().pipe(Effect.orDie);if(old){const actual=yield* BoardNative.readPackageObservation(s.db,id,scope).pipe(Effect.mapError(e=>held(e.message)));if(!same(actual,body))return yield* held('Package observation conflict')}else yield* s.events.publish(MaestroEvent.Task.PackageObserved,body,{id});}));yield* BoardTaskWorkflowMandate.requireGrade(gradeInput);return {id,body}
},Effect.mapError(e=>e instanceof RelayWorkflowBinding.Held?e:held(String(e))),Effect.catchDefect(()=>Effect.fail(held('Package observation acquisition failed'))))
