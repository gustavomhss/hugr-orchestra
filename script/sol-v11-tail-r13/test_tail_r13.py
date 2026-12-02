"""Focused synthetic Linux qualification; never reads a real credential or contacts a native API."""
import ast
import base64
import contextlib
import copy
import hashlib
import io
import json
import os
from pathlib import Path
import pathlib
import stat
import tempfile
import types
import unittest
from unittest.mock import patch
import urllib.request

import synthetic_tail_fixture as F
P = F.OWN['tail_prepare_r13']; A = F.OWN['tail_source_r13']; R = F.OWN['tail_runtime_r13']
E = F.entry
HS = F.HANDOFF['source']

class SourceCompositionTests(unittest.TestCase):
    def test_all_forty_three_qualified_dependencies_are_exact(self):
        pins = A.checked_sources(F.FILES,F.HANDOFF)
        self.assertEqual(len(pins),43)
        for name,digest in pins.items():
            self.assertEqual(P.sha(F.FILES[name]),digest)
        for name,digest in (
            ('task_continuation_v11.py','0c46b6129aef2fb6ead8140f0fc7e51c7c9e56f3866d4e1d552952459d0b3e67'),
            ('observe-task-continuation-v11.py','23fc0b3b48b2e5d4e201706dd5adb3f6d6ecc49e08daaf2a631fdc07a3e375da')):
            self.assertEqual([p for p,h in pins.items() if p.split('/')[-1]==name and h==digest],['qualified/'+name])

    def test_candidate_body_and_pure_completion_projection_are_unchanged(self):
        with F.chain() as value:
            program=A.candidate_program(F.FILES,F.MODULES,F.HANDOFF,value['held'])
            self.assertTrue(program.endswith(F.FILES['qualified/candidate_c_remote.py'].decode()))
            projected=F.MODULES['task_continuation_v11'].completion_record(F.completion_fixture(value))
            self.assertEqual(projected['taskCall']['data']['input'],{**value['held']['taskCall']['data']['input'],
                                                                     'task_id':value['held']['taskID']})
            self.assertNotIn('r13Provenance',projected)
            self.assertEqual(len(projected),24)

    def test_all_nine_programs_compile_from_real_reconstructed_preparations(self):
        with F.chain() as value:
            for phase in P.PHASES:
                with self.subTest(phase=phase):
                    prepared=value['candidate' if phase.startswith('c-') else 'code' if phase.startswith('code-') else 'continuation']
                    observe=phase in ('code-observe','continuation-observe')
                    official={'runID':11,'jobID':22,'attempt':1} if phase=='c-official-readback' else None
                    packet=P.packet(phase,P.encoded(prepared),None if observe else 7710,official=official)
                    program,payload,proof=R.build(packet,F.CONTEXT,F.HANDOFF,F.MODULES,F.FILES,F.MANIFEST_SHA,F.OPERATOR)
                    compile(program,'<synthetic-tail-composition>','exec')
                    self.assertEqual(payload['executionHost'],F.NEW)
                    self.assertEqual(payload['state']['hostRun'],F.PS.HOST['runID'])
                    self.assertEqual(payload['tailIdleRequired'],not observe)
                    self.assertEqual('expectedSequence' in payload,not observe)

    def test_post_task_prelude_never_calls_old_live_baseline_or_h3_after_resume(self):
        with F.chain() as value:
            packet=P.packet('continuation-observe',P.encoded(value['continuation']))
            program,_,_=R.build(packet,F.CONTEXT,F.HANDOFF,F.MODULES,F.FILES,F.MANIFEST_SHA,F.OPERATOR)
            tree=ast.parse(program)
            calls=[n.value.func.id for n in tree.body if isinstance(n,ast.Expr) and isinstance(n.value,ast.Call)
                   and isinstance(n.value.func,ast.Name)]
            self.assertIn('continuation_observe',calls)
            self.assertNotIn('readable_evidence_readback',calls)
            self.assertNotIn('runtime_delta_readback',calls)
            self.assertNotIn('_hc_acquire',calls)
            self.assertNotIn('held_candidate_observation = held_candidate_readback()',program)

    def test_changed_qualified_source_and_host_anchor_are_rejected(self):
        wrong=dict(F.FILES); wrong['qualified/task_continuation_v11.py']+=b'\n'
        with self.assertRaises(ValueError): A.checked_sources(wrong,F.HANDOFF)
        wrong=dict(F.FILES); wrong['qualified/candidate-c-v11.py']=wrong['qualified/candidate-c-v11.py'].replace(
            b'message.get("host") == HOST',b'message.get("host") == CHANGED')
        with self.assertRaises(ValueError): A.signing_function(wrong,F.HANDOFF)

    def test_shared_guard_has_phase_specific_idle_and_no_fixed_observer_head(self):
        calls=[]
        def guarded(*args,**kwargs):
            calls.append(kwargs)
            return {'coldGateSHA256':'4'*64}
        env={'_r13_modules':F.HANDOFF['modules'],'_r13_context':F.CONTEXT,
             '_r13_cold':object(),'_r13_files':F.HANDOFF['files'],
             '_r13_guard':types.SimpleNamespace(guard=guarded),'need':P.need,
             'payload':{'tailIdleRequired':False,'r13Provenance':{'coldGateSHA256':'4'*64}}}
        exec(R.prelude(F.HANDOFF),env)
        env['v11_postflight']()
        self.assertEqual(calls[-1],{'post_task':True,'require_idle':False,'require_terminal':False,'expected_head':None})
        env['payload'].update(tailIdleRequired=True,expectedSequence=7710)
        env['v11_postflight']()
        self.assertEqual(calls[-1]['expected_head'],7710)
        self.assertTrue(calls[-1]['require_idle'])

