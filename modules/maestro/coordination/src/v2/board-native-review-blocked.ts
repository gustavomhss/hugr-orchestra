export * as BoardNativeReviewBlocked from './board-native-review-blocked'
import {isDeepStrictEqual as same} from 'node:util'
import {Effect,Option,Schema} from 'effect'
import {ToolFailure} from '@orchestra/llm'
import type {Writer} from '@orchestra/schema/board'
import type {Model} from '@orchestra/schema/model'
import {SessionMessage} from '@orchestra/schema/session-message'
import {SessionV2} from '@orchestra/core/session'
import {BoardReviewSession} from '@orchestra/core/board/review-session'
import {TaskTool} from '@orchestra/core/tool/task'
import type {MaestroChainTools} from './tools/chain'
import {ReviewResultV2} from './governance/review-result'
import {ReviewChecksV2} from './workflow/review-checks'
const deny=(message:string)=>new ToolFailure({message:'Board review HOLD: '+message})
export type Scope={lead:SessionV2.ID;authoritySessionID:string;dispatchEventID:string;validationRecordID:string;boardProjectID:string;issueID:string;candidateRef:string;stage:'plan'|'code';model:Model.Ref;task?:typeof import('@orchestra/schema/maestro-event').MaestroEvent.Review.BoardTaskScope.Type}
export const readRetained=Effect.fn('BoardNativeReviewBlocked.readRetained')(function*(s:Pick<MaestroChainTools.Services,'db'|'store'>,x:Scope){
 const promptID=BoardReviewSession.promptID(x.lead,'finish');const retained=yield* BoardReviewSession.recordedTurn(s.db,x.lead,promptID).pipe(Effect.option);if(Option.isNone(retained))return
 const {reservation:r,turn}=retained.value
 if(r.leadSessionID!==x.lead||r.authoritySessionID!==x.authoritySessionID||r.dispatchEventID!==x.dispatchEventID||r.validationRecordID!==x.validationRecordID||r.boardProjectID!==x.boardProjectID||r.issueID!==x.issueID||r.candidateRef!==x.candidateRef||r.stage!==x.stage||!same(r.model,x.model)||!same(r.task,x.task))return yield* deny('Blocked review provenance mismatch')
 const entries=yield* s.store.entries(x.lead).pipe(Effect.mapError(e=>deny(e.message)));const reply=TaskTool.completedReply(entries.map(y=>y.message),SessionMessage.ID.make(promptID));if(!reply||reply.agent!=='lucy'||!same(reply.model,x.model))return
 const card=ReviewResultV2.parse(reply.content.flatMap(p=>p.type==='text'?[p.text]:[]).join('\n'));if(!card||card.outcome!=='blocked'||card.verdict!==undefined)return
 const marker='Host check facts (embed these checks and blockers verbatim; host authority, not model text):\n';const text=turn.prompt.text;const at=text.indexOf(marker);if(at<0||text.indexOf(marker,at+marker.length)>=0)return yield* deny('Actual host blocker facts missing')
 const facts=yield* Effect.try({try:()=>Schema.decodeUnknownSync(Schema.Struct({checks:ReviewChecksV2.Facts.fields.checks,blockers:ReviewChecksV2.Facts.fields.blockers}))(JSON.parse(text.slice(at+marker.length).split('\n')[0])),catch:()=>deny('Malformed actual review facts')})
 if(!same(card.checks,facts.checks)||!same(card.blockers,facts.blockers))return yield* deny('Blocked review differs from host evidence');if(!facts.blockers.length)return
 const actor:Writer={kind:'seat',seat:'lucy',sessionID:x.lead,messageID:reply.id,callID:null,model:x.model};return {disposition:'blocked' as const,actor,sourceReplyID:reply.id,promptID,blockers:card.blockers,checks:card.checks}
})
export const message=(x:NonNullable<Effect.Success<ReturnType<typeof readRetained>>>)=>'Review blocked: '+x.blockers.map(b=>b.kind+': '+b.reason+(b.ref?' ('+b.ref+')':'')).join('; ')+'; source reply '+x.sourceReplyID
