#!/usr/bin/env python3
"""Linux Actions synthetic transport guards. Fixtures never supply native authority."""
import copy, hashlib, importlib.util, io, json, os, pathlib, platform, sqlite3, stat, subprocess, sys, tempfile, unittest, warnings, zipfile
from unittest import mock
HERE=pathlib.Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("recovery_r11",HERE/"sol-native-transport-recovery-r11.py")
M=importlib.util.module_from_spec(spec);spec.loader.exec_module(M)

def binding_fixture():
    return {"schema":"sol-transport-recovery-binding-r11","sourceHost":copy.deepcopy(M.SOURCE_HOST),
            "parentSessionID":M.SID,"projectID":M.PROJECT,"runtime":{"commit":M.REV,"tree":M.TREE},
            "case":{"head":M.CASE_HEAD,"tree":M.CASE_TREE},"nativeInputsPending":0,
            "boundary":{"sessions":copy.deepcopy(M.PINS["sessions"])},"nativeEvidence":copy.deepcopy(M.PINS["nativeEvidence"]),
            "pairedFiles":copy.deepcopy(M.PINS["pairedFiles"]),"currentCase":copy.deepcopy(M.CURRENT_CASE),
            "pairedCheckpoint":copy.deepcopy(M.CHECKPOINT),
            "cohort":{"sourceHost":copy.deepcopy(M.HISTORICAL_HOST),"manifestSHA256":M.COHORT_SHA256,
                      "cipherSHA256":"1"*64,"cipherBytes":1},
            "supplement":{"manifestSHA256":"2"*64,"manifestBytes":1,"sourceMapSHA256":M.SOURCE_MAP_SHA256,"entryCount":34},
            "installationArchive":{"sha256":"3"*64,"bytes":1,"entries":254,"cipherSHA256":"4"*64,"cipherBytes":1},
            "configuration":{"sha256":M.CONFIG_SHA256,"paths":[str(M.ROOT/"operator/orchestra.json"),str(M.ROOT/"config/orchestra/orchestra.json")],
                             "judge":{"backend":"orchestra","providerID":"xai","model":"grok-4.7","credentialID":M.B.CREDENTIAL_ID,
                                      "maxTokens":32768,"votes":1,"variant":None}},
            "arms":copy.deepcopy(M.PINS["historicalArms"]),
            "candidate":{"commit":M.B.CANDIDATE,"tree":M.B.RESULT_TREE,"path":M.B.CANDIDATE_PATH,"diagnosticStatus":"FAIL",
                         "attestationSHA256":"be75c4b810966d7ff16f25d94d292cb6cdb99381d5fb9ac757399c18d01ac296",
                         "diagnosticLogSHA256":"8213954c4b3d001fadae5f76e06a242988310d6eb09e61cd1860be67b56c37e5"},
            "gitSymbolicRefs":[],
            "runtimeObjects":{"bundles":[],"packs":[copy.deepcopy(M.EXPECTED_RUNTIME_PACK)],"requiredBlobs":[],
                              "provenanceSHA256":M.EXPECTED_RUNTIME_PACK["manifest"]["sha256"]}}

def supplement_fixture():
    entries=copy.deepcopy(M.PINS["supplement"])
    p=M.EXPECTED_RUNTIME_PACK
    for d,role in ((p,"runtime-object-pack"),(p["manifest"],"runtime-object-manifest"),(p["roster"],"runtime-object-roster")):
        entries.append({"destination":str(M.ROOT/d["destinationRelative"]),"destinationRelative":d["destinationRelative"],
                        "destinationClass":"root-relative","role":role,"mode":0o400,"bytes":d["bytes"],"sha256":d["sha256"]})
    for n,e in enumerate(entries,1):
        e["name"]="recovery-r11/entries/"+str(n).zfill(3);e["source"]={"kind":"local-source-copy","fixtureOnly":True}
    return {"schema":"sol-approved-v10-byte-recovery-r11","sourceExecutionHost":copy.deepcopy(M.SOURCE_HOST),
            "sourceCheckpointID":M.CHECKPOINT["checkpointID"],"historicalCohortManifestSHA256":M.COHORT_SHA256,
            "sourcePreparationOnly":True,"nativeEventsCreated":False,"nativePermissionsChanged":False,
            "testsExecuted":False,"sourceFilesystemCaptureClaimed":False,"entries":entries}

