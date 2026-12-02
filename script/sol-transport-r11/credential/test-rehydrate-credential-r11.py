"""Synthetic guards only; no runtime imports, native DB, cipher key or provider access."""
import ast,copy,hashlib,importlib.util,json,os,pathlib,platform,unittest
from types import SimpleNamespace
from unittest import mock
P=pathlib.Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('rehydration_guards',P/'rehydrate-credential-remote-r11.py')
M=importlib.util.module_from_spec(spec);spec.loader.exec_module(M)
def fixture():
 rows=[{'id':M.CID if i==0 else 'cred_fixture_'+str(i),'integration_id':'xai','label':M.LABEL if i==0 else 'fixture',
        'time_created':1,'time_updated':10,'valueClass':'placeholder','valueSHA256':M.sha(b'{}')} for i in range(9)]
 before={'journalMode':'delete','schemaSHA256':'schema_fixture','nonCredentialTables':{'event':{'sha256':'unchanged_fixture'}},
         'migrationJournalSHA256':'migrations_fixture','credentials':rows,'parentHead':7447,'currentChildHead':125,'oldChildHead':38,'pendingInputs':0}
 after=copy.deepcopy(before);after['journalMode']='wal'
 for i,row in enumerate(after['credentials']):row.update(time_updated=20,valueClass='sealed',valueSHA256=('fixture_cipher_'+str(i)))
 return before,after
class SealingBoundaryGuards(unittest.TestCase):
 def test_records_nine_initialization_changes_separately(self):
  before,after=fixture();proof=M.initialization_delta(before,after)
  self.assertEqual(proof['credentialRowsChangedByObservedInitialization'],9)
  self.assertEqual(proof['restoredJournalMode'],'delete');self.assertEqual(proof['startedJournalMode'],'wal')
  self.assertEqual(proof['otherCredentialRowsUnchangedClaimStartsAt'],'post-sealing inspection boundary')
 def test_plaintext_startup_boundary_is_refused(self):
  before,after=fixture();after['credentials'][1]['valueClass']='placeholder'
  with self.assertRaises(M.Refused):M.initialization_delta(before,after)
 def test_wrong_count_or_identity_is_refused(self):
  for which in ('count','id'):
   before,after=fixture()
   if which=='count':after['credentials'].pop()
   else:after['credentials'][1]['id']='cred_recreated'
   with self.assertRaises(M.Refused):M.initialization_delta(before,after)
 def test_initialization_cannot_change_history_or_metadata(self):
  for which in ('event','label','journal','time'):
   before,after=fixture()
   if which=='event':after['nonCredentialTables']['event']['sha256']='changed'
   if which=='label':after['credentials'][0]['label']='changed'
   if which=='journal':after['journalMode']='off'
   if which=='time':after['credentials'][0]['time_updated']=10
   with self.assertRaises(M.Refused):M.initialization_delta(before,after)
class SameIdWriteGuards(unittest.TestCase):
 def test_only_target_value_and_native_timestamp_are_allowed(self):
  _,before=fixture();after=copy.deepcopy(before);after['credentials'][0].update(time_updated=30,valueSHA256='rehydrated')
  self.assertEqual(M.same_id_delta(before,after),['value','time_updated'])
 def test_other_credential_or_history_changes_are_refused(self):
  for which in ('other_value','other_time','target_label','history','created','removed','journal'):
   _,before=fixture();after=copy.deepcopy(before);after['credentials'][0].update(time_updated=30,valueSHA256='rehydrated')
   if which=='other_value':after['credentials'][1]['valueSHA256']='changed'
   if which=='other_time':after['credentials'][1]['time_updated']=30
   if which=='target_label':after['credentials'][0]['label']='renamed'
   if which=='history':after['nonCredentialTables']['event']['sha256']='changed'
   if which=='created':after['credentials'].append(copy.deepcopy(after['credentials'][0]))
   if which=='removed':after['credentials'].pop()
   if which=='journal':after['journalMode']='delete'
   with self.assertRaises(M.Refused):M.same_id_delta(before,after)
 def test_canonical_original_metadata_hash(self):
  self.assertEqual(M.sha(M.canonical({'type':'key'})),M.META_SHA)
