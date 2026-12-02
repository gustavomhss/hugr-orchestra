"""Linux Actions guards for source-only v10 restoration. Fixtures are not native evidence."""
import ast, copy, hashlib, importlib.util, io, json, os, pathlib, platform, subprocess, tempfile, textwrap, unittest, zipfile
from unittest import mock
HERE=pathlib.Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('rehost_v10',HERE/'sol-native-rehost-v10.py')
M=importlib.util.module_from_spec(spec);spec.loader.exec_module(M)
def fixture_binding():
 sessions=[]
 for sid,head in M.HEADS.items():
  sessions.append({'id':sid,'head':head,'headEventID':M.PARENT_EVENT if sid==M.SID else 'evt_fixture_only',
                   'eventCount':head+1,'rawEventsSHA256':'1'*64,'encoding':'canonical-json-array-id-seq-type-raw-data-lf',
                   'sealHash':M.SEALS[sid],'headRawDataSHA256':'2'*64})
 return {'schema':'sol-rehost-binding-v10','sourceHost':copy.deepcopy(M.SOURCE_HOST),'parentSessionID':M.SID,'projectID':M.PROJECT,
         'runtime':{'commit':M.REV,'tree':M.TREE},'case':{'head':M.CASE_HEAD,'tree':M.CASE_TREE},'nativeInputsPending':0,
         'boundary':{'sessions':sessions},'currentCase':{'head':M.CASE_HEAD,'tree':M.CASE_TREE,
         'indexSHA256':'4ff0b5491ec3b75364ab7a2448d6b6ee2a49d5eb21ab9adca55e385f19c0c90c','refsSHA256':'3'*64,'statusSHA256':'4'*64,
         'overlays':[{'path':path,'mode':0o644,'bytes':123,'sha256':'5'*64,'blob':M.EXPECTED_BLOBS[path]} for path in M.OVERLAYS]},
         'candidate':{'commit':M.CANDIDATE,'tree':M.RESULT_TREE,'path':M.CANDIDATE_PATH,'diagnosticStatus':'FAIL',
         'attestationSHA256':'be75c4b810966d7ff16f25d94d292cb6cdb99381d5fb9ac757399c18d01ac296','diagnosticLogSHA256':'8213954c4b3d001fadae5f76e06a242988310d6eb09e61cd1860be67b56c37e5'},
         'configuration':{'sha256':'a06c7f0f010baf6609b475724ae1e9e2840e0d02e2309a8cef7dcb53293a3ede',
         'paths':[str(M.ROOT/'operator/orchestra.json'),str(M.ROOT/'config/orchestra/orchestra.json')],
         'judge':{'backend':'orchestra','providerID':'xai','model':'grok-4.7','credentialID':M.CREDENTIAL_ID,'maxTokens':32768,'votes':1,'variant':None}},
         'cohort':{'manifestSHA256':'6'*64,'cipherSHA256':'7'*64,'cipherBytes':999},
         'pairedCheckpoint':{'sourceKind':'owner-periodic','checkpointID':'8'*32,'zipSHA256':'9'*64,'zipBytes':999,
          'credentialCount':9,'artifactID':None,'artifactDigest':None,'ownerCustodyReadbackSHA256':'a'*64},
         'gitSymbolicRefs':[{'name':'refs/remotes/origin/HEAD','target':'refs/remotes/origin/base'}],
         'arms':[{'token':'arm-e83a7339a5cc27d800e9ea1ab1349f47','state':'awaiting-human','stateFileAbsent':False,'position':'candidate.prepare',
                  'ledger':{'verified':True,'entries':6,'headSequence':5,'headHMAC':'b'*64,'finalEvent':'fixture'}},
                 {'token':'arm-'+'c'*32,'state':None,'stateFileAbsent':True,'position':'fixture',
                  'ledger':{'verified':True,'entries':1,'headSequence':0,'headHMAC':'d'*64,'finalEvent':'fixture'}}]}
