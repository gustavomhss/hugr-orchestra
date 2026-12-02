"""Synthetic guards only; no runtime imports, native DB, cipher key or provider access."""
import ast,copy,hashlib,importlib.util,json,os,pathlib,platform,unittest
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
 return ast.dump(rows[0],include_attributes=False)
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

if __name__=='__main__':
 if platform.system()!='Linux' or os.environ.get('GITHUB_ACTIONS')!='true':raise SystemExit('Linux Actions only.')
 unittest.main()