def owner_module():
 spec=importlib.util.spec_from_file_location('owner_r11',P/'rehydrate-credential-r11.py')
 owner=importlib.util.module_from_spec(spec);spec.loader.exec_module(owner);return owner
O=owner_module()
def transport_fixture():
 host={'runID':90000000001,'jobID':90000000002,'attempt':1,'workflowSource':'1'*40,'branch':'sol-v10-transport'}
 mapping={'schema':'sol-transport-recovery-map-r11','executionHost':copy.deepcopy(host),'bindingSHA256':'b'*64}
 restored={'schema':'sol-current-state-restoration-r11','executionHost':copy.deepcopy(host),
           'bindingSHA256':'b'*64,'transportMapSHA256':'a'*64,'nativeInputsCreated':False,'nativeInputsPending':0}
 binding={'schema':'sol-transport-recovery-binding-r11','boundary':{'sessions':[{'id':sid,'head':head} for sid,head in M.SESSION_HEADS.items()]}}
 return host,mapping,restored,binding,'a'*64,'b'*64
def function_ast(path,name):
 tree=ast.parse(path.read_bytes());rows=[x for x in tree.body if isinstance(x,(ast.FunctionDef,ast.ClassDef)) and x.name==name]
 if len(rows)!=1:raise AssertionError(name)
 if name=='preflight' and path.parent==P:restore_original_readback(rows[0])
 return ast.dump(rows[0],include_attributes=False)
def restore_original_readback(preflight):
 expected=ast.parse('filesystem,cohort=filesystem_readback(module,binding)').body[0]
 slots=[i for i,node in enumerate(preflight.body) if ast.dump(node,include_attributes=False)==ast.dump(expected,include_attributes=False)]
 if len(slots)!=1:raise AssertionError('exactly one scoped filesystem readback required')
 offset=slots[0]
 preflight.body[offset:offset+1]=ast.parse('filesystem=module.state(binding,False);cohort=module.verify_cohort_files(binding)').body
