"""Pure source guards; synthetic fixtures never attach or access native state."""
import base64,contextlib,copy,importlib.util,io,json,os,pathlib,platform,tempfile,types,unittest
from unittest import mock
import cold_stage_common_r11 as c
P=pathlib.Path(__file__).resolve().parent
def route():
 host='fixture-only.trycloudflare.com'
 return {'hostname':(host+'\n').encode(),'username':b'runner\n','known_hosts':(host+' ssh-ed25519 '+base64.b64encode(b'fixture-public-key-wire-format-only'*2).decode()+'\n').encode(),
         'runtime-revision':(c.REV+'\n').encode(),'case-revision':(c.CASE_HEAD+'\n').encode(),
         'work-directory':(c.CASE+'\n').encode(),'recovery-directory':(c.ROOT+'\n').encode()}
def api_fixture():
 identity=c.host(50000000000,150000000000,1,'a'*40)
 run={'id':identity['runID'],'run_attempt':1,'repository':{'full_name':c.REPO},'path':c.WORKFLOW,'head_branch':c.BRANCH,
      'head_sha':'a'*40,'status':'in_progress','conclusion':None}
 job={'id':identity['jobID'],'run_id':identity['runID'],'run_attempt':1,'head_sha':'a'*40,'status':'in_progress','conclusion':None,'name':'campaign','labels':['ubuntu-24.04']}
 artifact={'id':1,'name':'sol-native-resume-route-50000000000-1','expired':False,'digest':'sha256:'+'b'*64,
           'workflow_run':{'id':identity['runID'],'head_sha':'a'*40}}
 return identity,run,job,artifact
class RouteGuards(unittest.TestCase):
 def test_exact_public_route_accepted(self):self.assertEqual(c.validate_route(route())['username'],'runner')
 def test_route_rejects_host_alias_user_or_changed_pins(self):
  for name,value in [('hostname',b'evil.example\n'),('username',b'root\n'),('runtime-revision',b'0'*40+b'\n'),('case-revision',b'0'*40+b'\n'),
                     ('recovery-directory',b'/tmp/other\n'),('work-directory',b'/tmp/case\n'),('known_hosts',b'other.trycloudflare.com ssh-ed25519 YQ==\n')]:
   values=route();values[name]=value
   with self.subTest(name=name):
    with self.assertRaises(ValueError):c.validate_route(values)
 def test_extra_or_missing_route_file_refused(self):
  for extra in (True,False):
   value=route()
   if extra:value['secret-key']=b'never-accepted'
   else:value.pop('known_hosts')
   with self.assertRaises(ValueError):c.validate_route(value)
 def test_actual_distinct_host_is_required(self):
  for args in ((46773168140,150000000000,1,'a'*40),(50000000000,143091863607,1,'a'*40),(50000000000,150000000000,0,'a'*40),(46811122274,150000000000,1,'a'*40),(50000000000,143221740085,1,'a'*40)):
   with self.assertRaises(ValueError):c.host(*args)
class AgreedBranchGuard(unittest.TestCase):
 def test_owner_host_uses_exact_approved_transport_branch(self):
  self.assertEqual(c.BRANCH,'sol-v10-transport')
  self.assertEqual(c.host(50000000000,150000000000,1,'a'*40)['branch'],'sol-v10-transport')
class OriginGuards(unittest.TestCase):
 def test_exact_origin_accepted(self):
  identity,run,job,artifact=api_fixture();c.check_api(run,job,artifact,identity,1,'b'*64)
 def test_wrong_workflow_attempt_job_or_artifact_refused(self):
  for area,key,value in [('run','head_sha','c'*40),('run','head_branch','wrong'),('run','run_attempt',2),('job','name','host-control'),
                         ('job','status','completed'),('job','run_id',3),('artifact','expired',True),('artifact','digest','sha256:'+'c'*64)]:
   identity,run,job,artifact=api_fixture();{'run':run,'job':job,'artifact':artifact}[area][key]=value
   with self.subTest(area=area,key=key):
    with self.assertRaises(ValueError):c.check_api(run,job,artifact,identity,1,'b'*64)
