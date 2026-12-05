"""Bind owner-produced Mac restoration and COLD receipts to the unchanged R15 campaign."""
import copy
import json
import re

import bridge_common_r15 as b

RESTORATION_SCHEMA = 'sol-mac-restoration-bundle-r15-v1'
COLD_SCHEMA = 'sol-mac-cold-bundle-r15-v1'
EXECUTION_SCHEMA = 'sol-mac-execution-state-r15-v1'
RESTORATION_ASSETS = {'binding', 'mapping', 'restoration', 'inventory', 'facts',
                      'checkpointReceipt', 'filesystemManifest', 'pairedInstallation'}
PIN_ASSETS = {'bindingSHA256': 'binding', 'transportMapSHA256': 'mapping',
              'restorationReadbackSHA256': 'restoration', 'sourceDatabaseInventorySHA256': 'inventory',
              'nativeBoundaryFactsSHA256': 'facts'}


def need(ok, message):
    b.need(ok, 'Mac campaign: ' + message)


def asset_values(assets, expected):
    need(isinstance(assets, dict) and set(assets) == expected, 'exact Mac asset roster required')
    raw = {name: b.unpack(value) for name, value in assets.items()}
    values = {}
    for name, data in raw.items():
        value = json.loads(data)
        need(data == b.encoded(value), 'canonical Mac JSON asset required: ' + name)
        values[name] = value
    return raw, values


def reference(value, name):
    need(isinstance(value, dict) and {'path', 'sha256'} <= set(value)
         and isinstance(value['path'], str) and value['path']
         and b.digest(value['sha256']), 'exact hashed owner reference required: ' + name)


def restoration(bundle, env, validate_original):
    need(isinstance(bundle, dict) and set(bundle) ==
         {'schema', 'executionHost', 'sourceManifestSHA256', 'proof', 'assets'}
         and bundle['schema'] == RESTORATION_SCHEMA, 'exact Mac restoration bundle required')
    host = env['macHost'].validate_host(bundle['executionHost'])
    need(bundle['sourceManifestSHA256'] == env['manifestSHA256'], 'qualified Mac restoration source differs')
    proof = copy.deepcopy(bundle['proof'])
    need(isinstance(proof, dict) and proof.get('executionHost') == host
         and proof.get('checkpointSourceHost') == b.SOURCE_HOST
         and proof.get('nativeProofHost') == b.SOURCE_HOST, 'Mac host may replace only current execution identity')
    raw, values = asset_values(bundle['assets'], RESTORATION_ASSETS)
    pins = proof.get('transportPins')
    need(isinstance(pins, dict) and set(pins) == set(PIN_ASSETS)
         and all(b.digest(pins.get(key)) and b.sha(raw[name]) == pins[key]
                 for key, name in PIN_ASSETS.items()), 'five exact current Mac transport pins required')
    binding = values['binding']
    need(binding.get('schema') == 'sol-mac-binding-r15-v1' and binding.get('executionHost') == host
         and binding.get('sourceQualification') and binding.get('ownerAuthorization'),
         'actual current host/source/owner binding required')
    reference(binding['sourceQualification'], 'sourceQualification')
    reference(binding['ownerAuthorization'], 'ownerAuthorization')
    need(binding['sourceQualification'].get('sourceManifestSHA256', bundle['sourceManifestSHA256'])
         == bundle['sourceManifestSHA256'], 'binding must cite the exact current qualified source')
    need(callable(env.get('checkMacSourceQualification')) and callable(env.get('checkMacOwnerAuthorization')),
         'qualified Mac source and direct owner authorization verifiers required')
    source_raw = env['macHost'].private(binding['sourceQualification']['path'])
    owner_raw = env['macHost'].private(binding['ownerAuthorization']['path'])
    need(b.sha(source_raw) == binding['sourceQualification']['sha256']
         and b.sha(owner_raw) == binding['ownerAuthorization']['sha256'],
         'actual qualified source or direct owner receipt bytes changed')
    source = env['checkMacSourceQualification'](source_raw)
    owner = env['checkMacOwnerAuthorization'](owner_raw)
    need(type(source) is dict and type(owner) is dict
         and source.get('sourceManifestSHA256') == bundle['sourceManifestSHA256']
         and env['manifest'].get('macRuntimeSourceCommit', source.get('sourceCommit')) == host['runtimeCommit']
         and owner.get('ownerAuthorized') is True,
         'current Mac source qualification or direct owner authorization differs')
    need(values['mapping'].get('executionHost') == host
         and values['filesystemManifest'].get('executionHost') == host,
         'Mac path map and filesystem readback must bind the actual host')
    need(values['checkpointReceipt'].get('checkpoint') == proof.get('checkpoint')
         and values['checkpointReceipt'].get('sharedSealedAncestor') == proof.get('sharedSealedAncestor'),
         'actual checkpoint receipt must preserve the original active ancestor')
    need(values['pairedInstallation'].get('runtimeRoot') == host['runtimeRoot']
         and values['pairedInstallation'].get('runtimeCommit') == host['runtimeCommit']
         and values['pairedInstallation'].get('runtimeTree') == host['runtimeTree'],
         'qualified Mac overlay must remain separate from the original runtime lineage')
    original = copy.deepcopy(proof)
    original['transportPins'] = dict(original['transportPins'])
    validate_original(original)
    snapshot = values['filesystemManifest']
    need(snapshot.get('schema') == 'sol-mac-observation-r15-v1'
         and snapshot.get('executionHost') == host and snapshot.get('policyRules') == binding['currentPolicyRules']
         and snapshot.get('filesystem', {}).get('dirty') == '',
         'retained Mac host, policy, and clean-tree snapshot required')
    proof['currentPolicy'] = {'rules': copy.deepcopy(binding['currentPolicyRules'])}
    execution = {'schema': EXECUTION_SCHEMA,
                 'binding': b.asset(raw['binding']), 'observation': b.asset(raw['filesystemManifest']),
                 'credential': b.asset(b.encoded(snapshot['credentialCurrent'])),
                 'lease': b.asset(b.encoded(snapshot['lease'])), 'pathMap': b.asset(raw['mapping']),
                 'runtimeLineage': b.asset(raw['pairedInstallation'])}
    return proof, execution, {'raw': raw, 'values': values, 'binding': binding}