class PreparationTests(unittest.TestCase):
    def test_original_state_first_task_and_actual_host_are_retained(self):
        with F.chain() as value:
            for name in ('candidate','code','continuation'):
                prepared=value[name]
                self.assertEqual(P.validate(prepared,F.CONTEXT,F.HANDOFF,F.MODULES,F.FILES,F.MANIFEST_SHA,F.OPERATOR),prepared)
                self.assertEqual(prepared['state']['hostRun'],F.PS.HOST['runID'])
                self.assertEqual(prepared['executionHost'],F.NEW)
                self.assertEqual(prepared['r13Provenance']['handoffManifestSHA256'],A.HANDOFF_MANIFEST)
            copied=base64.b64decode(value['continuation']['files']['preparation-state.json'],validate=True)
            self.assertEqual(copied,base64.b64decode(value['owner']['sourceFilesB64']['preparation-state.json'],validate=True))

    def test_source_host_relabel_is_rejected(self):
        with F.chain() as value:
            wrong=copy.deepcopy(value['candidate']); wrong['state']['hostRun']=F.NEW['runID']
            with self.assertRaises(ValueError):
                P.validate(wrong,F.CONTEXT,F.HANDOFF,F.MODULES,F.FILES,F.MANIFEST_SHA,F.OPERATOR)
            wrong=copy.deepcopy(value['candidate']); wrong['executionHost']=dict(F.PS.HOST)
            with self.assertRaises(ValueError):
                P.validate(wrong,F.CONTEXT,F.HANDOFF,F.MODULES,F.FILES,F.MANIFEST_SHA,F.OPERATOR)

    def test_extra_first_task_field_is_rejected(self):
        with F.chain() as value:
            held=copy.deepcopy(value['held']); held['taskCall']['data']['input']['model']=None
            links=dict(value['links'],heldObservation=P.descriptor(P.encoded(held)))
            with self.assertRaises((ValueError,SystemExit)):
                P.build('candidate',links,F.CONTEXT,F.HANDOFF,F.MODULES,F.FILES,F.MANIFEST_SHA,F.OPERATOR)

    def test_publication_requires_actual_host_hold_and_three_gates(self):
        with F.chain() as value:
            for name in ('old-host','hold','gate'):
                publication=copy.deepcopy(value['publication'])
                if name=='old-host': publication['host']['runID']=F.PS.HOST['runID']
                elif name=='hold': publication['heldObservationSHA256']='0'*64
                else: publication['capture']['receipt']['checks'].pop()
                with self.subTest(name=name),self.assertRaises((ValueError,SystemExit)):
                    A.checked_publication(F.FILES,F.MODULES,F.HANDOFF,P.encoded(publication),
                        value['held'],value['heldRaw'],value['candidate']['state'],F.NEW)

    def test_publication_result_cannot_claim_another_adapter_or_handoff(self):
        with F.chain() as value:
            result=json.loads(value['publicationResult'])
            result['r13Provenance']['handoffManifestSHA256']='0'*64
            links=dict(value['links'],publicationResult=P.descriptor(P.encoded(result)))
            with self.assertRaises(ValueError):
                P.build('code',links,F.CONTEXT,F.HANDOFF,F.MODULES,F.FILES,F.MANIFEST_SHA,F.OPERATOR)

    def test_only_unique_actual_standard_code_approve_can_prepare_continuation(self):
        with F.chain() as value:
            for name in ('declined','competing','tier'):
                observed=copy.deepcopy(value['codeObservation'])
                if name=='declined': observed['events'][0]['data']['verdict']='FIX_FIRST'
                elif name=='competing': observed['events'].append(copy.deepcopy(observed['events'][0]))
                else: observed['events'][0]['data']['hostRound']['executionTier']='fast'
                with self.subTest(name=name),self.assertRaises((ValueError,SystemExit)):
                    A.checked_code(F.FILES,F.MODULES,F.HANDOFF,P.encoded(observed),value['code']['state'],
                                   value['held'],value['publication'],F.NEW)

    def test_continuation_only_adds_logical_task_id_and_preserves_native_description(self):
        with F.chain() as value:
            original=value['held']['taskCall']['data']['input']
            continued=value['continuation']['input']
            self.assertEqual(set(continued)-set(original),{'task_id'})
            self.assertEqual(continued,{**original,'task_id':value['held']['taskID']})
            self.assertNotEqual(continued['task_id'],value['held']['executionSessionID'])
            self.assertEqual(continued['description'],'Actual native description differs from the fallback label')

    def test_continuation_input_rejects_execution_session_as_logical_task(self):
        with F.chain() as value:
            held=copy.deepcopy(value['held']); held['taskID']=held['executionSessionID']
            with self.assertRaises(SystemExit):
                F.MODULES['task_continuation_v11'].continuation_input(held)

    def test_ongoing_observation_cannot_be_given_a_stale_fixed_head(self):
        with F.chain() as value:
            with self.assertRaises(ValueError):
                P.packet('code-observe',P.encoded(value['code']),7710)
            packet=P.packet('code-observe',P.encoded(value['code']))
            packet['expectedSequence']=7710
            with self.assertRaises(ValueError):
                R.build(packet,F.CONTEXT,F.HANDOFF,F.MODULES,F.FILES,F.MANIFEST_SHA,F.OPERATOR)

