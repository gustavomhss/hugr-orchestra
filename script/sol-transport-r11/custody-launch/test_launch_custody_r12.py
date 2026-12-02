"""Synthetic launch-boundary tests; no SSH, API, credentials or host processes."""
import ast,copy,hashlib,importlib.util,json,os,pathlib,platform,tempfile,unittest
from types import SimpleNamespace
from unittest import mock
P=pathlib.Path(__file__).resolve().parent
def source_module(path,name):
 spec=importlib.util.spec_from_file_location(name,path)
 module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
q=source_module(P/'launch-custody-r12.py','launch_custody_source_r12')
c=source_module(P/'qualified/custody_common_r12.py','qualified_custody_common_r12')

def fixture():
 host={'runID':90000000001,'jobID':90000000002,'attempt':1,'workflowSource':'1'*40,'branch':'sol-v10-transport'}
 checkpoint={'sourceKind':'owner-periodic','checkpointID':'2'*32,'ciphertextSHA256':'3'*64,'ciphertextBytes':1024,
             'artifactID':None,'artifactDigest':None}
 binding={'schema':'sol-transport-recovery-binding-r11','sourceHost':{'runID':46811122274,'jobID':143221740085,'attempt':1},
  'parentSessionID':c.SESSION,'projectID':c.PROJECT,'runtime':{'commit':c.RUNTIME,'tree':c.RUNTIME_TREE},
  'case':{'head':'4'*40},'boundary':{'sessions':[{'id':c.SESSION,'head':7447}]},
  'currentCase':{'indexSHA256':'5'*64},'candidate':{'diagnosticStatus':'FAIL'},'configuration':{'sha256':'6'*64},
  'cohort':{'manifestSHA256':'7'*64},'supplement':{'manifestSHA256':'8'*64},'installationArchive':{'sha256':'9'*64},
  'pairedCheckpoint':checkpoint,'arms':[{'token':'fixture-only-arm'}],'nativeEvidence':{'fixture':'evidence'},
  'pairedFiles':{'fixture':'paired'},'runtimeObjects':{'fixture':'objects'}}
 bootstrap={key:copy.deepcopy(binding[key]) for key in ('sourceHost','parentSessionID','projectID','runtime','case','boundary','currentCase','candidate',
  'configuration','cohort','supplement','pairedCheckpoint','arms','nativeEvidence','pairedFiles')}
 bootstrap.update(schema='sol-current-state-restoration-r11',executionHost=copy.deepcopy(host),bindingSHA256='a'*64,
  nativeInputsCreated=False,nativeVerdictCreated=False,qualificationComplete=False,runtimeProcessPresent=False,nativeInputsPending=0,
  restoredCredentials={'count':9,'nonPlaceholderValues':0,'activeCredentialID':'cred_2342217a90011cSCOUs58E33uJ'},
  preservation={'recoveredIndexBytesUnchanged':True,'nativeEventsUnchanged':True})
 mapping={**copy.deepcopy(binding),'schema':'sol-transport-recovery-map-r11','executionHost':copy.deepcopy(host),
  'hostRoot':c.REMOTE_ROOT,'caseDirectory':c.CASE_DIRECTORY,'bindingSHA256':'a'*64,
  'bootstrapControllerReadbackSHA256':'b'*64,'helperSHA256':'c'*64,
  'nativeInputsCreated':False,'nativeVerdictCreated':False,'qualificationComplete':False}
 return [c,host,mapping,binding,bootstrap,'a'*64,'b'*64,'c'*64]

