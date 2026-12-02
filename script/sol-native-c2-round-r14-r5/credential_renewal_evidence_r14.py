"""Qualified refresh consumer: source generation, real Linux CI, and actual sealed-row proof."""
import base64
import datetime
import hashlib
import json
from pathlib import PurePosixPath
import re
import types

REFRESH_MANIFEST = '4afbabd5ab2a3e06bf7329a5f775a1ef41768a63066151b8b1c88d421e63d1d7'
REFRESH_WORKFLOW = '.github/workflows/sol-native-credential-refresh-r14-r2.yml'
RECEIPT_PATH = '/home/runner/work/_temp/sol-native-recovery/operator/credential-refresh-r14/refresh-readback.json'
BASE_ROUND_MANIFEST = '0f6adb404160ee7711023a01d08213da19e61ae97890a8ec87328dfd5983c06c'

def need(ok, message):
    if not ok:
        raise ValueError('Credential renewal evidence: ' + message)

def encoded(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True, indent=2) + '\n').encode()

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def digest(value):
    return isinstance(value, str) and re.fullmatch('[a-f0-9]{64}', value) is not None

def unpack(value):
    need(isinstance(value, dict) and set(value) == {'sha256', 'bytes', 'dataB64'}
         and type(value['bytes']) is int and value['bytes'] >= 0 and digest(value['sha256']),
         'exact raw asset required')
    raw = base64.b64decode(value['dataB64'], validate=True)
    need(len(raw) == value['bytes'] and sha(raw) == value['sha256'], 'raw bytes differ')
    return raw

def boundary_checker(files):
    module = types.ModuleType('r14_qualified_refresh_full_boundary')
    module.__file__ = '<qualified-full_boundary_r14.py>'
    exec(compile(files['full_boundary_r14.py'], module.__file__, 'exec'), module.__dict__)
    return module

