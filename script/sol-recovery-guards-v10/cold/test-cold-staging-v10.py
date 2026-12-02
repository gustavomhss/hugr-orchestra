"""Pure source guards; synthetic fixtures never attach or access native state."""
import base64,contextlib,copy,importlib.util,io,json,os,pathlib,platform,tempfile,types,unittest
from unittest import mock
import cold_stage_common_v10 as c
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
  for args in ((46773168140,150000000000,1,'a'*40),(50000000000,143091863607,1,'a'*40),(50000000000,150000000000,0,'a'*40)):
   with self.assertRaises(ValueError):c.host(*args)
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
  spec=importlib.util.spec_from_file_location('cold_stage_remote',P/'cold-stage-remote-v10.py');module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
  for name in ('orchestra.sqlite','orchestra.pid','runtime-ready','operator/upload-complete','config/orchestra/orchestra.json'):
   with tempfile.TemporaryDirectory() as directory:
    root=pathlib.Path(directory);path=root/name;path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(b'existing')
    with mock.patch.object(module,'ROOT',root):
     with self.assertRaises(ValueError):module.absent()
class RemotePreflightGuards(unittest.TestCase):
 def run_remote_fixture(self,phase):
  # Exercise main()/need() themselves. All remote IO and helper effects are mocks.
  spec=importlib.util.spec_from_file_location('cold_stage_remote_fixture',P/'cold-stage-remote-v10.py')
  module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
  root=pathlib.Path('/fixture-only/cold-host');out=root/'operator/cold-staging-v10'
  host=c.host(50000000000,150000000000,1,'a'*40)
  helper_raw=b'fixture-only reviewed helper source\n'
  cp={'checkpointID':'fixture-checkpoint','sourceKind':'owner-periodic','zipSHA256':'c'*64,'zipBytes':42}
  binding={'cohort':{'manifestSHA256':'d'*64},'currentCase':{'head':c.CASE_HEAD},'pairedCheckpoint':cp}
  braw=module.encoded(binding)
  identity={'executionHost':host,'routeArtifactID':1,'routeArtifactSHA256':'b'*64,
            'bindingSHA256':module.sha(braw),'helperSHA256':module.sha(helper_raw)}
  public_values={'recipient.agepub':b'fixture-recipient\n','hosted-review-public-key':b'fixture-review-public-key\n'}
  public_pins={name:{'bytes':len(value),'sha256':module.sha(value)} for name,value in public_values.items()}
  staged_values={**public_values,'actions-job-id':(str(host['jobID'])+'\n').encode()}
  public={**identity,'files':[{'path':str(root/'operator'/name),'bytes':len(value),'sha256':module.sha(value)} for name,value in staged_values.items()]}
  private={'schema':'sol-private-current-state-restoration-v10','executionHost':host,'bindingSHA256':identity['bindingSHA256'],
           'cohortManifestSHA256':binding['cohort']['manifestSHA256'],'currentCase':binding['currentCase'],
           'nativeDatabasesPrecreated':False,'runtimeStarted':False,'nativeInputsCreated':False}
  private_raw=module.encoded(private)
  uploaded={**identity,'privateInstallReadbackSHA256':module.sha(private_raw),
            'checkpointID':cp['checkpointID'],'zipSHA256':cp['zipSHA256'],'zipBytes':cp['zipBytes']}
  reads={root/'operator/execution-source.json':module.encoded({k:host[k] for k in ('runID','attempt','workflowSource','branch')}),
         root/'operator/sol-native-rehost-v10.py':helper_raw,out/'public-stage-readback.json':module.encoded(public),
         root/'operator/rehost-binding-v10.json':braw,root/'operator/current-private-state-restored-v10.json':private_raw,
         out/'checkpoint-upload-readback.json':module.encoded(uploaded)}
  reads.update({root/'operator'/name:value for name,value in staged_values.items()})
  helper=types.SimpleNamespace(RUNTIME=pathlib.Path('/fixture-only/runtime'),REV=c.REV,TREE='e'*40,
   git=mock.Mock(side_effect=lambda directory,*args:((c.REV if args==('rev-parse','HEAD') else 'e'*40)+'\n').encode()),
   cold=mock.Mock(),host=mock.Mock(return_value=copy.deepcopy(host)),write_new=mock.Mock(),
   validate_binding=mock.Mock(side_effect=lambda value:value),state=mock.Mock(),
   verify_cohort_files=mock.Mock(return_value={'manifestSHA256':binding['cohort']['manifestSHA256'],'entriesVerified':3}))
  loader=types.SimpleNamespace(exec_module=mock.Mock())
  connection=mock.MagicMock();connection.__enter__.return_value=connection;connection.connect_ex.return_value=111
  payload={'identity':identity,'files':{name:base64.b64encode(value).decode() for name,value in public_values.items()}}
  argv=['cold-stage-remote-v10.py','--phase',phase,'--run',str(host['runID']),'--job',str(host['jobID']),'--attempt','1',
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
  self.assertEqual(receipt['schema'],'sol-v10-public-bootstrap-stage')
  self.assertFalse(receipt['uploadCompleteCreated']);self.assertFalse(receipt['nativeInputsCreated'])
  helper.cold.assert_called_once_with();helper.host.assert_called_once()
  self.assertEqual([call.args[0] for call in helper.write_new.call_args_list],
                   [out/'public-stage-attempt.json',root/'operator/recipient.agepub',root/'operator/hosted-review-public-key',
                    root/'operator/actions-job-id',out/'public-stage-readback.json'])
  helper.validate_binding.assert_not_called();helper.state.assert_not_called()
 def test_complete_preflight_validates_binding_before_mocked_final_marker(self):
  module,helper,root,out,binding,receipt=self.run_remote_fixture('complete')
  self.assertEqual(receipt['schema'],'sol-v10-upload-complete-readback')
  helper.validate_binding.assert_called_once_with(binding);helper.state.assert_called_once_with(binding,False)
  helper.verify_cohort_files.assert_called_once_with(binding)
  self.assertEqual([call.args[0] for call in helper.write_new.call_args_list],
                   [out/'inputs-ready-readback.json',root/'operator/upload-complete'])
  self.assertEqual(helper.write_new.call_args.args,(root/'operator/upload-complete',b'paired current-state inputs complete\n',0o400))
  self.assertTrue(receipt['uploadCompleteCreated']);self.assertFalse(receipt['nativeInputsCreated'])
if __name__=='__main__':
 if platform.system()!='Linux' or os.environ.get('GITHUB_ACTIONS')!='true':raise SystemExit('Linux Actions only.')
 unittest.main()
