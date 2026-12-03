"""New R15 risks only. Synthetic fixtures never represent an observed host, checkpoint or CI."""
import contextlib
import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import struct
import sqlite3
import tempfile
import types
import unittest
from unittest import mock

import restore_r15 as c
import filesystem_r15 as fs
import driver_r15 as d
import prepare_binding_r15 as p

HERE = Path(__file__).resolve().parent
LEGACY = Path(os.environ.get('R15_RESTORER_R13_SOURCE', str(HERE.parent / 'shared/restorer-r13'))).resolve()

def load(path, name):
    spec = importlib.util.spec_from_file_location(name, path)
    value = importlib.util.module_from_spec(spec); spec.loader.exec_module(value)
    return value

EPOCH = load(HERE / 'qualified/index_stat_epoch_r13.py', 'synthetic_epoch_dependency')

def source_files():
    manifest_raw = (HERE / 'source-manifest.json').read_bytes()
    manifest = json.loads(manifest_raw)
    return c.sha(manifest_raw), {row['path']: (HERE / row['path']).read_bytes() for row in manifest['files']}

@contextlib.contextmanager
def fixture(contract=None):
    """Explicit synthetic raw pins; production constants are restored on exit."""
    if contract is not None and contract is not c:
        with mock.patch.dict(globals(), {'c': contract}):
            with fixture() as value:
                yield value
        return
    host = {'runID': 99000001, 'jobID': 99000002, 'attempt': 1, 'workflowSource': 'a' * 40, 'branch': 'sol-v10-transport'}
    sessions = []
    for i in range(13):
        sid = c.SID if i == 0 else 'synthetic-session-' + str(i)
        head = c.PARENT_SEQUENCE if i == 0 else i
        sessions.append({'id': sid, 'head': head, 'eventCount': head + 1,
            'headEventID': c.PARENT_EVENT_ID if i == 0 else 'synthetic-event-' + str(i),
            'headEventType': 'session.next.step.ended.2', 'headType': 'session.next.step.ended.2',
            'headRawDataSHA256': c.sha(('synthetic-data-' + str(i)).encode()),
            'rawEventsSHA256': c.sha(('synthetic-prefix-' + str(i)).encode()),
            'sealHash': c.SHARED_SEALED_ANCESTOR['lastSealHash'] if i == 0
                        else c.sha(('synthetic-seal-' + str(i)).encode())})
    relevant = {row['id']: {key: row[key] for key in ('id', 'head', 'eventCount', 'headEventID',
                'headEventType', 'rawEventsSHA256', 'sealHash')} for row in sessions}
    inventory = {'kind': 'sol-read-only-final-checkpoint-inventory-7756',
        'checkpointSourceHost': c.SOURCE_HOST, 'nativeProofHost': c.SOURCE_HOST, 'executionHost': None,
        'journalMode': 'delete', 'digestAlgorithmSourceSHA256': c.DRIVER_R13_SHA256,
        'database': c.PAIR['orchestra.sqlite'], 'authoringDatabase': c.PAIR['authoring.sqlite3'],
        'credentials': [{'id': 'synthetic-credential-' + str(i), 'valueClass': 'placeholder', 'valueSHA256': c.sha(b'{}')}
                        for i in range(9)],
        'relevantSessionPrefixes': relevant, 'sessionPrefixes': relevant, 'allSessionIDs': sorted(relevant),
        'nonCredentialTables': {'synthetic': {'columns': ['id'], 'count': 0, 'sha256': c.sha(b'')}},
        'allAggregateHeads': [{'aggregateID': row['id'], 'head': row['head'], 'eventCount': row['eventCount']} for row in sessions],
        'schemaSHA256': c.sha(b'synthetic-schema'), 'migrationJournalSHA256': c.sha(b'synthetic-migrations'),
        'pendingInputs': 0, 'enabledScheduledTasks': 0, 'runningScheduledTasks': 0}
    inventory_raw = c.encoded(inventory)
    facts = {'schema': 'sol-native-boundary-facts-7756', 'executionHost': None,
        'checkpointSourceHost': c.SOURCE_HOST, 'nativeProofHost': c.SOURCE_HOST,
        'sourceDatabaseInventorySHA256': c.sha(inventory_raw), 'parentSessionID': c.SID, 'projectID': c.PROJECT,
        'boundary': {'sessions': sessions, 'nativeInputsPending': 0}, 'nativeEvidence': [],
        'currentPolicy': {'rules': [{'permission': 'edit', 'pattern': '/synthetic/' + str(i), 'action': 'allow'} for i in range(13)]},
        'reviewCallsAfterValidation': [], 'reviewReceiptsAfterValidation': [],
        'historicalValidationProofHost': c.OVERLAY_SOURCE_HOST,
        'historicalCheckpointID': c.CHECKPOINT['checkpointID'],
        'parentBoundary': dict(sessions[0], finish='stop'),
        'sealedParentPrefixSHA256': c.PARENT_SEALED_PREFIX_SHA256,
        'preservedPlanAndCurrent': copy.deepcopy(c.PLAN_AND_CURRENT),
        'originalObserverVerdict': c.ORIGINAL_OBSERVER_VERDICT,
        'originalObserverStderrSHA256': c.ORIGINAL_OBSERVER_STDERR_SHA256,
        'currentExecutionAuthorityCreated': False,
        'databaseOpenedReadOnly': True, 'providerExecutionStarted': False, 'nativeInputSubmitted': False}
    facts_raw = c.encoded(facts)
    history = copy.deepcopy(c.PRESERVED)
    history['currentCase'] = {'head': c.PRESERVED['case']['head'], 'tree': c.PRESERVED['case']['tree'],
        'branch': 'DETACHED', 'indexSHA256': c.OLD_INDEX_SHA256,
        'refsSHA256': c.PRESERVED['preservedNativeIdentity']['refsSHA256'], 'statusSHA256': c.sha(b''), 'overlays': []}
    history_raw = c.encoded(history)
    receipt = {'checkpointID': c.CHECKPOINT['checkpointID'], 'ciphertextSHA256': c.CHECKPOINT['ciphertextSHA256'],
               'syntheticFixture': True}
    source = dict(receipt, restored=True, sqliteIntegrity='ok', providerExecutionStarted=False)
    receipt_raw, source_raw = c.encoded(receipt), c.encoded(source)
    checkpoint = dict(c.CHECKPOINT, receiptSHA256=c.sha(receipt_raw), decryptedSourceReadbackSHA256=c.sha(source_raw))
    rows = [{key: row[key] for key in ('path', 'bytes', 'sha256', 'mode', 'role')} |
            {'origins': [{'archive': 'synthetic', 'entry': row['name'], 'originalTarget': row['path']}]}
            for row in c.OVERLAY_ROWS]
    for path, pin in ((c.HISTORY / 'original-index-8172.raw', c.OLD_INDEX_SHA256),
                      (c.TRANSPORT / 'source-case-index.raw', c.INDEX_SHA256)):
        rows.append({'path': str(path), 'bytes': c.INDEX_BYTES, 'sha256': pin, 'mode': 0o400,
                     'role': 'synthetic-index-copy', 'origins': [{'archive': 'synthetic', 'entry': path.name}]})
    rows.sort(key=lambda row: row['path'])
    with mock.patch.multiple(c, INVENTORY_SHA256=c.sha(inventory_raw), FACTS_SHA256=c.sha(facts_raw),
            HISTORICAL_BINDING_SHA256=c.sha(history_raw), CHECKPOINT=checkpoint,
            FILESYSTEM_ROSTER_SHA256=c.sha(c.encoded(rows)), FILESYSTEM_ROSTER_MEMBERS=len(rows), create=True):
        manifest_sha, files = source_files()
        binding = p.build(c, host, facts_raw, inventory_raw, history_raw, manifest_sha, files)
        roster = {'schema': 'sol-restored-filesystem-roster-r15', 'executionHost': host,
            'checkpointSourceHost': c.SOURCE_HOST, 'nativeProofHost': c.SOURCE_HOST,
            'overlayManifestSHA256': c.OVERLAY_MANIFEST_SHA256, 'historicalTransportBindingSHA256': c.sha(history_raw),
            'members': rows, 'membersCount': len(rows), 'rosterSHA256': c.sha(c.encoded(rows))}
        baseline = c.baseline_projection(inventory)
        installed = {'schema': 'sol-paired-source-installation-r15', 'executionHost': host,
            'checkpointSourceHost': c.SOURCE_HOST, 'nativeProofHost': c.SOURCE_HOST, 'bindingSHA256': c.sha(c.encoded(binding)),
            'sourceCheckpointReceiptSHA256': c.sha(receipt_raw), 'sourceDecryptionReadbackSHA256': c.sha(source_raw),
            'wholeNativeBaseline': baseline, 'pairedFiles': {name: dict(value, path=str(c.ROOT / name), mode=0o600)
                                                          for name, value in c.PAIR.items()},
            'nativeAuthoringDatabase': dict(c.PAIR['authoring.sqlite3'], mode=0o600,
                path=str(c.ROOT / 'data/orchestra/relay' / c.PROJECT / 'authoring.sqlite3')),
            'nativeInputsCreated': False, 'nativeVerdictCreated': False, 'runtimeStarted': False}
        binary = {'path': str(c.ROOT / 'synthetic-bun'), 'bytes': 123, 'sha256': c.sha(b'synthetic-bun'), 'mode': 0o755}
        mapping, restored = d.transport_documents(c, None, binding, binary, {}, roster, baseline, c.encoded(installed))
        raws = {'binding': c.encoded(binding), 'mapping': c.encoded(mapping), 'restoration': c.encoded(restored),
                'inventory': inventory_raw, 'facts': facts_raw, 'checkpointReceipt': receipt_raw,
                'sourceRestoration': source_raw, 'filesystemManifest': c.encoded(roster), 'pairedInstallation': c.encoded(installed)}
        bundle = {'schema': 'sol-transport-restoration-bundle-r15', 'assets': {key: c.asset(raw) for key, raw in raws.items()}}
        yield types.SimpleNamespace(contract=c, host=host, binding=binding, facts=facts, facts_raw=facts_raw,
                                    inventory_raw=inventory_raw, inventory=inventory,
                                    bundle=bundle, mapping=mapping, restored=restored, roster=roster, installed=installed)

