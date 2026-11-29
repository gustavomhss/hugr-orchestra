from hashlib import sha256
from pathlib import Path
import difflib,json,os,subprocess

W=Path('/private/tmp/genesis-change-work')
C=W/'corpus'
E=W/'evidence'
P=Path('modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s2')
base='/private/tmp/genesis-root-next/s2'
source='apps/desktop/src/main/owned-serve.ts'
source_pin='1cde2ff7a71bcf7aecb5d030917b577165135d38'
historical=f'{P}/resume-20261128/evaluation-v2/maintenance-static-plan/owned-serve-proposed.patch'
git=lambda *a, **kw:subprocess.check_output(['git',*a],cwd=W/'record',**kw)
def sha(b):return sha256(b).hexdigest()
def enc(obj):return (json.dumps(obj,ensure_ascii=False,indent=2)+'\n').encode()
def ref(path):return dict(payload_path=path.relative_to(C).as_posix(),sha256=sha(path.read_bytes()))

original=(C/source).read_bytes()
assert original==Path(base,'corpus',source).read_bytes() and original==git('show',f'{source_pin}:{source}')
old=b'const READY_TIMEOUT = 120_000'; new=b'const READY_TIMEOUT = 150_000'
assert original.count(old)==1 and new not in original
patched=original.replace(old,new,1)
patch=git('show',f'd8420d53b4ad568b5e129ef47915fdef433fd3c5:{historical}')
assert b'-'+old+b'\n' in patch and b'+'+new+b'\n' in patch
(E/'original-u1.patch').write_bytes(patch)
(C/source).write_bytes(patched)
temporary_index=E/'source.gitindex'
env=os.environ|{'GIT_INDEX_FILE':str(temporary_index),'GIT_AUTHOR_NAME':'Genesis evidence','GIT_AUTHOR_EMAIL':'genesis-evidence@local.invalid','GIT_COMMITTER_NAME':'Genesis evidence','GIT_COMMITTER_EMAIL':'genesis-evidence@local.invalid'}
git('read-tree',source_pin,env=env)
blob=git('hash-object','-w','--stdin',input=patched).decode().strip()
git('update-index','--cacheinfo',f'100644,{blob},{source}',env=env)
tree=git('write-tree',env=env).decode().strip()
revision=git('commit-tree',tree,'-p',source_pin,input=b'test(genesis): capture isolated U1 S2 source delta\n',env=env).decode().strip()
assert git('diff-tree','--no-commit-id','--name-only','-r',revision).decode().splitlines()==[source]
assert git('show',f'{revision}:{source}')==patched
original_transport=(C/P/'native-package.json').read_bytes()
assert sha(original_transport)=='664112207d8be5643b0981d9d056292254c5219fe49b46d8c8cbbbab3cfc9a28'
transport=json.loads(original_transport); source_refs=0
examples=[]
d=C/P/'root-u1-maintenance'
d.mkdir(exist_ok=True)
changes={
 's2.l1.desktop-web':('120-second ceiling','150-second ceiling'),
 's2.l2.desktop-web':('capped at 120 seconds','capped at 150 seconds'),
 's2.l3.desktop-web':('120-second timeout','150-second timeout'),
}
approval_anchor='71913cee9fda0f5b865fdc5a3162c5137546a003'
for record in transport['artifacts']:
 for row in record['source_refs']:
  if row['path']==source:
   assert row['sha256']==sha(original)
   row.update(commit=revision,git_blob_sha=blob,sha256=sha(patched))
   source_refs+=1
 key=record['key']
 if key not in changes:
  continue
 previous=(C/P/record['body']['path']).read_bytes()
 text=previous.decode()
 before,after=changes[key]
 assert text.count(before)==1 and after not in text
 updated=text.replace(before,after,1)
 payload=d/(key+'.md')
 payload.write_bytes(updated.encode())
 repro=d/(key+'.json')
 repro.write_bytes(enc({'scope':'ordinary S2 maintenance', 'operation':'single recorded timeout literal updated from actual U1 source change',
   'prior_root':approval_anchor,'prior_body_sha256':sha(previous),'current_body_sha256':sha(payload.read_bytes()),
   'source_blob':blob,'source_commit':revision,'source_patch_sha256':sha(patch),'source_before_sha256':sha(original),'source_after_sha256':sha(patched)}))
 # The historical references remain available. This response is the actual deterministic body.
 record['producer_request_ref']=ref(repro)
 record['producer_response_ref']=ref(payload)
 record['body'].update(path=payload.relative_to(C/P).as_posix(),byte_length=len(updated.encode()),sha256=sha(updated.encode()))
 examples.append({'key':key,'prior_body_sha256':sha(previous),'changed_body_sha256':sha(updated.encode()),
  'text_delta':''.join(difflib.unified_diff(text.splitlines(keepends=True),updated.splitlines(keepends=True),key+'-prior',key+'-u1',n=0))})
assert source_refs==2 and len(examples)==3
target=C/P/'native-package-root-u1.json'
target.write_bytes(enc(transport))
replacement={'schema':'s2-root-union-u1-delta/v1','scenario':'Agreed U1 timeout 120 seconds to 150 seconds; isolated only',
 'source_pin':source_pin,'source_commit':revision,'source_git_blob':blob,'original_source_sha256':sha(original),'changed_source_sha256':sha(patched),
 'source_path':source,'original_patch_sha256':sha(patch),'changed_reference_count':source_refs,
 'changed_body_count':len(examples),'examples':examples,
 'transport_path':target.relative_to(C).as_posix(),'transport_sha256':sha(target.read_bytes())}
(E/'candidate-delta.json').write_bytes(enc(replacement))
print(replacement['transport_path'],revision,replacement['transport_sha256'])
