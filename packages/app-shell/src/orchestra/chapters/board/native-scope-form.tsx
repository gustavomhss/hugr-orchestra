import {createMemo,createResource,createSignal,For,onCleanup,Show} from 'solid-js'
import type {ServerBoardNativeProjectOutput,ServerBoardNativeScopeInput,ServerBoardNativeScopeOutput} from '@orchestra/client'
import {useLanguage} from '@/context/language'
import {useServerSDK} from '@/context/server-sdk'
import {refusal} from './model'
type Project=Extract<ServerBoardNativeProjectOutput,{kind:'bound'}>
type Kind='campaign'|'sprint'
type Draft=Omit<ServerBoardNativeScopeInput,'action'>&{action:Extract<ServerBoardNativeScopeInput['action'],{kind:'campaign-create'|'sprint-set'}>}
const cacheKey=(server:string,p:Project,kind:Kind,sprintID?:string)=>'orchestra.nativeScope.pending:'+JSON.stringify([server,p.coreProjectID,p.project.id,kind,sprintID??'new'])
function restore(server:string,p:Project,kind:Kind,sprintID?:string):Draft|undefined{
  try{
    const d=JSON.parse(sessionStorage.getItem(cacheKey(server,p,kind,sprintID))??'null') as Draft|null
    const a=d?.action
    const ids=(v:unknown):v is string[]=>Array.isArray(v)&&v.every(id=>typeof id==='string')
    if(!d||d.coreProjectID!==p.coreProjectID||d.projectID!==p.project.id||typeof d.commandID!=='string'||!a||!['campaign-create','sprint-set'].includes(a.kind)||typeof a.title!=='string'||!ids(a.memberWPIDs))return
    if(kind==='campaign'&&a.kind==='campaign-create'&&ids(a.acquiredWPIDs)&&typeof a.authoritySessionID==='string'&&(a.budgetUsd===null||Number.isFinite(a.budgetUsd)&&a.budgetUsd>=0))return d
    if(kind==='sprint'&&a.kind==='sprint-set'&&(a.sprintID===(sprintID??null))&&Number.isInteger(a.expectedRevision))return d
  }catch{return undefined}
}
export default function NativeScopeForm(p:{server:string;board:Project;kind:Kind;initialIDs:readonly string[];sprint?:Project['sprints'][number];onClose:()=>void;onSaved:(receipt:ServerBoardNativeScopeOutput)=>void}){
 const t=useLanguage().t,sdk=useServerSDK(),api=()=>sdk().orchestra['server.board'];const retained=restore(p.server,p.board,p.kind,p.sprint?.sprintID)
 const [pending,setPending]=createSignal<Draft|undefined>(retained),[name,setName]=createSignal(retained?.action.title??p.sprint?.title??''),[members,setMembers]=createSignal<string[]>([...(retained?.action.memberWPIDs??p.sprint?.memberWPIDs??p.initialIDs)]),[acquired,setAcquired]=createSignal<string[]>(retained?.action.kind==='campaign-create'?[...retained.action.acquiredWPIDs]:[]),[authority,setAuthority]=createSignal(retained?.action.kind==='campaign-create'?retained.action.authoritySessionID:''),[budget,setBudget]=createSignal(retained?.action.kind==='campaign-create'&&retained.action.budgetUsd!==null?String(retained.action.budgetUsd):''),[query,setQuery]=createSignal(''),[busy,setBusy]=createSignal(false),[error,setError]=createSignal('')
 let readAbort:AbortController|undefined,writeAbort:AbortController|undefined
 const identity=()=>JSON.stringify([p.server,p.board.coreProjectID,p.board.project.id])
 const [options,actions]=createResource(identity,async()=>{readAbort?.abort();const request=new AbortController();readAbort=request;const x=await api().nativeScopeOptions({coreProjectID:p.board.coreProjectID},{signal:request.signal});if(x.coreProjectID!==p.board.coreProjectID||(x.availability==='available'&&x.projectID!==p.board.project.id))throw Error('Scope options identity mismatch');return x})
 const current=()=>{if(options.loading||options.error)return undefined;const o=options();return o?.coreProjectID===p.board.coreProjectID&&(o.projectID===p.board.project.id||o.availability!=='available')?o:undefined}
 const candidate=()=>new Map(current()?.candidates.map(c=>[c.issueID,c])??[])
 const picked=()=>authority()||(current()?.authorities.length===1?current()!.authorities[0]!.sessionID:'')
 const filtered=createMemo(()=>p.board.cards.filter(c=>{const q=query().trim().toLocaleLowerCase();return !q||`${c.issue.ref} ${c.issue.title} ${p.board.epics.find(e=>e.number===c.issue.epic)?.title??''}`.toLocaleLowerCase().includes(q)}))
 const toggleMember=(id:string,checked:boolean)=>{if(checked)setMembers(v=>v.includes(id)?v:[...v,id]);else{setMembers(v=>v.filter(x=>x!==id));setAcquired(v=>v.filter(x=>x!==id))}}
 const toggleClaim=(id:string,checked:boolean)=>{if(checked&&members().includes(id)&&candidate().get(id)?.claimable)setAcquired(v=>v.includes(id)?v:[...v,id]);else setAcquired(v=>v.filter(x=>x!==id))}
 const disabled=()=>busy()||!!pending()
 const store=(d:Draft|undefined)=>{setPending(d);try{if(d)sessionStorage.setItem(cacheKey(p.server,p.board,p.kind,p.sprint?.sprintID),JSON.stringify(d));else sessionStorage.removeItem(cacheKey(p.server,p.board,p.kind,p.sprint?.sprintID))}catch{/* same in-memory retry remains */}}
 const validBudget=()=>budget().trim()===''||Number.isFinite(Number(budget()))&&Number(budget())>=0
 const ready=()=>name().trim()&&current()?.availability==='available'&&(p.kind==='sprint'||members().length>0&&acquired().length>0&&acquired().every(id=>members().includes(id)&&candidate().get(id)?.claimable)&&current()?.authorities.some(a=>a.sessionID===picked())&&validBudget())
 const save=async()=>{if(busy()||!pending()&&!ready())return;const d:Draft=pending()??{coreProjectID:p.board.coreProjectID,projectID:p.board.project.id,commandID:crypto.randomUUID(),action:p.kind==='campaign'?{kind:'campaign-create',title:name().trim(),authoritySessionID:picked(),memberWPIDs:members(),acquiredWPIDs:acquired(),budgetUsd:budget().trim()===''?null:Number(budget())}:{kind:'sprint-set',sprintID:p.sprint?.sprintID??null,expectedRevision:p.sprint?.revision??-1,title:name().trim(),memberWPIDs:members()}}
  const scope=identity();store(d);setBusy(true);setError('');const request=new AbortController();writeAbort=request
  try{const r=await api().nativeScope(d,{signal:request.signal});if(request.signal.aborted||identity()!==scope)return;if(r.coreProjectID!==d.coreProjectID||r.projectID!==d.projectID||r.kind!==p.kind||!r.scopeID||!r.eventID)throw Error('Scope receipt mismatch');store(undefined);p.onSaved(r)}catch(e){if(!request.signal.aborted&&identity()===scope){const definitive=typeof e==='object'&&e!==null&&'_tag' in e&&['BoardRefusedError','BoardNotFoundError','InvalidRequestError'].includes(String(e._tag));const problem=definitive?refusal(e):undefined;setError(problem??t('orchestra.board.native.scopeUnconfirmed'));if(definitive){store(undefined);void actions.refetch()}}}finally{if(writeAbort===request)setBusy(false)}
 }
 onCleanup(()=>{readAbort?.abort();writeAbort?.abort()})
 return <form class="board-rail native-section native-scope-editor" onSubmit={e=>{e.preventDefault();void save()}}>
  <header class="native-board-tools"><h2>{t(p.kind==='campaign'?'orchestra.board.native.newCampaign':p.sprint?'orchestra.board.native.editSprint':'orchestra.board.native.newSprint')}</h2><button type="button" class="mx-btn" disabled={busy()} onClick={p.onClose}>{t('orchestra.board.native.captureClose')}</button></header>
  <Show when={options.loading}><p role="status">{t('orchestra.board.loading')}</p></Show><Show when={options.error}><button type="button" class="mx-btn" onClick={()=>void actions.refetch()}>{t('orchestra.board.retry')}</button></Show>
  <Show when={current()&&current()?.availability!=='available'}><p class="board-quiet">{current()?.reason??t('orchestra.board.native.scopeUnavailable')}</p></Show>
  <label>{t('orchestra.board.native.scopeTitle')}<input value={name()} disabled={disabled()} onInput={e=>setName(e.currentTarget.value)} required/></label>
  <Show when={p.kind==='campaign'}><label>{t('orchestra.board.native.stageAuthority')}<select value={picked()} disabled={disabled()} onChange={e=>setAuthority(e.currentTarget.value)}><option value="" disabled>{t('orchestra.board.native.chooseAuthority')}</option><For each={current()?.authorities}>{a=><option value={a.sessionID}>{a.title}</option>}</For></select></label><label>{t('orchestra.board.native.scopeBudget')}<input type="number" min="0" step="0.01" value={budget()} disabled={disabled()} onInput={e=>setBudget(e.currentTarget.value)}/></label><p class="board-quiet">{t('orchestra.board.native.scopeClaimHint')}</p></Show>
  <div class="native-board-tools"><label>{t('orchestra.board.native.scopeFind')}<input value={query()} onInput={e=>setQuery(e.currentTarget.value)}/></label><Show when={p.kind==='campaign'}><button type="button" class="mx-btn" disabled={disabled()} onClick={()=>setAcquired(members().filter(id=>candidate().get(id)?.claimable))}>{t('orchestra.board.native.acquireEligible')}</button></Show></div>
  <div class="native-scope-members"><For each={filtered()}>{c=><div class="board-row native-scope-choice"><label><input type="checkbox" checked={members().includes(c.issue.id)} disabled={disabled()} onChange={e=>toggleMember(c.issue.id,e.currentTarget.checked)}/><span><small class="board-id">{c.issue.ref}</small><b>{c.issue.title}</b></span></label><Show when={p.kind==='campaign'&&members().includes(c.issue.id)}><label><input type="checkbox" checked={acquired().includes(c.issue.id)} disabled={disabled()||!candidate().get(c.issue.id)?.claimable} onChange={e=>toggleClaim(c.issue.id,e.currentTarget.checked)}/>{t('orchestra.board.native.acquireWP')}</label><Show when={!candidate().get(c.issue.id)?.claimable}><small class="board-quiet">{candidate().get(c.issue.id)?.reason??t('orchestra.board.native.scopeUnavailable')}</small></Show></Show></div>}</For></div>
  <p role="status" class="board-quiet">{t('orchestra.board.native.scopeSelected',{count:String(members().length)})}<Show when={p.kind==='campaign'}> · {t('orchestra.board.native.scopeAcquired',{count:String(acquired().length)})}</Show></p>
  <Show when={error()}><p role="alert">{error()}</p></Show><Show when={pending()}><p class="board-quiet">{t('orchestra.board.native.scopeUnconfirmed')}</p></Show>
  <button type="submit" class="mx-btn" disabled={busy()||!pending()&&!ready()}>{t(pending()?'orchestra.board.native.stageRetry':p.kind==='campaign'?'orchestra.board.native.startCampaign':'orchestra.board.native.saveSprint')}</button>
 </form>
}