class LaunchBoundary(unittest.TestCase):
 def test_actual_matching_raw_bootstrap_and_explicit_pins_are_required(self):
  q.validate_local_proofs(*fixture())
  for offset in (5,6,7):
   args=fixture();args[offset]='d'*64
   with self.subTest(pin=offset):
    with self.assertRaises(ValueError):q.validate_local_proofs(*args)
 def test_wrong_host_branch_or_retired_host_is_refused(self):
  for field,value in (('runID',46811122274),('jobID',1),('attempt',2),('workflowSource','e'*40),('branch','sol-r11-transport')):
   args=fixture();args[1][field]=value
   with self.subTest(field=field):
    with self.assertRaises(ValueError):q.validate_local_proofs(*args)
 def test_mapping_cannot_replace_binding_facts(self):
  for key in ('currentCase','pairedCheckpoint','configuration','arms','runtimeObjects','boundary','installationArchive'):
   args=fixture();args[2][key]={'changed':'synthetic'}
   with self.subTest(field=key):
    with self.assertRaises((ValueError,KeyError)):q.validate_local_proofs(*args)
 def test_bootstrap_cannot_replace_binding_facts(self):
  for key in ('sourceHost','boundary','currentCase','arms','nativeEvidence','pairedFiles','candidate'):
   args=fixture();args[4][key]={'changed':'synthetic'}
   with self.subTest(field=key):
    with self.assertRaises(ValueError):q.validate_local_proofs(*args)
 def test_map_linked_receipt_cannot_substitute_for_raw_bootstrap(self):
  args=fixture();args[4]['transportMapSHA256']='d'*64
  with self.assertRaises(ValueError):q.validate_local_proofs(*args)
 def test_started_runtime_pending_inputs_or_authority_claim_refuses(self):
  for key,value in (('runtimeProcessPresent',True),('nativeInputsPending',1),('nativeInputsPending',False),
                    ('nativeInputsCreated',True),('nativeVerdictCreated',True),('qualificationComplete',True)):
   args=fixture();args[4][key]=value
   with self.subTest(field=key,value=value):
    with self.assertRaises(ValueError):q.validate_local_proofs(*args)
 def test_redacted_credentials_and_actual_preservation_are_required(self):
  for kind in ('credential','preservation','empty-preservation'):
   args=fixture()
   if kind=='credential':args[4]['restoredCredentials']['nonPlaceholderValues']=1
   elif kind=='preservation':args[4]['preservation']['recoveredIndexBytesUnchanged']=False
   else:args[4]['preservation']={}
   with self.subTest(kind=kind):
    with self.assertRaises(ValueError):q.validate_local_proofs(*args)
 def test_qualified_preflight_and_r12_route_guard_are_exact(self):
  self.assertEqual(hashlib.sha256((P/'next_host_preflight_r11.py').read_bytes()).hexdigest(),q.PREFLIGHT_SHA)
  self.assertEqual(hashlib.sha256((P/'qualified/custody_common_r12.py').read_bytes()).hexdigest(),q.COMMON_SHA)
  self.assertEqual(q.MANIFEST_SHA,'c6c0323988e106c5df969e5f7a702a06610dee016220258a24c932e23baabbb2')
  c.validate_route_text('fixture-only.trycloudflare.com','runner','fixture-only.trycloudflare.com ssh-ed25519 fixture-public runner@host-1')
  for suffix in ('other@host','runner@host extra','runner@host;command'):
   with self.assertRaises(ValueError):c.validate_route_text('fixture-only.trycloudflare.com','runner','fixture-only.trycloudflare.com ssh-ed25519 fixture-public '+suffix)
 def test_watcher_arguments_preserve_tuple_limits_and_real_ack_path(self):
  binding={'executionHost':fixture()[1],'checkpointDirectory':'/fixture/checkpoints'}
  argv=q.watcher_argv(c,binding,pathlib.Path('/fixture/custody-binding.json'),'d'*64,'age1fixture')
  for flag,value in (('--source-manifest-sha256',q.MANIFEST_SHA),('--run-id','90000000001'),
                     ('--interval-seconds','180'),('--max-runtime-seconds','18000'),('--max-consecutive-failures','3'),
                     ('--technical-state','running'),('--checkpoint-operator-relative','operator/sol-native-checkpoint.py')):
   self.assertEqual(argv[argv.index(flag)+1],value)
  self.assertNotIn('--once',argv);self.assertNotIn('--ack',argv)
  self.assertEqual(q.BASELINE_WAIT_SECONDS,600);self.assertEqual(q.BASELINE_POLL_SECONDS,8)
 def test_production_loader_requires_the_exact_r12_sibling_before_import(self):
  self.assertEqual(q.CUSTODY_DIRECTORY,q.BASE.parent/'custody-source-r12')
  raw=(P/'qualified/custody_common_r12.py').read_bytes()
  with tempfile.TemporaryDirectory() as temporary:
   root=pathlib.Path(temporary).resolve();directory=root/'custody-source-r12';directory.mkdir()
   source=directory/'custody_common_r11.py';source.write_bytes(raw);source.chmod(0o600)
   old=root/'custody-source';old.mkdir();(old/'custody_common_r11.py').write_bytes(raw)
   common=SimpleNamespace(verify_package=mock.Mock());loader=SimpleNamespace(exec_module=mock.Mock())
   spec=SimpleNamespace(loader=loader)
   with mock.patch.object(q,'CUSTODY_DIRECTORY',directory),\
        mock.patch.object(q.importlib.util,'spec_from_file_location',return_value=spec) as locate,\
        mock.patch.object(q.importlib.util,'module_from_spec',return_value=common):
    self.assertIs(q.load_common(),common)
    locate.assert_called_once_with('root_custody_common_r12',source)
    loader.exec_module.assert_called_once_with(common)
    common.verify_package.assert_called_once_with(q.MANIFEST_SHA)
    for kind in ('changed-source','symlink','missing-r12-with-old-present'):
     locate.reset_mock();source.unlink()
     if kind=='changed-source':source.write_bytes(b'unreviewed source')
     elif kind=='symlink':source.symlink_to(old/'custody_common_r11.py')
     with self.subTest(kind=kind),self.assertRaises((ValueError,OSError)):q.load_common()
     locate.assert_not_called()
     if not source.exists() and not source.is_symlink():source.write_bytes(raw)

if __name__=='__main__':
 if platform.system()!='Linux' or os.environ.get('GITHUB_ACTIONS')!='true':raise SystemExit('Real Linux Actions only.')
 unittest.main()