def index_bytes(first=(1, 2, 3, 4, 5, 6)):
    output = b'DIRC' + struct.pack('>II', 2, 2)
    for i, path in enumerate((b'alpha.ts', b'zeta.ts')):
        fields = (*first, 0o100644, 1000, 1000, 42 + i)
        row = struct.pack('>10I', *fields) + bytes([i + 1]) * 20 + struct.pack('>H', len(path)) + path + b'\0'
        output += row + b'\0' * (-len(row) % 8)
    extension = b'synthetic-tree'
    output += b'TREE' + struct.pack('>I', len(extension)) + extension
    return output + hashlib.sha1(output).digest()

def rewritten(raw, offset, value):
    output = bytearray(raw[:-20]); output[offset:offset + len(value)] = value
    return bytes(output) + hashlib.sha1(output).digest()

def old_helper():
    package = c.checked_package(LEGACY, c.RESTORER_R13_MANIFEST)
    return c.module(package['files']['restore_helper_r13.py'], 'test_exact_r2_helper', LEGACY / 'restore_helper_r13.py')

@contextlib.contextmanager
def physical_index():
    with tempfile.TemporaryDirectory() as temporary:
        root = Path(temporary).resolve(); transport = root / 'transport'; case = root / 'case'
        transport.mkdir(mode=0o700); case.mkdir(mode=0o700); (case / '.git').mkdir()
        raw = index_bytes(); baseline = transport / 'source-case-index.raw'; current = case / '.git/index'
        baseline.write_bytes(raw); baseline.chmod(0o400); current.write_bytes(raw); current.chmod(0o600)
        h = types.SimpleNamespace(_epoch=EPOCH, TRANSPORT=transport, CASE=case, need=c.need)
        binding = {'executionHost': {'synthetic': True}, 'checkpointSourceHost': c.SOURCE_HOST,
                   'indexPolicy': dict(c.INDEX_POLICY, baselineSHA256=c.sha(raw), baselineBytes=len(raw))}
        yield h, binding, baseline, current