def validate_bundle(bundle, host, qualifier, *, now=None, require_valid=False):
    need(isinstance(bundle, dict) and set(bundle) == {
        'files', 'evidence', 'jobID', 'receipt', 'originalColdReceipt', 'observedBoundary'}, 'complete distinct refresh evidence required')
    files = {name: unpack(value) for name, value in bundle['files'].items()}
    manifest_raw = files['source-manifest.json']
    need(sha(manifest_raw) == REFRESH_MANIFEST, 'frozen refresh source manifest differs')
    manifest = json.loads(manifest_raw)
    need(manifest.get('schema') == 'sol-native-credential-refresh-source-r14-r2'
         and manifest.get('entrypoint') == 'credential_refresh_r14.py'
         and type(manifest.get('testCount')) is int and manifest['testCount'] > 0,
         'refresh source identity differs')
    rows = manifest['files']
    need(len(rows) == len({row['path'] for row in rows})
         and set(files) == {'source-manifest.json', *(row['path'] for row in rows)}, 'exact refresh source roster required')
    for row in rows:
        path = PurePosixPath(row['path'])
        need(not path.is_absolute() and '..' not in path.parts and str(path) == row['path'],
             'unsafe qualified refresh source member')
        need(len(files[row['path']]) == row['bytes'] and sha(files[row['path']]) == row['sha256'],
             'qualified refresh source bytes changed')
    evidence = {key: unpack(value) for key, value in bundle['evidence'].items()}
    need(set(evidence) == {'run', 'jobs', 'roster', 'runMetadata', 'results', 'log'}
         and type(bundle['jobID']) is int, 'actual refresh Actions evidence required')
    evidence['manifest'] = manifest_raw
    class V:
        InvalidReturn = ValueError
        need = staticmethod(need)
        digest = staticmethod(digest)
        oid = staticmethod(lambda x: isinstance(x, str) and re.fullmatch('[a-f0-9]{40}', x) is not None)
        @staticmethod
        def relative_path(value):
            p = PurePosixPath(value)
            need(not p.is_absolute() and '..' not in p.parts and str(p) == value, 'unsafe source path')
    class E:
        raw = evidence
        def require(self, ref):
            need(ref in evidence, 'missing actual qualification source')
            return ref
        def hash(self, ref):
            return sha(evidence[self.require(ref)])
        def json(self, ref):
            return json.loads(evidence[self.require(ref)])
    refs = {key: key for key in evidence}; refs['jobID'] = bundle['jobID']
    policy = {'manifest': REFRESH_MANIFEST, 'tests': manifest['testCount'], 'format': 'r13-handoff-results',
              'rosterSchema': 'sol-r13-source-roster', 'workflow': REFRESH_WORKFLOW,
              'modules': {name: sha(files[name]) for name in
                          ('credential_refresh_r14.py', 'native_refresh_r14.ts', 'refresh_receipt_r14.py', 'full_boundary_r14.py')}}
    qualification = qualifier.check(V, refs, E(), policy, 'credentialRefresh')
    checker = types.ModuleType('r14_qualified_refresh_receipt')
    checker.__file__ = '<qualified-refresh_receipt_r14.py>'
    exec(compile(files['refresh_receipt_r14.py'], checker.__file__, 'exec'), checker.__dict__)
    need(checker.SOURCE_PINS['nativeRefreshSourceSHA256'] == sha(files['native_refresh_r14.ts'])
         and checker.SOURCE_PINS['qualifiedCredentialHelperSHA256'] == sha(files['qualified/qualified_credential_r12.py'])
         and checker.SOURCE_PINS['originalNativeSourceSHA256'] == sha(files['qualified/credential-native-v10.ts']),
         'receipt source composition differs from qualified manifest bytes')
    receipt_raw = unpack(bundle['receipt']); cold_raw = unpack(bundle['originalColdReceipt'])
    receipt = json.loads(receipt_raw)
    boundary_raw = unpack(bundle['observedBoundary'])
    if now is None:
        need(require_valid is False, 'actual current time required for admission')
        now = datetime.datetime.fromisoformat(receipt['completedAt']).timestamp()
    verified = checker.validate_receipt(receipt_raw, cold_raw, REFRESH_MANIFEST, host, now, require_valid=require_valid)
    observed_boundary = boundary_checker(files).check_receipt(receipt, boundary_raw, host)
    return {'schema': 'sol-native-credential-renewal-evidence-r14',
            'baseRoundManifestSHA256': BASE_ROUND_MANIFEST,
            'sourceManifestSHA256': REFRESH_MANIFEST, 'qualification': qualification,
            'qualificationRawSHA256': {key: sha(raw) for key, raw in evidence.items()},
            'receiptPath': RECEIPT_PATH, 'refreshReceiptSHA256': sha(receipt_raw),
            'originalColdReceiptSHA256': sha(cold_raw), 'originalColdGateSHA256': receipt['originalColdGateSHA256'],
            'receipt': verified, 'observedBoundary': observed_boundary,
            'observedBoundaryRawSHA256': sha(boundary_raw), 'observedBoundaryBytes': len(boundary_raw),
            'historicalColdRelabeled': False,
            'nativeInputSubmittedByConsumer': False, 'refreshPerformedByConsumer': False}

def current(bundle, host, qualifier, original_cold_evidence, actual_receipt_raw, actual_credentials,
            now, require_valid):
    value = validate_bundle(bundle, host, qualifier, now=now, require_valid=require_valid)
    need(unpack(bundle['originalColdReceipt']) == encoded(original_cold_evidence['receipt'])
         and value['originalColdGateSHA256'] == original_cold_evidence['gateSHA256'],
         'actual immutable COLD receipt/gate differs from the distinct renewal link')
    need(actual_receipt_raw == unpack(bundle['receipt']), 'actual remote exclusive refresh receipt differs')
    need(actual_credentials == value['receipt']['credentials'], 'current nine sealed rows differ from qualified renewal after')
    return value
