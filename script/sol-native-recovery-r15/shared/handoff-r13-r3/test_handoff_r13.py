"""Synthetic Actions Linux qualification; no native host, credentials or private inputs."""
import ast
import base64
import contextlib
import copy
import hashlib
import io
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import types
import unittest
from unittest.mock import patch

import handoff_io_r13 as I
import handoff_source_r13 as A
import handoff_prepare_r13 as P
import handoff_guard_r13 as G
import handoff_runtime_r13 as R

HERE = Path(__file__).resolve().parent
ORACLE = json.loads((HERE / 'qualified-oracles.json').read_bytes())
FILES = {p['path']: (HERE / p['path']).read_bytes() for p in ORACLE['files']}
FILES['qualified-oracles.json'] = (HERE / 'qualified-oracles.json').read_bytes()
FILES['native-recovery-adapter-manifest.json'] = (HERE / 'native-recovery-adapter-manifest.json').read_bytes()
FILES['native-observation-adapter-manifest.json'] = (HERE / 'native-observation-adapter-manifest.json').read_bytes()
for path in HERE.glob('*.py'):
    FILES[path.name] = path.read_bytes()
MODULES = A.load_qualified(FILES, HERE)
S = MODULES['execution_support_v11']
N = MODULES['native_recovery_contract_r13']
Q = MODULES['continuation_r11']
H = MODULES['held_candidate_v11']
import synthetic_handoff_fixture as F

NEW = {'runID': 900001, 'jobID': 900002, 'attempt': 1,
       'workflowSource': 'a' * 40, 'branch': 'sol-v10-transport'}
MANIFEST = 'b' * 64
OPERATOR = I.sha(FILES['handoff_r13.py'])
CONTEXT = {'mapping': {'executionHost': NEW},
           'hashes': {'bindingSHA256': '1' * 64, 'transportMapSHA256': '2' * 64,
                      'restorationReadbackSHA256': '3' * 64}, 'coldGateSHA256': '4' * 64}

@contextlib.contextmanager
def owner_fixture():
    card = b'SYNTHETIC PUBLIC CARD\n'
    prompt = b'SYNTHETIC PUBLIC INTENT; NEVER ADMIT THIS FIXTURE.'
    frozen = b'SYNTHETIC PUBLIC FROZEN TEST\n'
    scope = b'{"synthetic":"owner-scope-never-an-authorization"}\n'
    state = {'sessionID': S.SID, 'projectID': S.PROJECT, 'runtimeRevision': S.RUNTIME,
             'workCardID': 'sol-native-scope-recovery-v11', 'methodVersion': 'sol-recovery-20261202-v11',
             'hostRun': S.HOST['runID'], 'hostJob': S.HOST['jobID'], 'hostAttempt': S.HOST['attempt'],
             'planRevisionID': N.PLAN, 'contextRecordID': N.CONTEXT, 'contextHash': '5' * 64,
             'workCardHash': I.sha(card), 'intentSHA256': I.sha(prompt), 'frozenTestSHA256': I.sha(frozen),
             'catalogAfterSeq': 7494, 'v11Guard': {'preparationSHA256': '6' * 64}}
    validation = {'outcome': 'VALID', **{k: state[k] for k in
        ('workCardHash','workCardID','planRevisionID','contextRecordID','contextHash')}}
    review = {'sessionID': S.SID, 'validationRecordID': N.VALIDATION, 'verdict': 'APPROVE',
              'stage': 'plan', 'reviewMethodVersion': 'review-v2/plan/standard',
              'workCardHash': state['workCardHash'], 'hostedChecksDigest': S.HOSTED,
              'artifact': {'workCardHash':state['workCardHash'],'headSHA':S.CASE,'baseSHA':S.BASE}}
    expected = {'contextRecordID':N.CONTEXT, 'contextHash':state['contextHash'],
                'planRevisionID':N.PLAN,'validationRecordID':N.VALIDATION,
                'intent':{'subagentType':'backend','prompt':prompt.decode()}}
    presentation = {**expected,'sessionID':S.SID,'projectID':S.PROJECT}
    records = {'native-plan.json': {'id':N.PLAN,'seq':7500,'type':'maestro.plan_revision.recorded.3','data':{}},
               'native-context.json': {'id':N.CONTEXT,'seq':7501,'type':'maestro.context.recorded.1','data':{}},
               'native-validation.json': {'id':N.VALIDATION,'seq':7510,'type':'maestro.validation.recorded.3','data':validation},
               'native-review.json': {'id':'synthetic-review','seq':7580,'type':'maestro.review.received.2','data':review},
               'native-presentation.json': {'id':'synthetic-presentation','seq':7590,'type':'maestro.approval.presented.1','data':presentation}}
    rendered = b'SYNTHETIC COMPLETE PRESENTATION'
    handoff = {'runID':NEW['runID'],'jobID':NEW['jobID'],'attempt':NEW['attempt'],
        'sessionID':S.SID,'runtimeRevision':S.RUNTIME,'presentationEventID':'synthetic-presentation',
        'presentationSequence':7590,'terminalSequence':7599,'renderedSHA256':I.sha(rendered),'renderedBytes':len(rendered),
        'completedToolVisible':True,'verbatimFinalSameTurn':True,'ownerFirstReplyPending':True,'noExecutionAuthority':True}
    raw = {name:I.encoded(value) for name,value in records.items()}
    raw.update({'preparation-state.json':I.encoded(state),'work-card.txt':card,'execution-intent.txt':prompt,
                'frozen-test.ts':frozen,'presentation-input.json':I.encoded(expected),
                'presentation-handoff-readback.json':I.encoded(handoff),'presentation-rendered.txt':rendered,
                'active-review.json':I.encoded({'validationRecordID':N.VALIDATION})})
    with contextlib.ExitStack() as stack:
        for obj,key,value in ((S,'INTENT_SHA',I.sha(prompt)),(S,'INTENT_BYTES',len(prompt)),
                              (S,'INTENT_HASH',I.sha(b'backend\0'+prompt+b'\0')),
                              (S,'OWNER_SHA',I.sha(scope)),(N,'STATE_SHA',I.sha(raw['preparation-state.json'])),
                              (N,'CARD_SHA',I.sha(card)),(N,'INTENT_SHA',I.sha(prompt)),(N,'FROZEN_TEST_SHA',I.sha(frozen))):
            stack.enter_context(patch.object(obj,key,value))
        stack.enter_context(patch.object(MODULES['v11_plan_support'],'review_guard',
                                        lambda state,raw: {'validationID':N.VALIDATION}))
        yield raw, scope, state