class BoundaryAndProofTests(unittest.TestCase):
    def test_explicit_boundary_projection_preserves_all_facts(self):
        with fixture() as f:
            before = copy.deepcopy(f.facts)
            result = c.project_boundary(f.facts)
            self.assertEqual(len(result['sessions']), 13)
            self.assertEqual(f.facts, before)
            for left, right in zip(f.facts['boundary']['sessions'], result['sessions']):
                self.assertEqual(right, {key: value for key, value in left.items() if key != 'headEventType'} |
                                 {'encoding': 'canonical-json-array-id-seq-type-raw-data-lf'})

    def test_boundary_mismatched_type_and_unknown_shape_are_refused(self):
        with fixture() as f:
            for field in ('headEventType', 'unexpected'):
                bad = copy.deepcopy(f.facts); bad['boundary']['sessions'][0][field] = 'different'
                with self.subTest(field=field), self.assertRaises(ValueError):
                    c.project_boundary(bad)

    def test_execution_host_cannot_be_any_historical_host(self):
        with fixture() as f:
            for run in (46773168140, 46811122274, 46860061545, 46870857460, 46952562052, 47037069403, 47108146458):
                with self.subTest(run=run), self.assertRaises(ValueError):
                    c.validate_host(dict(f.host, runID=run))

    def test_binding_rejects_source_relabel_and_preserved_changes(self):
        with fixture() as f:
            for name in ('checkpointSourceHost', 'nativeProofHost', 'historicalLineage', 'currentCase',
                         'configuration', 'pairedCheckpoint', 'indexPolicy', 'overlay'):
                bad = copy.deepcopy(f.binding); bad[name] = {}
                with self.subTest(field=name), self.assertRaises((ValueError, KeyError)):
                    c.validate_binding(bad)

    def test_complete_bundle_has_distinct_hosts_and_five_raw_pins(self):
        with fixture() as f:
            value = c.validate_bundle(f.bundle, c.SOURCE_HOST, c.SOURCE_HOST)
            self.assertEqual(value['executionHost'], f.host)
            self.assertEqual(value['checkpointSourceHost'], value['nativeProofHost'])
            self.assertNotEqual(value['executionHost'], value['nativeProofHost'])
            self.assertEqual(set(value['transportPins']), set(c.TRANSPORT_KEYS + c.SOURCE_KEYS))
            self.assertEqual(value['sourceBoundary'], c.project_boundary(f.facts))
            self.assertTrue(value['originalReviewAbsent'])
            self.assertTrue(value['archivedReviewObserved'])
            self.assertEqual(value['activeSourceCheckpoint'], value['checkpoint'])
            self.assertEqual(value['sharedSealedAncestor'], value['terminalPrefix'])
            self.assertEqual(value['sharedSealedAncestor']['throughSequence'], 7756)
            self.assertEqual(value['historicalExecutionCheckpoint'], c.HISTORICAL_EXECUTION)
            self.assertEqual(value['historicalExecutionCheckpoint']['terminalPrefix']['throughSequence'], 7911)
            self.assertEqual(value['closedExecutorRound']['executionHost'], c.HISTORICAL_EXECUTION_HOST)
            self.assertTrue(value['closedExecutorRound']['historicalOnly'])
            self.assertEqual(value['preservedPlanAndCurrent'], c.PLAN_AND_CURRENT)
            self.assertEqual(value['sealedParentPrefixSHA256'], c.PARENT_SEALED_PREFIX_SHA256)
            self.assertEqual(value['originalObserverStderrSHA256'], c.ORIGINAL_OBSERVER_STDERR_SHA256)
            self.assertFalse(value['checkpoint']['sourceDeliberateStopAndFinalCustodyPassed'])
            self.assertFalse(value['historicalAuthorityPortable'])

    def test_closed_checkpoint_evidence_requires_all_readonly_files_and_the_common_prefix(self):
        with tempfile.TemporaryDirectory() as scratch:
            directory = Path(scratch).resolve() / 'historical-execution-checkpoint-7911'
            directory.mkdir(mode=0o700)
            closed = copy.deepcopy(c.HISTORICAL_EXECUTION)
            checkpoint = closed['checkpoint']
            host = c.HISTORICAL_EXECUTION_HOST
            inventory = {'kind': 'sol-read-only-final-checkpoint-inventory-7911', 'executionHost': None,
                         'checkpointSourceHost': host, 'nativeProofHost': host}
            stream = {'sourceCheckpointID': checkpoint['checkpointID'], 'pairedFiles': checkpoint['pairedFiles'],
                      'originalAgeTimeoutSeconds': 120}
            receipt = {'checkpointID': checkpoint['checkpointID'], 'ciphertextSHA256': checkpoint['ciphertextSHA256']}
            source = dict(receipt, restored=True, providerExecutionStarted=False)
            records = {
                'database-inventory.json': inventory, 'streaming-provenance.private.json': stream,
                'source-checkpoint-receipt.json': receipt, 'source-checkpoint-restoration.json': source,
            }
            closed.update(sourceDatabaseInventorySHA256=c.sha(c.encoded(inventory)),
                          streamingProvenanceSHA256=c.sha(c.encoded(stream)))
            facts = {'schema': 'sol-native-boundary-facts-7911', 'executionHost': None,
                     'checkpointSourceHost': host, 'nativeProofHost': host, 'planCurrentOrigin': c.SOURCE_HOST,
                     'sourceDatabaseInventorySHA256': closed['sourceDatabaseInventorySHA256'],
                     'sourceCheckpoint': {name: item for name, item in checkpoint.items()
                                          if name not in ('sourceKind', 'credentialCount', 'transportMode')},
                     'sealedParentPrefixes': {'7756': c.SHARED_SEALED_ANCESTOR, '7911': closed['terminalPrefix']},
                     'streamedRestore': {'sourceManifestSHA256': c.HISTORICAL_STREAMING_SOURCE_MANIFEST_SHA256,
                         'provenanceSHA256': closed['streamingProvenanceSHA256'], 'provenance': stream},
                     'preservedNativeMilestones': [dict(c.PLAN_AND_CURRENT[0], role='plan'),
                         dict(c.PLAN_AND_CURRENT[1], role='current'),
                         *(dict(item, role=role) for role, item in c.ARCHIVED_MILESTONES.items())],
                     'closedExecutorState': c.CLOSED_EXECUTOR_STATE,
                     'archivedAuthorityDisposition': 'actual-approve-on-closed-executor',
                     'historicalAuthorityPortable': False, 'currentExecutionAuthorityCreated': False}
            records['native-boundary-facts.json'] = facts
            pins = {}
            for name, value in records.items():
                data = c.encoded(value)
                path = directory / name
                path.write_bytes(data)
                path.chmod(0o400)
                pins[name] = {'bytes': len(data), 'sha256': c.sha(data), 'mode': 0o400}
            with mock.patch.multiple(c, HISTORICAL_EXECUTION=closed, HISTORICAL_FILES=pins):
                self.assertEqual(c.verify_historical_execution_files(directory), closed)
                path = directory / 'streaming-provenance.private.json'
                path.chmod(0o600)
                with self.assertRaisesRegex(ValueError, 'Pinned file differs'):
                    c.verify_historical_execution_files(directory)
                path.unlink()
                with self.assertRaisesRegex(ValueError, 'historical execution evidence directory'):
                    c.verify_historical_execution_files(directory)

    def test_raw_bundle_tamper_is_not_replaced_by_a_claimed_hash(self):
        with fixture() as f:
            for key in c.BUNDLE_PATHS:
                bad = copy.deepcopy(f.bundle); bad['assets'][key]['bytes'] += 1
                with self.subTest(asset=key), self.assertRaises(ValueError):
                    c.validate_bundle(bad)

    def test_binding_and_fact_projection_must_match(self):
        with fixture() as f:
            bad = copy.deepcopy(f.binding); bad['boundary']['sessions'][2]['head'] += 1
            with self.assertRaises(ValueError):
                c.validate_facts(f.facts_raw, bad)
            for key in ('originalObserverStderrSHA256', 'sealedParentPrefixSHA256', 'preservedPlanAndCurrent'):
                raw = c.encoded(dict(f.facts, **{key: None}))
                with (self.subTest(field=key), mock.patch.object(c, 'FACTS_SHA256', c.sha(raw)),
                      self.assertRaises(ValueError)):
                    c.validate_facts(raw, f.binding)

    def test_full_roster_omission_refused_even_with_recomputed_roster_hash(self):
        with fixture() as f:
            bad = copy.deepcopy(f.roster); bad['members'].pop()
            bad['membersCount'] = len(bad['members']); bad['rosterSHA256'] = c.sha(c.encoded(bad['members']))
            with self.assertRaises(ValueError):
                c.validate_filesystem_manifest(bad, f.binding)

    def test_paired_source_descriptor_and_link_mismatch_are_refused(self):
        with fixture() as f:
            for target in ('pairedFiles', 'nativeAuthoringDatabase'):
                bad = copy.deepcopy(f.installed)
                row = bad[target]['orchestra.sqlite'] if target == 'pairedFiles' else bad[target]
                row['sha256'] = '0' * 64
                with self.subTest(target=target), self.assertRaises(ValueError):
                    c.validate_restoration(f.binding, f.mapping, f.restored, f.inventory, f.roster, bad)

    def test_source_inventory_tamper_and_review_claim_are_refused(self):
        with fixture() as f:
            bad = copy.deepcopy(f.inventory); bad['credentials'][0]['valueClass'] = 'sealed'
            with self.assertRaises(ValueError):
                c.validate_inventory(c.encoded(bad), f.facts)
            bad_facts = copy.deepcopy(f.facts); bad_facts['reviewCallsAfterValidation'] = [{'synthetic': True}]
            with self.assertRaises(ValueError):
                c.validate_facts(c.encoded(bad_facts), f.binding)

