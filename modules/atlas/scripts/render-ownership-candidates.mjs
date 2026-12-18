// Documentary artifacts only; never installs or activates a skill.
import {createHash} from 'node:crypto';
import {readFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const preserved=new Map([["apps/cli","f9f2ff5b91ecca69f8302b6e29b05b609fd89f27"],["modules/engine-adapters/glm","0caf5da57707117f6c977299c81a4bb95e0c8ce3"],["modules/relay","693255c8aa6b1db83aaf038b21879e172e12d7c5"],["native/omni/bindings/node","de184f24e4b0ab87eef7d768e3f64dd2ea1dff00"],["packages/schema","dca11103a6979e0bcc3f2dc7c06303f1242dfdd1"],["packages/server","4727d5806efb01ca98eb7eefdf1bdcc1795206ab"]]);
const hash=x=>createHash('sha256').update(x).digest('hex');
const compare=(a,b)=>a<b?-1:a>b?1:0;
const json=x=>JSON.stringify(x,null,2)+'\n';
// Extracts are evidence, not markdown resolved relative to the generated file.
const prose=s=>s.replace(/!?\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g,'$1').replace(/(?:^|\s+)People, through the installed app\.(?=\s|$)/g,' ').trim();
const one=x=>typeof x==='string' && x.trim().length>0 && !/[\u0000-\u001f\u007f]/.test(x);
const safePath=p=>one(p)&&!p.includes('\\')&&!p.split('/').some(c=>!c||c==='..'||c==='.');
const gh=(ref,path)=>'https://github.com/gustavomhss/hugr-orchestra/blob/'+ref+'/'+path.split('/').map(encodeURIComponent).join('/');
function genesisNote(g) {
 return '\n\n  Genesis evidence: [`'+g.key+'`]('+gh(g.ref,g.path)+'#L'+g.line+') ('+g.scope+'). Body blob `'+g.blob+'`; SHA-256 `'+g.sha256+'`.\n\n  [Pinned readback]('+gh(g.readback.ref,g.readback.path)+') (blob `'+g.readback.blob+'`; SHA-256 `'+g.readback.sha256+'`); generation `'+g.generation+'`.';
}
export function render(manifest, inventoryIds){
 if(!/^[0-9a-f]{40}$/.test(manifest.sourceRevision)||!Array.isArray(manifest.units)||!Array.isArray(inventoryIds))throw Error('invalid manifest');
 const ids=manifest.units.map(u=>u.id).sort(compare),expected=[...inventoryIds].sort(compare);
 if(!expected.length||ids.length!==new Set(ids).size||JSON.stringify(ids)!==JSON.stringify(expected))throw Error('inventory membership mismatch');
 const files=new Map(), entries=[];
 for(const u of [...manifest.units].sort((a,b)=>compare(a.id,b.id))){
  if((u.id!=='.'&&!safePath(u.id))||!Array.isArray(u.facts))throw Error('invalid unit');
  const base={id:u.id};
  if(preserved.has(u.id)){entries.push({...base,status:'preserved',path:u.id+'/skill-draft.md',gitBlob:preserved.get(u.id)});continue}
  if(!u.facts.length){if(!one(u.reason))throw Error('missing exception reason: '+u.id);entries.push({...base,status:'exception',reason:u.reason});continue}
  const facts=u.facts.map(f=>{
   if(!one(f.text)||!safePath(f.sourcePath)||!['git','genesis'].includes(f.sourceKind)||!/^[0-9a-f]{40}$/.test(f.sourceBlob))throw Error('invalid evidence: '+u.id);
   if(!Number.isSafeInteger(f.lineStart)||!Number.isSafeInteger(f.lineEnd)||f.lineStart<1||f.lineEnd<f.lineStart)throw Error('invalid line range: '+u.id);
   if(f.sourceKind==='genesis'&&!one(f.recordId))throw Error('missing Genesis record identifier');
   const g=f.genesisMatch;
   if(g && (!one(g.key)||!one(g.scope)||!safePath(g.path)||!safePath(g.readback?.path)||!one(g.readback?.ref)||!Number.isSafeInteger(g.line)||g.line<1||![g.blob,g.ref].every(x=>/^[0-9a-f]{40}$/.test(x))||![g.sha256,g.generation].every(x=>/^[0-9a-f]{64}$/.test(x))))throw Error('invalid Genesis match');
   return {text:prose(f.text),...(g?{genesisMatch:g}:{}),sourceKind:f.sourceKind,sourcePath:f.sourcePath,sourceBlob:f.sourceBlob,lineStart:f.lineStart,lineEnd:f.lineEnd,...(f.sourceKind==='genesis'?{recordId:f.recordId}:{})};
  }).filter(f=>f.text).sort((a,b)=>compare(JSON.stringify(a),JSON.stringify(b)));
  if(!facts.length)throw Error('empty normalized body');
  if(new Set(facts.map(f=>JSON.stringify(f))).size!==facts.length)throw Error('duplicate evidence');
  const file='bulk/'+Buffer.from(u.id).toString('hex')+'/skill-draft.md';
  const lines=facts.map(f=>'- '+f.text+'\n  Source: '+f.sourceKind+' '+JSON.stringify(f.sourcePath)+' @ '+f.sourceBlob+' L'+f.lineStart+'–'+f.lineEnd+(f.recordId?' record '+JSON.stringify(f.recordId):'')+(f.genesisMatch?genesisNote(f.genesisMatch):''));
  const body='# '+u.id+'\n\nDocumentary candidate, not an activated Ownership skill.\n\n## Working in this territory\n\n'+lines.join('\n\n')+'\n\n## Before relying on these claims\n\nCheck the cited blobs against the target revision before applying this guidance. These facts do not assign an owner or authorize changes outside this territory.\n';
  files.set(file,body);entries.push({...base,status:'generated',path:file,sha256:hash(body),facts:facts.length});
 }
 const counts=Object.fromEntries(['preserved','generated','exception'].map(k=>[k,entries.filter(e=>e.status===k).length]));
 files.set('bulk-index.json',json({schemaVersion:1,sourceRevision:manifest.sourceRevision,publication:'HOLD',ratified:false,consumption:'NOT_MEASURED',denominator:entries.length,counts,entries}));return files;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [inputs,inventory,destination]=process.argv.slice(2);
 if(!destination) throw Error('Usage: node render-ownership-candidates.mjs INPUTS.json INVENTORY-IDS.json NEW_OUTPUT_DIRECTORY');
 const files=render(JSON.parse(readFileSync(inputs,'utf8')),JSON.parse(readFileSync(inventory,'utf8')));
 mkdirSync(destination);for(const [p,body] of files){const path=join(destination,p);mkdirSync(join(path,'..'),{recursive:true});writeFileSync(path,body,{flag:'wx'});}
}