class ColdFileGuards(unittest.TestCase):
 def test_exclusive_save_refuses_overwrite(self):
  with tempfile.TemporaryDirectory() as directory:
   path=pathlib.Path(directory)/'evidence';path.write_bytes(b'preserve')
   with self.assertRaises(FileExistsError):c.save(path,b'new')
   self.assertEqual(path.read_bytes(),b'preserve')
 def test_runtime_or_database_marker_refuses_cold_phase(self):
  spec=importlib.util.spec_from_file_location('cold_stage_remote',P/'cold-stage-remote-r11.py');module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
  for name in ('orchestra.sqlite','orchestra.pid','runtime-ready','operator/upload-complete','config/orchestra/orchestra.json'):
   with tempfile.TemporaryDirectory() as directory:
    root=pathlib.Path(directory);path=root/name;path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(b'existing')
    with mock.patch.object(module,'ROOT',root):
     with self.assertRaises(ValueError):module.absent()
class RemotePreflightGuards(unittest.TestCase):
 def run_remote_fixture(self,phase,private_drift=None,upload_drift=None,cohort_drift=None):
  # Exercise main()/need() themselves. All remote IO and helper effects are mocks.
  spec=importlib.util.spec_from_file_location('cold_stage_remote_fixture',P/'cold-stage-remote-r11.py')
  module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
  root=pathlib.Path('/fixture-only/cold-host');out=root/'operator/cold-staging-r11'
  host=c.host(50000000000,150000000000,1,'a'*40)
  helper_raw=b'fixture-only reviewed helper source\n'
  cp={'checkpointID':'fixture-checkpoint','sourceKind':'final-artifact','zipSHA256':'c'*64,'zipBytes':42,
      'pairedReadbackSHA256':'4bc97097b36e10c97ea165a442f4d11b3dbaf17ef6a2bb58ebffcb539700b476',
      'pairedFiles':{'orchestra.sqlite':{'bytes':1,'sha256':'a'*64},'authoring.sqlite3':{'bytes':1,'sha256':'b'*64}}}
  binding={'sourceHost':{'runID':46811122274,'jobID':143221740085,'attempt':1},
           'cohort':{'manifestSHA256':'d'*64,'sourceHost':{'runID':46773168140,'jobID':143091863607,'attempt':1}},
           'supplement':{'manifestSHA256':'f'*64,'entryCount':34},'installationArchive':{'sha256':'1'*64},
           'currentCase':{'head':c.CASE_HEAD},'pairedCheckpoint':cp}
  cohort={'historicalManifestSHA256':binding['cohort']['manifestSHA256'],'historicalEntriesVerified':218,
          'supplementManifestSHA256':binding['supplement']['manifestSHA256'],'supplementEntriesVerified':34}
  braw=module.encoded(binding)
  identity={'executionHost':host,'routeArtifactID':1,'routeArtifactSHA256':'b'*64,
            'bindingSHA256':module.sha(braw),'helperSHA256':module.sha(helper_raw)}
  public_values={'recipient.agepub':b'fixture-recipient\n','hosted-review-public-key':b'fixture-review-public-key\n'}
  public_pins={name:{'bytes':len(value),'sha256':module.sha(value)} for name,value in public_values.items()}
  staged_values={**public_values,'actions-job-id':(str(host['jobID'])+'\n').encode()}
  public={**identity,'files':[{'path':str(root/'operator'/name),'bytes':len(value),'sha256':module.sha(value)} for name,value in staged_values.items()]}
  private={'schema':'sol-private-current-state-restoration-r11','executionHost':host,'bindingSHA256':identity['bindingSHA256'],
           'cohortManifestSHA256':binding['cohort']['manifestSHA256'],'currentCase':binding['currentCase'],
           'sourceHost':binding['sourceHost'],'historicalCohortSourceHost':binding['cohort']['sourceHost'],
           'supplementManifestSHA256':binding['supplement']['manifestSHA256'],'installationArchiveSHA256':binding['installationArchive']['sha256'],
           'fullSourceFilesystemCaptureClaimed':False,'finalHostIndexByteIdentityClaimed':False,
           'nativeDatabasesPrecreated':False,'runtimeStarted':False,'nativeInputsCreated':False}
  if private_drift:private.update(private_drift)
  private_raw=module.encoded(private)
  uploaded={**identity,'privateInstallReadbackSHA256':module.sha(private_raw),
            'schema':'sol-r11-paired-checkpoint-upload','sourceHost':binding['sourceHost'],'sourceKind':'final-artifact',
            'checkpointID':cp['checkpointID'],'zipSHA256':cp['zipSHA256'],'zipBytes':cp['zipBytes'],
            'pairedReadbackSHA256':cp['pairedReadbackSHA256'],'pairedFiles':cp['pairedFiles'],'composedFilesystem':copy.deepcopy(cohort),
            'cohortManifestSHA256':cohort['historicalManifestSHA256'],'supplementManifestSHA256':cohort['supplementManifestSHA256'],
            'fullSourceFilesystemCaptureClaimed':False,'nativeDatabasesCreated':False,'uploadCompleteCreated':False,'nativeInputsCreated':False}
  if upload_drift:uploaded.update(upload_drift)
  if cohort_drift:cohort.update(cohort_drift)
  reads={root/'operator/execution-source.json':module.encoded({k:host[k] for k in ('runID','attempt','workflowSource','branch')}),
         root/'operator/sol-native-transport-recovery-r11.py':helper_raw,out/'public-stage-readback.json':module.encoded(public),
         root/'operator/rehost-binding-r11.json':braw,root/'operator/current-private-state-restored-r11.json':private_raw,
         out/'checkpoint-upload-readback.json':module.encoded(uploaded)}
  reads.update({root/'operator'/name:value for name,value in staged_values.items()})
  helper=types.SimpleNamespace(RUNTIME=pathlib.Path('/fixture-only/runtime'),REV=c.REV,TREE='e'*40,
   git=mock.Mock(side_effect=lambda directory,*args:((c.REV if args==('rev-parse','HEAD') else 'e'*40)+'\n').encode()),
   cold=mock.Mock(),host=mock.Mock(return_value=copy.deepcopy(host)),write_new=mock.Mock(),
   validate_binding=mock.Mock(side_effect=lambda value:value),state=mock.Mock(),
   verify_cohort_files=mock.Mock(return_value=cohort))
  self.fixture_helper=helper;self.fixture_root=root
  loader=types.SimpleNamespace(exec_module=mock.Mock())
  connection=mock.MagicMock();connection.__enter__.return_value=connection;connection.connect_ex.return_value=111
  payload={'identity':identity,'files':{name:base64.b64encode(value).decode() for name,value in public_values.items()}}
  argv=['cold-stage-remote-r11.py','--phase',phase,'--run',str(host['runID']),'--job',str(host['jobID']),'--attempt','1',
        '--route-artifact-id','1','--workflow-source',host['workflowSource'],'--route-artifact-sha256','b'*64,
        '--helper-sha256',identity['helperSHA256'],'--binding-sha256',identity['bindingSHA256'],
        '--private-readback-sha256',module.sha(private_raw)]
  stdout=io.StringIO()
  with contextlib.ExitStack() as stack:
   patches=[mock.patch.object(module,'ROOT',root),mock.patch.object(module,'OUT',out),mock.patch.object(module,'PUBLIC',public_pins),
            mock.patch.object(module,'read',side_effect=lambda path,*args:reads[path]),
            mock.patch.object(module,'digest',return_value=cp['zipSHA256']),mock.patch.object(module.os,'umask'),
            mock.patch.object(module.pathlib.Path,'exists',return_value=False),mock.patch.object(module.pathlib.Path,'is_symlink',return_value=False),
            mock.patch.object(module.pathlib.Path,'mkdir'),mock.patch.object(module.pathlib.Path,'stat',return_value=types.SimpleNamespace(st_size=cp['zipBytes'])),
            mock.patch.object(module.socket,'socket',return_value=connection),
            mock.patch.object(module.importlib.util,'spec_from_file_location',return_value=types.SimpleNamespace(loader=loader)),
            mock.patch.object(module.importlib.util,'module_from_spec',return_value=helper),
            mock.patch.object(module.sys,'argv',argv),mock.patch.object(module.sys,'stdin',types.SimpleNamespace(buffer=io.BytesIO(module.encoded(payload)))),
            mock.patch.object(module.sys,'stdout',stdout)]
   for patch in patches:stack.enter_context(patch)
   module.main()
  loader.exec_module.assert_called_once_with(helper)
  self.assertEqual(helper.git.call_args_list,[mock.call(helper.RUNTIME,'rev-parse','HEAD'),mock.call(helper.RUNTIME,'rev-parse','HEAD^{tree}')])
  connection.connect_ex.assert_called_with(('127.0.0.1',1456))
  return module,helper,root,out,binding,json.loads(stdout.getvalue())
 def test_public_preflight_reaches_success_with_only_mocked_writes(self):
  module,helper,root,out,binding,receipt=self.run_remote_fixture('public')
  self.assertEqual(receipt['schema'],'sol-r11-public-bootstrap-stage')
  self.assertEqual(receipt['executionHost']['branch'],'sol-v10-transport')
  self.assertFalse(receipt['uploadCompleteCreated']);self.assertFalse(receipt['nativeInputsCreated'])
  helper.cold.assert_called_once_with();helper.host.assert_called_once()
  self.assertEqual([call.args[0] for call in helper.write_new.call_args_list],
                   [out/'public-stage-attempt.json',root/'operator/recipient.agepub',root/'operator/hosted-review-public-key',
                    root/'operator/actions-job-id',out/'public-stage-readback.json'])
  helper.validate_binding.assert_not_called();helper.state.assert_not_called()
 def test_complete_preflight_validates_binding_before_mocked_final_marker(self):
  module,helper,root,out,binding,receipt=self.run_remote_fixture('complete')
  self.assertEqual(receipt['schema'],'sol-r11-upload-complete-readback')
  self.assertEqual(receipt['executionHost']['branch'],'sol-v10-transport')
  helper.validate_binding.assert_called_once_with(binding);helper.state.assert_called_once_with(binding,False)
  helper.verify_cohort_files.assert_called_once_with(binding)
  self.assertEqual([call.args[0] for call in helper.write_new.call_args_list],
                   [out/'inputs-ready-readback.json',root/'operator/upload-complete'])
  self.assertEqual(helper.write_new.call_args.args,(root/'operator/upload-complete',b'paired current-state inputs complete\n',0o400))
  self.assertTrue(receipt['uploadCompleteCreated']);self.assertFalse(receipt['nativeInputsCreated'])
 def test_complete_refuses_private_supplement_or_source_relabel(self):
  for drift in ({'supplementManifestSHA256':'0'*64},{'sourceHost':{'runID':1}}, {'fullSourceFilesystemCaptureClaimed':True}, {'nativeDatabasesPrecreated':True}):
   with self.subTest(drift=drift):
    with self.assertRaises(ValueError):self.run_remote_fixture('complete',private_drift=drift)
    self.fixture_helper.write_new.assert_not_called()
 def test_complete_refuses_uploaded_source_or_member_drift(self):
  for drift in ({'sourceKind':'owner-periodic'},{'pairedFiles':{}},{'privateInstallReadbackSHA256':'0'*64},{'uploadCompleteCreated':True}):
   with self.subTest(drift=drift):
    with self.assertRaises(ValueError):self.run_remote_fixture('complete',upload_drift=drift)
    self.fixture_helper.write_new.assert_not_called()
 def test_complete_refuses_incomplete_composed_inventory(self):
  for drift in ({'historicalEntriesVerified':217},{'supplementEntriesVerified':33},{'historicalManifestSHA256':'0'*64}):
   with self.subTest(drift=drift):
    with self.assertRaises(ValueError):self.run_remote_fixture('complete',cohort_drift=drift)
    self.fixture_helper.write_new.assert_not_called()
