import hashlib
import json
import unittest

import mac_host_r15 as host

class MacHostTests(unittest.TestCase):
    def fixture(self):
        value = {'kind':'mac-local','bootID':'a7dd9a95-3340-4680-8210-b12f73ea3391','hostname':'example','operatorUID':501,'runtimePID':42,'runtimeStartedAt':'Wed Dec  2 00:00:00 2026','runtimeRoot':'/private/runtime','profileRoot':'/private','caseWorktree':'/private/case','runtimeCommit':'a'*40,'runtimeTree':'b'*40}
        value['hostID'] = hashlib.sha256(json.dumps(value,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()
        return value

    def test_host_rejects_identity_tamper(self):
        value = self.fixture()
        self.assertEqual(host.validate_host(value), value)
        value['runtimePID'] += 1
        with self.assertRaises(ValueError): host.validate_host(value)

    def test_rejects_unrelated_actions_host(self):
        with self.assertRaises(ValueError): host.validate_host({'runID':1,'jobID':2,'attempt':1})

    def test_rejects_invalid_private_binding(self):
        with self.assertRaises((ValueError, OSError)): host.read_binding('/nonexistent/binding', '0'*64)

    def snapshot(self):
        h = self.fixture(); pin = '24d1df1bb15d7e205a9ea365359796e118a2534c195298981efa20635d630c79'
        b = {'executionHost':h,'custodian':{'pid':44,'startedAt':'start'},'credentialID':'id','credentialGateSHA256':'c'*64,'credentialReaderSourceSHA256':pin,'minimumCredentialValiditySeconds':3600,'currentPolicyRules':list(range(13)),'preservedPrefixes':[{'aggregateID':host.SID,'throughSequence':0,'eventCount':1,'lastEventID':'event','lastSealHash':'seal','rawEventsSHA256':'d'*64}]}
        lease = {'schema':'sol-mac-custody-lease-r15-v1','hostID':h['hostID'],'custodianPID':44,'custodianStartedAt':'start','runtimePID':42,'runtimeStartedAt':h['runtimeStartedAt'],'observedAtEpoch':1000,'validUntilEpoch':1060,'nonce':'e'*32,'sequence':1,'credentialReceiptSHA256':'f'*64}
        cred = {'schema':'sol-mac-credential-current-r15-v1','hostID':h['hostID'],'credentialID':'id','providerID':'xai','modelID':'grok-4.7','gateSHA256':'c'*64,'readerSourceSHA256':pin,'equalityVerified':True,'noPlaintextCredentialEmitted':True,'nativeUpdatePerformed':False,'observedAtEpoch':999,'expiresAtEpoch':5000}
        s = {'schema':'sol-mac-observation-r15-v1','executionHost':h,'observedAtEpoch':1000,'observedMonotonicNS':1,'parentHead':5,'parentPrefix':{'throughSequence':5,'eventCount':6},'health':{'healthy':True,'pid':42,'version':'1'},'session':{'id':host.SID,'projectID':host.PROJECT,'parentID':None,'agent':'maestro','location':{'directory':'/private/case'}},'policyRules':list(range(13)),'filesystem':{'caseHead':'3c199f8ba92a808da542b387ef869dacf73cf9a2','caseTree':'e31ac27d009ee9112a62ebce499f7f0b12225614','dirty':''},'source':{'commit':'a'*40,'tree':'b'*40,'dirty':''},'preservedPrefixes':b['preservedPrefixes'],'lease':lease,'credentialCurrent':cred,'credentialEvidence':{'sha256':'f'*64},'scheduledEnabled':0,'scheduledRunning':0,'pendingInputs':0,'active':{}}
        return s,b

    def test_historical_snapshot_and_sequence(self):
        s,b = self.snapshot()
        self.assertEqual(host.check_snapshot(s,b,expected_sequence=5,idle=True),s)
        with self.assertRaises(ValueError): host.check_snapshot(s,b,expected_sequence=6)

    def test_rejects_stale_lease_and_wrong_pid(self):
        s,b = self.snapshot(); s['lease']['validUntilEpoch'] = 1000
        with self.assertRaises(ValueError): host.check_snapshot(s,b)
        s,b = self.snapshot(); s['health']['pid'] = 43
        with self.assertRaises(ValueError): host.check_snapshot(s,b)

    def test_rejects_uid_tamper_and_reader_mismatch(self):
        s,b = self.snapshot(); s['executionHost']['operatorUID'] = 502
        with self.assertRaises(ValueError): host.check_snapshot(s,b)
        s,b = self.snapshot(); s['credentialCurrent']['readerSourceSHA256'] = '0'*64
        with self.assertRaises(ValueError): host.check_snapshot(s,b)

    def test_before_after_rejects_lease_regression_and_prefix_change(self):
        import copy
        before, _ = self.snapshot(); after = copy.deepcopy(before)
        after['lease']['sequence'] = 2
        self.assertEqual(host.check_pair(before,after),after)
        after['lease']['sequence'] = 0
        with self.assertRaises(ValueError): host.check_pair(before,after)
        after = copy.deepcopy(before); after['parentPrefix']['eventCount'] = 5
        with self.assertRaises(ValueError): host.check_pair(before,after)
        after = copy.deepcopy(before); after['lease']['nonce'] = '0'*32
        with self.assertRaises(ValueError): host.check_pair(before,after)

    def test_actual_process_rejects_stale_start_and_uid(self):
        import os
        import subprocess
        actual = subprocess.run(['ps','-p',str(os.getpid()),'-o','uid=','-o','lstart='],capture_output=True,text=True,check=True).stdout.strip().split(None,1)
        host.process(os.getpid(),actual[1],os.getuid())
        with self.assertRaises(ValueError): host.process(os.getpid(),actual[1],os.getuid()+1)
        with self.assertRaises(ValueError): host.process(os.getpid(),'stale start',os.getuid())

    def test_held_tree_requires_trusted_exact_task_scope(self):
        s,b = self.snapshot()
        held = {'taskID':'task_actual', 'baseHead':host.CASE_BASE, 'resultTree':'1'*40, 'writePaths':host.CASE_PATHS.copy()}
        s['acceptedCase'] = held
        s['filesystem'].update(dirty='M  scoped',caseIndexTree='1'*40,caseChangedPaths=host.CASE_PATHS.copy(),caseWorktreeClean=True,caseUntracked=[])
        self.assertEqual(host.check_snapshot(s,b,accepted_case=held),s)
        with self.assertRaises(ValueError): host.check_snapshot(s,b)
        different = dict(held,taskID='another')
        with self.assertRaises(ValueError): host.check_snapshot(s,b,accepted_case=different)
        s['filesystem']['caseIndexTree'] = '2'*40
        with self.assertRaises(ValueError): host.check_snapshot(s,b,accepted_case=held)
        s['filesystem']['caseIndexTree'] = '1'*40; s['filesystem']['caseUntracked'] = ['other']
        with self.assertRaises(ValueError): host.check_snapshot(s,b,accepted_case=held)
        s['filesystem']['caseUntracked'] = []; s['filesystem']['caseWorktreeClean'] = False
        with self.assertRaises(ValueError): host.check_snapshot(s,b,accepted_case=held)
        with self.assertRaises(ValueError): host.accepted(dict(held,writePaths=list(reversed(host.CASE_PATHS))))

    def test_heartbeat_allows_refresh_and_rejects_nonce_sequence_or_cipher_tamper(self):
        import copy
        before,_ = self.snapshot(); after = copy.deepcopy(before)
        after['lease']['sequence'] = 2; after['lease']['observedAtEpoch'] = 1005; after['lease']['validUntilEpoch'] = 1065
        host.check_heartbeat(before['lease'],after['lease'],before['credentialCurrent'],after['credentialCurrent'])
        after['lease']['nonce'] = '0'*32
        with self.assertRaises(ValueError): host.check_heartbeat(before['lease'],after['lease'],before['credentialCurrent'],after['credentialCurrent'])
        after = copy.deepcopy(before); after['lease']['sequence'] = 0
        with self.assertRaises(ValueError): host.check_heartbeat(before['lease'],after['lease'],before['credentialCurrent'],after['credentialCurrent'])
        after = copy.deepcopy(before); after['credentialCurrent']['cipherSHA256'] = 'f'*64
        with self.assertRaises(ValueError): host.check_heartbeat(before['lease'],after['lease'],before['credentialCurrent'],after['credentialCurrent'])

    def test_multiple_prefixes_hash_full_distinct_boundaries(self):
        import sqlite3
        db = sqlite3.connect(':memory:')
        db.execute('CREATE TABLE event (aggregate_id TEXT,id TEXT,seq INTEGER,type TEXT,data TEXT,seal_hash TEXT)')
        db.executemany('INSERT INTO event VALUES (?,?,?,?,?,?)', [('a',str(i),i,'kind','{}','s'+str(i)) for i in range(4)])
        result = host.prefixes(db,[('a',1),('a',3)])
        self.assertEqual(result[('a',1)],host.prefix(db,'a',1))
        self.assertEqual(result[('a',3)],host.prefix(db,'a',3))
        db.execute("UPDATE event SET data='tampered' WHERE seq=0")
        self.assertNotEqual(result[('a',1)],host.prefixes(db,[('a',1)])[('a',1)])
        db.execute('DELETE FROM event WHERE seq=2')
        with self.assertRaises(ValueError): host.prefixes(db,[('a',3)])

    def test_pair_rejects_credential_changes_across_heartbeat(self):
        import copy
        before,_ = self.snapshot()
        before['credentialCurrent']['cipherSHA256'] = 'a'*64
        after = copy.deepcopy(before); after['lease']['sequence'] += 1
        host.check_pair(before,after)
        for field in ('cipherSHA256','gateSHA256','credentialID'):
            changed = copy.deepcopy(after); changed['credentialCurrent'][field] = 'changed'
            with self.subTest(field=field), self.assertRaises(ValueError): host.check_pair(before,changed)