class BindingGuards(unittest.TestCase):
 def test_fixture_does_not_alias_host_authority_constant(self):
  b=fixture_binding();b['sourceHost']['runID']=1
  self.assertEqual(M.SOURCE_HOST,{'runID':46773168140,'jobID':143091863607,'attempt':1})
 def test_exact_structural_binding_accepted(self):
  self.assertEqual(M.validate_binding(fixture_binding())['candidate']['diagnosticStatus'],'FAIL')
 def test_each_boundary_and_source_mutation_refused(self):
  changes=[
   (('sourceHost','runID'),1),(('runtime','commit'),'0'*40),(('case','head'),'0'*40),
   (('nativeInputsPending',),1),(('nativeInputsPending',),False),
   (('boundary','sessions',0,'head'),6754),(('boundary','sessions',1,'sealHash'),'0'*64),
   (('boundary','sessions',2,'encoding'),'reserialized-object'),
   (('currentCase','indexSHA256'),'0'*64),(('currentCase','overlays',0,'blob'),'0'*40),
   (('currentCase','overlays',1,'mode'),0o666),(('candidate','diagnosticStatus'),'PASS'),
   (('candidate','attestationSHA256'),'0'*64),(('configuration','sha256'),'9259af4e7dccf9129f63c3dfca7f0c8dae8192cc4b92468c865fb0d42df0e5ef'),
   (('configuration','judge','credentialID'),'cred_recreated'),(('configuration','judge','model'),'different'),
   (('pairedCheckpoint','artifactID'),123),(('pairedCheckpoint','credentialCount'),8),
   (('pairedCheckpoint','checkpointID'),'future'),(('arms',1,'stateFileAbsent'),False)]
  for path,value in changes:
   with self.subTest(path=path):
    b=fixture_binding();cursor=b
    for key in path[:-1]:cursor=cursor[key]
    cursor[path[-1]]=value
    with self.assertRaises((ValueError,KeyError,TypeError)):M.validate_binding(b)
 def test_final_artifact_requires_actual_numeric_id_and_digest(self):
  b=fixture_binding();b['pairedCheckpoint']['sourceKind']='final-artifact'
  with self.assertRaises(ValueError):M.validate_binding(b)
  b['pairedCheckpoint'].update(artifactID=123,artifactDigest='a'*64)
  M.validate_binding(b)
 def test_new_arm_absence_is_not_an_active_statefile(self):
  b=fixture_binding();b['arms'][1]['state']='active'
  with self.assertRaises(ValueError):M.validate_binding(b)
 def test_duplicate_sessions_and_symbolic_refs_refused(self):
  for key in ('sessions','symbolic'):
   b=fixture_binding()
   if key=='sessions':b['boundary']['sessions'].append(copy.deepcopy(b['boundary']['sessions'][0]))
   else:b['gitSymbolicRefs'].append(copy.deepcopy(b['gitSymbolicRefs'][0]))
   with self.assertRaises(ValueError):M.validate_binding(b)
class FilesystemGuards(unittest.TestCase):
 def test_paths_reject_traversal_absolute_and_ambiguous_spelling(self):
  for value in ('../x','a/../x','/etc/passwd','a//b','./x','a\\b','a\nb'):
   with self.subTest(value=value):
    with self.assertRaises(ValueError):M.relative(value)
 def test_only_exact_case_overlay_and_index_are_mutable(self):
  b=fixture_binding()
  for path in ('.git/config','.git/HEAD','packages/tui/src/util/record.ts'):
   with self.assertRaises(ValueError):M.target({'destinationClass':'case-relative','destinationRelative':path},b)
 def test_control_and_runtime_destinations_refused(self):
  b=fixture_binding()
  for path in ('operator/stop.json','operator/upload-complete','operator/host-control.py','operator/actions-job-id',
               'operator/sol-native-rehost-v10.py','orchestra.sqlite','server-password','runtime/evil.py'):
   with self.subTest(path=path):
    with self.assertRaises(ValueError):M.target({'destinationClass':'root-relative','destinationRelative':path,'role':'operator-evidence'},b)
 def test_preserved_evidence_destinations_supported(self):
  b=fixture_binding()
  for path in ('data/orchestra/tool-output/source-receipt','hosted-review-receipts/source.json'):
   self.assertEqual(M.target({'destinationClass':'root-relative','destinationRelative':path,'role':'operator-evidence'},b),M.ROOT/path)
 def test_duplicate_json_and_nonfinite_values_refused(self):
  for value in ('{"a":1,"a":2}','{"a":NaN}','{"a":Infinity}'):
   with self.assertRaises(ValueError):M.parse(value)
 def test_existing_file_is_never_overwritten_by_exclusive_writer(self):
  with tempfile.TemporaryDirectory() as directory:
   base=pathlib.Path(directory);path=base/'receipt';path.write_bytes(b'original')
   with self.assertRaises(FileExistsError):M.write_new(path,b'changed',base=base)
   self.assertEqual(path.read_bytes(),b'original')
 def test_symbolic_destination_directory_is_refused(self):
  with tempfile.TemporaryDirectory() as directory:
   base=pathlib.Path(directory);(base/'outside').mkdir();(base/'link').symlink_to(base/'outside',target_is_directory=True)
   with self.assertRaises(ValueError):M.write_new(base/'link/receipt',b'value',base=base)
 def test_duplicate_physical_destinations_refused_before_any_write(self):
  b=fixture_binding()
  entries=[{'name':name,'sourcePath':None,'bytes':1,'sha256':M.sha(b'x'),'mode':0o600,'destinationClass':'root-relative','destinationRelative':'operator/held-evidence','role':'operator-evidence'} for name in ('first','second')]
  m={'schema':'sol-current-private-filesystem-cohort-v9','sourceHost':M.SOURCE_HOST,'host':M.SOURCE_HOST,
     'sessionID':M.SID,'projectID':M.PROJECT,'runtime':b['runtime'],'case':{**b['case'],'directory':str(M.CASE)},
     'boundary':{**b['boundary'],'pendingInputs':0},'configSHA256':b['configuration']['sha256'],'nativeMutation':False,
     'qualificationComplete':False,'git':{'case':{'state':b['currentCase'],'symbolicRefs':b['gitSymbolicRefs']}},
     'arms':{a['token']:{k:a[k] for k in ('state','stateFileAbsent','position')} for a in b['arms']},
     'ledgers':{a['token']:a['ledger'] for a in b['arms']},'entries':entries}
  raw=json.dumps(m).encode();b['cohort']['manifestSHA256']=M.sha(raw);archive=io.BytesIO()
  with zipfile.ZipFile(archive,'w') as z:
   z.writestr('manifest.json',raw);z.writestr('first',b'x');z.writestr('second',b'x')
  with tempfile.TemporaryDirectory() as directory:
   root=pathlib.Path(directory)
   with mock.patch.object(M,'ROOT',root),mock.patch.object(M,'cold'),mock.patch.object(M.sys,'stdin',mock.Mock(buffer=io.BytesIO(archive.getvalue()))):
    with self.assertRaisesRegex(ValueError,'Duplicate restoration target'):M.install(None,b,{})
   self.assertEqual(list(root.iterdir()),[])