class R11ProvenanceAndBoundaryGuards(unittest.TestCase):
 def test_exact_new_tuple_and_7447_boundary_are_accepted(self):
  for module in (M,O):module.validate_restoration(*transport_fixture())
 def test_retired_hosts_are_refused(self):
  for module in (M,O):
   for run_id in (46773168140,46811122274):
    host=transport_fixture()[0];host['runID']=run_id
    with self.assertRaises(module.Refused):module.validate_host(host)
 def test_branch_sha_and_exact_actual_tuple_are_required(self):
  for module in (M,O):
   for kind in ('old_branch','short_sha','missing_job','extra_tuple_field','boolean_run','zero_attempt'):
    host=transport_fixture()[0]
    if kind=='old_branch':host['branch']='sol-tutubom-v10'
    if kind=='short_sha':host['workflowSource']='1'*7
    if kind=='missing_job':host.pop('jobID')
    if kind=='extra_tuple_field':host['predictedRunID']=1
    if kind=='boolean_run':host['runID']=True
    if kind=='zero_attempt':host['attempt']=0
    with self.assertRaises(module.Refused):module.validate_host(host)
 def test_old_schema_or_new_map_on_wrong_host_is_refused(self):
  for module in (M,O):
   for kind in ('map','restoration','binding','host'):
    args=list(transport_fixture())
    if kind in ('map','restoration','binding'):args[{'map':1,'restoration':2,'binding':3}[kind]]['schema']='old-schema'
    else:args[1]['executionHost']['jobID']+=1
    with self.assertRaises(module.Refused):module.validate_restoration(*args)
 def test_old_head_missing_duplicate_or_extra_session_is_refused(self):
  for module in (M,O):
   for kind in ('parent_6956','missing','duplicate','extra','boolean_head'):
    args=list(transport_fixture());sessions=args[3]['boundary']['sessions']
    if kind=='parent_6956':sessions[0]['head']=6956
    if kind=='missing':sessions.pop()
    if kind=='duplicate':sessions[2]=copy.deepcopy(sessions[1])
    if kind=='extra':sessions.append({'id':'fixture_extra','head':1})
    if kind=='boolean_head':sessions[0]['head']=True
    with self.assertRaises(module.Refused):module.validate_restoration(*args)
 def test_map_binding_hashes_and_idle_boundary_are_required(self):
  for module in (M,O):
   for kind in ('map_sha','binding_sha','pending','boolean_pending','created'):
    args=list(transport_fixture())
    if kind=='map_sha':args[2]['transportMapSHA256']='c'*64
    if kind=='binding_sha':args[1]['bindingSHA256']='c'*64
    if kind=='pending':args[2]['nativeInputsPending']=1
    if kind=='boolean_pending':args[2]['nativeInputsPending']=False
    if kind=='created':args[2]['nativeInputsCreated']=True
    with self.assertRaises(module.Refused):module.validate_restoration(*args)
 def test_native_ts_is_the_exact_qualified_program(self):
  raw=(P/'credential-native-v10.ts').read_bytes()
  self.assertEqual(len(raw),6295)
  self.assertEqual(hashlib.sha256(raw).hexdigest(),'2076457e7f6b2db73e98c93db32116777a5204d70ef3accd3447f773579390ad')
 def test_protected_remote_guards_are_unchanged(self):
  proof=json.loads((P/'source-adaptation-r11.json').read_bytes())
  for item in proof['protectedRemoteFunctions']:
   with self.subTest(function=item['functionOrClass']):
    before=function_ast(P/'qualified-source/rehydrate-credential-remote-v10.py',item['functionOrClass'])
    after=function_ast(P/'rehydrate-credential-remote-r11.py',item['functionOrClass'])
    self.assertEqual(before,after);self.assertEqual(hashlib.sha256(after.encode()).hexdigest(),item['astSHA256'])
 def test_owner_auth_reader_is_unchanged(self):
  proof=json.loads((P/'source-adaptation-r11.json').read_bytes())
  for name in proof['unchangedOwnerFunctions']:
   self.assertEqual(function_ast(P/'qualified-source/rehydrate-credential-v10.py',name),function_ast(P/'rehydrate-credential-r11.py',name))
 def test_snapshot_only_adapts_reported_parent_head(self):
  before=ast.parse((P/'qualified-source/rehydrate-credential-remote-v10.py').read_bytes())
  old=next(x for x in before.body if isinstance(x,ast.FunctionDef) and x.name=='snapshot')
  found=[x for x in ast.walk(old) if isinstance(x,ast.Constant) and type(x.value) is int and x.value==6956]
  self.assertEqual(len(found),1);found[0].value=7447
  self.assertEqual(ast.dump(old,include_attributes=False),function_ast(P/'rehydrate-credential-remote-r11.py','snapshot'))
 def test_both_transport_guards_are_identical(self):
  for name in ('validate_host','validate_restoration'):
   self.assertEqual(function_ast(P/'rehydrate-credential-r11.py',name),function_ast(P/'rehydrate-credential-remote-r11.py',name))