class FramingAndCustodyTests(unittest.TestCase):
    def test_binary_frame_leaves_signer_response_unconsumed(self):
        raw=P.encoded({'synthetic':'á'})
        wire=P.encoded({'packetB64':base64.b64encode(raw).decode()})
        # The transport frame is compact and has exactly one physical line.
        wire=(json.dumps(json.loads(wire),separators=(',',':'))+'\n').encode()
        stream=io.BytesIO(wire+b'{"kind":"synthetic-signer-response"}\n')
        packet,token=E.read_frame(stream,P.sha(raw))
        self.assertEqual(packet,{'synthetic':'á'}); self.assertIsNone(token)
        self.assertEqual(stream.readline(),b'{"kind":"synthetic-signer-response"}\n')

    def test_wrong_frame_hash_or_extra_fields_are_rejected(self):
        raw=P.encoded({'synthetic':True}); value={'packetB64':base64.b64encode(raw).decode()}
        with self.assertRaises(ValueError):
            E.read_frame(io.BytesIO((json.dumps(value)+'\n').encode()),'0'*64)
        value['unexpected']=True
        with self.assertRaises(ValueError):
            E.read_frame(io.BytesIO((json.dumps(value)+'\n').encode()),P.sha(raw))

    def test_runtime_supports_text_and_binary_stdin_without_modifying_observation(self):
        program="import json,sys\nraw=sys.stdin.buffer.read()\na=json.loads(raw)\nsys.stdin.seek(0)\nb=json.load(sys.stdin)\nprint(json.dumps({'schema':'synthetic','same':a==b}))\n"
        with patch.object(R,'build',return_value=(program,{'synthetic':'á'},{'syntheticProof':True})):
            result=R.execute({'phase':'code-observe'},F.CONTEXT,object(),F.HANDOFF,F.MODULES,F.FILES,F.MANIFEST_SHA,F.OPERATOR)
        self.assertEqual(result['observation'],{'schema':'synthetic','same':True})
        self.assertNotIn('r13Provenance',result['observation'])
        self.assertEqual(result['r13Provenance']['operationSourceSHA256'],P.sha(program.encode()))

    def test_interactive_publication_forwards_one_request_and_keeps_token_out_of_output(self):
        program=("import json,sys\npayload = json.load(sys.stdin)\n"
                 "print(json.dumps({'kind':'sol-c-signing-request-v1','synthetic':True}),flush=True)\n"
                 "response=json.loads(sys.stdin.readline())\n"
                 "print(json.dumps({'kind':'sol-c-phase-result-v1','phase':'publish','result':{'got':response['kind']}}),flush=True)\n")
        output=io.StringIO(); signer=io.StringIO('{"kind":"sol-c-signed-envelope-v1"}\n')
        with patch.object(R,'build',return_value=(program,{'synthetic':True},{})), \
             patch.object(R,'verify_custody_parent',return_value={'synthetic':True}):
            result=R.execute({'phase':'c-publish'},F.CONTEXT,object(),F.HANDOFF,F.MODULES,F.FILES,
                F.MANIFEST_SHA,F.OPERATOR,owner_token='SYNTHETIC-NOT-A-CREDENTIAL',signing_stream=signer,output_stream=output)
        self.assertEqual(len(output.getvalue().splitlines()),1)
        self.assertEqual(result['observation']['result']['got'],'sol-c-signed-envelope-v1')
        self.assertNotIn('SYNTHETIC-NOT-A-CREDENTIAL',output.getvalue()+json.dumps(result))
        self.assertNotIn('GH_TOKEN',os.environ)

    def test_second_signer_request_is_rejected(self):
        output=R.OperationOutput(io.StringIO(),True)
        raw=json.dumps({'kind':'sol-c-signing-request-v1'})+'\n'
        output.write(raw)
        with self.assertRaises(ValueError): output.write(raw)

    def test_custody_requires_real_parent_wrapper_and_protected_lock(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder); case=root/'case'; case.mkdir()
            script=root/'runtime/docs/handoffs/sol-native-review/with-hosted-custody.sh'
            script.parent.mkdir(parents=True); script.write_bytes(F.FILES['qualified/with-hosted-custody.sh'])
            lock=root/'hosted-review-receipts/.workflow-custody.lock'; lock.mkdir(parents=True,mode=0o700)
            proc=root/'proc'; (proc/'123').mkdir(parents=True)
            argv=['bash',str(script),str(lock.parent),str(case),'--','python3','synthetic.py']
            (proc/'123/cmdline').write_bytes(b'\0'.join(x.encode() for x in argv)+b'\0')
            with patch.multiple(R,ROOT=root,CASE=case,CUSTODY=script):
                self.assertTrue(R.verify_custody_parent(E.regular,parent=123,proc=proc)['exclusiveDirectoryObserved'])
                argv[0]='unrelated'
                (proc/'123/cmdline').write_bytes(b'\0'.join(x.encode() for x in argv)+b'\0')
                with self.assertRaises(ValueError): R.verify_custody_parent(E.regular,parent=123,proc=proc)

    def test_existing_signer_reaches_payload_and_signature_boundary_with_synthetic_key_only(self):
        with F.chain() as value,tempfile.TemporaryDirectory() as folder:
            base=Path(folder); out=base/'c'; out.mkdir(); keys=base/'next-hosted-signing'; keys.mkdir()
            key=keys/'private.pem'; key.write_bytes(b'SYNTHETIC INVALID PRIVATE KEY; NEVER USE')
            key.chmod(0o600); der=b'SYNTHETIC PUBLIC DER'
            public=base64.b64encode(der); (keys/'public.spki.b64').write_bytes(public)
            receipt=value['publication']['capture']['receipt']; checks=receipt['checks']
            gates={'heldObservationSHA256':P.sha(value['heldRaw']),'status':'PASS','checks':checks[:2]}
            official={'heldObservationSHA256':P.sha(value['heldRaw']),'status':'PASS',
                      **{k:checks[-1][k] for k in ('invocation','workflow','snapshot','run','job','attempt','testCases')}}
            (out/'candidate-hosted-gates-readback.json').write_bytes(P.encoded(gates))
            (out/'candidate-c-official-run-readback.json').write_bytes(P.encoded(official))
            receipt_raw=json.dumps(receipt,ensure_ascii=False,separators=(',',':')).encode()
            request={'kind':'sol-c-signing-request-v1','host':A.current_host(F.NEW,value['sourceState']),
                'heldObservationSHA256':P.sha(value['heldRaw']),'holdEventID':value['held']['hold']['id'],
                'holdChallenge':value['held']['hold']['data']['challenge'],
                'receipt':base64.b64encode(receipt_raw).decode(),'payloadDigest':P.sha(receipt_raw)}
            path=base/'request.json'; path.write_bytes(P.encoded(request))
            args=types.SimpleNamespace(out=out,request=path,request_sha256=P.sha(path.read_bytes()))
            commands=[]
            def openssl(argv,**kwargs):
                commands.append(argv)
                return types.SimpleNamespace(returncode=0,stdout=der if argv[1]=='pkey' else b's'*64)
            config=dict(F.MODULES['candidate_c_v11'].PUBLIC_CONFIG,publicKeySHA256=P.sha(public))
            with patch.object(E,'OWNER_BASE',base),patch.object(E.sys,'platform','darwin'), \
                 patch.object(E.subprocess,'run',side_effect=openssl), \
                 patch.object(F.MODULES['candidate_c_v11'],'PUBLIC_CONFIG',config):
                result=E.sign_c(args,value['candidate'],F.HANDOFF,F.MODULES,F.FILES,F.CONTEXT,A)
            envelope=json.loads(base64.b64decode(result['envelope'],validate=True))
            self.assertEqual(base64.b64decode(envelope['receipt'],validate=True),receipt_raw)
            self.assertEqual(len(base64.b64decode(envelope['signature'],validate=True)),64)
            self.assertEqual([x[:2] for x in commands],[['openssl','pkey'],['openssl','pkeyutl']])