def prepared_owner():
    with owner_fixture() as (raw, scope, state):
        return P.owner_from_raws(raw,scope,CONTEXT,MODULES,FILES,MANIFEST,OPERATOR,7599)

class SourceCompositionTests(unittest.TestCase):
    def test_qualified_sources_and_literals_are_exact(self):
        for item in ORACLE['files']:
            self.assertEqual(len(FILES[item['path']]),item['bytes'])
            self.assertEqual(I.sha(FILES[item['path']]),item['sha256'])
        for name in ('admit-native-phase-v11.py','verify-native-handoff-v11.py'):
            self.assertIn('urllib.request' if name.startswith('admit') else 'presentation',
                          A.literal(FILES['qualified/'+name].decode(),'REMOTE'))
        for code in (A.adapted_owner_remote(FILES['qualified/owner_reply_v11.py'].decode()),
                     A.adapted_held_remote(FILES['qualified/held_candidate_v11.py'].decode()),
                     A.dispatch_definitions(FILES)):
            compile(code,'<synthetic-source-composition>','exec')

    def test_source_anchor_drift_is_refused(self):
        raw = FILES['qualified/owner_reply_v11.py'].decode()
        changed = raw.replace('Pinned current host differs','unexpected changed anchor')
        with self.assertRaises(ValueError):
            A.adapted_owner_remote(changed)
        files = dict(FILES, **{'qualified/continuation_r11.py':FILES['qualified/continuation_r11.py']+b'\n'})
        with self.assertRaises(ValueError):
            A.load_qualified(files,HERE)

    def test_post_owner_composition_never_evaluates_c6_prelude(self):
        with patch.object(N,'compose_evidence',side_effect=AssertionError('pre-Task C6 used after owner')):
            got = A.evidence_program(MODULES,NEW,{},False)
        self.assertEqual(got,MODULES['native_v11_common'].REMOTE_COMMON)
        self.assertIn("job_file = root/'operator/actions-job-id'",got)

    def test_h3_host_hook_preserves_original_source_coordinates(self):
        ns = {'_r13_modules':MODULES,'_r13_context':CONTEXT,'payload':dict(NEW),'need':A.need}
        exec(R.PRELUDE,ns)
        state = {'hostRun':S.HOST['runID'],'hostJob':S.HOST['jobID'],'hostAttempt':S.HOST['attempt']}
        ns['_r13_check_h3_hosts'](state)
        with self.assertRaises(ValueError):
            ns['_r13_check_h3_hosts'](dict(state,hostRun=NEW['runID']))
        ns['payload']['jobID'] += 1
        with self.assertRaises(ValueError):
            ns['_r13_check_h3_hosts'](state)

    def test_binary_and_text_stdin_framing_execute_same_exact_packet(self):
        program = """import sys,json
raw = sys.stdin.buffer.read()
first = json.loads(raw)
sys.stdin.seek(0)
second = json.load(sys.stdin)
print(json.dumps({'schema':'synthetic-framing','same':first==second}))
"""
        with patch.object(R,'build',return_value=(program,{'synthetic':'á'},{})), \
             patch.object(MODULES['historical_readonly_view_r13'], 'verify_view', return_value={'synthetic': True}), \
             patch.object(MODULES['index_stat_epoch_r13'], 'verify_epoch', return_value={'synthetic': True}):
            got = R.execute({'phase':'presentation-inspect'},CONTEXT,object(),MODULES,FILES,MANIFEST,OPERATOR)
        self.assertTrue(got['same'])
        self.assertEqual(got['r13Provenance']['operationSourceSHA256'],I.sha(program.encode()))
        self.assertEqual(got['executionHost'],NEW)