class BindingGuards(unittest.TestCase):
    def test_preserved_approved_boundary_is_accepted_without_new_native_fact(self):
        b=binding_fixture()
        self.assertIs(M.validate_binding(b),b)
        self.assertEqual([s["head"] for s in b["boundary"]["sessions"]],[7447,38,125])
        self.assertEqual(b["nativeEvidence"][8]["seq"],7406)
    def test_source_native_identity_or_approval_changes_are_refused(self):
        mutations=[
            ("sourceHost","runID",46773168140),("cohort","sourceHost",copy.deepcopy(M.SOURCE_HOST)),
            ("currentCase","branch","sol-v10-transport"),("currentCase","indexSHA256","0"*64),
            ("pairedCheckpoint","checkpointID","0"*32),("pairedCheckpoint","artifactID",1),
            ("pairedFiles","orchestra.sqlite",{"bytes":1,"sha256":"0"*64}),
            ("supplement","sourceMapSHA256","0"*64),("candidate","diagnosticStatus","PASS")]
        for container,key,value in mutations:
            with self.subTest(container=container,key=key):
                b=binding_fixture();b[container][key]=value
                with self.assertRaises(ValueError):M.validate_binding(b)
        for field in ("head","rawEventsSHA256","sealHash"):
            b=binding_fixture();b["boundary"]["sessions"][0][field]=6956 if field=="head" else "0"*64
            with self.subTest(field=field),self.assertRaises(ValueError):M.validate_binding(b)
        b=binding_fixture();b["nativeEvidence"][8]["rawDataSHA256"]="0"*64
        with self.assertRaises(ValueError):M.validate_binding(b)
    def test_pending_input_or_synthetic_session_anchor_refused(self):
        for pending in (1,False):
            b=binding_fixture();b["nativeInputsPending"]=pending
            with self.assertRaises(ValueError):M.validate_binding(b)
        b=binding_fixture();b["boundary"]["sessions"].append(copy.deepcopy(b["boundary"]["sessions"][0]))
        with self.assertRaises(ValueError):M.validate_binding(b)
    def test_sourcepack_is_required_and_cannot_be_relabeled_as_a_bundle(self):
        for field,value in (("packs",[]),("provenanceSHA256","0"*64)):
            b=binding_fixture();b["runtimeObjects"][field]=value
            with self.assertRaises(ValueError):M.validate_binding(b)
        b=binding_fixture();b["runtimeObjects"]["packs"][0]["sha256"]="0"*64
        with self.assertRaises(ValueError):M.validate_binding(b)
    def test_fixture_mutations_do_not_alias_source_constants(self):
        b=binding_fixture();b["sourceHost"]["runID"]=1;b["runtimeObjects"]["packs"][0]["bytes"]=2
        self.assertEqual(M.SOURCE_HOST["runID"],46811122274)
        self.assertEqual(M.EXPECTED_RUNTIME_PACK["bytes"],1014156)

class SupplementGuards(unittest.TestCase):
    def test_exact_named_recovery_roster_accepted(self):
        self.assertEqual(len(M.validate_supplement(supplement_fixture(),binding_fixture())),34)
    def test_changed_bytes_modes_paths_or_missing_evidence_refused(self):
        for key,value in (("sha256","0"*64),("bytes",1),("mode",0o666),("destination",str(M.CASE/".git/config")),
                          ("name","../outside")):
            with self.subTest(key=key):
                m=supplement_fixture();m["entries"][0][key]=value
                with self.assertRaises(ValueError):M.validate_supplement(m,binding_fixture())
        m=supplement_fixture();m["entries"].pop()
        with self.assertRaises(ValueError):M.validate_supplement(m,binding_fixture())
    def test_duplicate_targets_and_full_capture_claim_refused(self):
        m=supplement_fixture();m["entries"][1]["destination"]=m["entries"][0]["destination"]
        with self.assertRaises(ValueError):M.validate_supplement(m,binding_fixture())
        m=supplement_fixture();m["sourceFilesystemCaptureClaimed"]=True
        with self.assertRaises(ValueError):M.validate_supplement(m,binding_fixture())
    def test_historical_case_and_pointer_are_documentary_targets(self):
        b=binding_fixture()
        for e in ({"name":"case/index","destinationClass":"case-relative","destinationRelative":".git/index"},
                  {"name":"operator/active-review.json","destinationClass":"root-relative",
                   "sourcePath":str(M.ROOT/"operator/active-review.json")}):
            target=M.base_target(e,b)
            self.assertTrue(target.is_relative_to(M.ROOT/"operator/recovery-r11/historical-files"))
            self.assertNotEqual(target,M.CASE/".git/index")
            self.assertNotEqual(target,M.ROOT/"operator/active-review.json")
    def test_unknown_current_case_write_refused(self):
        e={"destinationClass":"case-relative","destinationRelative":".git/config","role":"captured-case-index",
           "destination":str(M.CASE/".git/config")}
        with self.assertRaises(ValueError):M.supplement_target(e,binding_fixture())

