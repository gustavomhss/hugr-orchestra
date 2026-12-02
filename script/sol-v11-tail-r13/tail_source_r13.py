"""Verified V11 tail definitions and explicit r13 composition; no operation on import."""
import ast
import json
from pathlib import Path

HANDOFF_MANIFEST = '2f34a5f41f5a0d62a5bf3de55639c7fa4f10b49c6668332b7dacc2a7247a1c3a'
HANDOFF_OPERATOR = '71dbf96f1794bbfd294b8faa24c30b9baf00250e5dc5976dbae32fee3814d9af'
POST_MANIFEST = 'c2444b12922a425638cd49619f44b06eb56cb4287f3294a855716f85442644b3'
CUSTODY_SHA = '43189047799fe57c744a6eeb5cdc0d43a535e0807128f5f71215d07fc7675c0f'
ORDER = ('candidate_c_v11', 'native_post_v11_common', 'code_review_v11',
         'task_continuation_remote_v11', 'task_continuation_v11')

def need(ok, message):
    if not ok:
        raise ValueError(message)

def checked_sources(files, handoff):
    source = handoff['source']
    raw = files['qualified/post-hold-manifest.json']
    need(source.sha(raw) == POST_MANIFEST, 'Qualified post-hold manifest differs')
    manifest = json.loads(raw)
    expected = {'qualified/' + row['file']: row for row in manifest['files']}
    need(len(expected) == len(manifest['files']) == 41, 'Qualified V11 roster differs')
    expected['qualified/post-hold-manifest.json'] = {'bytes': len(raw), 'sha256': POST_MANIFEST}
    custody = files['qualified/with-hosted-custody.sh']
    need(source.sha(custody) == CUSTODY_SHA, 'Installed custody source pin differs')
    expected['qualified/with-hosted-custody.sh'] = {'bytes': len(custody), 'sha256': CUSTODY_SHA}
    need(set(expected) == {p for p in files if p.startswith('qualified/')}, 'Qualified tail source set differs')
    for path, row in expected.items():
        need(len(files[path]) == row['bytes'] and source.sha(files[path]) == row['sha256'],
             'Qualified source bytes changed: ' + path)
    return {path: row['sha256'] for path, row in expected.items()}

def load_qualified(files, directory, handoff):
    checked_sources(files, handoff)
    modules = dict(handoff['modules'])
    for name in ORDER:
        path = 'qualified/' + name + '.py'
        modules[name] = handoff['source'].load_bytes(name, files[path], Path(directory) / path)
    return modules

def checked_publication(files, modules, handoff, raw, held, held_raw, state, host):
    source = handoff['source']
    program = source.definition(files['qualified/code_review_v11.py'].decode(), 'checked_publication')
    program = source.replace_once(program,
        'def checked_publication(raw, held, held_raw, state):',
        'def checked_publication(raw, held, held_raw, state, execution_host):', 'publication signature')
    program = source.replace_once(program, 'for key, expected in HOST.items():',
        'for key, expected in execution_host.items():', 'publication actual host')
    function = source.bind_function(program, vars(modules['code_review_v11']), 'checked_publication')
    return function(raw, held, held_raw, state, current_host(host, state))

def current_host(host, state):
    return {**{key: host[key] for key in ('runID', 'jobID', 'attempt')},
            'runtimeRevision': state['runtimeRevision']}

def checked_code(files, modules, handoff, raw, state, held, publication, host):
    source = handoff['source']
    program = source.definition(files['qualified/task_continuation_v11.py'].decode(), 'checked_code')
    namespace = dict(vars(modules['task_continuation_v11']))
    actual = current_host(host, state)
    namespace['same_host'] = lambda observation, original: (
        original == state and all(str(observation.get(key)) == str(value) for key, value in actual.items()))
    return source.bind_function(program, namespace, 'checked_code')(raw, state, held, publication)

def held_program(handoff, held, *, no_code):
    source = handoff['source']; module = handoff['modules']['held_candidate_v11']
    program = module.remote_held_preflight(held, require_no_code_review=no_code)
    adapted = source.adapted_held_remote(handoff['files']['qualified/held_candidate_v11.py'].decode())
    return source.replace_once(program, module.REMOTE, adapted, 'H3 current execution host')

def held_definitions(handoff):
    module = handoff['modules']['held_candidate_v11']
    return module._remote_constants() + handoff['source'].adapted_held_remote(
        handoff['files']['qualified/held_candidate_v11.py'].decode())

def capture_program(modules, handoff, held, publication, *, no_code):
    expected = {key: publication[key] for key in ('envelopePath', 'envelopeSHA256')}
    expected.update(digest=publication['payloadDigest'], receipt=publication['capture']['receipt'])
    return (held_program(handoff, held, no_code=no_code) + '\n'
        + modules['candidate_c_v11'].REMOTE_CAPTURE
        + '\ncurrent_c_capture = capture_current(payload["publicConfig"], held_candidate_observation["artifact"])\n'
        + 'need(current_c_capture == ' + repr(expected) + ", 'Authenticated held C changed')\n")

def code_literal(files, handoff, name, literal):
    raw = handoff['source'].literal(files['qualified/' + name].decode(), literal)
    anchor = 'report_readback(state)'
    need(raw.count(anchor) == 1, 'Qualified code report call differs')
    return raw.replace(anchor, 'r13_report_readback(state)', 1)

def continuation_literal(modules, handoff):
    raw = modules['task_continuation_remote_v11'].REMOTE
    return handoff['source'].replace_once(raw, 'report = report_readback(state)',
        'report = r13_report_readback(state)', 'continuation report source attribution')

def candidate_program(files, modules, handoff, held):
    return (held_program(handoff, held, no_code=True) + '\n'
            + modules['candidate_c_v11'].REMOTE_CAPTURE + '\n'
            + files['qualified/candidate_c_remote.py'].decode())

def signing_function(files, handoff):
    """The existing owner signer, with only the actual-host comparison parameterized."""
    source = handoff['source']
    text = source.definition(files['qualified/candidate-c-v11.py'].decode(), 'sign_request')
    text = source.replace_once(text, 'def sign_request(message, args, held, held_sha):',
        'def sign_request(message, args, held, held_sha, execution_host):', 'signer signature')
    text = source.replace_once(text, 'message.get("host") == HOST',
        'message.get("host") == execution_host', 'signer actual host')
    return text