class OwnerPreparationTests(unittest.TestCase):
    def test_original_state_and_new_handoff_host_are_preserved(self):
        with owner_fixture() as (raw,scope,state):
            value = P.owner_from_raws(raw,scope,CONTEXT,MODULES,FILES,MANIFEST,OPERATOR,7599)
            self.assertEqual(value['state'],state)
            self.assertEqual(value['executionHost'],NEW)
            self.assertEqual(value['scriptSHA256'],OPERATOR)
            self.assertEqual(value['sourcePins']['preparation-state.json'],I.sha(raw['preparation-state.json']))
            self.assertEqual(P.validate_owner(value,CONTEXT,MODULES,FILES,MANIFEST,OPERATOR),value)
            self.assertNotIn('id',value['records']['native-validation.json']['data'])

    def test_relabelled_source_state_and_old_handoff_host_are_refused(self):
        with owner_fixture() as (raw,scope,state):
            wrong = copy.deepcopy(raw)
            handoff = json.loads(wrong['presentation-handoff-readback.json'])
            handoff.update({k:S.HOST[k] for k in ('runID','jobID','attempt')})
            wrong['presentation-handoff-readback.json'] = I.encoded(handoff)
            with self.assertRaises(ValueError):
                P.owner_from_raws(wrong,scope,CONTEXT,MODULES,FILES,MANIFEST,OPERATOR,7599)
            wrong = copy.deepcopy(raw); changed = dict(state,hostRun=NEW['runID'])
            wrong['preparation-state.json'] = I.encoded(changed)
            with self.assertRaises(ValueError):
                P.owner_from_raws(wrong,scope,CONTEXT,MODULES,FILES,MANIFEST,OPERATOR,7599)

    def test_owner_preparation_cannot_change_reply_or_source_bytes(self):
        with owner_fixture() as (raw,scope,state):
            value = P.owner_from_raws(raw,scope,CONTEXT,MODULES,FILES,MANIFEST,OPERATOR,7599)
            changed = copy.deepcopy(value); changed['delegation']['authorizedText'] = 'different'
            with self.assertRaises(ValueError):
                P.validate_owner(changed,CONTEXT,MODULES,FILES,MANIFEST,OPERATOR)
            changed = copy.deepcopy(value); changed['sourceFilesB64']['work-card.txt'] = P.b64(b'changed')
            with self.assertRaises(ValueError):
                P.validate_owner(changed,CONTEXT,MODULES,FILES,MANIFEST,OPERATOR)

    def test_inspection_must_bind_exact_preparation_and_actual_host(self):
        proof = P.provenance(CONTEXT,MODULES,FILES,MANIFEST,OPERATOR)
        value = {'state':'inspected','nativeInputSubmitted':False,'executionHost':NEW,
                 'requestSHA256':'1'*64,'preparedSHA256':'2'*64,
                 'r13Provenance':dict(proof,operationSourceSHA256='3'*64)}
        raw = I.encoded(value)
        packet = {'inspection':{'sha256':I.sha(raw),'base64':P.b64(raw)}}
        self.assertEqual(R.check_inspection(packet,'2'*64,'1'*64,NEW,proof,'owner'),I.sha(raw))
        with self.assertRaises(ValueError):
            R.check_inspection(packet,'4'*64,'1'*64,NEW,proof,'owner')


    def test_fallback_preparation_requires_observed_unused_grant_and_never_relabels_host(self):
        with owner_fixture() as (raw,scope,state):
            owner=P.owner_from_raws(raw,scope,CONTEXT,MODULES,FILES,MANIFEST,OPERATOR,7599)
            owner_raw=I.encoded(owner);grant='evt_maestro_authorization_'+'e'*64
            observed={'schema':'sol-v11-execution-progress-observation','state':'grant-idle-no-dispatch-observed',
                'snapshotStable':True,'active':{},'pendingInputs':0,'parentHead':7609,
                'preparationSHA256':I.sha(owner_raw),'executionHost':NEW,'sessionID':S.SID,
                'intentSHA256':S.INTENT_SHA,'taskIntentHash':S.INTENT_HASH,'planRevisionID':state['planRevisionID'],
                'contextRecordID':state['contextRecordID'],'validationRecordID':owner['validationRecordID'],
                'workCardHash':state['workCardHash'],'authorizationID':grant,
                'executionSessionID':'ses_maestro_dispatch_'+I.sha(grant.encode()),'childHead':None,
                'authority':{'replyCount':1,'authorization':{'id':grant}},'taskCalls':[],'reservations':[],
                'armFacts':[],'armCalls':[],'operatorSourceSHA256':OPERATOR,
                'r13Provenance':dict(owner['r13Provenance'],operationSourceSHA256='f'*64)}
            result=P.prepare_fallback(owner_raw,I.encoded(observed),7609,CONTEXT,MODULES,FILES,MANIFEST,OPERATOR)
            self.assertEqual(result['executionHost'],NEW)
            self.assertEqual(result['operatorSourceSHA256'],OPERATOR)
            self.assertEqual(result['task']['authorizationID'],grant)
            self.assertEqual(set(result['task']),{'description','prompt','subagent_type','authorizationID','workflow','writePaths'})
            observed['armCalls']=[{'id':'synthetic-failed-arm'}]
            with self.assertRaises(ValueError):
                P.prepare_fallback(owner_raw,I.encoded(observed),7609,CONTEXT,MODULES,FILES,MANIFEST,OPERATOR)