class ArchiveGuards(unittest.TestCase):
    def try_archive(self,member_names,symlink=False):
        buffer=io.BytesIO()
        with warnings.catch_warnings():
            warnings.simplefilter("ignore",UserWarning)
            with zipfile.ZipFile(buffer,"w") as archive:
                for n,name in enumerate(member_names):
                    info=zipfile.ZipInfo(name)
                    if symlink and n==0:info.external_attr=(stat.S_IFLNK|0o777)<<16
                    archive.writestr(info,b"fixture")
        data=buffer.getvalue();b=binding_fixture()
        b["installationArchive"].update(sha256=M.sha(data),bytes=len(data),entries=len(member_names))
        return data,b
    def test_traversal_symlink_and_duplicate_members_refused_before_install(self):
        for names,symlink in ((["../outside"],False),(["manifest.json","manifest.json"],False),(["link"],True)):
            with self.subTest(names=names,symlink=symlink):
                data,b=self.try_archive(names,symlink)
                with self.assertRaises(ValueError):M.archive_payload(data,b)
    def test_mismatched_whole_archive_is_refused(self):
        data,b=self.try_archive(["manifest.json"])
        b["installationArchive"]["sha256"]="0"*64
        with self.assertRaisesRegex(ValueError,"Composed archive bytes differ"):M.archive_payload(data,b)
    def test_json_ambiguity_and_path_aliases_refused(self):
        for raw in ('{"x":1,"x":2}','{"x":NaN}','{"x":Infinity}'):
            with self.assertRaises(ValueError):M.parse(raw)
        for path in ("/absolute","a/../b","a//b","./a","a\\b","a\nb"):
            with self.assertRaises(ValueError):M.relative(path)

class NativeRawIdentity(unittest.TestCase):
    def fixture(self):
        db=sqlite3.connect(":memory:")
        db.execute("CREATE TABLE event(aggregate_id TEXT,id TEXT,seq INTEGER,type TEXT,data TEXT,seal_hash TEXT)")
        db.execute("CREATE TABLE event_sequence(aggregate_id TEXT,seq INTEGER)")
        rows=[("fixture","evt0",0,"start",'{"x":1}',"first"),("fixture","evt1",1,"stop",'{"x":2}',"last")]
        db.executemany("INSERT INTO event VALUES (?,?,?,?,?,?)",rows);db.execute("INSERT INTO event_sequence VALUES ('fixture',1)")
        encoded=b'["evt0",0,"start","{\\"x\\":1}"]\n["evt1",1,"stop","{\\"x\\":2}"]\n'
        expected={"id":"fixture","head":1,"headEventID":"evt1","eventCount":2,"rawEventsSHA256":hashlib.sha256(encoded).hexdigest(),
                  "encoding":"canonical-json-array-id-seq-type-raw-data-lf","sealHash":"last","headRawDataSHA256":M.sha(b'{"x":2}')}
        return db,expected
    def test_exact_raw_events_accepted(self):
        db,expected=self.fixture()
        try:self.assertEqual(M.fingerprint_session(db,expected),expected)
        finally:db.close()
    def test_semantically_equal_reserialization_is_refused(self):
        db,expected=self.fixture()
        try:
            db.execute("UPDATE event SET data=? WHERE seq=0",('{"x": 1}',))
            with self.assertRaisesRegex(ValueError,"raw event bytes"):M.fingerprint_session(db,expected)
        finally:db.close()
    def test_append_delete_sequence_counter_or_head_seal_changes_refused(self):
        operations=[
            ("INSERT INTO event VALUES ('fixture','evt2',2,'extra','{}','later')",()),
            ("DELETE FROM event WHERE seq=0",()),
            ("UPDATE event_sequence SET seq=9",()),
            ("UPDATE event SET seal_hash='changed' WHERE seq=1",())]
        for sql,args in operations:
            with self.subTest(sql=sql):
                db,expected=self.fixture()
                try:
                    db.execute(sql,args)
                    with self.assertRaises(ValueError):M.fingerprint_session(db,expected)
                finally:db.close()

