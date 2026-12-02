"""Entirely synthetic public contracts; never an input to a native campaign."""
import base64
import contextlib
import copy
import json
from pathlib import Path
from unittest.mock import patch

import tail_r13 as entry
import tail_prepare_r13 as P
import tail_source_r13 as A

HERE = Path(__file__).resolve().parent
HANDOFF_DIRECTORY = HERE.parent / 'sol-v11-handoff-r13-r2'
FILES, MANIFEST, OWN, HANDOFF, MODULES = entry.bootstrap(
    HERE, entry.sha((HERE / 'source-manifest.json').read_bytes()), HANDOFF_DIRECTORY)
P = OWN['tail_prepare_r13']; A = OWN['tail_source_r13']
HM = HANDOFF['modules']
S = HM['execution_support_v11']
N = HM['native_recovery_contract_r13']
PS = HM['v11_plan_support']
POST = HM['v11_post_support']
H = HM['held_candidate_v11']
NEW = {'runID': 900001, 'jobID': 900002, 'attempt': 1,
       'workflowSource': 'a' * 40, 'branch': 'sol-v10-transport'}
CONTEXT = {'mapping': {'executionHost': NEW},
           'hashes': {'bindingSHA256':'1'*64, 'transportMapSHA256':'2'*64,
                      'restorationReadbackSHA256':'3'*64}, 'coldGateSHA256':'4'*64}
MANIFEST_SHA = entry.sha((HERE / 'source-manifest.json').read_bytes())
OPERATOR = P.sha(FILES['tail_r13.py'])

def event(identity, seq, kind, data, aggregate=None):
    return {'id':identity, 'seq':seq, 'type':kind, 'data':data,
            'aggregateID':aggregate or S.SID}

def operation_result(phase, observation, proof):
    return P.encoded({'schema':'sol-v11-tail-r13-operation-result', 'phase':phase,
        'observation':observation, 'observationSHA256':P.sha(P.encoded(observation)),
        'r13Provenance':dict(proof, operationSourceSHA256='d'*64, phase=phase), 'operatorAccepted':True})