class IndexScopeTests(unittest.TestCase):
    def test_first24_only_change_preserves_every_semantic_byte(self):
        before, after = index_bytes(), index_bytes((7, 8, 9, 10, 11, 12))
        result = EPOCH.compare_bytes(before, after)
        self.assertEqual(result['changedEntries'], 2)
        self.assertEqual(set(result['changedFieldCounts'].values()), {2})
        self.assertTrue(result['pathsObjectIDsModesFlagsStagesPaddingUidGidSizeUnchanged'])

    def test_uid_gid_size_mode_oid_flags_path_and_extension_mutants_fail(self):
        raw = index_bytes()
        changes = {'mode': (12 + 24, struct.pack('>I', 0o100755)), 'uid': (12 + 28, struct.pack('>I', 1001)),
            'gid': (12 + 32, struct.pack('>I', 1001)), 'size': (12 + 36, struct.pack('>I', 999)),
            'oid': (12 + 40, b'\x13'), 'flags': (12 + 60, b'\x10'), 'path': (12 + 62, b'b'),
            'extension': (len(raw) - 21, b'X')}
        for name, (offset, value) in changes.items():
            with self.subTest(field=name), self.assertRaises(ValueError):
                EPOCH.compare_bytes(raw, rewritten(raw, offset, value))

    def test_corrupt_checksum_truncation_and_extended_flags_fail(self):
        raw = index_bytes()
        for value in (raw[:-1], raw[:-20] + b'\0' * 20, rewritten(raw, 12 + 60, b'\x40')):
            with self.subTest(bytes=len(value)), self.assertRaises(ValueError):
                EPOCH.compare_bytes(raw, value)

    def test_current_index_requires_0600_regular_single_link(self):
        with physical_index() as (h, b, baseline, current):
            current.chmod(0o644)
            with self.assertRaises(ValueError):
                fs.index_readback(h, b)
            current.chmod(0o600); link = current.parent / 'hardlink'; os.link(current, link)
            with self.assertRaises(ValueError):
                fs.index_readback(h, b)
            link.unlink(); current.unlink(); current.symlink_to(baseline)
            with self.assertRaises(ValueError):
                fs.index_readback(h, b)

    def test_current_index_probe_is_read_only_and_baseline_is_immutable(self):
        with physical_index() as (h, b, baseline, current):
            before = (baseline.read_bytes(), current.read_bytes(), baseline.stat(), current.stat())
            native_open = os.open
            with mock.patch.object(EPOCH.os, 'open', wraps=native_open) as opened:
                value = fs.index_readback(h, b)
            self.assertEqual(value['comparison']['changedEntries'], 0)
            self.assertFalse(value['canonicalIndexWritten'])
            self.assertTrue(all(not call.args[1] & (os.O_WRONLY | os.O_RDWR) for call in opened.call_args_list))
            after = (baseline.read_bytes(), current.read_bytes(), baseline.stat(), current.stat())
            self.assertEqual(before[:2], after[:2])
            for left, right in zip(before[2:], after[2:]):
                for key in ('st_ino', 'st_dev', 'st_mode', 'st_size', 'st_mtime_ns', 'st_ctime_ns'):
                    self.assertEqual(getattr(left, key), getattr(right, key))
            baseline.chmod(0o600); baseline.write_bytes(index_bytes((2, 2, 3, 4, 5, 6))); baseline.chmod(0o400)
            with self.assertRaises(ValueError):
                fs.index_readback(h, b)