class ScopedFilesystemReadbackGuards(unittest.TestCase):
 def observed_module(self,initial,binding,failure=None):
  calls=[];slot=int(initial.get('GIT_CONFIG_COUNT','0'))
  expected={**initial,'GIT_CONFIG_COUNT':str(slot+1),
            'GIT_CONFIG_KEY_'+str(slot):'diff.autoRefreshIndex','GIT_CONFIG_VALUE_'+str(slot):'false'}
  def observe(name,actual,*args):
   self.assertIs(actual,binding);self.assertEqual(dict(os.environ),expected)
   if name=='state':self.assertEqual(args,(False,))
   else:self.assertEqual(args,())
   calls.append(name)
   if failure==name:raise RuntimeError('synthetic '+name+' failure')
   return {'synthetic':name}
  return SimpleNamespace(state=lambda b,*a:observe('state',b,*a),
                         verify_cohort_files=lambda b:observe('cohort',b)),calls
 def test_absent_count_and_dormant_slots_restore_exactly(self):
  for initial in ({'UNCHANGED_FIXTURE':'yes'},
                  {'UNCHANGED_FIXTURE':'yes','GIT_CONFIG_KEY_0':'dormant.name','GIT_CONFIG_VALUE_0':'',
                   'GIT_CONFIG_KEY_7':'unrelated.name','GIT_CONFIG_VALUE_7':'retained'}):
   binding={};module,calls=self.observed_module(initial,binding)
   with mock.patch.dict(os.environ,initial,clear=True):
    self.assertEqual(M.filesystem_readback(module,binding),({'synthetic':'state'},{'synthetic':'cohort'}))
    self.assertEqual(dict(os.environ),initial)
   self.assertEqual(calls,['state','cohort'])
 def test_existing_config_is_appended_then_exactly_restored(self):
  initial={'GIT_CONFIG_COUNT':'02','GIT_CONFIG_KEY_0':'diff.autoRefreshIndex','GIT_CONFIG_VALUE_0':'true',
           'GIT_CONFIG_KEY_1':'fixture.preserved','GIT_CONFIG_VALUE_1':'two words',
           'GIT_CONFIG_KEY_2':'dormant.original','GIT_CONFIG_VALUE_2':'original value','UNRELATED':'fixture'}
  binding={};module,calls=self.observed_module(initial,binding)
  with mock.patch.dict(os.environ,initial,clear=True):
   M.filesystem_readback(module,binding);self.assertEqual(dict(os.environ),initial)
  self.assertEqual(calls,['state','cohort'])
 def test_state_exception_restores_environment_before_propagation(self):
  initial={'GIT_CONFIG_COUNT':'0','GIT_CONFIG_VALUE_0':'dormant value'}
  binding={};module,calls=self.observed_module(initial,binding,'state')
  with mock.patch.dict(os.environ,initial,clear=True):
   with self.assertRaisesRegex(RuntimeError,'synthetic state failure'):M.filesystem_readback(module,binding)
   self.assertEqual(dict(os.environ),initial)
  self.assertEqual(calls,['state'])
 def test_cohort_exception_restores_environment_before_propagation(self):
  initial={'GIT_CONFIG_KEY_0':'dormant key','KEEP':'fixture'}
  binding={};module,calls=self.observed_module(initial,binding,'cohort')
  with mock.patch.dict(os.environ,initial,clear=True):
   with self.assertRaisesRegex(RuntimeError,'synthetic cohort failure'):M.filesystem_readback(module,binding)
   self.assertEqual(dict(os.environ),initial)
  self.assertEqual(calls,['state','cohort'])
 def test_invalid_inherited_count_refuses_without_any_helper_call(self):
  for value in ('','-1','1.0','+1',' 1','1e2','not-a-count'):
   initial={'GIT_CONFIG_COUNT':value,'GIT_CONFIG_KEY_0':'retained','GIT_CONFIG_VALUE_0':'retained'}
   module=SimpleNamespace(state=mock.Mock(),verify_cohort_files=mock.Mock())
   with mock.patch.dict(os.environ,initial,clear=True):
    with self.assertRaises(M.Refused):M.filesystem_readback(module,{})
    self.assertEqual(dict(os.environ),initial)
   module.state.assert_not_called();module.verify_cohort_files.assert_not_called()
 def test_r11_remote_has_only_the_scoped_source_adaptation(self):
  previous=(P/'qualified-source/rehydrate-credential-remote-r11.py').read_bytes()
  self.assertEqual(hashlib.sha256(previous).hexdigest(),'efb4dd52d7c3d6a4d8da7ed52d75b5fa24368e84cee06d07bc5e182c010dcc8f')
  before=ast.parse(previous);after=ast.parse((P/'rehydrate-credential-remote-r11.py').read_bytes())
  added=[node for node in after.body if isinstance(node,ast.FunctionDef) and node.name=='filesystem_readback']
  self.assertEqual(len(added),1);after.body.remove(added[0])
  preflight=next(node for node in after.body if isinstance(node,ast.FunctionDef) and node.name=='preflight')
  restore_original_readback(preflight)
  self.assertEqual(ast.dump(after,include_attributes=False),ast.dump(before,include_attributes=False))
 def test_real_preflight_restores_before_process_and_native_phases(self):
  initial={'GIT_CONFIG_COUNT':'1','GIT_CONFIG_KEY_0':'fixture.original','GIT_CONFIG_VALUE_0':'keep'}
  host=transport_fixture()[0];config=b'fixture configuration';binding={'configuration':{'sha256':M.sha(config)}}
  module,calls=self.observed_module(initial,binding)
  native_env={'FIXTURE_NATIVE_ENV':'preserved'};observed=[]
  def outside_scope(name):
   self.assertEqual(dict(os.environ),initial);observed.append(name)
  def git(path,*args):
   outside_scope('runtime-git')
   return (M.REV+'\n').encode() if args==('rev-parse','HEAD') else (M.TREE+'\n').encode() if args==('rev-parse','HEAD^{tree}') else b''
  module.git=git
  def process(actual_host):
   self.assertEqual(actual_host,host);outside_scope('process_boundary')
   return {'fixture':'process'},'/fixture/bun',native_env
  def idle():outside_scope('idle')
  def snapshot(*args):
   outside_scope('snapshot');return {'journalMode':'wal','credentials':[{'valueClass':'sealed'}]}
  records={
   str(M.ROOT/'operator/execution-source.json'):json.dumps({k:host[k] for k in ('runID','attempt','workflowSource','branch')}).encode(),
   str(M.ROOT/'operator/actions-job-id'):str(host['jobID']).encode(),
   str(M.ROOT/'baseline-accepted.json'):json.dumps({'artifactID':'1','artifactDigest':'a'*64}).encode(),
   str(M.ROOT/'checkpoint-ack.json'):json.dumps({'operatorFilesDurable':True,'receivedAt':1000}).encode(),
   str(M.ROOT/'config/orchestra/orchestra.json'):config,
  }
  def regular(path,*args,**kwargs):return records[str(path)],None
  db=SimpleNamespace(stat=lambda:SimpleNamespace(st_dev=1,st_ino=2))
  result={'schema':'sol-native-credential-rehydration-api-v10','mode':'inspect','credentialID':M.CID,
          'metadataSHA256':M.META_SHA,'nativeUpdateCount':0,'otherCredentialCiphertextsUnchanged':True,'identityPreserved':True}
  def subprocess_run(*args,**kwargs):
   outside_scope('native-subprocess');self.assertIs(kwargs['env'],native_env)
   self.assertFalse(any(key.startswith('GIT_CONFIG_') for key in kwargs['env']))
   return SimpleNamespace(returncode=0,stdout=b'SOL_CREDENTIAL_READBACK_V10='+json.dumps(result).encode()+b'\n',stderr=b'')
  with mock.patch.dict(os.environ,initial,clear=True),mock.patch.object(M,'regular',side_effect=regular),\
       mock.patch.object(pathlib.Path,'is_file',return_value=True),mock.patch.object(M.os.path,'lexists',return_value=False),\
       mock.patch.object(M.time,'time',return_value=1001),mock.patch.object(M,'process_boundary',side_effect=process),\
       mock.patch.object(M,'idle',side_effect=idle),mock.patch.object(M,'snapshot',side_effect=snapshot),\
       mock.patch.object(M,'DB',db),mock.patch.object(M.subprocess,'run',side_effect=subprocess_run):
   _,binary,env=M.preflight(host,binding,{}, {'files':[]},module)
   self.assertEqual(M.native('inspect',b'fixture source is never executed',binary,env),result)
   self.assertEqual(dict(os.environ),initial)
  self.assertEqual(calls,['state','cohort'])
  self.assertEqual(observed,['runtime-git','runtime-git','runtime-git','process_boundary','idle','snapshot','native-subprocess'])

if __name__=='__main__':
 if platform.system()!='Linux' or os.environ.get('GITHUB_ACTIONS')!='true':raise SystemExit('Linux Actions only.')
 unittest.main()