class NewArmAbsence(unittest.TestCase):
    def test_approved_new_token_requires_genuine_absence(self):
        for rel in ("relay","completion","lock","tmp","symlink"):
            with tempfile.TemporaryDirectory() as directory,mock.patch.object(M,"ROOT",pathlib.Path(directory)):
                root=pathlib.Path(directory);c=root/M.COMPLETION_REL;c.mkdir(parents=True)
                self.assertTrue(M.verify_new_arm_absent()["relayStateAbsent"])
                if rel=="relay":
                    path=root/"data/orchestra/relay"/M.PROJECT/"arms"/M.NEW_ARM;path.mkdir(parents=True)
                else:
                    name=M.NEW_ARM+".json"
                    if rel=="lock":name+=".lock"
                    if rel=="tmp":name="."+M.NEW_ARM+"-fixture.tmp"
                    path=c/name
                    if rel=="symlink":path.symlink_to(root/"absent")
                    else:path.write_bytes(b"fixture")
                with self.subTest(rel=rel),self.assertRaises(ValueError):M.verify_new_arm_absent()

class GitIndexBoundary(unittest.TestCase):
    def make_case(self,directory):
        case=pathlib.Path(directory)/"case";case.mkdir()
        def run(*args):return subprocess.run(["git","-C",str(case),*args],stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True).stdout
        run("init","-q");run("config","user.name","Linux fixture");run("config","user.email","fixture@example.invalid")
        (case/"tracked.txt").write_text("approved\n");run("add","tracked.txt");run("commit","-qm","fixture")
        run("checkout","--detach","-q")
        b={"currentCase":{"head":run("rev-parse","HEAD").decode().strip(),"tree":run("rev-parse","HEAD^{tree}").decode().strip(),
                          "branch":"DETACHED","indexSHA256":M.sha((case/".git/index").read_bytes()),
                          "refsSHA256":M.sha(run("show-ref","--head")),"statusSHA256":M.sha(b""),"overlays":[]},
           "gitSymbolicRefs":[]}
        return case,b,run
    def test_clean_readback_preserves_captured_raw_index(self):
        with tempfile.TemporaryDirectory() as directory:
            case,b,run=self.make_case(directory)
            before=(case/".git/index").read_bytes()
            with mock.patch.object(M,"CASE",case):
                self.assertEqual(M.verify_case(b),b["currentCase"])
            self.assertEqual((case/".git/index").read_bytes(),before)
    def test_stat_cache_refresh_requires_reconciliation(self):
        with tempfile.TemporaryDirectory() as directory:
            case,b,run=self.make_case(directory)
            f=case/"tracked.txt";info=f.stat()
            os.utime(f,ns=(info.st_atime_ns,info.st_mtime_ns+2_000_000_000))
            run("update-index","--refresh")
            self.assertNotEqual(M.sha((case/".git/index").read_bytes()),b["currentCase"]["indexSHA256"])
            with mock.patch.object(M,"CASE",case),self.assertRaisesRegex(ValueError,"Approved detached clean case"):
                M.verify_case(b)
    def test_visible_case_change_prevents_same_context_claim(self):
        with tempfile.TemporaryDirectory() as directory:
            case,b,run=self.make_case(directory)
            (case/"tracked.txt").write_text("changed\n")
            with mock.patch.object(M,"CASE",case),self.assertRaises(ValueError):M.verify_case(b)