class FilesystemAndEntryTests(unittest.TestCase):
    def test_protected_cohort_excludes_exactly_current_task_paths(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve(); case = root / 'case'; case.mkdir()
            immutable = root / 'retained'; immutable.write_bytes(b'historical'); immutable.chmod(0o400)
            helper = old_helper()
            rows = [{'path': str(case / rel), 'bytes': 1, 'sha256': '0' * 64, 'mode': 0o600}
                    for rel in ('.git/index', *fs.WRITE_PATHS)]
            rows.append(helper.hash_file(immutable))
            roster = {'members': rows, 'rosterSHA256': c.sha(c.encoded(rows))}
            h = types.SimpleNamespace(CASE=case, hash_file=helper.hash_file, need=c.need)
            b = {'executionHost': {'synthetic': True}, 'checkpointSourceHost': c.SOURCE_HOST}
            with mock.patch.object(fs, 'roster', return_value=roster):
                value = fs.verify_cohort_files(h, b, protected_only=True)
            self.assertEqual(len(value['excludedCurrentTaskPaths']), 3)
            self.assertEqual(value['exactByteMembers'], 1)
            self.assertFalse(value['cleanCaseClaimed'])

    def test_protected_cohort_does_not_silently_lose_a_task_path(self):
        h = types.SimpleNamespace(CASE=Path('/synthetic/case'), need=c.need, hash_file=mock.Mock())
        with mock.patch.object(fs, 'roster', return_value={'members': [], 'rosterSHA256': 'a' * 64}):
            with self.assertRaises(ValueError):
                fs.verify_cohort_files(h, {}, protected_only=True)

    def test_preflight_collision_is_refused_without_overwriting_any_file(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve(); case = root / 'case'; case.mkdir(); (case / '.git').mkdir()
            index = case / '.git/index'; index.write_bytes(b'initial'); index.chmod(0o600)
            target = root / 'retained'; target.write_bytes(b'conflict'); target.chmod(0o400)
            helper = old_helper(); data = {'synthetic:index': b'captured', 'synthetic:file': b'expected'}
            rows = [{'path': str(path), 'bytes': len(data['synthetic:' + name]), 'sha256': c.sha(data['synthetic:' + name]),
                     'mode': 0o600 if name == 'index' else 0o400,
                     'origins': [{'archive': 'synthetic', 'entry': name}]}
                    for path, name in ((index, 'index'), (target, 'file'))]
            h = types.SimpleNamespace(ROOT=root, CASE=case, need=c.need, hash_file=helper.hash_file,
                _old={'helper': helper}, _epoch=types.SimpleNamespace(OBSERVED_SHA256=c.sha(b'captured')))
            with self.assertRaises(ValueError):
                fs.preflight_targets(h, {'roster': {'members': rows}, 'values': data})
            self.assertEqual(target.read_bytes(), b'conflict'); self.assertEqual(index.read_bytes(), b'initial')

    def test_preflight_symlink_parent_is_refused(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve(); outside = root / 'outside'; outside.mkdir()
            parent = root / 'alias'; parent.symlink_to(outside, target_is_directory=True)
            helper = old_helper()
            row = {'path': str(parent / 'file'), 'bytes': 1, 'sha256': c.sha(b'x'), 'mode': 0o400,
                   'origins': [{'archive': 'synthetic', 'entry': 'file'}]}
            h = types.SimpleNamespace(ROOT=root, CASE=root / 'case', need=c.need, hash_file=helper.hash_file, _old={'helper': helper})
            with self.assertRaises(ValueError):
                fs.preflight_targets(h, {'roster': {'members': [row]}, 'values': {'synthetic:file': b'x'}})
            self.assertEqual(list(outside.iterdir()), [])

    def test_bootstrap_keeps_qualified_old_globals_and_module_bytes_intact(self):
        manifest_sha, files = source_files()
        result = c.bootstrap(HERE, manifest_sha, LEGACY)
        h = result['helper']; original = h._old['helper']
        self.assertEqual(original.INDEX_SHA, c.OLD_INDEX_SHA256)
        self.assertEqual(original.SOURCE_HOST, c.HISTORICAL_LINEAGE['originalTransportSourceHost'])
        self.assertEqual(c.sha(h._old['files']['restore_helper_r13.py']), c.HELPER_R13_SHA256)
        self.assertEqual(c.sha(files['qualified/index_stat_epoch_r13.py']), c.EPOCH_HELPER_SHA256)
        self.assertEqual(h.project_boundary, c.project_boundary)
        with self.assertRaises(AttributeError):
            h.INVENTORY_SHA = '0' * 64

    def test_repeat_restore_stops_before_job_network_or_new_writes(self):
        h = types.SimpleNamespace(TRANSPORT=c.TRANSPORT, ROOT=c.ROOT, need=c.need, validate_binding=mock.Mock(),
            _filesystem=types.SimpleNamespace(host_readback=mock.Mock(), cold=mock.Mock()),
            _own={'directory': c.TRANSPORT}, _old={'directory': c.ROOT / 'operator/restore-primitives-r13'},
            write_new=mock.Mock(), regular=mock.Mock())
        with mock.patch.object(d.os.path, 'lexists', return_value=True), mock.patch.object(d, 'verify_job') as job:
            with self.assertRaises(ValueError):
                d.restore(c, h, {}, c.TRANSPORT / 'incoming', '/synthetic/bun')
        job.assert_not_called(); h.write_new.assert_not_called(); h.regular.assert_not_called()

    def test_host_template_preserves_limits_and_requires_three_real_qualifications(self):
        renderer = load(HERE / 'render_host_workflow_r15.py', 'test_render_r15')
        template = (HERE / 'host_workflow_r15.template.yml').read_text()
        pins = {'restore': '1' * 64, 'credentials': '2' * 64, 'native-bridge': '3' * 64}
        qualification = {'runID': 99000003, 'attempt': 1, 'jobs': {'restore': 99000004, 'credentials': 99000005, 'native-bridge': 99000006}}
        value = renderer.render(template, 'a' * 40, pins, qualification)
        self.assertIn('for _ in $(seq 1 3240)', value)
        self.assertIn('sleep 5', value)
        self.assertIn("qualify-restore", value)
        self.assertIn("qualify-credentials", value)
        self.assertIn("qualify-native-bridge", value)
        self.assertIn('export ORCHESTRA_CONFIG_DIR="$root/config/orchestra" ORCHESTRA_CREDENTIAL_KEY_FILE="$root/data/orchestra/credential.key"', value)
        self.assertIn('unset DBUS_SESSION_BUS_ADDRESS', value)
        self.assertIn('ORCHESTRA_REVIEW_CI_JOB_ID=$(cat "$root/operator/actions-job-id")', value)
        self.assertNotIn('python3 -m unittest discover', value)
        self.assertNotIn('__RESTORE_MANIFEST_SHA__', value)
        bad = copy.deepcopy(qualification); bad['jobs']['native-bridge'] = bad['jobs']['restore']
        with self.assertRaises(ValueError):
            renderer.render(template, 'a' * 40, pins, bad)


@contextlib.contextmanager
def native_prefix_fixture():
    with fixture() as source:
        binding = copy.deepcopy(source.binding)
        db = sqlite3.connect(':memory:')
        try:
            db.executescript("""
                CREATE TABLE event(id TEXT,seq INTEGER,type TEXT,data TEXT,seal_hash TEXT,aggregate_id TEXT);
                CREATE TABLE event_sequence(aggregate_id TEXT,seq INTEGER);
                CREATE TABLE session(id TEXT,permission TEXT);
                CREATE TABLE session_input(promoted_seq INTEGER);
                CREATE TABLE scheduled_task(enabled INTEGER);
                CREATE TABLE scheduled_task_run(state TEXT);
            """)
            facts = copy.deepcopy(source.facts)
            plan_records = {pin['seq']: pin for pin in facts['preservedPlanAndCurrent']}
            for row in binding['boundary']['sessions']:
                values = []
                for seq in range(row['head'] + 1):
                    end = seq == row['head']
                    parent = row['id'] == c.SID
                    pin = plan_records.get(seq) if parent else None
                    identity = row['headEventID'] if end else row['id'] + '-event-' + str(seq)
                    kind = row['headType'] if end else 'session.next.created.1'
                    data = '{"finish":"stop"}' if end and parent else '{}'
                    if pin:
                        pin['rawDataSHA256'] = c.sha(data.encode())
                        identity = pin['id']
                        kind = pin['type']
                    values.append((identity, seq, kind, data, pin['sealHash'] if pin else 'f' * 64, row['id']))
                db.executemany('INSERT INTO event VALUES(?,?,?,?,?,?)', values)
                db.execute('INSERT INTO event_sequence VALUES(?,?)', (row['id'], row['head']))
                digest = hashlib.sha256()
                for value in values:
                    digest.update(json.dumps(list(value[:4]), ensure_ascii=False, separators=(',', ':')).encode() + b'\n')
                row['rawEventsSHA256'] = digest.hexdigest()
                row['headRawDataSHA256'] = c.sha(values[-1][3].encode()); row['sealHash'] = 'f' * 64
                if row['id'] == c.SID:
                    facts['parentBoundary']['sealHash'] = row['sealHash']
                    prefix = b''.join(json.dumps(list(value[:5]), ensure_ascii=False, separators=(',', ':')).encode()
                                      + b'\n' for value in values)
                    facts['sealedParentPrefixSHA256'] = c.sha(prefix)
            db.execute('INSERT INTO session VALUES(?,?)', (c.SID, json.dumps(binding['currentPolicy']['rules'])))
            db.commit()
            h = types.SimpleNamespace(need=c.need, sha=c.sha, encoded=c.encoded, SID=c.SID)
            with mock.patch.object(fs, 'native_inputs', return_value=(source.inventory, facts)):
                yield h, db, binding
        finally:
            db.close()

def append_synthetic_task(db):
    db.execute('INSERT INTO event VALUES(?,?,?,?,?,?)',
        ('synthetic-current-task', c.PARENT_SEQUENCE + 1, 'session.next.tool.called.1',
         '{"tool":"Task","input":{"synthetic":true}}', 'a' * 64, c.SID))
    db.execute('UPDATE event_sequence SET seq=? WHERE aggregate_id=?', (c.PARENT_SEQUENCE + 1, c.SID))
    db.commit()

class NativeScopeTests(unittest.TestCase):
    def test_full_pre_task_prefix_guard_ends_at_actual_task_call(self):
        with native_prefix_fixture() as (h, db, binding):
            value = fs.verify_native(h, db, binding, 'prefix', True)
            self.assertEqual(value['scope'], 'before-first-current-Task')
            self.assertEqual(value['verifiedSourcePrefixes'], 13)
            append_synthetic_task(db)
            with self.assertRaises(ValueError):
                fs.verify_native(h, db, binding, 'prefix', False)

    def test_post_task_prefix_only_seam_still_refuses_changed_history(self):
        with native_prefix_fixture() as (h, db, binding):
            append_synthetic_task(db)
            value = fs.verify_native(h, db, binding, 'prefix', False, allow_current_task=True)
            self.assertEqual(value['scope'], 'post-dispatch-preserved-prefix-only')
            self.assertFalse(value['fullDatabaseBytesCompared'])
            db.execute("UPDATE event SET seal_hash='changed' WHERE aggregate_id=? AND seq=0", (c.SID,))
            with self.assertRaises(ValueError):
                fs.verify_native(h, db, binding, 'prefix', False, allow_current_task=True)

if __name__ == '__main__':
    unittest.main()