class GitPreservation(unittest.TestCase):
 def test_raw_index_survives_no_optional_locks_readback_after_overlay_replace(self):
  with tempfile.TemporaryDirectory() as directory:
   base=pathlib.Path(directory);repo=base/'case';repo.mkdir()
   def git(*args):return subprocess.run(['git','-C',str(repo),*args],capture_output=True,check=True).stdout
   git('init');git('config','user.email','fixture@example.invalid');git('config','user.name','Fixture')
   source=repo/'error.ts';source.write_text('baseline\n');git('add','error.ts');git('commit','-m','fixture')
   index=(repo/'.git/index').read_bytes()
   with mock.patch.object(M,'CASE',repo),mock.patch.object(M,'OVERLAYS',('error.ts',)):
    M.replace_case(source,b'failed overlay\n',0o644);M.replace_case(repo/'.git/index',index,0o600)
    self.assertEqual(M.git(repo,'status','--porcelain=v1','--untracked-files=all'),b' M error.ts\n')
    self.assertEqual((repo/'.git/index').read_bytes(),index)
class ControllerRestoreGuards(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  text=(HERE.parent/'.github/workflows/sol-native-resume.yml').read_text()
  marker='          cat > "$root/operator/host-control.py" <<\'PYTHON\'\n'
  start=text.index(marker)+len(marker);end=text.index('\n          PYTHON\n',start)
  source=textwrap.dedent(text[start:end])
  tree=ast.parse(source)
  # Exclude module-level command dispatch; test the real restore function.
  tree.body=[node for node in tree.body if isinstance(node,(ast.Import,ast.ImportFrom,ast.FunctionDef,ast.Assign))]
  cls.ns={};exec(compile(tree,'controller-source','exec'),cls.ns)
 def test_wrong_binding_refused_before_database_extraction(self):
  with tempfile.TemporaryDirectory() as directory:
   root=pathlib.Path(directory);(root/'operator').mkdir();(root/'operator/rehost-binding-v10.json').write_text('{}\n')
   with self.assertRaisesRegex(RuntimeError,'exact operator transport binding'):self.ns['restore'](root)
   self.assertFalse((root/'orchestra.sqlite').exists())
 def test_cohort_proof_required_before_checkpoint_open(self):
  with tempfile.TemporaryDirectory() as directory:
   root=pathlib.Path(directory);(root/'operator').mkdir()
   b=fixture_binding();cp=b['pairedCheckpoint']
   raw=json.dumps(b).encode();(root/'operator/rehost-binding-v10.json').write_bytes(raw)
   values={'REHOST_BINDING_SHA256':hashlib.sha256(raw).hexdigest(),'CHECKPOINT_ID':cp['checkpointID'],
           'CHECKPOINT_SOURCE_KIND':cp['sourceKind'],'CHECKPOINT_ARTIFACT_ID':None,'CHECKPOINT_ARTIFACT_DIGEST':None,
           'CHECKPOINT':cp['zipSHA256'],'CHECKPOINT_BYTES':cp['zipBytes']}
   with mock.patch.dict(self.ns,values):
    with self.assertRaisesRegex(RuntimeError,'required operator file'):self.ns['restore'](root)
   self.assertFalse((root/'orchestra.sqlite').exists())
if __name__=='__main__':
 if platform.system()!='Linux' or os.environ.get('GITHUB_ACTIONS')!='true':
  raise SystemExit('Run guards only in an isolated Linux Actions validation directory.')
 unittest.main()