class FilesystemGuardTests(unittest.TestCase):
    def context(self):
        paths = [str(G.ROOT/'operator/history-r13/empty'),*sorted(G.CASE_TARGETS)]
        rows = [{'path':p,'bytes':0 if p==paths[0] else 5,'sha256':str(i)*64,'mode':0o400,
                 'role':'synthetic','origins':[]} for i,p in enumerate(paths)]
        helper = types.SimpleNamespace(validate_facts=lambda raw,b:None,regular=lambda p:(b'synthetic-facts',0o400),
            load_legacy=lambda:object(),read_manifests=lambda b,l:({},rows),
            hash_file=lambda p:dict(next(r for r in rows if r['path']==p)),encoded=I.encoded)
        return {'binding':{},'helper':helper},rows

    def test_post_task_delegates_only_two_writes_and_index(self):
        context,rows = self.context(); seen=[]
        def hashed(p):
            seen.append(p)
            return dict(next(r for r in rows if r['path']==p))
        context['helper'].hash_file = hashed
        got = G.preserved_files(context,True)
        self.assertEqual(set(got['delegatedToNativeTaskIndexAndH3']),G.POST_DELEGATED)
        self.assertNotIn(str(G.CASE/G.HELPER_PATH),G.POST_DELEGATED)
        self.assertIn(str(G.CASE/G.HELPER_PATH),seen)
        self.assertIn(str(G.ROOT/'operator/history-r13/empty'),seen)
        self.assertEqual(got['checkedMembers'],2)

    def test_historical_file_and_helper_drift_are_refused(self):
        for target in (str(G.ROOT/'operator/history-r13/empty'),str(G.CASE/G.HELPER_PATH)):
            with self.subTest(target=target):
                context,rows=self.context()
                def hashed(p):
                    value=dict(next(r for r in rows if r['path']==p))
                    if p==target:value['sha256']='f'*64
                    return value
                context['helper'].hash_file=hashed
                with self.assertRaises(ValueError):
                    G.preserved_files(context,True)

    def test_extra_case_exception_is_refused(self):
        context,rows=self.context()
        rows.append({'path':str(G.CASE/'unapproved.ts'),'bytes':1,'sha256':'f'*64,'mode':0o600})
        with self.assertRaises(ValueError):
            G.preserved_files(context,True)

    def test_private_index_git_diff_runs_in_synthetic_repo_without_mutating_index(self):
        with tempfile.TemporaryDirectory() as directory:
            repo=Path(directory)/'repo';repo.mkdir()
            def git(*args):
                return subprocess.run(['git','-C',str(repo),*args],check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE).stdout
            git('init');git('config','user.email','synthetic@example.invalid');git('config','user.name','Synthetic Test')
            (repo/'file.txt').write_text('before\n');git('add','file.txt');git('commit','-m','synthetic')
            index=repo/'.git/index';before=index.read_bytes();mode=index.stat().st_mode
            (repo/'file.txt').write_text('after\n')
            observed=G.held_git(H,FILES)(repo,'diff','--name-only','-z','HEAD','--')
            self.assertEqual(observed,b'file.txt\0')
            self.assertEqual(index.read_bytes(),before);self.assertEqual(index.stat().st_mode,mode)
            self.assertFalse((repo/'.git/index.lock').exists())

    def test_post_case_rejects_third_write_without_old_index_constraint(self):
        binding={'currentCase':{'head':'a'*40,'tree':'b'*40,'refsSHA256':I.sha(b'refs')}}
        seen=[]
        def git(case,*args):
            seen.append(args)
            if args==('rev-parse','HEAD'):return ('a'*40).encode()
            if args==('rev-parse','HEAD^{tree}'):return ('b'*40).encode()
            if args==('show-ref','--head'):return b'refs'
            if args[0]=='hash-object':return G.HELPER_BLOB.encode()
            if args[0]=='diff':return (G.WRITE_PATHS[0]+'\0').encode()
            if args[0]=='ls-files':return b''
            raise AssertionError(args)
        got=G.post_case({'binding':binding},git)
        self.assertEqual(got['changedPaths'],[G.WRITE_PATHS[0]])
        def bad(case,*args):
            return b'unapproved.ts\0' if args[0]=='diff' else git(case,*args)
        with self.assertRaises(ValueError):
            G.post_case({'binding':binding},bad)

