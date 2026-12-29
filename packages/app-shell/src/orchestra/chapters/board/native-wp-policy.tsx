import {createResource,createSignal,Index,onCleanup,Show} from 'solid-js'
import type {ServerBoardNativeProjectOutput,ServerBoardNativeScopeInput,ServerBoardNativeScopeOutput,ServerBoardNativePlanOutput} from '@orchestra/client'
import {useLanguage} from '@/context/language'
import {useServerSDK} from '@/context/server-sdk'
import {refusal} from './model'
type Snapshot=Extract<ServerBoardNativeProjectOutput,{kind:'bound'}>
type Card=Snapshot['cards'][number]
type Action=Extract<ServerBoardNativeScopeInput['action'],{kind:'wp-acceptance-policy-set'}>
type Selection=NonNullable<Action['selection']>
type Case=Selection['requiredCases'][number]
type Draft=Omit<ServerBoardNativeScopeInput,'action'>&{action:Action}
type Row={file:string;name:string;assertions:string}
const blank=():Row=>({file:'',name:'',assertions:''})
const fields=(s:Selection|null|undefined):Row[]=>s?.requiredCases.map(c=>({file:c.file,name:c.name,assertions:String(c.minAssertions)}))??[blank()]
const validCase=(c:Case)=>typeof c.file==='string'&&!!c.file&&c.file.length<=4096&&!c.file.includes('\\')&&!/[\u0000-\u001f\u007f]/.test(c.file)&&!c.file.startsWith('/')&&!/^[a-z]:/i.test(c.file)&&c.file.split('/').every(p=>!!p&&p!=='.'&&p!=='..'&&p.toLowerCase()!=='.git')&&typeof c.name==='string'&&!!c.name.trim()&&c.name.length<=4096&&!c.name.includes('\0')&&Number.isSafeInteger(c.minAssertions)&&c.minAssertions>0&&c.minAssertions<=4096
const validCases=(cases:readonly Case[])=>cases.length>0&&cases.length<=4096&&cases.every(validCase)&&new Set(cases.map(c=>JSON.stringify([c.file,c.name]))).size===cases.length
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const cacheKey=(server:string,board:Snapshot,issueID:string)=>'orchestra.nativeWPPolicy.pending:'+JSON.stringify([server,board.coreProjectID,board.project.id,issueID])
function restore(server:string,board:Snapshot,issueID:string):Draft|undefined{try{
 const d=JSON.parse(sessionStorage.getItem(cacheKey(server,board,issueID))??'null') as Draft|null,a=d?.action
 if(!d||d.coreProjectID!==board.coreProjectID||d.projectID!==board.project.id||typeof d.commandID!=='string'||!uuid.test(d.commandID)||a?.kind!=='wp-acceptance-policy-set'||a.issueID!==issueID||!Number.isSafeInteger(a.expectedRevision)||a.expectedRevision< -1||!Number.isSafeInteger(a.expectedRevision+1))return
 if(a.selection!==null&&(!a.selection||a.selection.mode!=='local-maestro-linear-named-v1'||!Array.isArray(a.selection.requiredCases)||!validCases(a.selection.requiredCases)))return
 return d
}catch{return undefined}}
export default function NativeWPPolicy(p:{server:string;board:Snapshot;card:Card;plan?:Extract<ServerBoardNativePlanOutput,{kind:'verified'}>;onSaved:(r:ServerBoardNativeScopeOutput)=>void}){
 const t=useLanguage().t,sdk=useServerSDK(),api=()=>sdk().orchestra['server.board'];const k=(name:string)=>'orchestra.board.native.policy.'+name
 const id=()=>p.card.issue.id,identity=()=>JSON.stringify([p.server,p.board.coreProjectID,p.board.project.id,id()]);const retained=restore(p.server,p.board,id())
 const [pending,setPending]=createSignal<Draft|undefined>(retained),[editing,setEditing]=createSignal(!!retained?.action.selection),[rows,setRows]=createSignal<Row[]>(fields(retained?.action.selection)),[base,setBase]=createSignal(retained?.action.expectedRevision??-1),[revoke,setRevoke]=createSignal(false),[busy,setBusy]=createSignal(false),[error,setError]=createSignal(''),[saved,setSaved]=createSignal(false)
 let readAbort:AbortController|undefined,writeAbort:AbortController|undefined
 let summaryEl:HTMLElement|undefined,editorEl:HTMLDetailsElement|undefined
 const focusSummary=()=>queueMicrotask(()=>{if(summaryEl?.isConnected)summaryEl.focus()})
 const focusFirst=()=>queueMicrotask(()=>{if(editorEl?.isConnected)editorEl.querySelector<HTMLInputElement>('.native-policy-row input')?.focus()})

 const [options,actions]=createResource(()=>JSON.stringify([identity(),p.board.through]),async()=>{readAbort?.abort();const req=new AbortController();readAbort=req;const scope=identity(),coreProjectID=p.board.coreProjectID,projectID=p.board.project.id;const x=await api().nativeScopeOptions({coreProjectID},{signal:req.signal});if(req.signal.aborted||scope!==identity()||x.coreProjectID!==coreProjectID||(x.availability==='available'&&x.projectID!==projectID))throw Error('WP policy scope mismatch');return x})
 const current=()=>{if(options.loading||options.error)return undefined;const x=options();return x?.coreProjectID===p.board.coreProjectID&&(x.availability!=='available'||x.projectID===p.board.project.id)?x:undefined}
 const eligible=()=>current()?.availability==='available'?current()?.candidates.find(c=>c.issueID===id())?.wpPolicy:undefined
 const policy=()=>current()?.availability==='available'?current()?.wpPolicies?.find(c=>c.issueID===id()):undefined
 const revision=()=>policy()?.revision??-1
 const selection=()=>policy()?.selection??null
 const candidate=():Case[]=>rows().map(r=>({file:r.file,name:r.name,minAssertions:r.assertions.trim()===''?NaN:Number(r.assertions)}))
 const locked=()=>busy()||!!pending()
 const stale=()=>editing()&&current()?.availability==='available'&&base()!==revision()
 const setRow=(i:number,patch:Partial<Row>)=>setRows(v=>v.map((r,n)=>n===i?{...r,...patch}:r))
 const begin=()=>{if(!eligible()?.canSet||locked())return;setRows(fields(selection()));setBase(revision());setEditing(true);setRevoke(false);setError('');setSaved(false);focusFirst()}
 const store=(d:Draft|undefined)=>{setPending(d);try{const key=cacheKey(p.server,p.board,id());if(d)sessionStorage.setItem(key,JSON.stringify(d));else sessionStorage.removeItem(key)}catch{/* retain in memory */}}
 const sameScope=(d:Draft)=>d.coreProjectID===p.board.coreProjectID&&d.projectID===p.board.project.id&&d.action.issueID===id()
 const save=async(next?:Selection|null)=>{
  if(busy()||pending()&&current()?.availability==='disabled')return;let d=pending();if(!d){if(current()?.availability!=='available'||next===undefined)return;if(next===null){if(!eligible()?.canRevoke||!revoke()||base()!==revision())return}else if(!editing()||!eligible()?.canSet||stale()||!validCases(next.requiredCases))return;d={coreProjectID:p.board.coreProjectID,projectID:p.board.project.id,commandID:crypto.randomUUID(),action:{kind:'wp-acceptance-policy-set',issueID:id(),expectedRevision:base(),selection:next}}}
  if(!sameScope(d))return;const scope=identity();store(d);setBusy(true);setError('');setSaved(false);const req=new AbortController();writeAbort=req
  try{const r=await api().nativeScope(d,{signal:req.signal});if(req.signal.aborted||identity()!==scope)return;if(r.coreProjectID!==d.coreProjectID||r.projectID!==d.projectID||r.scopeID!==d.action.issueID||r.kind!=='wp-acceptance-policy'||r.policyRevision!==d.action.expectedRevision+1||!/^evt_board_wp_policy_[a-f0-9]{64}$/.test(r.eventID)||!Number.isSafeInteger(r.through)||r.through<0)throw Error('WP policy receipt mismatch');store(undefined);setEditing(false);setRevoke(false);setSaved(true);void actions.refetch();p.onSaved(r);focusSummary()}catch(e){if(!req.signal.aborted&&identity()===scope){const definitive=typeof e==='object'&&e!==null&&'_tag' in e&&['BoardRefusedError','BoardNotFoundError','InvalidRequestError'].includes(String(e._tag));setError(definitive?(refusal(e)??t(k('conflict'))):t('orchestra.board.native.scopeUnconfirmed'));if(definitive){if(d.action.selection){setRows(fields(d.action.selection));setBase(d.action.expectedRevision);setEditing(true)}else{setEditing(false);setRevoke(false)}store(undefined);void actions.refetch()}}}finally{if(writeAbort===req)setBusy(false)}
 }
 const pinState=()=>{if(current()?.availability!=='available'||!p.card.native?.planRef||p.plan?.planRef!==p.card.native.planRef)return undefined;const ref=p.plan.wpAcceptancePin?.policy.policyRef,live=selection()?policy()?.eventID:undefined;return ref===live?(ref?'matches':undefined):'drift'}
 onCleanup(()=>{readAbort?.abort();writeAbort?.abort()})
 const summary=()=>options.loading?t('orchestra.board.loading'):current()?.availability!=='available'?t(k('unavailable')):selection()?t(k('revision'),{count:String(revision()+1)}):policy()?t(k('revoked')):t(k('notConfigured'))
 const retryAllowed=()=>!busy()&&current()?.availability!=='disabled'
 return <details ref={el=>editorEl=el} class="native-section native-policy-editor" data-native-policy-editor open={!!retained}>
   <summary ref={el=>summaryEl=el}><span>{t(k('title'))}</span><span class="board-quiet">{summary()}</span><Show when={pinState()==='drift'}><span class="board-held-note" data-native-policy-held>{t(k('held'))}</span></Show></summary>
   <p class="board-quiet">{t(k('hint'))}</p>
   <p class="native-policy-mode">{t(k('mode'))}</p>
   <Show when={options.loading}><p role="status" class="board-quiet">{t('orchestra.board.loading')}</p></Show>
   <Show when={options.error}><button type="button" class="mx-btn" onClick={()=>void actions.refetch()}>{t('orchestra.board.retry')}</button></Show>
   <Show when={current()&&current()?.availability!=='available'}><p class="board-quiet">{current()?.reason??t(k('unavailable'))}</p></Show>
   <Show when={current()?.availability==='available'&&(!eligible()||!eligible()?.canSet)&&!editing()}><p class="board-quiet">{eligible()?.reason??t(k('unavailable'))}</p></Show>
   <Show when={pinState()}>{x=><p class="native-policy-note" data-policy-pin={x()}>{t(k(x()))}</p>}</Show>
   <Show when={(!editing()&&!pending()||stale())&&selection()}>{s=><div class="native-policy-cases"><Show when={stale()}><p class="board-quiet">{t(k('revision'),{count:String(revision()+1)})}</p></Show><Index each={s().requiredCases}>{c=><article class="native-policy-case"><b>{c().name}</b><span class="board-quiet">{c().file}</span><small class="board-quiet">{t('orchestra.board.native.wpClosure.assertions',{count:String(c().minAssertions)})}</small></article>}</Index></div>}</Show>
   <Show when={stale()&&!selection()}><p class="board-quiet">{t(k('revoked'))}</p></Show>
   <Show when={policy()}>{v=><details class="native-policy-evidence"><summary>{t(k('versionDetails'))}</summary><code class="board-id">{v().eventID}</code></details>}</Show>
   <form class="native-scope-editor native-policy-form" onSubmit={e=>{e.preventDefault();void (pending()?save():save({mode:'local-maestro-linear-named-v1',requiredCases:candidate()}))}}>
     <Show when={editing()}>
       <Index each={rows()}>{(r,i)=><fieldset class="native-policy-row"><legend>{t(k('case'),{count:String(i+1)})}</legend>
         <label>{t(k('file'))}<input value={r().file} disabled={locked()} required onInput={e=>setRow(i,{file:e.currentTarget.value})}/></label>
         <label>{t(k('name'))}<input value={r().name} disabled={locked()} required onInput={e=>setRow(i,{name:e.currentTarget.value})}/></label>
         <label>{t(k('assertions'))}<input type="number" min="1" max="4096" step="1" value={r().assertions} disabled={locked()} required onInput={e=>setRow(i,{assertions:e.currentTarget.value})}/></label>
         <button type="button" class="mx-btn" aria-label={t(k('removeCase'),{count:String(i+1)})} disabled={locked()||rows().length<=1} onClick={()=>setRows(v=>v.filter((_,n)=>n!==i))}>{t(k('remove'))}</button>
       </fieldset>}</Index>
       <Show when={!pending()}><button type="button" class="mx-btn" disabled={busy()||rows().length>=4096} onClick={()=>setRows(v=>[...v,blank()])}>{t(k('add'))}</button></Show>
       <Show when={stale()}><p role="alert">{t(k('stale'))}</p><button type="button" class="mx-btn" disabled={locked()} onClick={()=>setBase(revision())}>{t(k('rebase'))}</button></Show>
       <Show when={!pending()}><div class="native-policy-actions"><button type="submit" class="mx-btn" disabled={locked()||stale()||!eligible()?.canSet||!validCases(candidate())}>{t(k('save'))}</button><button type="button" class="mx-btn" disabled={locked()} onClick={()=>{setEditing(false);setError('');focusSummary()}}>{t(k('cancel'))}</button></div></Show>
     </Show>
     <Show when={!editing()&&!pending()&&!revoke()}><div class="native-policy-actions"><Show when={eligible()?.canSet}><button type="button" class="mx-btn" onClick={begin}>{t(k(selection()?'edit':'configure'))}</button></Show><Show when={eligible()?.canRevoke}><button type="button" class="mx-btn" onClick={()=>{setBase(revision());setRevoke(true);setError('');setSaved(false)}}>{t(k('revoke'))}</button></Show></div></Show>
     <Show when={revoke()&&!pending()}><p class="native-policy-note">{t(k('revokeHint'))}</p><div class="native-policy-actions"><button type="button" class="mx-btn" disabled={busy()||base()!==revision()||!eligible()?.canRevoke} onClick={()=>void save(null)}>{t(k('confirmRevoke'))}</button><button type="button" class="mx-btn" onClick={()=>{setRevoke(false);focusSummary()}}>{t(k('cancel'))}</button></div></Show>
     <Show when={pending()}><p class="board-quiet">{t(k(pending()?.action.selection===null?'pendingRevoke':'pending'))}</p><button type="button" class="mx-btn" disabled={!retryAllowed()} onClick={()=>void save()}>{t('orchestra.board.native.stageRetry')}</button></Show>
     <Show when={error()}><p role="alert">{error()}</p></Show><Show when={saved()}><p role="status" class="native-accepted">{t(k('saved'))}</p></Show>
   </form>
 </details>
}