class AdmissionTests(unittest.TestCase):
    def admission(self,which,timeout=False,guard_failure=False):
        value_context=F.chain(); value=value_context.__enter__(); self.addCleanup(value_context.__exit__,None,None,None)
        directory=tempfile.TemporaryDirectory(); self.addCleanup(directory.cleanup)
        root=Path(directory.name); operator=root/'operator'; operator.mkdir()
        (root/'server-password').write_text('SYNTHETIC-LOCAL-PASSWORD-NOT-A-CREDENTIAL')
        prepared=value['code' if which=='code' else 'continuation']
        payload={'state':prepared['state'],'held':value['held'],'publication':value['publication'],
                 'input':prepared['input'],'expectedSequence':7710,'publicConfig':{},
                 'files':R.staged(prepared['files'])}
        captured=[]; post_calls=[]; guards=[]
        def guard():
            guards.append('guard')
            if guard_failure: raise ValueError('synthetic state drift')
        class Response:
            status=200
            def __enter__(self): return self
            def __exit__(self,*args): return False
            def read(self): return b'{"synthetic":"admitted"}'
        def send(request,timeout):
            self.assertTrue(marker.exists())
            self.assertEqual(json.loads(marker.read_bytes())['state'],'attempted')
            post_calls.append(request.data)
            if failure: raise TimeoutError('synthetic transport timeout')
            return Response()
        failure=timeout
        env={'payload':payload,'state':prepared['state'],'root':root,'operator':operator,'sid':F.S.SID,'need':P.need,
             'base64':base64,'hashlib':hashlib,'json':json,'pathlib':pathlib,'os':os,
             'urllib':types.SimpleNamespace(request=types.SimpleNamespace(Request=urllib.request.Request,urlopen=send)),
             'observed_at':lambda:'synthetic-time','host_identity':lambda:A.current_host(F.NEW,prepared['state']),
             'v11_postflight':guard,'r13_report_readback':lambda state:{'synthetic':'qualified-report'}}
        raw_files={name:base64.b64decode(raw,validate=True) for name,raw in prepared['files'].items()}
        if which=='code':
            marker=operator/'recovery-v11-code-review-admission.json'
            request_raw=raw_files['code-review-request-inline.json']
            payload.update(artifactDirectory=str(operator/'native-code-review-v11'),
                           fileRoster=list(raw_files),requestSHA256=P.sha(request_raw))
            program=HS.literal(F.FILES['qualified/admit-code-review-v11.py'].decode(),'REMOTE_ADMIT')
            program=HS.replace_once(program,'current = unchanged_idle_boundary()',
                'v11_postflight()\ncurrent = unchanged_idle_boundary()','test exact last guard')
            env.update(marker=marker,raw=request_raw,body=json.loads(request_raw),
                evidence={'synthetic':'qualified-report'},pointer_observed=True,
                held_candidate_observation=value['held'],
                current_c_capture={'digest':'2'*64,'envelopeSHA256':'1'*64},
                unchanged_idle_boundary=lambda:7710,read_custody=lambda:{'synthetic':'custody'})
        else:
            marker=operator/'recovery-v11-task-continuation-admission.json'
            request_raw=raw_files['task-continuation-request.json']
            manifest=copy.deepcopy(prepared['nativePreparation'])
            manifest['nativeArtifactDirectory']=str(operator/'native-task-continuation-v11')
            payload.update(markerFile=marker.name,codeReceipt=value['codeReceipt'],
                           preparation=manifest,requestSHA256=P.sha(request_raw),
                           requestB64=base64.b64encode(request_raw).decode())
            program=A.continuation_literal(F.MODULES,F.HANDOFF)
            program=HS.replace_once(program,'head = _tc_idle()','v11_postflight()\n    head = _tc_idle()','test exact last guard')
            program=HS.definition(program,'continuation_admit')+'\ncontinuation_admit()\n'
            capture={'digest':'2'*64}
            env.update(_tc_idle=lambda:7710,_tc_custody=lambda:{'synthetic':'custody'},
                       _hc_read=lambda path:(Path(path).read_bytes(),{}),
                       held_candidate_readback=lambda:value['held'],current_c_capture=capture,
                       capture_current=lambda *args:capture)
        def invoke():
            stream=io.StringIO()
            with contextlib.redirect_stdout(stream):
                exec(compile(program,'<synthetic-tail-admission>','exec'),env)
            result=json.loads(stream.getvalue()); captured.append(result)
            return result
        return invoke,marker,post_calls,guards,request_raw

    def test_code_admission_posts_exact_prepared_request_once(self):
        invoke,marker,calls,guards,raw=self.admission('code')
        result=invoke()
        self.assertEqual(result['state'],'admitted'); self.assertEqual(calls,[raw]); self.assertEqual(guards,['guard'])
        with self.assertRaises(FileExistsError): invoke()
        self.assertEqual(calls,[raw])

    def test_code_timeout_retains_uncertain_marker_without_second_post(self):
        invoke,marker,calls,_,raw=self.admission('code',timeout=True)
        self.assertEqual(invoke()['state'],'response-uncertain')
        self.assertEqual(json.loads(marker.read_bytes())['state'],'response-uncertain')
        with self.assertRaises(FileExistsError): invoke()
        self.assertEqual(calls,[raw])

    def test_code_last_guard_drift_prevents_post(self):
        invoke,marker,calls,_,_=self.admission('code',guard_failure=True)
        with self.assertRaisesRegex(ValueError,'state drift'): invoke()
        self.assertFalse(marker.exists()); self.assertEqual(calls,[])

    def test_continuation_posts_same_task_request_once(self):
        invoke,marker,calls,guards,raw=self.admission('continuation')
        self.assertEqual(invoke()['state'],'admitted'); self.assertEqual(calls,[raw])
        self.assertEqual(guards,['guard'])
        with self.assertRaises((ValueError,FileExistsError)): invoke()
        self.assertEqual(calls,[raw])

    def test_continuation_timeout_retains_uncertainty_without_retry(self):
        invoke,marker,calls,_,raw=self.admission('continuation',timeout=True)
        self.assertEqual(invoke()['state'],'response-uncertain')
        with self.assertRaises((ValueError,FileExistsError)): invoke()
        self.assertEqual(calls,[raw]); self.assertTrue(marker.exists())

    def test_continuation_last_guard_drift_prevents_post(self):
        invoke,marker,calls,_,_=self.admission('continuation',guard_failure=True)
        with self.assertRaisesRegex(ValueError,'state drift'): invoke()
        self.assertFalse(marker.exists()); self.assertEqual(calls,[])