class ColdFullDiffProcessIsolation(unittest.TestCase):
    """Exercise the observed stale-stat failure with real Git, only in Linux Actions."""
    def fixture(self,directory):
        case,b,run=GitIndexBoundary.make_case(self,directory)
        run("config","--local","diff.autoRefreshIndex","true")
        target=case/"tracked.txt";info=target.stat()
        os.utime(target,ns=(info.st_atime_ns,info.st_mtime_ns+2_000_000_000))
        return case,b,run

    def immutable_snapshot(self,case):
        index=case/".git/index";info=index.stat()
        return {"index":index.read_bytes(),"indexIdentity":(info.st_size,info.st_mtime_ns,info.st_ino),
                "config":(case/".git/config").read_bytes(),"environment":dict(os.environ)}

    def test_stale_stat_full_diff_is_empty_without_refresh_or_parent_configuration_leak(self):
        with tempfile.TemporaryDirectory() as directory:
            case,b,run=self.fixture(directory)
            inherited={"GIT_CONFIG_COUNT":"1","GIT_CONFIG_KEY_0":"diff.autoRefreshIndex","GIT_CONFIG_VALUE_0":"true"}
            with mock.patch.dict(os.environ,inherited):
                before=self.immutable_snapshot(case)
                with mock.patch.object(M,"CASE",case),mock.patch.object(M,"git",wraps=M.B.git) as calls:
                    self.assertEqual(M.verify_case(b),b["currentCase"])
                    self.assertEqual(M.verify_case(b),b["currentCase"])
                self.assertEqual(self.immutable_snapshot(case),before)
                full=(case,"-c","diff.autoRefreshIndex=false","diff","HEAD","--")
                self.assertEqual(sum(call.args==full for call in calls.call_args_list),2)
                for call in calls.call_args_list:
                    if call.args!=full:
                        self.assertNotIn("-c",call.args)
                        self.assertNotIn("diff.autoRefreshIndex=false",call.args)
                # The unmodified command reproduces the refresh on a PRIVATE copy only.
                private=pathlib.Path(directory)/"private.index";private.write_bytes(before["index"])
                environment=dict(os.environ);environment["GIT_INDEX_FILE"]=str(private)
                result=subprocess.run(["git","--no-optional-locks","--no-replace-objects","-C",str(case),
                                       "diff","HEAD","--"],env=environment,stdout=subprocess.PIPE,
                                      stderr=subprocess.PIPE,check=True)
                self.assertEqual(result.stdout,b"")
                self.assertNotEqual(private.read_bytes(),before["index"])
                self.assertEqual(self.immutable_snapshot(case),before)

    def test_full_diff_still_rejects_content_change_without_writing_index_or_configuration(self):
        with tempfile.TemporaryDirectory() as directory:
            case,b,run=self.fixture(directory)
            (case/"tracked.txt").write_text("changed\n")
            # Match the synthetic status field so the full-diff guard is exercised.
            b["currentCase"]["statusSHA256"]=M.sha(M.B.git(case,"status","--porcelain=v1","--untracked-files=all"))
            before=self.immutable_snapshot(case)
            with mock.patch.object(M,"CASE",case),self.assertRaisesRegex(ValueError,"Approved detached clean case"):
                M.verify_case(b)
            self.assertEqual(self.immutable_snapshot(case),before)

    def test_failed_full_diff_does_not_change_parent_environment_config_or_raw_index(self):
        with tempfile.TemporaryDirectory() as directory:
            case,b,run=self.fixture(directory)
            before=self.immutable_snapshot(case);original_git=M.B.git
            def fail_full_diff(directory,*args):
                if args==("-c","diff.autoRefreshIndex=false","diff","HEAD","--"):
                    raise subprocess.CalledProcessError(128,["git","diff","HEAD","--"],stderr=b"fixture failure")
                return original_git(directory,*args)
            with mock.patch.object(M,"CASE",case),mock.patch.object(M,"git",side_effect=fail_full_diff):
                with self.assertRaises(subprocess.CalledProcessError):M.verify_case(b)
            self.assertEqual(self.immutable_snapshot(case),before)

if __name__=="__main__":
    if platform.system()!="Linux" or os.environ.get("GITHUB_ACTIONS")!="true":
        raise SystemExit("These synthetic guards run only in Linux GitHub Actions.")
    unittest.main()
