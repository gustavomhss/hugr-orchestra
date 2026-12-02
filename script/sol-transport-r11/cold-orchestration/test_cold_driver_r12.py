#!/usr/bin/env python3
"""Synthetic orchestration ordering/failure guards; no SSH, API, dispatch or native execution."""
import importlib.util, os, pathlib, platform, tempfile, types, unittest
from unittest import mock
HERE=pathlib.Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('cold_driver_r12',HERE/'drive-cold-host-r12.py')
M=importlib.util.module_from_spec(spec);spec.loader.exec_module(M)
def args():
    return types.SimpleNamespace(run=70000000001,job=80000000001,attempt=1,route_artifact_id=90000000001,
        workflow_source='a'*40,branch='sol-v10-transport',route_artifact_sha256='b'*64,
        preparation_sha256='c'*64,launcher_manifest_sha256='d'*64,source_manifest_sha256='e'*64,
        output_directory='/fixture/operations')
def context(a):
    return {'host':M.host(a),'out':pathlib.Path(a.output_directory),'binding':{'fixtureOnly':True},
            'c':types.SimpleNamespace(validate_private=mock.Mock()),'provenance':{'executionHost':M.host(a),'fixtureOnly':True}}
def fixture_chain(a,ctx,fail=None):
    calls=[];waits=[];one_sha='f'*64
    def invoke(name,command,timeout):
        calls.append((name,command,timeout))
        if name==fail:raise RuntimeError('fixture uncertain phase')
        h=ctx['host'];out=ctx['out']
        if name=='01-attach':
            return {'state':'ACTUAL_NEW_HOST_ROUTE_BOUND','executionHost':h,
                'readback':str(out/'01-attach/attachment-readback-r11.json'),'readbackSHA256':one_sha}
        if '-owner-' in name:
            phase=name.split('-owner-',1)[1]
            return {'phase':phase,'executionHost':h,'bindingSHA256':M.BINDING_SHA,
                'readbackDirectory':str(out/name),'nativeInputsCreated':False}
        if name=='09-custody-launch':
            return {'state':'WATCHER_LAUNCHED_ONCE_FIRST_ACK_REQUIRED','executionHost':h,'pid':12345,
                    'readbackDirectory':str(M.R/('tutubom-custody-r11-'+str(a.run)))}
        phase=name.split('-',1)[1]
        return {'state':'COLD_STAGE_'+phase.upper()+'_OBSERVED','executionHost':h,
            'readback':str(out/name/('stage-'+phase+'-readback-r11.json')),'readbackSHA256':one_sha,
            'uploadCompleteCreated':phase=='complete','nativeInputsCreated':False}
    def wait(current,seen,runner):
        waits.append(len(calls))
        if fail=='wait':raise RuntimeError('fixture bootstrap not ready')
        return {'state':'READY'}
    def read(path):
        if path.name=='transport-map-r11.json':
            return {'executionHost':ctx['host'],'bindingSHA256':M.BINDING_SHA,'helperSHA256':M.HELPER_SHA,
                    'bootstrapControllerReadbackSHA256':one_sha}
        return {'fixtureOnly':True}
    return calls,waits,invoke,wait,read,lambda path:one_sha