class RuntimeGuardTests(unittest.TestCase):
    def test_runtime_identity_uses_session_contract_and_real_process_metadata_boundary(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);(root/'runtime-ready').write_text('synthetic')
            config=b'{}';public=b'SYNTHETIC-PUBLIC-KEY\n';binary={'path':'/synthetic/bun','bytes':1,'sha256':'e'*64,'mode':0o755}
            binding={'configuration':{'sha256':I.sha(config)},'hostedReview':{'env':{'ORCHESTRA_REVIEW_CI_REQUIRED':'1'}},
                     'currentPolicy':{'rules':[{'synthetic':True}]}}
            context={'mapping':{'executionHost':NEW,'nativeBinary':binary},'binding':binding,'proof':{'files':[]}}
            helper=types.SimpleNamespace(git=lambda path,*args: (N.RUNTIME.encode() if args==('rev-parse','HEAD') else
                b'synthetic-tree' if args==('rev-parse','HEAD^{tree}') else b''))
            context['helper']=helper
            api_calls=[]
            def api(path):
                api_calls.append(path)
                if path.endswith('/permission-rules'):return binding['currentPolicy']['rules']
                return {'id':N.SID,'projectID':N.PROJECT,'parentID':None,'agent':'maestro','location':{'directory':str(G.CASE)}}
            def read(path,limit=0):
                if str(path).endswith('execution-source.json'):return I.encoded({k:NEW[k] for k in ('runID','attempt','workflowSource','branch')}),0o600
                if str(path).endswith('actions-job-id'):return str(NEW['jobID']).encode(),0o600
                return config,0o600
            cold=types.SimpleNamespace(t=types.SimpleNamespace(SESSION=N.SID,validate_host=lambda host:None,
                hosted_files=lambda b:public),q=types.SimpleNamespace(REV=N.RUNTIME,TREE='synthetic-tree',
                process_boundary=lambda host:({'pid':123,'synthetic':True},binary['path'],{})),
                hash_file=lambda *args:binary)
            env={'ORCHESTRA_REVIEW_CI_REQUIRED':'1','ORCHESTRA_REVIEW_CI_PUBLIC_KEY':public.decode().rstrip('\n'),
                 'ORCHESTRA_REVIEW_CI_JOB_ID':str(NEW['jobID'])}
            process=b'\0'.join((k+'='+v).encode() for k,v in env.items())+b'\0'
            original=Path.read_bytes
            def proc(path):
                return process if str(path)=='/proc/123/environ' else original(path)
            with patch.object(G,'ROOT',root),patch.object(G,'TRANSPORT',root/'operator/transport-r13'),\
                 patch.object(Q,'regular',side_effect=read),patch.object(Q,'get_data',side_effect=api),\
                 patch.object(Q,'custody',return_value={}),patch.object(Path,'read_bytes',proc),\
                 patch.dict(os.environ,{'GITHUB_RUN_ID':str(NEW['runID']),'GITHUB_RUN_ATTEMPT':str(NEW['attempt'])}):
                got=G.runtime_identity(context,cold,MODULES)
            self.assertEqual(got['executionHost'],NEW)
            self.assertEqual(api_calls,['/api/session/'+N.SID,'/api/session/'+N.SID+'/permission-rules'])

    def test_post_task_guard_never_calls_cold_snapshot_or_case_state(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            db=sqlite3.connect(root/'orchestra.sqlite')
            db.executescript('CREATE TABLE event(aggregate_id TEXT,seq INTEGER,type TEXT,data TEXT);')
            db.execute('INSERT INTO event VALUES(?,?,?,?)',(N.SID,8000,'synthetic','{}'));db.commit();db.close()
            helper=types.SimpleNamespace(state=lambda *a:(_ for _ in ()).throw(AssertionError('pre-Task baseline')))
            context=dict(CONTEXT,helper=helper,binding={},restoration={})
            cold=types.SimpleNamespace(completed_evidence=lambda *a,**k:{'gateSHA256':'4'*64},
                snapshot=lambda *a:(_ for _ in ()).throw(AssertionError('old DB baseline')))
            with patch.object(G,'ROOT',root),patch.object(G,'source_state',return_value={}),\
                 patch.object(G,'runtime_identity',return_value={}),patch.object(G,'preserved_files',return_value={}),\
                 patch.object(G,'held_git',return_value=object()),patch.object(G,'post_case',return_value={}),\
                 patch.object(G,'native_preservation',return_value={'prefixesPreserved':True}):
                got=G.guard(context,cold,MODULES,FILES,{},post_task=True,expected_head=None)
            self.assertTrue(got['postTask']);self.assertEqual(got['parentHead'],8000)
            self.assertFalse(got['terminalRequired'])

    def test_data_only_provenance_cannot_claim_execution(self):
        value=P.provenance(CONTEXT,MODULES,FILES,MANIFEST,OPERATOR)
        P.check_provenance(value,value)
        with self.assertRaises(ValueError):P.check_provenance(value,value,True)
        with self.assertRaises(ValueError):
            P.check_provenance(dict(value,operationSourceSHA256='f'*64),value)

class NativeDispatchTests(unittest.TestCase):
    def setUp(self):
        self.f=F.NativeFixture();self.addCleanup(self.f.db.close)
    def observed(self, dispatched=False):
        if dispatched:self.f.dispatched()
        ns=self.f.namespace();ns['HOST']=NEW
        exec(A.dispatch_definitions(FILES),ns)
        # The separate phase guard is tested above; these are the unchanged native parsers.
        ns['execution_preservation']=lambda:{'synthetic':True}
        ns['expected_task']=self.f.namespace()['expected_task']
        return ns

    def test_actual_autodispatch_preserves_native_description_and_new_host(self):
        ns=self.observed(True)
        row=self.f.db.execute("SELECT data FROM event WHERE id='synthetic-task-call'").fetchone()
        data=json.loads(row[0]);data['input']['description']='Native chosen description'
        self.f.db.execute("UPDATE event SET data=? WHERE id='synthetic-task-call'",(json.dumps(data),));self.f.db.commit()
        got=ns['dispatch_observe']()
        self.assertEqual(got['schema'],'sol-v11-first-dispatch-observation')
        self.assertEqual(got['executionHost'],NEW);self.assertEqual(len(got['evidence']),8)
        self.assertEqual(got['taskInput']['description'],'Native chosen description')

    def test_failed_arm_call_without_fact_never_becomes_unused_fallback(self):
        self.f.add(F.event('synthetic-failed-arm',7540,'session.next.tool.called.1',
            {'tool':'maestro_arsenal_execute','callID':'failed','input':S.arm_input()}))
        self.f.db.commit()
        got=self.observed()['dispatch_observe']()
        self.assertEqual(got['state'],'partial-dispatch-requires-reconciliation')
        self.assertEqual(len(got['armCalls']),1)

    def test_extra_task_field_or_wrong_arm_token_is_rejected_with_committed_fixture(self):
        for kind in ('task','arm'):
            with self.subTest(kind=kind):
                fresh=F.NativeFixture()
                try:
                    fresh.dispatched()
                    name='synthetic-task-call' if kind=='task' else 'synthetic-arm-fact'
                    data=json.loads(fresh.db.execute('SELECT data FROM event WHERE id=?',(name,)).fetchone()[0])
                    if kind=='task':data['input']['model']={'id':'forbidden'}
                    else:data['structured']['nativeArsenal']['token']='wrong'
                    fresh.db.execute('UPDATE event SET data=? WHERE id=?',(json.dumps(data),name));fresh.db.commit()
                    ns=fresh.namespace();ns['HOST']=NEW
                    with self.assertRaises(ValueError):ns['dispatch_observe']()
                    self.assertEqual(fresh.db.execute('SELECT count(*) FROM event').fetchone()[0],8)
                finally:fresh.db.close()

    def toolbase(self):
        self.f.dispatched()
        for name in ('synthetic-arm-call','synthetic-arm-fact','synthetic-arm-success','synthetic-task-call'):
            data=json.loads(self.f.db.execute('SELECT data FROM event WHERE id=?',(name,)).fetchone()[0])
            data.update(sessionID=S.SID,assistantMessageID='synthetic-arm-message' if name!='synthetic-task-call' else 'synthetic-task-message')
            self.f.db.execute('UPDATE event SET data=? WHERE id=?',(json.dumps(data),name))
        self.f.db.commit()
        ns=self.observed()
        return ns

    def test_eight_native_event_links_match_toolbase(self):
        got=self.toolbase()['dispatch_observe']()
        proof=G.verify_dispatch_links(self.f.db,got,MODULES)
        self.assertEqual(proof['evidenceCount'],8)
        self.assertEqual(proof['armToolBase']['assistantMessageID'],'synthetic-arm-message')

    def test_same_call_id_in_another_assistant_message_is_rejected(self):
        ns=self.toolbase()
        data=json.loads(self.f.db.execute("SELECT data FROM event WHERE id='synthetic-arm-success'").fetchone()[0])
        data['assistantMessageID']='different-assistant'
        self.f.db.execute("UPDATE event SET data=? WHERE id='synthetic-arm-success'",(json.dumps(data),));self.f.db.commit()
        got=ns['dispatch_observe']()
        with self.assertRaisesRegex(ValueError,'different ToolBase'):
            G.verify_dispatch_links(self.f.db,got,MODULES)


    def test_held_revalidates_all_captured_dispatch_raw_events(self):
        got=self.toolbase()['dispatch_observe']()
        self.f.db.execute('INSERT INTO event VALUES(?,?,?,?,?)',
            (self.f.plan,7490,'maestro.plan_revision.recorded.3','{}',N.SID))
        self.f.db.execute('INSERT INTO session VALUES(?,?,?,?)',(N.SID,N.PROJECT,None,str(G.CASE)))
        self.f.db.commit()
        context={'binding':{'currentPolicy':{'event':{'synthetic':True}}}}
        payload={'firstDispatch':got,'records':{}}
        review={'validationID':N.VALIDATION}
        with patch.object(N,'verify_preserved_prefixes',return_value=[]),\
             patch.object(Q,'regular',return_value=(b'{}',0o400)),\
             patch.object(MODULES['v11_plan_support'],'review_guard',return_value=review),\
             patch.object(MODULES['permissions_v11'],'verify_active_review_record',return_value=None):
            proof=G.native_preservation(self.f.db,context,MODULES,payload,self.f.state)
            self.assertEqual(proof['firstDispatchLinks']['evidenceCount'],8)
            self.f.db.execute("UPDATE event SET data=? WHERE id='synthetic-arm-success'",('{"changed":true}',))
            self.f.db.commit()
            with self.assertRaisesRegex(ValueError,'native evidence changed'):
                G.native_preservation(self.f.db,context,MODULES,payload,self.f.state)


class DispatchOnceTests(F.DispatchHarness):
    def setUp(self):
        super().setUp()
        boundary=self.ns['dispatch_boundary'];exec(A.dispatch_definitions(FILES),self.ns)
        self.ns['dispatch_boundary']=boundary;self.ns['HOST']=NEW

    def test_single_post_and_durable_attempt(self):
        got=self.ns['dispatch_once']()
        self.assertEqual(got['state'],'native-input-admitted');self.assertEqual(len(self.calls),1)
        self.assertEqual(len(self.boundaries),3);self.assertEqual(got['executionHost'],NEW)
        with self.assertRaises(ValueError):self.ns['dispatch_once']()
        self.assertEqual(len(self.calls),1)

    def test_uncertain_fallback_never_reposts(self):
        def fail(path,body):
            self.calls.append((path,body));raise TimeoutError('synthetic')
        self.ns['_v11_q'].api=fail
        got=self.ns['dispatch_once']()
        self.assertEqual(got['state'],'response-uncertain');self.assertTrue(got['postAttempted'])
        before=(self.root/'operator/tutubom-first-task-v11-result.json').read_bytes()
        with self.assertRaises(ValueError):self.ns['dispatch_once']()
        self.assertEqual(len(self.calls),1)
        self.assertEqual((self.root/'operator/tutubom-first-task-v11-result.json').read_bytes(),before)

    def test_last_boundary_drift_consumes_attempt_without_post(self):
        def changed():
            self.boundaries.append(True)
            if len(self.boundaries)==3:raise ValueError('synthetic head advanced')
            return {},{'authorizationID':'synthetic','executionSessionID':'synthetic-child'}
        self.ns['dispatch_boundary']=changed
        got=self.ns['dispatch_once']()
        self.assertFalse(got['postAttempted']);self.assertEqual(self.calls,[])
        self.assertTrue((self.root/'operator/tutubom-first-task-v11-attempt.json').is_file())

class OwnerOnceTests(F.OwnerHarness):
    def setUp(self):
        super().setUp()
        self.ns['payload']['executionHost']=NEW
        self.ns['_r13_context']={'mapping':{'executionHost':NEW}}
        self.ns['r13_native_preservation']=lambda db:{'syntheticPrefixes':True}
        self.ns['r13_historical_files']=lambda:{'syntheticHistory':True}
        self.ns['host_identity']=lambda:{k:NEW[k] for k in ('runID','jobID','attempt')}

    def run_owner(self):
        output=io.StringIO()
        with contextlib.redirect_stdout(output):
            exec(A.adapted_owner_remote(FILES['qualified/owner_reply_v11.py'].decode()),self.ns)
        return json.loads(output.getvalue())

    def test_owner_posts_only_literal_reply_once(self):
        got=self.run_owner()
        self.assertEqual(got['state'],'admitted');self.assertEqual(got['runID'],NEW['runID'])
        self.assertEqual(len(self.post_calls),1);self.assertEqual(len(self.preflight_calls),3)
        self.assertEqual(json.loads(self.post_calls[0].data)['prompt'],{'text':'aprovo'})
        with self.assertRaises(ValueError):self.run_owner()
        self.assertEqual(len(self.post_calls),1)

    def test_uncertain_owner_never_reposts(self):
        def fail(request,timeout):
            self.post_calls.append(request);raise TimeoutError('synthetic')
        self.ns['urllib'].request.urlopen=fail
        got=self.run_owner()
        self.assertEqual(got['state'],'response-uncertain');self.assertIsNone(got['nativeInputSubmitted'])
        with self.assertRaises(ValueError):self.run_owner()
        self.assertEqual(len(self.post_calls),1)


class PrefixPreservationTests(unittest.TestCase):
    def fixture(self):
        db=sqlite3.connect(':memory:')
        db.executescript('''CREATE TABLE event(id TEXT,seq INTEGER,type TEXT,data TEXT,seal_hash TEXT,aggregate_id TEXT);
          CREATE TABLE session(id TEXT,permission TEXT);''')
        historical=[
          ('ses_maestro_dispatch_14d96c8159328216204d35704bd7a4622ddecefe3bb16c0cbb80eff8fedc0e78',20),
          ('ses_maestro_dispatch_f66b49765674129ba3f2e23d368b3a0b6717c9b735f11ef6d95972420d465a5f',38),
          ('ses_maestro_dispatch_ea8350e12bc52d92e82e1292aedc3efb308571a7a00189059c321149e5046744',125)]
        sessions=[(N.SID,7574),*historical,*[('synthetic-review-'+str(i),i) for i in range(9)]]
        rules=[{'action':'synthetic-'+str(i),'resource':'public-fixture','effect':'allow'} for i in range(13)]
        db.execute('INSERT INTO session VALUES(?,?)',(N.SID,json.dumps(rules)))
        raw=json.dumps({'permission':rules})
        db.execute('INSERT INTO event VALUES(?,?,?,?,?,?)',
                   ('synthetic-policy',7494,'session.next.permission.changed.1',raw,'policy-seal',N.SID))
        policy={'rules':rules,'event':{'id':'synthetic-policy','seq':7494,'type':'session.next.permission.changed.1',
                                     'rawDataSHA256':I.sha(raw.encode())}}
        for i,(sid,head) in enumerate(sessions):
            db.execute('INSERT INTO event VALUES(?,?,?,?,?,?)',
                       ('synthetic-head-'+str(i),head,'synthetic.event','{}','seal-'+str(i),sid))
        db.commit()
        prefixes=[]
        for sid,head in sessions:
            rows=db.execute('SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? ORDER BY seq',(sid,)).fetchall()
            raw=b''.join(json.dumps(list(row[:4]),ensure_ascii=False,separators=(',',':')).encode()+b'\n' for row in rows)
            prefixes.append({'id':sid,'head':head,'eventCount':len(rows),'headEventID':rows[-1][0],
                             'sealHash':rows[-1][4],'rawEventsSHA256':I.sha(raw)})
        return db,{'boundary':{'sessions':prefixes},'currentPolicy':policy},historical

    def test_real_new_parent_and_child_events_do_not_rewrite_restored_prefix(self):
        db,binding,_=self.fixture()
        try:
            db.execute('INSERT INTO event VALUES(?,?,?,?,?,?)',('new-parent',8000,'synthetic.task','{}','new',N.SID))
            db.execute('INSERT INTO event VALUES(?,?,?,?,?,?)',('new-child',0,'synthetic.created','{}','new','synthetic-v11-child'))
            db.commit()
            self.assertEqual(len(N.verify_preserved_prefixes(db,binding)),13)
        finally:db.close()

    def test_historical_child_advancement_and_permission_change_are_refused(self):
        for mode in ('child','policy'):
            with self.subTest(mode=mode):
                db,binding,old=self.fixture()
                try:
                    if mode=='child':
                        db.execute('INSERT INTO event VALUES(?,?,?,?,?,?)',
                                   ('forbidden',old[0][1]+1,'synthetic.event','{}','x',old[0][0]))
                    else:
                        db.execute('INSERT INTO event VALUES(?,?,?,?,?,?)',
                                   ('forbidden',8000,'session.next.permission.changed.1','{}','x',N.SID))
                    db.commit()
                    with self.assertRaises(ValueError):N.verify_preserved_prefixes(db,binding)
                finally:db.close()

class SourceByteLoadingTests(unittest.TestCase):
    def test_verified_module_is_compiled_from_same_bytes_without_reopening_path(self):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)/'module.py'
            raw=b'VALUE = 42\n';path.write_bytes(b'raise AssertionError("unverified reopened file")\n')
            module=A.load_bytes('synthetic_same_buffer_module',raw,path,I.sha(raw))
            self.assertEqual(module.VALUE,42)

    def test_source_package_rejects_member_and_manifest_drift(self):
        with tempfile.TemporaryDirectory() as d:
            directory=Path(d)
            (directory/'data.py').write_bytes(b'VALUE = 1\n')
            value={'files':[{'path':'data.py','bytes':10,'sha256':I.sha(b'VALUE = 1\n')}]}
            raw=I.encoded(value);(directory/'source-manifest.json').write_bytes(raw)
            files,_=I.package(directory,I.sha(raw));self.assertEqual(files['data.py'],b'VALUE = 1\n')
            (directory/'data.py').write_bytes(b'VALUE = 2\n')
            with self.assertRaises(ValueError):I.package(directory,I.sha(raw))
            with self.assertRaises(ValueError):I.package(directory,'f'*64)


if __name__ == '__main__':
    unittest.main(verbosity=2)