class PreparationGuards(unittest.TestCase):
 def fixture(self):
  return {'schema':'sol-cold-staging-preparation-r11','preparedAtUTC':'2026-12-02T00:00:00Z',
          'futureExecutionHost':None,'workflowDispatched':False,'bindingRelativePath':'bound-source/rehost-binding-r11.json','bindingSHA256':'a'*64,
          'files':[{'path':path,'bytes':1,'sha256':'b'*64} for path in sorted(c.PREPARED_FILES)]}
 def test_exact_three_prepared_sources_accepted(self):self.assertEqual(len(c.preparation_descriptor(self.fixture())),3)
 def test_missing_vendor_duplicate_or_escaping_source_refused(self):
  for operation in ('missing','duplicate','escape'):
   value=self.fixture()
   if operation=='missing':value['files'].pop()
   elif operation=='duplicate':value['files'][2]=copy.deepcopy(value['files'][0])
   else:value['files'][0]['path']='../outside.py'
   with self.subTest(operation=operation):
    with self.assertRaises(ValueError):c.preparation_descriptor(value)
 def test_wrong_preparation_boundary_or_binding_path_refused(self):
  for key,value in [('schema','sol-rehost-source-preparation-v10'),('futureExecutionHost',{}),('workflowDispatched',True),('bindingRelativePath','../binding.json')]:
   candidate=self.fixture();candidate[key]=value
   with self.subTest(key=key):
    with self.assertRaises(ValueError):c.preparation_descriptor(candidate)