@contextlib.contextmanager
def chain():
    card = b'SYNTHETIC PUBLIC CARD; NEVER ADMIT THIS FIXTURE.\n'
    prompt = b'SYNTHETIC PUBLIC INTENT; NEVER ADMIT THIS FIXTURE.'
    frozen = b'SYNTHETIC PUBLIC FROZEN TEST\n'
    scope = b'{"synthetic":"not-an-owner-authorization"}\n'
    intent_hash = P.sha(b'backend\0' + prompt + b'\0')
    state = {
        'sessionID':S.SID, 'projectID':S.PROJECT, 'runtimeRevision':S.RUNTIME,
        'workCardID':POST.CARD, 'methodVersion':'sol-recovery-20261202-v11',
        'hostRun':PS.HOST['runID'], 'hostJob':PS.HOST['jobID'], 'hostAttempt':PS.HOST['attempt'],
        'caseHead':PS.CASE_HEAD, 'caseTree':PS.CASE_TREE, 'transportMapSHA256':PS.MAP_SHA,
        'v11Transport':PS.transport_binding(),
        'v11Guard':{'sourceSHA256':'a'*64, 'preparationSHA256':'b'*64},
        'planRevisionID':N.PLAN, 'contextRecordID':N.CONTEXT, 'contextHash':'5'*64,
        'workCardHash':P.sha(card), 'intentSHA256':P.sha(prompt), 'frozenTestSHA256':P.sha(frozen),
        'catalogAfterSeq':7494,
    }
    definition = {'writePaths':list(H.PATHS), 'parameters':{}}
    validation_data = {'outcome':'VALID', 'sessionID':S.SID, 'projectID':S.PROJECT,
        **{k:state[k] for k in ('workCardHash','workCardID','planRevisionID','contextRecordID','contextHash')}}
    review_data = {
        'sessionID':S.SID, 'projectID':S.PROJECT, 'validationRecordID':N.VALIDATION,
        'verdict':'APPROVE', 'stage':'plan', 'reviewMethodVersion':'review-v2/plan/standard',
        'workCardHash':state['workCardHash'], 'hostedChecksDigest':S.HOSTED,
        'hostRound':{'executionTier':'standard'},
        'artifact':{'workCardHash':state['workCardHash'], 'headSHA':S.CASE,
                    'baseSHA':S.BASE, 'worktree':H.CASE},
    }
    expected = {'contextRecordID':N.CONTEXT, 'contextHash':state['contextHash'],
                'planRevisionID':N.PLAN, 'validationRecordID':N.VALIDATION,
                'intent':{'subagentType':'backend','prompt':prompt.decode()}}
    presentation = {**expected, 'sessionID':S.SID, 'projectID':S.PROJECT}
    records = {
        'native-plan.json':event(N.PLAN,7500,'maestro.plan_revision.recorded.3',{'workflowBinding':definition}),
        'native-context.json':event(N.CONTEXT,7501,'maestro.context.recorded.1',{'contextHash':state['contextHash']}),
        'native-validation.json':event(N.VALIDATION,7510,'maestro.validation.recorded.3',validation_data),
        'native-review.json':event('evt_synthetic_plan_review',7580,'maestro.review.received.2',review_data),
        'native-presentation.json':event('evt_synthetic_presentation',7590,'maestro.approval.presented.1',presentation),
    }
    rendered = b'SYNTHETIC COMPLETE PRESENTATION'
    handoff_report = {'runID':NEW['runID'], 'jobID':NEW['jobID'], 'attempt':NEW['attempt'],
        'sessionID':S.SID, 'runtimeRevision':S.RUNTIME, 'presentationEventID':'evt_synthetic_presentation',
        'presentationSequence':7590, 'terminalSequence':7599, 'renderedSHA256':P.sha(rendered),
        'renderedBytes':len(rendered), 'completedToolVisible':True, 'verbatimFinalSameTurn':True,
        'ownerFirstReplyPending':True, 'noExecutionAuthority':True}
    pointer = {'validationRecordID':N.VALIDATION, 'workCardID':state['workCardID'],
        'workCardHash':state['workCardHash'], 'sourceWorkCardHash':PS.SOURCE_CARD_SHA, 'runtimeRevision':S.RUNTIME}
    raws = {name:P.encoded(value) for name,value in records.items()}
    raws.update({'preparation-state.json':P.encoded(state), 'work-card.txt':card, 'execution-intent.txt':prompt,
        'frozen-test.ts':frozen, 'presentation-input.json':P.encoded(expected),
        'presentation-handoff-readback.json':P.encoded(handoff_report), 'presentation-rendered.txt':rendered,
        'active-review.json':P.encoded(pointer)})
    with contextlib.ExitStack() as stack:
        for module,key,value in (
            (S,'INTENT_SHA',P.sha(prompt)), (S,'INTENT_BYTES',len(prompt)), (S,'INTENT_HASH',intent_hash),
            (S,'OWNER_SHA',P.sha(scope)), (N,'STATE_SHA',P.sha(raws['preparation-state.json'])),
            (N,'CARD_SHA',P.sha(card)), (N,'INTENT_SHA',P.sha(prompt)), (N,'FROZEN_TEST_SHA',P.sha(frozen)),
            (POST,'INTENT_SHA',P.sha(prompt)), (POST,'INTENT_BYTES',len(prompt)), (POST,'TASK_INTENT_HASH',intent_hash),
        ):
            stack.enter_context(patch.object(module,key,value))
        owner = HANDOFF['prep'].owner_from_raws(raws, scope, CONTEXT, HM, HANDOFF['files'],
                    A.HANDOFF_MANIFEST, A.HANDOFF_OPERATOR,7599)
        owner_raw = P.encoded(owner)
        grant_id = 'evt_maestro_authorization_synthetic_tail'
        suffix = P.sha(grant_id.encode()); child = 'ses_maestro_dispatch_' + suffix
        reservation_id = 'evt_maestro_dispatch_' + suffix
        original = {'description':'Actual native description differs from the fallback label',
                    'prompt':prompt.decode(), 'subagent_type':'backend', 'authorizationID':grant_id,
                    'workflow':definition, 'writePaths':list(H.PATHS)}
        authority = event(grant_id,7601,'maestro.authorization.granted.1', {
            'sessionID':S.SID, 'projectID':S.PROJECT, 'workCardHash':state['workCardHash'],
            'validationRecordID':N.VALIDATION, 'taskIntentHash':intent_hash})
        reservation = event(reservation_id,7606,'maestro.dispatch.reserved.2', {
            'authorizationID':grant_id, 'taskIntentHash':intent_hash})
        call_data = {'sessionID':S.SID, 'assistantMessageID':'msg_synthetic_first',
                     'callID':'call_synthetic_first', 'tool':'task', 'input':original}
        task_call = event('evt_synthetic_first_task',7605,'session.next.tool.called.1',call_data)
        task_outcome = event('evt_synthetic_first_task_outcome',7610,'session.next.tool.failed.1',{
            'sessionID':S.SID,'assistantMessageID':'msg_synthetic_first','callID':'call_synthetic_first',
            'error':'WORKFLOW_CODE_REVIEW_REQUIRED'})
        dispatch = {'schema':'sol-v11-first-dispatch-observation','executionHost':NEW,
            'sessionID':S.SID, **{k:state[k] for k in ('planRevisionID','contextRecordID','workCardHash')},
            'validationRecordID':N.VALIDATION, 'intentSHA256':P.sha(prompt), 'taskIntentHash':intent_hash,
            'authorizationID':grant_id,'executionSessionID':child,'reservationID':reservation_id,
            'taskCallEventID':task_call['id'],'token':POST.TOKEN,'parentHead':7611,
            'operatorSourceSHA256':A.HANDOFF_OPERATOR,'preparationSHA256':P.sha(owner_raw),
            'taskInput':original,'taskInputSHA256':P.sha(P.encoded_task_input(original)),
            'taskInputEncoding':'canonical-json-sorted-keys-utf8'}
        pin_events = [
            event('evt_synthetic_owner',7600,'session.prompt.admitted.1',{}),
            event('evt_synthetic_decision',7601,'maestro.approval.decided.1',{}),
            authority,
            event('evt_synthetic_arm_call',7602,'session.next.tool.called.1',{}),
            event('evt_synthetic_arm_fact',7603,'session.next.tool.progress.1',{}),
            event('evt_synthetic_arm_success',7604,'session.next.tool.success.1',{}),
            task_call, reservation,
        ]
        dispatch['evidence'] = [{'id':e['id'],'seq':e['seq'],'type':e['type'],'rawDataSHA256':P.sha(P.encoded(e['data']))}
                                for e in pin_events]
        hp = HANDOFF['prep'].provenance(CONTEXT,HM,HANDOFF['files'],A.HANDOFF_MANIFEST,A.HANDOFF_OPERATOR)
        dispatch['r13Provenance'] = dict(hp,operationSourceSHA256='7'*64)
        binding = {'authoritySessionID':S.SID,'planRevisionID':N.PLAN,'logicalTaskID':'tsk_synthetic_logical',
                   'executionSessionID':child,'definition':definition}
        target = {'hostedProofRequired':True,'validationRecordID':N.VALIDATION,'resultTree':'c'*40}
        held_reply = 'msg_synthetic_held_reply'
        expected_cursor = {'position':'acceptance.verify','attempt':0,'ledgerSeq':10}
        hold = event('evt_synthetic_hold',10,'maestro.task.workflow_review_held.3', {
            'target':target,'challenge':'c'*32,'token':POST.TOKEN,'expected':expected_cursor,
            'assistantMessageID':held_reply,'executionSessionID':child},child)
        workflow_bound = event('evt_synthetic_workflow_bound',1,'maestro.task.workflow_bound.1', {
            'binding':binding,'token':POST.TOKEN,'executionSessionID':child},child)
        task_bound = event('evt_synthetic_task_bound',2,'maestro.task.bound.1',{'taskId':'tsk_synthetic_logical'},child)
        index_pinned = event('evt_synthetic_index',3,'maestro.task.workflow_index_pinned.1',{'indexSHA256':'e'*64},child)
        artifact = {'headSHA':'c'*40,'tree':'c'*40,'resultTree':'c'*40,'baseSHA':H.HEAD,'worktree':H.CASE,
                    'changedPaths':list(H.PATHS),'sha256':'f'*64,'diffSHA256':'f'*64,'diffBytes':20}
        held = {'schema':'sol-held-candidate-observation-v1','host':A.current_host(NEW,state),
            **{k:state[k] for k in ('sessionID','projectID','workCardID','workCardHash',
                                   'planRevisionID','contextRecordID','contextHash')},
            'validationRecordID':N.VALIDATION,'caseHead':H.HEAD,'caseTree':H.TREE,
            'executionSessionID':child,'taskID':'tsk_synthetic_logical',
            'hold':hold,'workflowBound':workflow_bound,'taskBound':task_bound,
            'reservation':reservation,'authorization':authority,'validation':records['native-validation.json'],
            'planReview':records['native-review.json'],'plan':records['native-plan.json'],
            'context':records['native-context.json'],'indexPinned':index_pinned,
            'taskCall':task_call,'taskOutcome':task_outcome,'artifact':artifact,
            'originalReply':{'seq':9,'message':{'id':held_reply,'type':'assistant','time':{'completed':1}}},
            'originalReplyEvents':[], 'index':{'sha256':'e'*64,'path':H.CASE+'/.git/index'},
            'files':[{'path':H.PATHS[0],'blob':'d'*40},{'path':H.PATHS[1],'blob':H.FROZEN_N}],
            'current':{'token':POST.TOKEN,'binding':binding,'view':{
                'state':'active','wp':'acceptance.verify','index':2,**expected_cursor},
                'source':{'kind':'installed-native-pure-reader','function':'RelayWorkflowCurrentStep.read',
                    'runtimeRevision':H.RUNTIME,'readerSHA256':P.sha(H.NATIVE_READER.encode()),'ledgerKeyRead':False}},
            'arm':{'prepareChecks':[{'synthetic':True}],'prepareAdvance':[{'synthetic':True}],'ledgerEntries':[]},
            'firstHoldVerified':True,'noPriorCodeReview':True,'noPriorHostedC':True,
            'observation':{'parentHead':7611,'childHead':10,'readOnly':True,'nativeAdmissionStillRequired':True},
            'r13Provenance':dict(hp,operationSourceSHA256='8'*64),
            'operatorSourceSHA256':A.HANDOFF_OPERATOR,'executionHost':NEW}
        dispatch_raw, held_raw = P.encoded(dispatch), P.encoded(held)
        links = {key:P.descriptor(raw) for key,raw in (
            ('ownerPreparation',owner_raw),('firstDispatch',dispatch_raw),('heldObservation',held_raw))}
        candidate = P.build('candidate',links,CONTEXT,HANDOFF,MODULES,FILES,MANIFEST_SHA,OPERATOR)
        proof = candidate['r13Provenance']
        cases = [{'file':'packages/tui/test/util/error.test.ts','name':'synthetic case '+str(i)} for i in range(5)]
        checks = [{'id':name,'status':'pass','run':10+i,'job':20+i,'attempt':1,'snapshot':'a'*40,
                   'invocation':'synthetic qualified invocation','workflow':'.github/workflows/synthetic.yml'}
                  for i,name in enumerate(('repo:bun run lint','repo:bun run typecheck','repo:bun run test:ci'))]
        checks[-1]['testCases'] = cases
        receipt = {'version':1,'platform':'linux','repository':'gustavomhss/hugr-orchestra',
            'worktree':H.CASE,'base':H.HEAD,'head':'c'*40,'tree':'c'*40,'holdChallenge':'c'*32,
            'expectedPackageCases':cases,'checks':checks}
        publication = {'schema':'sol-candidate-c-publication-v1','installed':True,'host':A.current_host(NEW,state),
            'holdEventID':hold['id'],'holdChallenge':'c'*32,'validationRecordID':N.VALIDATION,
            'resultTree':'c'*40,'worktree':H.CASE,'baseSHA':H.HEAD,'heldObservationSHA256':P.sha(held_raw),
            'envelopePath':MODULES['code_review_v11'].PUBLIC_CONFIG['receiptDirectory']+'/'+'c'*40+'.json',
            'envelopeSHA256':'1'*64,'payloadDigest':'2'*64,'capture':{'digest':'2'*64,'receipt':receipt}}
        publication_result = operation_result('c-publish',{'kind':'sol-c-phase-result-v1','phase':'publish',
            'result':publication,'remoteEvidenceDirectory':'/synthetic/evidence'},proof)
        code_links = dict(links,publicationResult=P.descriptor(publication_result))
        code = P.build('code',code_links,CONTEXT,HANDOFF,MODULES,FILES,MANIFEST_SHA,OPERATOR)
        code_receipt = event('evt_synthetic_code',7700,'maestro.review.received.2',{
            'stage':'code','validationRecordID':N.VALIDATION,'sessionID':S.SID,'projectID':S.PROJECT,
            'workCardHash':state['workCardHash'],'reviewMethodVersion':'review-v2/code/standard',
            'hostedChecksDigest':publication['payloadDigest'],'verdict':'APPROVE','hostRound':{'executionTier':'standard'},
            'artifact':{**artifact,'workCardHash':state['workCardHash']}})
        code_observation = {'schema':'sol-code-review-observation-v1',**A.current_host(NEW,state),
            'active':{},'pendingInputs':0,'parentHead':7702,'heldCandidate':copy.deepcopy(held),
            'currentCapture':{'digest':publication['payloadDigest'],'receipt':receipt,
                'envelopePath':publication['envelopePath'],'envelopeSHA256':publication['envelopeSHA256']},
            'events':[code_receipt]}
        code_result = operation_result('code-observe',code_observation,proof)
        continuation_links = dict(code_links,codeObservationResult=P.descriptor(code_result))
        continuation = P.build('continuation',continuation_links,CONTEXT,HANDOFF,MODULES,FILES,MANIFEST_SHA,OPERATOR)
        yield {'owner':owner,'ownerRaw':owner_raw,'sourceState':state,'dispatch':dispatch,'dispatchRaw':dispatch_raw,
               'held':held,'heldRaw':held_raw,'links':links,'candidate':candidate,'proof':proof,
               'publication':publication,'publicationResult':publication_result,'code':code,
               'codeReceipt':code_receipt,'codeObservation':code_observation,'codeResult':code_result,
               'continuation':continuation}