class ColdDriverGuards(unittest.TestCase):
    def test_preparation_failure_prevents_all_phases_and_output_creation(self):
        a=args()
        with tempfile.TemporaryDirectory() as directory:
            a.output_directory=str(pathlib.Path(directory)/'not-created')
            with mock.patch.object(M,'run_chain') as chain:
                def fail(_):raise ValueError('fixture source mismatch')
                with self.assertRaises(ValueError):M.orchestrate(a,prepare=fail)
                chain.assert_not_called()
            self.assertFalse(pathlib.Path(a.output_directory).exists())

    def test_successful_order_uses_each_operator_once_and_launches_immediately_after_readback(self):
        a=args();ctx=context(a);calls,waits,invoke,wait,read,digest=fixture_chain(a,ctx)
        result=M.run_chain(a,ctx,invoke,wait,read,digest)
        self.assertEqual([row[0] for row in calls],['01-attach','02-public','03-owner-stage','04-owner-install',
                         '05-checkpoint','06-complete','08-owner-readback','09-custody-launch'])
        self.assertEqual(waits,[6]);ctx['c'].validate_private.assert_called_once()
        for name,command,timeout in calls:
            self.assertGreater(timeout,0)
            self.assertEqual(command[command.index('--run')+1],str(a.run))
            self.assertEqual(command[command.index('--job')+1],str(a.job))
            self.assertEqual(command[command.index('--workflow-source')+1],a.workflow_source)
        install=calls[3][1]
        self.assertEqual(install[install.index('--installation-cipher')+1],str(M.CIPHER))
        self.assertEqual(install[install.index('--helper-sha256')+1],M.HELPER_SHA)
        launch=calls[-1][1]
        self.assertEqual(launch[launch.index('--source-manifest-sha256')+1],a.launcher_manifest_sha256)
        self.assertTrue(launch[launch.index('--bootstrap-readback')+1].endswith('/08-owner-readback/bootstrap-controller-readback-r11.json'))
        self.assertFalse(result['firstDurableAcknowledgmentObserved'])
        self.assertFalse(result['nativeInputsCreated'])
        self.assertFalse(result['runtimeStartRequestedDirectly'])

    def test_uncertain_install_stops_without_retry_checkpoint_or_launcher(self):
        a=args();ctx=context(a);calls,waits,invoke,wait,read,digest=fixture_chain(a,ctx,'04-owner-install')
        with self.assertRaises(RuntimeError):M.run_chain(a,ctx,invoke,wait,read,digest)
        self.assertEqual([row[0] for row in calls],['01-attach','02-public','03-owner-stage','04-owner-install'])
        self.assertEqual(waits,[]);ctx['c'].validate_private.assert_not_called()

    def test_unavailable_bootstrap_stops_before_readback_and_custody(self):
        a=args();ctx=context(a);calls,waits,invoke,wait,read,digest=fixture_chain(a,ctx,'wait')
        with self.assertRaises(RuntimeError):M.run_chain(a,ctx,invoke,wait,read,digest)
        self.assertEqual([row[0] for row in calls],['01-attach','02-public','03-owner-stage','04-owner-install','05-checkpoint','06-complete'])
        self.assertEqual(waits,[6])

    def test_marker_wait_only_repeats_successful_read_only_waiting_observations(self):
        a=args();ctx=context(a);calls=[];clock=[0]
        def invoke(name,command,timeout):
            calls.append((name,command,timeout))
            ready=len(calls)==2
            return {'state':'READY' if ready else 'WAITING','executionHost':ctx['host'],
                    'flags':{'restore-verified':ready,'operator/current-state-restoration-bootstrap-r11.json':ready}}
        def sleep(seconds):clock[0]+=seconds
        with mock.patch.object(M.time,'monotonic',side_effect=lambda:clock[0]),mock.patch.object(M.time,'sleep',side_effect=sleep):
            self.assertEqual(M.wait_bootstrap(a,ctx,invoke)['state'],'READY')
        self.assertEqual(len(calls),2)
        self.assertTrue(all(row[1][0]==str(M.SSH) and row[2]<=45 for row in calls))
        self.assertEqual(clock[0],M.POLL_SECONDS)
        with mock.patch.object(M.time,'monotonic',side_effect=[0,M.WAIT_SECONDS+1]):
            with self.assertRaisesRegex(ValueError,'wait expired'):M.wait_bootstrap(a,ctx,mock.Mock(side_effect=AssertionError('must not invoke')))

    def test_phase_nonzero_is_recorded_once_without_retry_and_old_host_is_refused(self):
        with tempfile.TemporaryDirectory() as directory:
            out=pathlib.Path(directory);(out/'logs').mkdir()
            def fake(command,**kwargs):
                kwargs['stderr'].write(b'fixture transport failure\n')
                return types.SimpleNamespace(pid=12345,wait=mock.Mock(return_value=255))
            oldmask=os.umask(0o077)
            try:
                with mock.patch.object(M.subprocess,'Popen',side_effect=fake) as process:
                    with self.assertRaisesRegex(ValueError,'Operator failed'):M.run_once(out,'fixture',['fixture-operator'],30)
                    process.assert_called_once()
                self.assertEqual(M.load(out/'logs/fixture.outcome.json')['returncode'],255)
                self.assertFalse((out/'logs/fixture.stderr.private.log').stat().st_mode&0o077)
            finally:os.umask(oldmask)
        a=args();a.run=46860061545
        with self.assertRaises(ValueError):M.host(a)

if __name__=='__main__':
    if platform.system()!='Linux' or os.environ.get('GITHUB_ACTIONS')!='true':
        raise SystemExit('These synthetic orchestration tests run only in Linux GitHub Actions.')
    unittest.main()