class FinalPairedGuards(unittest.TestCase):
 def fixture(self):
  receipt_sha='4bc97097b36e10c97ea165a442f4d11b3dbaf17ef6a2bb58ebffcb539700b476'
  host={'runID':46811122274,'jobID':143221740085,'attempt':1}
  paired={'schema':'sol-v10-final-paired-checkpoint-restoration','sourceKind':'final-artifact','sourceHost':host,
          'checkpointID':'fixture-final-checkpoint','artifactID':1,'artifactSHA256':'a'*64,'ciphertextSHA256':'b'*64,'ciphertextBytes':42,
          'transportSHA256':'c'*64,'transportBytes':20,'pairedFiles':{'orchestra.sqlite':{'bytes':1,'sha256':'d'*64},'authoring.sqlite3':{'bytes':1,'sha256':'e'*64}},
          'qualifiedRestoreSourceSHA256':'f'*64,'decryptedReadback':True,'credentialIdentities':9,'credentialValuesAbsent':True,
          'pendingInputs':0,'enabledSchedules':0,'runningSchedules':0,'nativeEventsRewritten':False,'nativeInputSubmitted':False,
          'permissionsChanged':False,'providerExecutionStarted':False,'filesystemRestorationClaimed':False,
          'sessions':[{'id':'fixture-parent','head':7447,'headType':'fixture-terminal'}],'nativeEvidence':[{'id':'fixture-grant','seq':7406}]}
  cp={'sourceKind':paired['sourceKind'],'checkpointID':paired['checkpointID'],'artifactID':paired['artifactID'],
      'artifactDigest':paired['artifactSHA256'],'ciphertextSHA256':paired['ciphertextSHA256'],'ciphertextBytes':paired['ciphertextBytes'],
      'zipSHA256':paired['transportSHA256'],'zipBytes':paired['transportBytes'],'pairedFiles':copy.deepcopy(paired['pairedFiles']),
      'qualifiedRestoreSourceSHA256':paired['qualifiedRestoreSourceSHA256'],'credentialCount':9,'pairedReadbackSHA256':receipt_sha}
  binding={'sourceHost':host,'pairedCheckpoint':cp,'boundary':{'sessions':[{'id':'fixture-parent','head':7447}]},'nativeEvidence':copy.deepcopy(paired['nativeEvidence'])}
  return paired,binding,receipt_sha
 def test_final_paired_proof_normalizes_only_extra_event_type(self):
  c.validate_paired(*self.fixture())
 def test_periodic_source_wrong_artifact_or_credentials_refused(self):
  for key,value in [('sourceKind','owner-periodic'),('artifactID',2),('credentialIdentities',8),('credentialValuesAbsent',False),('pendingInputs',1),('filesystemRestorationClaimed',True)]:
   paired,binding,receipt=self.fixture();paired[key]=value
   with self.subTest(key=key):
    with self.assertRaises(ValueError):c.validate_paired(paired,binding,receipt)
 def test_event_prefix_or_grant_drift_refused(self):
  for field in ('sessions','nativeEvidence'):
   paired,binding,receipt=self.fixture();paired[field][0]['id']='different'
   with self.subTest(field=field):
    with self.assertRaises(ValueError):c.validate_paired(paired,binding,receipt)
 def test_other_checkpoint_receipt_hash_refused(self):
  paired,binding,receipt=self.fixture()
  with self.assertRaises(ValueError):c.validate_paired(paired,binding,'0'*64)
if __name__=='__main__':
 if platform.system()!='Linux' or os.environ.get('GITHUB_ACTIONS')!='true':raise SystemExit('Linux Actions only.')
 unittest.main()