def completion_fixture(value):
    held = value['held']; code = value['codeReceipt']
    original = held['taskCall']['data']['input']
    call = event('evt_synthetic_continue',7710,'session.next.tool.called.1',{
        'sessionID':S.SID,'assistantMessageID':'msg_synthetic_continue','callID':'call_synthetic_continue',
        'tool':'task','input':{**original,'task_id':held['taskID']}})
    outcome = event('evt_synthetic_continue_outcome',7711,'session.next.tool.success.1',{
        'sessionID':S.SID,'assistantMessageID':'msg_synthetic_continue','callID':'call_synthetic_continue',
        'structured':{'sessionID':held['executionSessionID'],'sessionId':held['executionSessionID'],'parentSessionId':S.SID}})
    immutable = {name:held[name] for name in ('hold','authorization','reservation','originalReply')}
    immutable['codeReview'] = code
    return {'schema':'sol-task-continuation-observation-v1',**A.current_host(NEW,value['sourceState']),
        'sessionID':S.SID,'taskID':held['taskID'],'executionSessionID':held['executionSessionID'],
        'status':'complete-observed','completeObserved':True,'immutableNativeRecords':immutable,
        'taskCalls':[call],'taskOutcomes':[outcome],'current':{**held['current'],'view':{'state':'complete'}},
        'dispositions':[{'event':'workflow-disposition','evaluation':{'outcome':'complete','failing':[]}}],
        'terminalControls':[],'packageVerificationRecords':[{'id':'evt_synthetic_package'}],'judgeEvidence':[],
        'admission':{'requestSHA256':'3'*64},'cEnvelopeFile':{'sha256':'1'*64},
        'ledgerCryptographicVerification':'not-performed-no-secret-key-read'}