class CompletionTests(unittest.TestCase):
    def test_complete_links_use_session_assistant_and_call_not_callid_alone(self):
        with F.chain() as value:
            observed=F.completion_fixture(value)
            self.assertTrue(R.completion_links(observed,value['held'])['toolBaseLinksVerified'])
            for key in ('sessionID','assistantMessageID','callID'):
                wrong=copy.deepcopy(observed); wrong['taskOutcomes'][0]['data'][key]='another'
                with self.subTest(key=key),self.assertRaises(ValueError):
                    R.completion_links(wrong,value['held'])

    def test_complete_rejects_changed_description_or_execution_session_task_id(self):
        with F.chain() as value:
            for key in ('description','task_id'):
                observed=F.completion_fixture(value)
                observed['taskCalls'][0]['data']['input'][key]='another'
                with self.subTest(key=key),self.assertRaises(ValueError):
                    R.completion_links(observed,value['held'])

    def test_completion_and_observation_remain_pure_with_hashes_in_sidecar(self):
        with F.chain() as value:
            observed=F.completion_fixture(value)
            packet=P.packet('continuation-observe',P.encoded(value['continuation']))
            program='import json\nprint('+repr(json.dumps(observed))+')\n'
            with patch.object(R,'build',return_value=(program,{},value['proof'])):
                result=R.execute(packet,F.CONTEXT,object(),F.HANDOFF,F.MODULES,F.FILES,F.MANIFEST_SHA,F.OPERATOR)
            self.assertEqual(result['observation'],observed)
            self.assertNotIn('r13Provenance',result['completionRecord'])
            self.assertEqual(result['r13Provenance']['completionObservationSHA256'],P.sha(P.encoded(observed)))
            self.assertEqual(result['r13Provenance']['completionRecordSHA256'],P.sha(P.encoded(result['completionRecord'])))
            self.assertEqual(result['completionRecord'],
                             F.MODULES['task_continuation_v11'].completion_record(observed))

    def test_rejected_complete_observation_is_retained_without_derived_completion(self):
        with F.chain() as value:
            observed=F.completion_fixture(value)
            observed['taskOutcomes'][0]['data']['assistantMessageID']='wrong-assistant'
            packet=P.packet('continuation-observe',P.encoded(value['continuation']))
            program='import json\nprint('+repr(json.dumps(observed))+')\n'
            with patch.object(R,'build',return_value=(program,{},value['proof'])):
                result=R.execute(packet,F.CONTEXT,object(),F.HANDOFF,F.MODULES,F.FILES,F.MANIFEST_SHA,F.OPERATOR)
            self.assertEqual(result['observation'],observed)
            self.assertFalse(result['operatorAccepted'])
            self.assertNotIn('completionRecord',result)
            self.assertNotIn('completionRecordSHA256',result['r13Provenance'])