def cold(bundle, restoration_proof, execution, env):
    need(isinstance(bundle, dict) and set(bundle) ==
         {'schema', 'executionHost', 'gateSHA256', 'gate', 'inspection', 'receipt', 'history'}
         and bundle['schema'] == COLD_SCHEMA, 'exact current Mac COLD bundle required')
    host = env['macHost'].validate_host(bundle['executionHost'])
    binding = json.loads(b.unpack(execution['binding']))
    need(isinstance(binding, dict) and host == restoration_proof['executionHost'] == binding.get('executionHost'),
         'Mac COLD belongs to a different executor')
    gate_raw, inspection_raw, receipt_raw = (b.unpack(bundle[key]) for key in ('gate', 'inspection', 'receipt'))
    history = json.loads(b.unpack(bundle['history']))
    gate, inspection, receipt = (json.loads(raw) for raw in (gate_raw, inspection_raw, receipt_raw))
    need(all(raw == b.encoded(value) for raw, value in
         ((gate_raw, gate), (inspection_raw, inspection), (receipt_raw, receipt))),
         'canonical Mac COLD receipt assets required')
    need(isinstance(gate, dict) and b.sha(gate_raw) == bundle['gateSHA256'],
         'current Mac qualified-reader gate hash differs')
    need(gate.get('executionHost') == host and b.digest(gate.get('sourceManifestSHA256'))
         and binding.get('credentialGateSHA256') == bundle['gateSHA256']
         and gate.get('readerSourceSHA256') == binding.get('credentialReaderSourceSHA256')
         and gate.get('credentialID') == binding['credentialID']
         and gate.get('readMode') == 'native-credential-table-readonly'
         and gate.get('equalityVerified') is True and gate.get('noPlaintextCredentialEmitted') is True,
         'qualified Mac reader and same native credential equality required')
    need(isinstance(inspection, dict) and isinstance(receipt, dict)
         and isinstance(inspection.get('schema'), str) and inspection['schema']
         and inspection.get('schema') == receipt.get('schema')
         and inspection.get('executionHost') == receipt.get('executionHost') == host
         and inspection.get('gateSHA256') == receipt.get('gateSHA256') == bundle['gateSHA256']
         and inspection.get('readMode') == receipt.get('readMode') == 'native-credential-table-readonly'
         and inspection.get('nativeUpdatePerformed') is False
         and receipt.get('nativeUpdatePerformed') is False,
         'current Mac COLD inspection/receipt must be read-only and bind the exact gate')
    retained = env['credentials'].HISTORY
    need(isinstance(history, dict) and set(history) == {'coldReceipt', 'coldGate', 'refreshReceipt'}
         and all(b.sha(b.unpack(history[name])) == retained[key] for name, key in
                 (('coldReceipt', 'coldReceiptSHA256'), ('coldGate', 'coldGateSHA256'),
                  ('refreshReceipt', 'refreshReceiptSHA256'))),
         'exact retained original credential history required')
    credential = execution['credential']
    credential = json.loads(b.unpack(credential))
    need(credential.get('gateSHA256') == bundle['gateSHA256']
         and credential.get('credentialID') == binding['credentialID']
         and credential.get('equalityVerified') is True,
         'live native credential must equal the qualified Mac COLD gate')
    return {'schema': COLD_SCHEMA, 'executionHost': host, 'gateSHA256': bundle['gateSHA256'],
            'gate': bundle['gate'], 'inspection': bundle['inspection'], 'receipt': bundle['receipt'],
            'history': bundle['history'], 'credential': execution['credential'],
            'validationPerformedNoIO': True}


def bind(value, env, validate_original):
    restoration_proof, execution, sources = restoration(
        b.parsed(b.unpack(value['restoration'])), env, validate_original)
    cold_proof = cold(b.parsed(b.unpack(value['cold'])), restoration_proof, execution, env)
    need(cold_proof['executionHost'] == restoration_proof['executionHost'], 'restoration/COLD host differs')
    return {'restoration': restoration_proof, 'cold': cold_proof, 'macExecution': execution,
            'macSources': sources}


def check_execution_state(value, host, manifest_sha):
    need(isinstance(value, dict) and set(value) ==
         {'schema', 'binding', 'observation', 'credential', 'lease', 'pathMap', 'runtimeLineage'}
         and value['schema'] == EXECUTION_SCHEMA, 'exact Mac execution-state asset map required')
    values = {key: json.loads(b.unpack(value[key])) for key in
              ('binding', 'observation', 'credential', 'lease', 'pathMap', 'runtimeLineage')}
    need(all(b.unpack(value[key]) == b.encoded(values[key]) for key in values),
         'canonical Mac execution-state assets required')
    need(values['binding']['executionHost'] == host and values['observation']['executionHost'] == host
         and values['credential']['hostID'] == host['hostID']
         and values['lease']['hostID'] == host['hostID'], 'Mac execution-state host changed')
    need(values['runtimeLineage']['sourceManifestSHA256'] == manifest_sha
         and values['pathMap']['executionHost'] == host, 'Mac execution source/path map changed')
    return value