class C6PreservationTests(unittest.TestCase):
    def report_fixture(self):
        temporary=tempfile.TemporaryDirectory(); self.addCleanup(temporary.cleanup)
        root=Path(temporary.name).resolve(); directory=root/'data/orchestra/tool-output'
        directory.mkdir(parents=True); case=root/'case'; case.mkdir()
        def artifact(name,raw):
            path=directory/name; path.write_bytes(raw); path.chmod(0o400)
            return {'file':name,'path':str(path),'bytes':len(raw),'sha256':P.sha(raw),
                    'mode':'0400','regular':True}
        raw_record=artifact('synthetic-c6-readback.json',P.encoded({'synthetic':'original-source-host-c6'}))
        originals=[raw_record]+[artifact('synthetic-c6-'+str(i)+'.txt',('synthetic C6 '+str(i)+'\n').encode())
                               for i in range(1,6)]
        derivatives=[artifact('synthetic-c6-readable.json',P.encoded({'synthetic':'readable derivative'})),
                     artifact('synthetic-c6-fields.txt',b'synthetic readable field\n')]
        report=artifact('synthetic-qualified-report.json',P.encoded({'synthetic':'qualified report'}))
        state={'runtimeRevision':F.S.RUNTIME,'hostRun':46870857460,'hostJob':143434617692,'hostAttempt':2,
               'sessionID':F.S.SID,'projectID':F.S.PROJECT,'planRevisionID':F.N.PLAN,
               'contextRecordID':F.N.CONTEXT,'catalogAfterSeq':7494,'catalogCallEventID':'evt_synthetic_catalog',
               'c6ReadbackSHA256':raw_record['sha256'],'c6ReviewerReadbackPath':raw_record['path'],
               'qualificationEvidence':{'qualificationReportPath':report['path'],
                                        'reviewerReadableOutputDirectory':str(directory)},
               'runtimeAuthorityEvidence':{'synthetic':'separately qualified authority binding'},
               'readableEvidence':{'stageReadbackSHA256':'a'*64}}
        manifest={'schema':'sol-c6-evidence-stage-v1','readbackSHA256':raw_record['sha256'],
                  'readbackPath':raw_record['path'],'files':originals}
        for key in ('runtimeRevision','hostRun','hostJob','hostAttempt','sessionID','projectID',
                    'planRevisionID','contextRecordID','catalogAfterSeq','catalogCallEventID'):
            manifest[key]=state[key]
        manifest_record=artifact('synthetic-c6-stage-manifest.json',P.encoded(manifest))
        state.update(c6StageManifestPath=manifest_record['path'],c6StageManifestSHA256=manifest_record['sha256'],
                     c6EvidenceDelivery={'manifest':manifest,'manifestFile':manifest_record},
                     c6ReadableEvidence={'schema':'sol-current-c6-readable-stage-v1','installed':True,
                         'sourcePath':raw_record['path'],'sourceSHA256':raw_record['sha256'],
                         'sourceRecord':raw_record,'files':derivatives})
        source_host={'runID':state['hostRun'],'jobID':state['hostJob'],'attempt':state['hostAttempt']}
        guard={'sourceHost':source_host,'runtimeDeltaSourceHost':{'runID':46811122274,'jobID':143221740085,'attempt':1},
               'sourceStateSHA256':'8'*64,'executionHost':copy.deepcopy(F.NEW),
               'filesystem':{'synthetic':'all preserved ROOT rows checked'},
               'runtime':{'revision':F.S.RUNTIME,'synthetic':'actual executor source readback'}}
        authority_calls=[]; native_reads=[]; guard_calls=[]
        def authority(value):
            authority_calls.append(value)
            return {'filesVerified':3,'effectiveLucyReadPermissionVerified':True,'synthetic':True}
        def read_api(path):
            self.assertTrue(path.startswith('/api/agent?')); native_reads.append(path)
            return {'location':{'directory':str(case)},'data':[{'id':'lucy','permissions':[
                {'action':'read','resource':str(directory)+'/*','effect':'allow'},
                {'action':'external_directory','resource':str(directory)+'/*','effect':'allow'}]}]}
        def shared_guard():
            guard_calls.append(True)
            return guard
        namespace={'need':P.need,'authority_readback':authority,'get_api':read_api,
                   'v11_postflight':shared_guard,
                   'READABLE_SPEC':{'directory':str(directory),'caseDirectory':str(case)},
                   'payload':{'reportName':report['file'],'reportSHA256':report['sha256']}}
        reader=F.HM['readable_evidence_v5b'].REMOTE_READER
        current=F.HM['c6_readable_v11'].REMOTE_C6_READABLE
        report_function=HS.definition(F.HM['native_v11_common'].REMOTE_COMMON,'report_readback')
        exec(compile(reader+'\n'+current+'\n'+report_function+'\n'+R.REPORT_ADAPTER,
                     '<synthetic-current-c6-preservation>','exec'),namespace)
        return namespace,state,Path(originals[-1]['path']),authority_calls,native_reads,guard_calls

    def test_original_seven_c6_and_two_derivatives_remain_source_attributed(self):
        namespace,state,_,authority_calls,native_reads,guard_calls=self.report_fixture()
        observed=namespace['r13_report_readback'](state)
        self.assertEqual(observed['schema'],'sol-r13-original-c6-preservation-readback')
        self.assertEqual(observed['c6FilesVerified'],7)
        self.assertEqual(observed['currentC6Readable']['filesVerified'],2)
        self.assertEqual(observed['historicalRuntimeAuthority']['filesVerified'],3)
        self.assertEqual(observed['sourceHost']['runID'],46870857460)
        self.assertEqual(observed['runtimeDelta']['sourceHost']['runID'],46811122274)
        self.assertEqual(observed['executionHost'],F.NEW)
        self.assertFalse(observed['c6Reexecuted']); self.assertFalse(observed['historicalEvidenceRelabeled'])
        self.assertEqual(authority_calls,[state['runtimeAuthorityEvidence']])
        self.assertEqual(len(native_reads),1); self.assertEqual(guard_calls,[True])

    def test_current_report_guard_rejects_changed_original_c6_bytes(self):
        namespace,state,changed,_,_,_=self.report_fixture()
        changed.chmod(0o600); changed.write_bytes(b'tampered C6 source\n'); changed.chmod(0o400)
        with self.assertRaisesRegex(ValueError,'staged C6 evidence bytes differ'):
            namespace['r13_report_readback'](state)


if __name__ == '__main__':
    if os.environ.get('GITHUB_ACTIONS') != 'true' or os.environ.get('RUNNER_OS') != 'Linux':
        raise SystemExit('Run this qualification only in GitHub Actions Linux')
    unittest.main(verbosity=2)
