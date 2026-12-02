#!/usr/bin/env python3
"""Cold transport recovery of the already-approved V10 boundary; never submits native work."""
import argparse, hashlib, importlib.util, io, json, os, pathlib, re, sqlite3, stat, subprocess, sys, zipfile
HERE = pathlib.Path(__file__).resolve().parent
VENDOR_SHA256 = "2935e9a7fb2c4cbfa6c446c133a08c0ef2b57b69e4a553074d5f3a34cf566823"
vendor = HERE / "sol-native-rehost-v10-qualified.py"
if vendor.is_symlink() or not vendor.is_file() or hashlib.sha256(vendor.read_bytes()).hexdigest() != VENDOR_SHA256:
    raise SystemExit("The exact qualified V10 primitive source is required.")
spec = importlib.util.spec_from_file_location("sol_qualified_v10", vendor)
B = importlib.util.module_from_spec(spec)
spec.loader.exec_module(B)
need, sha, now, encoded, parse, relative, regular, read, write_new, git, ledger = (
    B.need, B.sha, B.now, B.encoded, B.parse, B.relative, B.regular, B.read, B.write_new, B.git, B.ledger)
ROOT, CASE, RUNTIME = B.ROOT, B.CASE, B.RUNTIME
SID, PROJECT, REV, TREE, CASE_HEAD, CASE_TREE = B.SID, B.PROJECT, B.REV, B.TREE, B.CASE_HEAD, B.CASE_TREE
BRANCH = "sol-v10-transport"
SOURCE_HOST = {"runID":46811122274,"jobID":143221740085,"attempt":1}
HISTORICAL_HOST = {"runID":46773168140,"jobID":143091863607,"attempt":1}
COHORT_SHA256 = "9c52a321c0835e1dfec1a71f321b7bb7ba468a524c98ce94a10b60f2b9677690"
SOURCE_MAP_SHA256 = "a1c5a1bcedbaad062e5c267a7dc546e4a93cee189c5c47989f62a7a3d3de9fb2"
INDEX_SHA256 = "5a2de6ab3569b885513bfabdf3d3b27549c155b4dc000979861b5af51c15e98c"
REFS_SHA256 = "d7449c15a1a0656f252ce2f57627279023e4ae608defef42b23236b522af6b66"
EMPTY_SHA256 = hashlib.sha256(b"").hexdigest()
CONFIG_SHA256 = "a06c7f0f010baf6609b475724ae1e9e2840e0d02e2309a8cef7dcb53293a3ede"
NEW_ARM = "arm-9c59528e87ffa04cd249a27ec150be3d"
NEW_CHILD = "ses_maestro_dispatch_14d96c8159328216204d35704bd7a4622ddecefe3bb16c0cbb80eff8fedc0e78"
COMPLETION_REL = "data/orchestra/maestro-arsenal/a848c24c22da392198b9cb537cd54580281ff97a4b7eb54ff50edecf52f81558/" + PROJECT + "/completion"
SUPPLEMENT_NAME = "recovery-r11/supplement-manifest.json"
PINS = json.loads(r'''{"sourceHost":{"attempt":1,"jobID":143221740085,"runID":46811122274},"sessions":[{"encoding":"canonical-json-array-id-seq-type-raw-data-lf","eventCount":7448,"head":7447,"headEventID":"evt_235d015870018PHKe6O45yDsCe","headRawDataSHA256":"17b85540a0156f757a06bd99d184e86553825fd53fea1131b40c7a7e5bd608aa","headType":"session.next.step.ended.2","id":"ses_ddcdd167effe1eV28PIu3oGtEJ","rawEventsSHA256":"1ad06d8f0ba382a09a096ff49539eb5e65269c6c6fce24ffa829b3721a4bcd20","sealHash":"76f95a1a08417c0a1be781e724e25118ca4dfbb79e7e737960f277f2ea96271a"},{"encoding":"canonical-json-array-id-seq-type-raw-data-lf","eventCount":39,"head":38,"headEventID":"evt_2339a9c19001J0D6xo2INx7W1o","headRawDataSHA256":"ed0c7934b407d230c279655a4a79e11fc09ed96a6a809cf67958360decec46a8","headType":"session.next.step.failed.2","id":"ses_maestro_dispatch_f66b49765674129ba3f2e23d368b3a0b6717c9b735f11ef6d95972420d465a5f","rawEventsSHA256":"962a6d041f74d5687946996c42c2f37aa846bba3dea93c85ca7786ad05c9d29b","sealHash":"271de50e141312bb60c11d804eaa66409318c538e2f0bb4f322548cd93b12f31"},{"encoding":"canonical-json-array-id-seq-type-raw-data-lf","eventCount":126,"head":125,"headEventID":"evt_234a6b9b4001ZHqQihNuCmYqjX","headRawDataSHA256":"3ff02079f0a0c7b1fa9f942576c4ae2e3ffcd1d2cf29f214609b9ba12e4440c7","headType":"session.next.step.failed.2","id":"ses_maestro_dispatch_ea8350e12bc52d92e82e1292aedc3efb308571a7a00189059c321149e5046744","rawEventsSHA256":"1f40d25f1d3e4af368a712f519984a438448128bb83eead5c56b656fa7434411","sealHash":"27884e329376c018d7c02692dd2c1c9d917bc0538c78f96d59f72a1180ef929b"}],"nativeEvidence":[{"id":"evt_maestro_plan_revision_a1faf4f63f5fd5d5c1078ee440770361966820e6a504ac92182a2c9828bcc701","rawDataSHA256":"9d32167d6b238c7fe154533bc55f3c68656a367bb41ec04c7000c16ff60706e5","seq":7284,"type":"maestro.plan_revision.recorded.3"},{"id":"evt_maestro_context_780a5fd5905c6a6ac869252abac972a62f5849463070aa5b31dd8b75cd928587","rawDataSHA256":"31729894de1060097541859405ad92462353a0a55edb574416e676615e5eacb1","seq":7297,"type":"maestro.context.recorded.2"},{"id":"evt_maestro_validation_1073f598c7957260d0bfcde861f923b9188ba883e451468bdf7cd5de81f0ffc0","rawDataSHA256":"ca372e0959e4ac399bd124bb7e128b1108b14132d2aadf5ff17d7fbccc3f084a","seq":7318,"type":"maestro.validation.recorded.3"},{"id":"evt_maestro_review_4e336eec7b55bae0857aeaebd100c05153c0168ee6ecaaaea9305fad75f01bc7","rawDataSHA256":"25977ad43aea7453221178f40dc3579be018809b4f410fbbdeb4eb8254c1320c","seq":7339,"type":"maestro.review.received.2"},{"id":"evt_maestro_approval_presentation_1561eec23051af59921a3452535c6d284de43f011f6b365e8dbacebbfa83a3ce","rawDataSHA256":"8423601518cc3e605ff005d8aeeffe78d7cfbf56dc2caf4399e6a17f9e6024ae","seq":7374,"type":"maestro.approval.presented.1"},{"id":"evt_235c8146f001VxHd0ls3ofnmT5","rawDataSHA256":"219d68b29b38a4e49929f7bdb24c5dc8eb5162c42f4e63c466e5a01b2cf38fcb","seq":7383,"type":"session.next.step.ended.2"},{"id":"evt_235cf5693001k482UjxwTQsfbP","rawDataSHA256":"8471037fc65ed95c9f9f9d824742e77fe99262dfb21195c83b8073585a2e3350","seq":7384,"type":"session.next.prompt.admitted.1"},{"id":"evt_maestro_approval_decision_4b5223ec294a896dffe9ba1815372a88576f4cac5ce8814e5ce7a53a62680ef5","rawDataSHA256":"597c03c49b6026447292aae69e4f6f5f3f956fb6a273236fcda41baee82c02d2","seq":7395,"type":"maestro.approval.decided.1"},{"id":"evt_maestro_authorization_55512d65b98297afb0f21fd33c31345a5bf750f14504a167768eec40a4a57e88","rawDataSHA256":"4de73e5b038d91baf8791810cee742bd0ced35fa635ce71e6c0d64d97295418e","seq":7406,"type":"maestro.authorization.granted.1"},{"id":"evt_235cfe815001V36jmjtDHr06QH","rawDataSHA256":"e8f32580e486e934c7284631907d9197401b74a22ca062d593e904be14efa966","seq":7437,"type":"session.next.tool.called.1"},{"id":"evt_235cfe8510018tIQ0UEWPGSlhV","rawDataSHA256":"e4dd5986baae3cbd08d30dbe0705ebd88b6459f86676ead8258d4b82bc46e204","seq":7440,"type":"session.next.tool.failed.1"},{"id":"evt_235d015870018PHKe6O45yDsCe","rawDataSHA256":"17b85540a0156f757a06bd99d184e86553825fd53fea1131b40c7a7e5bd608aa","seq":7447,"type":"session.next.step.ended.2"}],"pairedFiles":{"authoring.sqlite3":{"bytes":651264,"sha256":"971d02b2922fe41fb74681e6f88158b0d7313f052433a98b244726fc5dca9a28"},"orchestra.sqlite":{"bytes":940437504,"sha256":"e399eb460d859829714f6a2b141c12aef9378cd1c979147abc0f39f6123d69f7"}},"supplement":[{"destination":"/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/sol-c6-46811122274-143221740085-1-8c1081d497afb53d.readback.json","destinationRelative":"data/orchestra/tool-output/sol-c6-46811122274-143221740085-1-8c1081d497afb53d.readback.json","destinationClass":"root-relative","role":"preserved-c6-document","mode":256,"bytes":12047,"sha256":"8c1081d497afb53d6374061e4022a575b5042dd8c5200456c60cf132c69abbfc"},{"destination":"/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/sol-c6-46811122274-143221740085-1-8c1081d497afb53d.attempt.json","destinationRelative":"data/orchestra/tool-output/sol-c6-46811122274-143221740085-1-8c1081d497afb53d.attempt.json","destinationClass":"root-relative","role":"preserved-c6-document","mode":256,"bytes":385,"sha256":"453f762478bad3828fc76b15b7e2575a6f12af0aa4465a3ec7d5e4e7f9a815c0"},{"destination":"/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/sol-c6-46811122274-143221740085-1-8c1081d497afb53d.verify-sol-materialization-case.sh","destinationRelative":"data/orchestra/tool-output/sol-c6-46811122274-143221740085-1-8c1081d497afb53d.verify-sol-materialization-case.sh","destinationClass":"root-relative","role":"preserved-c6-document","mode":256,"bytes":15664,"sha256":"b77d34c80b4bbb77d56860ee8e7be9e0c253a86847908f00593c7b1abef44cca"},{"destination":"/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/sol-c6-46811122274-143221740085-1-8c1081d497afb53d.verify-sol-materialization.ts","destinationRelative":"data/orchestra/tool-output/sol-c6-46811122274-143221740085-1-8c1081d497afb53d.verify-sol-materialization.ts","destinationClass":"root-relative","role":"preserved-c6-document","mode":256,"bytes":23802,"sha256":"b0e728628af58761ca6b4ac00f650384e1a1695bc8ebefe8265c94f271f27557"},{"destination":"/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/sol-c6-46811122274-143221740085-1-8c1081d497afb53d.verify-sol-workflow-catalog.ts","destinationRelative":"data/orchestra/tool-output/sol-c6-46811122274-143221740085-1-8c1081d497afb53d.verify-sol-workflow-catalog.ts","destinationClass":"root-relative","role":"preserved-c6-document","mode":256,"bytes":9957,"sha256":"f00f47a5ee17eedebe074769c2d72841342f9cdf817efedb3fcbe47ba46d63bb"},{"destination":"/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/sol-c6-46811122274-143221740085-1-8c1081d497afb53d.verify-sol-materialization-artifact.py","destinationRelative":"data/orchestra/tool-output/sol-c6-46811122274-143221740085-1-8c1081d497afb53d.verify-sol-materialization-artifact.py","destinationClass":"root-relative","role":"preserved-c6-document","mode":256,"bytes":2087,"sha256":"d8faae79aa2dc650de66dd09b2cc21cd27b70136f075e7c7c8c5410a70096883"},{"destination":"/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/sol-c6-46811122274-143221740085-1-8c1081d497afb53d.manifest.json","destinationRelative":"data/orchestra/tool-output/sol-c6-46811122274-143221740085-1-8c1081d497afb53d.manifest.json","destinationClass":"root-relative","role":"preserved-c6-document","mode":256,"bytes":5461,"sha256":"96357d4a41d576a971a321b0cc87fdc91c909ece74a040de04003c647fb77e11"},{"destination":"/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/sol-c6-v10-46811122274-143221740085-1-8c1081d497afb53d.readable.json","destinationRelative":"data/orchestra/tool-output/sol-c6-v10-46811122274-143221740085-1-8c1081d497afb53d.readable.json","destinationClass":"root-relative","role":"preserved-c6-document","mode":256,"bytes":13541,"sha256":"d587b68a9ed8aee8112a1e6f6523767172fb0383dcde3750ca1f92dc0dad7d2f"},{"destination":"/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/sol-c6-v10-46811122274-143221740085-1-8c1081d497afb53d.fields.txt","destinationRelative":"data/orchestra/tool-output/sol-c6-v10-46811122274-143221740085-1-8c1081d497afb53d.fields.txt","destinationClass":"root-relative","role":"preserved-c6-document","mode":256,"bytes":25924,"sha256":"dd41bbd13af3497719e218e53f6022ed2f52bb6a0c1b91d34a651b56b5531d60"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/active-review.json","destinationRelative":"operator/active-review.json","destinationClass":"root-relative","role":"active-review-pointer","mode":256,"bytes":410,"sha256":"f4df7364ef41d542ad36015518bcad2cf0559f775e60115933363c2bc43fdad1"},{"destination":"/home/runner/work/hugr-orchestra/hugr-orchestra/.git/index","destinationRelative":".git/index","destinationClass":"case-relative","role":"captured-case-index","mode":420,"bytes":2149336,"sha256":"5a2de6ab3569b885513bfabdf3d3b27549c155b4dc000979861b5af51c15e98c"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/native-inputs-v10/work-card.txt","destinationRelative":"operator/native-inputs-v10/work-card.txt","destinationClass":"root-relative","role":"preserved-native-input","mode":384,"bytes":51297,"sha256":"56ae8723dc5ad649c61a19017aff723be8a12f93aecf52d19900983c54718e2b"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/native-inputs-v10/preparation-state.json","destinationRelative":"operator/native-inputs-v10/preparation-state.json","destinationClass":"root-relative","role":"preserved-native-input","mode":384,"bytes":281608,"sha256":"95ff8ed9821d3635e67da32c3641a58d1517eee9ba68be95cbb88614185be9c6"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/native-inputs-v10/execution-intent.txt","destinationRelative":"operator/native-inputs-v10/execution-intent.txt","destinationClass":"root-relative","role":"preserved-native-input","mode":384,"bytes":5681,"sha256":"29aca99641d3f1e0829f29b2db3ccb33e84129dd252769a4b401e5abeabdc932"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/native-inputs-v10/frozen-test.ts","destinationRelative":"operator/native-inputs-v10/frozen-test.ts","destinationClass":"root-relative","role":"preserved-native-input","mode":384,"bytes":1995,"sha256":"fb2ca976ab3d85590ed1307ddc24744c85e759b6939cae8b3322f7ea279e509d"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/native-inputs-v10/validation-request-inline.json","destinationRelative":"operator/native-inputs-v10/validation-request-inline.json","destinationClass":"root-relative","role":"preserved-native-input","mode":384,"bytes":55618,"sha256":"a669c175f0c2185fce5e1d1e5bd6504263ade18f17ffdb01f6611086628521ae"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/native-inputs-v10/validation-prompt-inline.txt","destinationRelative":"operator/native-inputs-v10/validation-prompt-inline.txt","destinationClass":"root-relative","role":"preserved-native-input","mode":384,"bytes":54203,"sha256":"d032966350c71777f4c89ec53404a071d08b024501cec30b4ae5d3e704137ac2"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/native-inputs-v10/validation-input.json","destinationRelative":"operator/native-inputs-v10/validation-input.json","destinationClass":"root-relative","role":"preserved-native-input","mode":384,"bytes":53614,"sha256":"694f1fe4840839e0048c85f5f1287ca1286915198cbe13b64a08338a4b08a996"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/native-inputs-v10/review-request-inline.json","destinationRelative":"operator/native-inputs-v10/review-request-inline.json","destinationClass":"root-relative","role":"preserved-native-input","mode":384,"bytes":54417,"sha256":"99faee84e02c72128bcc428939f6f223cb2c60883b55f8da9cd0b441cda3bbbd"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/native-inputs-v10/review-prompt-inline.txt","destinationRelative":"operator/native-inputs-v10/review-prompt-inline.txt","destinationClass":"root-relative","role":"preserved-native-input","mode":384,"bytes":53118,"sha256":"37ff1e4c2e631e75677e93ba9407072e8cceb1c4d63cb90923bbc7e1a326e2ef"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/native-inputs-v10/review-input.json","destinationRelative":"operator/native-inputs-v10/review-input.json","destinationClass":"root-relative","role":"preserved-native-input","mode":384,"bytes":52289,"sha256":"1947b565af0a4005fc4fb73622b60be38dd03ae35f679013f7055c14a5198bb1"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/native-inputs-v10/presentation-request-inline.json","destinationRelative":"operator/native-inputs-v10/presentation-request-inline.json","destinationClass":"root-relative","role":"preserved-native-input","mode":384,"bytes":10791,"sha256":"327d6df2c94f1bea9e8363208ce3924c92c7095aef438f6d97dad77996955b0c"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/native-inputs-v10/presentation-prompt-inline.txt","destinationRelative":"operator/native-inputs-v10/presentation-prompt-inline.txt","destinationClass":"root-relative","role":"preserved-native-input","mode":384,"bytes":10384,"sha256":"f886613d89146e5f237f9357619750f106175664329a2a020682d4e66e9a2d18"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/native-inputs-v10/presentation-input.json","destinationRelative":"operator/native-inputs-v10/presentation-input.json","destinationClass":"root-relative","role":"preserved-native-input","mode":384,"bytes":8040,"sha256":"e600a18e3d74c16ccd7af65fcfc3d6d90fd750cc0ebda11d0bf9600b08b9f4c8"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/native-revision-v10/plan-input.json","destinationRelative":"operator/native-revision-v10/plan-input.json","destinationClass":"root-relative","role":"preserved-native-plan-input","mode":384,"bytes":62303,"sha256":"da560f16351dbdf4c498aa013fe8d55b6741ea57620a1e9afb712e09b94f1287"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/native-revision-v10/runtime-authority-binding.json","destinationRelative":"operator/native-revision-v10/runtime-authority-binding.json","destinationClass":"root-relative","role":"preserved-native-plan-input","mode":384,"bytes":3934,"sha256":"67be4d7b392e3402f36405f438a2f203679c5f813d89a265ec467c9db4ef5b11"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/native-revision-v10/runtime-delta-binding.json","destinationRelative":"operator/native-revision-v10/runtime-delta-binding.json","destinationClass":"root-relative","role":"preserved-native-plan-input","mode":384,"bytes":89308,"sha256":"187860e68592163da66e338c40ded5a96d4eab92d6a725bbd0cfcd0dca03b833"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/native-revision-v10/historical-readable-binding.json","destinationRelative":"operator/native-revision-v10/historical-readable-binding.json","destinationClass":"root-relative","role":"preserved-native-plan-input","mode":384,"bytes":157628,"sha256":"661fedcf6567c6e064b4691524e9b80dee19a60820c537f8902750e5b1e89694"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/native-revision-v10/maestro-plan-context-request.json","destinationRelative":"operator/native-revision-v10/maestro-plan-context-request.json","destinationClass":"root-relative","role":"preserved-native-plan-input","mode":384,"bytes":81271,"sha256":"cb084bc2b36cc8209c1f2c1bd2a6b41bff55a45837377df09b996f029e8bdcdf"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/native-revision-v10/maestro-plan-context-prompt.txt","destinationRelative":"operator/native-revision-v10/maestro-plan-context-prompt.txt","destinationClass":"root-relative","role":"preserved-native-plan-input","mode":384,"bytes":79118,"sha256":"b45aa078080c50f9e641ac8d324a75a38e07bfc9cc240caba2d303f49cf8e6af"},{"destination":"/home/runner/work/_temp/sol-native-recovery/operator/active-review-v9-before-v10.json","destinationRelative":"operator/active-review-v9-before-v10.json","destinationClass":"root-relative","role":"historical-pointer-backup","mode":256,"bytes":409,"sha256":"b7f3e6a3f48dee495ea1c97585f5f5ab1e75b74f4267cb18044ac21f3a00ac0f"}],"historicalArms":[{"token":"arm-af0518570b1bd29c3575c7bd948fd2a9","state":null,"stateFileAbsent":true,"position":"acceptance.verify","ledger":{"entries":6,"finalEvent":"workflow-disposition","headHMAC":"4a83168d7401dd345552fb9e918ab2ddfad60c190824101f80d97c21f5227e4a","headSequence":5,"verified":true}},{"token":"arm-e83a7339a5cc27d800e9ea1ab1349f47","state":"awaiting-human","stateFileAbsent":false,"position":"candidate.prepare","ledger":{"entries":6,"finalEvent":"workflow-disposition","headHMAC":"68cfbe56d923b58bc0ffb54b66a7c4194030ab5d0e1c66f2c62445d8aea2be1e","headSequence":5,"verified":true}}]}''')
EXPECTED_RUNTIME_PACK = json.loads(r'''{"destinationRelative":"operator/recovery-r11/runtime-objects/historical-snapshots.pack","sha256":"297a7526b5b629402ac92179d8005e7d93046ecb7844f873c86f80bb10556dd0","bytes":1014156,"packID":"ca7386d28c531bf37efaf386dd2af7b6129534a9","manifest":{"destinationRelative":"operator/recovery-r11/runtime-objects/sourcepack-manifest.json","sha256":"cc0e5b391ec40b80e810a8ea468f02bfa4107bc420ac3142b582508683526042","bytes":6404},"roster":{"destinationRelative":"operator/recovery-r11/runtime-objects/objects-roster.json","sha256":"2f1891a822e0506e8520e80bbda5d9defe86198262ae7aeb921063b3dfdeb4d1","bytes":32218}}''')
SESSION_KEYS = ("id","head","headEventID","eventCount","rawEventsSHA256","encoding","sealHash","headRawDataSHA256")
CURRENT_CASE = {"head":CASE_HEAD,"tree":CASE_TREE,"branch":"DETACHED","indexSHA256":INDEX_SHA256,
                "refsSHA256":REFS_SHA256,"statusSHA256":EMPTY_SHA256,"overlays":[]}
CHECKPOINT = {"sourceKind":"final-artifact","checkpointID":"8a91c4c0c4984ef091f68817d5600e35",
              "zipSHA256":"706e77f6c91abd31ecdb4037821f590ccdc582e73dffcb533708c0baaa72b776",
              "zipBytes":249738455,"credentialCount":9,"artifactID":15589455373,
              "artifactDigest":"f45a7879e8695ee8254f49ca7ac8bada0c8da2f665919a07b09360ddd136879f"}
os.umask(0o077)

def exact_sessions(values):
    need(isinstance(values,list) and len(values)==3 and len({v["id"] for v in values})==3, "The three source Session anchors are required.")
    normalized=[{k:v[k] for k in SESSION_KEYS} for v in values]
    expected=[{k:v[k] for k in SESSION_KEYS} for v in PINS["sessions"]]
    need(sorted(normalized,key=lambda v:v["id"])==sorted(expected,key=lambda v:v["id"]), "Final V10 Session fingerprints differ.")
    for value in values:
        if "headType" in value:
            need(value["headType"]==next(v["headType"] for v in PINS["sessions"] if v["id"]==value["id"]), "Source terminal event type differs.")
    return normalized

def validate_runtime_objects(value):
    need(isinstance(value,dict) and set(value)=={"bundles","packs","requiredBlobs","provenanceSHA256"}, "Explicit runtime-object recovery binding required.")
    need(value["provenanceSHA256"]==EXPECTED_RUNTIME_PACK["manifest"]["sha256"] and value["packs"]==[EXPECTED_RUNTIME_PACK], "Exact historical runtime snapshot sourcepack is required.")
    bundles=value["bundles"]
    need(isinstance(bundles,list) and len(bundles)<=8, "Runtime-object bundle roster exceeds its boundary.")
    paths=set()
    for item in bundles:
        rel=item["destinationRelative"]
        need(re.fullmatch(r"operator/recovery-r11/runtime-objects/[A-Za-z0-9._-]+\.bundle",rel) is not None
             and rel not in paths and B.valid_sha(item["sha256"]) and type(item["bytes"]) is int
             and 0<item["bytes"]<=B.MAX_ARCHIVE, "Invalid runtime-object bundle descriptor.")
        paths.add(rel)
    blobs=value["requiredBlobs"]
    need(isinstance(blobs,list) and len(blobs)<=512 and len({(v["commit"],v["path"]) for v in blobs})==len(blobs), "Runtime-object blob roster differs.")
    for item in blobs:
        need(B.OID.fullmatch(item["commit"]) and B.OID.fullmatch(item["blob"]), "Invalid source Git identity.")
        relative(item["path"])
    return value

def validate_binding(b):
    need(b.get("schema")=="sol-transport-recovery-binding-r11" and b.get("sourceHost")==SOURCE_HOST, "Wrong final V10 source host.")
    need(b.get("parentSessionID")==SID and b.get("projectID")==PROJECT, "Original Session/project differs.")
    need(b.get("runtime")=={"commit":REV,"tree":TREE} and b.get("case")=={"head":CASE_HEAD,"tree":CASE_TREE}, "Runtime or case was repinned.")
    need(type(b.get("nativeInputsPending")) is int and b["nativeInputsPending"]==0, "Source has pending native inputs.")
    exact_sessions(b["boundary"]["sessions"])
    need(b["nativeEvidence"]==PINS["nativeEvidence"], "The approved V10 native evidence pins differ.")
    need(b["pairedFiles"]==PINS["pairedFiles"], "Paired final native database pins differ.")
    need(b["currentCase"]==CURRENT_CASE, "The approved detached clean case or captured index differs.")
    for key,value in CHECKPOINT.items():
        need(b["pairedCheckpoint"].get(key)==value, "The real final paired checkpoint binding differs: "+key)
    c=b["cohort"]
    need(c.get("sourceHost")==HISTORICAL_HOST and c.get("manifestSHA256")==COHORT_SHA256,
         "Historical filesystem cohort was relabeled.")
    need(B.valid_sha(c["cipherSHA256"]) and type(c["cipherBytes"]) is int and c["cipherBytes"]>0, "Historical cohort cipher is unbound.")
    s=b["supplement"]
    need(B.valid_sha(s["manifestSHA256"]) and type(s["manifestBytes"]) is int and 0<s["manifestBytes"]<=8*1024*1024
         and s["sourceMapSHA256"]==SOURCE_MAP_SHA256 and type(s["entryCount"]) is int, "Approved V10 byte recovery supplement is unbound.")
    a=b["installationArchive"]
    need(B.valid_sha(a["sha256"]) and type(a["bytes"]) is int and 0<a["bytes"]<=B.MAX_ARCHIVE
         and type(a["entries"]) is int and a["entries"]>218, "Composed archive is unbound.")
    for k in ("cipherSHA256","cipherBytes"):
        need(k in a, "Encrypted composed archive binding is missing.")
    need(B.valid_sha(a["cipherSHA256"]) and type(a["cipherBytes"]) is int and a["cipherBytes"]>0, "Composed archive encryption binding differs.")
    config=b["configuration"]
    need(config["sha256"]==CONFIG_SHA256 and config["paths"]==[str(ROOT/"operator/orchestra.json"),str(ROOT/"config/orchestra/orchestra.json")],
         "Current approved configuration differs.")
    need(config["judge"]=={"backend":"orchestra","providerID":"xai","model":"grok-4.7","credentialID":B.CREDENTIAL_ID,
                          "maxTokens":32768,"votes":1,"variant":None}, "Current judge route differs.")
    need(sorted(b["arms"],key=lambda v:v["token"])==sorted(PINS["historicalArms"],key=lambda v:v["token"]),
         "Historical arm or ledger facts differ.")
    candidate=b["candidate"]
    need(candidate["commit"]==B.CANDIDATE and candidate["tree"]==B.RESULT_TREE and candidate["path"]==B.CANDIDATE_PATH
         and candidate["diagnosticStatus"]=="FAIL"
         and candidate["attestationSHA256"]=="be75c4b810966d7ff16f25d94d292cb6cdb99381d5fb9ac757399c18d01ac296"
         and candidate["diagnosticLogSHA256"]=="8213954c4b3d001fadae5f76e06a242988310d6eb09e61cd1860be67b56c37e5",
         "The failed V9 candidate was altered or relabeled.")
    sym=b["gitSymbolicRefs"]
    need(isinstance(sym,list) and len({v["name"] for v in sym})==len(sym)
         and all(set(v)=={"name","target"} and re.fullmatch(r"refs/[A-Za-z0-9._/-]+",v["name"])
                 and re.fullmatch(r"refs/[A-Za-z0-9._/-]+",v["target"]) for v in sym), "Unsafe symbolic refs.")
    validate_runtime_objects(b["runtimeObjects"])
    need(s["entryCount"]==len(PINS["supplement"])+len(b["runtimeObjects"]["bundles"])+3*len(b["runtimeObjects"]["packs"]), "Supplement roster length differs.")
    return b

def host(args):
    need(args.run>0 and args.job>0 and args.attempt>0 and B.OID.fullmatch(args.workflow_source) and args.branch==BRANCH,
         "Actual transport host identity differs.")
    need(ROOT.resolve(strict=True)==ROOT and CASE.resolve(strict=True)==CASE, "Recovery roots contain aliases or symlinks.")
    need(git(RUNTIME,"rev-parse","HEAD").decode().strip()==REV and git(RUNTIME,"rev-parse","HEAD^{tree}").decode().strip()==TREE,
         "Installed runtime pin differs.")
    need(read(ROOT/"operator/actions-job-id").decode().strip()==str(args.job), "Actual Actions job marker differs.")
    expected={"runID":args.run,"attempt":args.attempt,"workflowSource":args.workflow_source,"branch":args.branch}
    need(parse(read(ROOT/"operator/execution-source.json"))==expected, "Installed workflow execution identity differs.")
    return {**expected,"jobID":args.job}

def binding(args):
    value=read(ROOT/"operator/rehost-binding-r11.json",2*1024*1024)
    need(sha(value)==args.binding_sha256, "Pinned transport recovery binding differs.")
    return validate_binding(parse(value))

def cold():
    B.cold()
    for rel in ("operator/recovery-r11-install-attempt.json","operator/current-private-state-restored-r11.json"):
        need(not (ROOT/rel).exists() and not (ROOT/rel).is_symlink(), "Previous restoration outcome requires reconciliation.")

def base_target(entry,b):
    # These old bytes are retained as history; they are never installed over approved V10 case state.
    if entry["destinationClass"]=="case-relative" or entry.get("sourcePath")==str(ROOT/"operator/active-review.json"):
        relative(entry["name"])
        return ROOT/"operator/recovery-r11/historical-files"/entry["name"]
    return B.target(entry,b)

def supplement_target(entry,b):
    cls=entry["destinationClass"];rel=entry["destinationRelative"];relative(rel)
    if cls=="case-relative":
        need(rel==".git/index" and entry["role"]=="captured-case-index", "Only the captured approved index is replaceable.")
        destination=CASE/rel
    else:
        need(cls=="root-relative", "Unknown supplement destination class.")
        destination=ROOT/rel
    need(entry["destination"]==str(destination), "Supplement canonical destination differs.")
    return destination

def validate_supplement(m,b):
    need(m.get("schema")=="sol-approved-v10-byte-recovery-r11"
         and m.get("sourceExecutionHost")==SOURCE_HOST and m.get("sourceCheckpointID")==CHECKPOINT["checkpointID"]
         and m.get("historicalCohortManifestSHA256")==COHORT_SHA256, "Supplement source facts differ.")
    for key,wanted in (("sourcePreparationOnly",True),("nativeEventsCreated",False),("nativePermissionsChanged",False),
                       ("testsExecuted",False),("sourceFilesystemCaptureClaimed",False)):
        need(m.get(key) is wanted, "Supplement attribution differs: "+key)
    expected={v["destination"]:v for v in PINS["supplement"]}
    for item in b["runtimeObjects"]["bundles"]:
        rel=item["destinationRelative"];destination=str(ROOT/rel)
        expected[destination]={"destination":destination,"destinationRelative":rel,"destinationClass":"root-relative",
                               "role":"runtime-object-bundle","mode":0o400,"bytes":item["bytes"],"sha256":item["sha256"]}
    for pack in b["runtimeObjects"]["packs"]:
        for descriptor,role in ((pack,"runtime-object-pack"),(pack["manifest"],"runtime-object-manifest"),(pack["roster"],"runtime-object-roster")):
            rel=descriptor["destinationRelative"];destination=str(ROOT/rel)
            expected[destination]={"destination":destination,"destinationRelative":rel,"destinationClass":"root-relative",
                                   "role":role,"mode":0o400,"bytes":descriptor["bytes"],"sha256":descriptor["sha256"]}
    entries=m["entries"]
    need(isinstance(entries,list) and len(entries)==len(expected)==b["supplement"]["entryCount"], "Supplement roster differs.")
    need(len({v["name"] for v in entries})==len(entries) and len({v["destination"] for v in entries})==len(entries),
         "Duplicate supplement source or target.")
    for e in entries:
        need(re.fullmatch(r"recovery-r11/entries/[0-9]{3}",e["name"]) is not None, "Unbounded supplement archive name.")
        need(e["destination"] in expected, "Supplement writes outside the exact reviewed roster.")
        for key,value in expected[e["destination"]].items():
            need(e.get(key)==value, "Supplement descriptor differs: "+key)
        need(e.get("source",{}).get("kind") in ("local-source-copy","historical-cohort-member-copy","deterministic-byte-recovery",
                                                "verified-runtime-object-bundle"), "Missing recoverable source provenance.")
        supplement_target(e,b)
    return entries

def validate_historical_manifest(m,b):
    need(m.get("schema")=="sol-current-private-filesystem-cohort-v9" and m.get("sourceHost")==HISTORICAL_HOST
         and m.get("host")==HISTORICAL_HOST, "The original filesystem cohort lost its V9 attribution.")
    need(m.get("sessionID")==SID and m.get("projectID")==PROJECT and m.get("runtime")==b["runtime"], "Historical cohort scope differs.")
    need(m["case"]["head"]==CASE_HEAD and m["case"]["tree"]==CASE_TREE and m["case"]["directory"]==str(CASE), "Historical case pin differs.")
    need(m["boundary"]["pendingInputs"]==0 and m["configSHA256"]==CONFIG_SHA256
         and m["nativeMutation"] is False and m["qualificationComplete"] is False, "Historical cohort facts differ.")
    need(m["git"]["case"]["state"]["refsSHA256"]==REFS_SHA256 and m["git"]["case"]["symbolicRefs"]==b["gitSymbolicRefs"],
         "Historical ref source differs.")
    for arm in b["arms"]:
        source=m["arms"][arm["token"]]
        need(all(source[k]==arm[k] for k in ("state","stateFileAbsent","position")) and m["ledgers"][arm["token"]]==arm["ledger"],
             "Historical arm bytes do not support the selected source facts.")
    entries=m["entries"]
    need(len(entries)==218 and len({e["name"] for e in entries})==len(entries), "Historical cohort member roster differs.")
    return entries

def archive_payload(raw,b):
    need(len(raw)==b["installationArchive"]["bytes"] and sha(raw)==b["installationArchive"]["sha256"], "Composed archive bytes differ.")
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        infos=z.infolist();names=[x.filename for x in infos]
        need(len(names)==len(set(names))==b["installationArchive"]["entries"], "Archive contains duplicate or unexpected member count.")
        need(sum(x.file_size for x in infos)<=B.MAX_ARCHIVE and all(0<=x.file_size<=B.MAX_ARCHIVE for x in infos), "Archive expands outside its bound.")
        for x in infos:
            relative(x.filename)
            need(not x.is_dir() and not stat.S_ISLNK(x.external_attr>>16) and not x.flag_bits&1, "Unsafe archive entry type.")
        original=z.read("manifest.json")
        need(sha(original)==COHORT_SHA256, "Historical manifest bytes were changed.")
        historical=parse(original);base_entries=validate_historical_manifest(historical,b)
        supplement_raw=z.read(SUPPLEMENT_NAME)
        need(len(supplement_raw)==b["supplement"]["manifestBytes"] and sha(supplement_raw)==b["supplement"]["manifestSHA256"],
             "Supplement manifest bytes differ.")
        supplement=parse(supplement_raw);extra_entries=validate_supplement(supplement,b)
        need(set(names)=={"manifest.json",SUPPLEMENT_NAME}|{e["name"] for e in base_entries+extra_entries}, "Archive contains unreviewed members.")
        targets={};values={}
        for e in base_entries+extra_entries:
            value=z.read(e["name"])
            need(len(value)==e["bytes"] and sha(value)==e["sha256"], "Preserved member bytes differ.")
            need(type(e["mode"]) is int and 0<=e["mode"]<=0o777 and not e["mode"]&0o022, "Unsafe restored mode.")
            destination=base_target(e,b) if e in base_entries else supplement_target(e,b)
            need(str(destination) not in targets, "Duplicate restoration target.")
            targets[str(destination)]=(e,destination,value);values[e["name"]]=value
        # Verify two genuine preserved HMAC ledgers before creating any host file.
        key_entry=B.role(base_entries,"relay-ledger-key");key=values[key_entry["name"]]
        for arm in b["arms"]:
            candidates=[e for e in base_entries if e.get("armToken")==arm["token"] and e.get("armRelative")=="ledger.jsonl"]
            need(len(candidates)==1 and ledger(key,values[candidates[0]["name"]],arm["ledger"])==arm["ledger"], "Historical HMAC ledger differs.")
        del key
        att_entry=B.role(base_entries,"candidate-attestation");att=parse(values[att_entry["name"]])
        need(att["status"]=="FAIL" and att["commit"]==B.CANDIDATE and att["tree"]==B.RESULT_TREE
             and att["diagnostic"]["returnCode"]==1, "Historical candidate is not the exact failed diagnostic.")
        return {"original":original,"historical":historical,"supplementRaw":supplement_raw,"supplement":supplement,
                "baseEntries":base_entries,"extraEntries":extra_entries,"targets":targets,"values":values}

def stable_file_record(path):
    before=regular(path);digest=hashlib.sha256()
    with path.open("rb") as stream:
        first=os.fstat(stream.fileno())
        for block in iter(lambda:stream.read(1024*1024),b""):digest.update(block)
        last=os.fstat(stream.fileno())
    need((before.st_ino,before.st_size,before.st_mtime_ns)==(first.st_ino,first.st_size,first.st_mtime_ns)
         ==(last.st_ino,last.st_size,last.st_mtime_ns), "File changed during hash.")
    return {"bytes":last.st_size,"sha256":digest.hexdigest()}

def verify_restored_files(b):
    original=read(ROOT/"operator/recovery-r11/cohort-manifest.private.json",8*1024*1024)
    supplement_raw=read(ROOT/"operator/recovery-r11/supplement-manifest.private.json",8*1024*1024)
    need(sha(original)==COHORT_SHA256 and sha(supplement_raw)==b["supplement"]["manifestSHA256"], "Restored provenance bytes differ.")
    historical=parse(original);supplement=parse(supplement_raw)
    base_entries=validate_historical_manifest(historical,b);extra_entries=validate_supplement(supplement,b)
    destinations=set()
    for entry in base_entries+extra_entries:
        path=base_target(entry,b) if entry in base_entries else supplement_target(entry,b)
        need(str(path) not in destinations, "Duplicate materialized path.");destinations.add(str(path))
        need(stable_file_record(path)=={"bytes":entry["bytes"],"sha256":entry["sha256"]}
             and stat.S_IMODE(path.stat().st_mode)==entry["mode"], "Materialized recovery source changed.")
    return {"historicalManifestSHA256":COHORT_SHA256,"historicalEntriesVerified":len(base_entries),
            "supplementManifestSHA256":b["supplement"]["manifestSHA256"],"supplementEntriesVerified":len(extra_entries)}

# Compatibility name used by the separately reviewed credential adapter; verification only.
def verify_cohort_files(b):
    return verify_restored_files(b)

def verify_case(b):
    index=sha(read(CASE/".git/index"))
    branch=git(CASE,"rev-parse","--abbrev-ref","HEAD").decode().strip()
    actual={"head":git(CASE,"rev-parse","HEAD").decode().strip(),"tree":git(CASE,"rev-parse","HEAD^{tree}").decode().strip(),
            "branch":"DETACHED" if branch=="HEAD" else branch,"indexSHA256":index,
            "refsSHA256":sha(git(CASE,"show-ref","--head")),
            "statusSHA256":sha(git(CASE,"status","--porcelain=v1","--untracked-files=all")),"overlays":[]}
    need(actual==b["currentCase"] and git(CASE,"-c","diff.autoRefreshIndex=false","diff","HEAD","--")==b"", "Approved detached clean case evidence differs.")
    symbolic=[]
    for line in git(CASE,"for-each-ref","--format=%(refname)\t%(symref)").decode().splitlines():
        name,_,target=line.partition("\t")
        if target:symbolic.append({"name":name,"target":target})
    need(symbolic==b["gitSymbolicRefs"], "Recovered symbolic refs differ.")
    need(sha(read(CASE/".git/index"))==index, "Readback changed the recovered raw index.")
    return actual

def verify_new_arm_absent():
    relay=ROOT/"data/orchestra/relay"/PROJECT/"arms"/NEW_ARM
    paths=[relay,ROOT/COMPLETION_REL/(NEW_ARM+".json"),ROOT/COMPLETION_REL/(NEW_ARM+".json.lock")]
    need(all(not p.exists() and not p.is_symlink() for p in paths), "The approved V10 arm already has filesystem state.")
    need(not list((ROOT/COMPLETION_REL).glob("."+NEW_ARM+"-*.tmp")), "The approved V10 arm has an uncertain temporary state.")
    return {"token":NEW_ARM,"relayStateAbsent":True,"completionStateAbsent":True,"lockAbsent":True,"temporaryStateAbsent":True}

def verify_arms(b):
    key=read(ROOT/"data/orchestra/relay"/PROJECT/"ledger.key",4096);observed=[]
    for arm in b["arms"]:
        directory=ROOT/"data/orchestra/relay"/PROJECT/"arms"/arm["token"]
        state=directory/"state"
        need((not state.exists())==arm["stateFileAbsent"] and not state.is_symlink(), "Historical arm state presence differs.")
        if not arm["stateFileAbsent"]:need(read(state).decode().strip()==arm["state"], "Historical arm state differs.")
        need(read(directory/"position").decode().strip()==arm["position"], "Historical arm position differs.")
        checked=ledger(key,read(directory/"ledger.jsonl"),arm["ledger"])
        need(checked==arm["ledger"], "Historical arm ledger differs.")
        observed.append({**arm,"ledger":checked})
    del key
    return observed

def runtime_pack_sources(pack):
    values={}
    for name,descriptor in (("pack",pack),("manifest",pack["manifest"]),("roster",pack["roster"])):
        raw=read(ROOT/descriptor["destinationRelative"],50*1024*1024)
        need(len(raw)==descriptor["bytes"] and sha(raw)==descriptor["sha256"], "Historical snapshot sourcepack bytes differ.")
        values[name]=raw
    raw=values["pack"];manifest=parse(values["manifest"]);roster=parse(values["roster"])
    need(raw[:4]==b"PACK" and int.from_bytes(raw[4:8],"big")==2 and int.from_bytes(raw[8:12],"big")==282
         and raw[-20:].hex()==pack["packID"] and hashlib.sha1(raw[:-20]).hexdigest()==pack["packID"],
         "Historical pack framing or trailer differs.")
    need(manifest["schema"]=="sol-qualified-snapshot-object-sourcepack-v10" and manifest["pack"]["thin"] is False
         and manifest["excludedBase"]=={"commit":REV,"tree":TREE} and manifest["pack"]["sha256"]==pack["sha256"]
         and manifest["objectRoster"]["sha256"]==pack["roster"]["sha256"], "Historical sourcepack metadata differs.")
    need(roster["schema"]=="sol-qualified-snapshot-object-roster-v10" and roster["objectFormat"]=="sha1"
         and roster["excludedBase"]==REV and roster["count"]==282 and len(roster["objects"])==282
         and len({v["oid"] for v in roster["objects"]})==282
         and roster["typeCounts"]=={"tree":105,"commit":6,"blob":171}, "Historical object inventory differs.")
    need(roster["roots"]==[v["commit"] for v in manifest["roots"]], "Historical snapshot roots differ.")
    return raw,manifest,roster

def verify_runtime_pack_objects(pack):
    _,manifest,roster=runtime_pack_sources(pack)
    request=("\n".join(v["oid"] for v in roster["objects"])+"\n").encode()
    result=subprocess.run(["git","--no-optional-locks","--no-replace-objects","-C",str(RUNTIME),
                           "cat-file","--batch-check=%(objectname) %(objecttype) %(objectsize)"],
                          input=request,stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True,timeout=90)
    observed=[]
    for line in result.stdout.decode().splitlines():
        fields=line.split();need(len(fields)==3 and fields[2].isdigit(), "Historical runtime object missing.")
        observed.append({"oid":fields[0],"type":fields[1],"bytes":int(fields[2])})
    need(observed==roster["objects"], "Restored runtime object types or lengths differ.")
    for root in manifest["roots"]:
        raw=git(RUNTIME,"cat-file","commit",root["commit"])
        need(len(raw)==root["commitBytes"] and sha(raw)==root["commitRawSHA256"]
             and git(RUNTIME,"rev-parse",root["commit"]+"^{tree}").decode().strip()==root["tree"],
             "Historical snapshot root bytes/tree differ.")
        parents=git(RUNTIME,"rev-list","--parents","-n","1",root["commit"]).decode().split()
        need(parents==[root["commit"]]+root["parents"], "Historical snapshot parentage differs.")
    git(RUNTIME,"merge-base","--is-ancestor",manifest["commonParent"]["commit"],REV)
    return {"packID":pack["packID"],"objectsVerified":len(observed),"snapshotRootsVerified":len(manifest["roots"]),
            "packSHA256":pack["sha256"],"sourceManifestSHA256":pack["manifest"]["sha256"]}

def import_runtime_packs(b):
    for pack in b["runtimeObjects"]["packs"]:
        raw,_,_=runtime_pack_sources(pack)
        index_path=pathlib.Path(git(RUNTIME,"rev-parse","--path-format=absolute","--git-path","index").decode().strip())
        before={"head":git(RUNTIME,"rev-parse","HEAD"),"refs":git(RUNTIME,"show-ref","--head"),"index":sha(read(index_path))}
        result=subprocess.run(["git","--no-optional-locks","--no-replace-objects","-C",str(RUNTIME),
                               "index-pack","--strict","--stdin"],input=raw,stdout=subprocess.PIPE,stderr=subprocess.PIPE,
                              check=True,timeout=180)
        need(result.stdout.decode().split()[-1]==pack["packID"], "Strict import returned a different pack identity.")
        after={"head":git(RUNTIME,"rev-parse","HEAD"),"refs":git(RUNTIME,"show-ref","--head"),"index":sha(read(index_path))}
        need(after==before, "Object import changed runtime refs, HEAD or index.")
        verify_runtime_pack_objects(pack)

def verify_runtime_objects(b):
    for item in b["runtimeObjects"]["requiredBlobs"]:
        need(git(RUNTIME,"rev-parse",item["commit"]+":"+item["path"]).decode().strip()==item["blob"], "Required historical runtime blob missing or changed.")
    need(git(RUNTIME,"rev-parse","HEAD").decode().strip()==REV
         and git(RUNTIME,"rev-parse","HEAD^{tree}").decode().strip()==TREE
         and git(RUNTIME,"status","--porcelain=v1","--untracked-files=all")==b"", "Runtime object recovery changed runtime files.")
    packs=[verify_runtime_pack_objects(p) for p in b["runtimeObjects"]["packs"]]
    return {"sourcepacks":packs,"requiredBlobsVerified":len(b["runtimeObjects"]["requiredBlobs"]),
            "provenanceSHA256":b["runtimeObjects"]["provenanceSHA256"],"runtimeHeadUnchanged":True}

def fingerprint_session(db,expected):
    rows=db.execute("SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? ORDER BY seq",(expected["id"],)).fetchall()
    need(len(rows)==expected["eventCount"] and [v[1] for v in rows]==list(range(expected["head"]+1)), "Restored native event range differs.")
    digest=hashlib.sha256()
    for eid,seq,kind,data,seal in rows:
        digest.update((json.dumps([eid,seq,kind,data],ensure_ascii=False,separators=(",",":"))+"\n").encode())
    last=rows[-1]
    actual={"id":expected["id"],"head":last[1],"headEventID":last[0],"eventCount":len(rows),
            "rawEventsSHA256":digest.hexdigest(),"encoding":"canonical-json-array-id-seq-type-raw-data-lf",
            "sealHash":last[4],"headRawDataSHA256":sha(last[3].encode())}
    need(actual=={k:expected[k] for k in SESSION_KEYS}, "Restored native raw event bytes or seals differ.")
    need(db.execute("SELECT seq FROM event_sequence WHERE aggregate_id=?",(expected["id"],)).fetchone()==(expected["head"],), "Native sequence counter differs.")
    if "headType" in expected:need(last[2]==expected["headType"], "Native terminal type differs.")
    return actual

def verify_native(b):
    database=ROOT/"orchestra.sqlite"
    authoring=ROOT/"data/orchestra/relay"/PROJECT/"authoring.sqlite3"
    need(stable_file_record(database)==b["pairedFiles"]["orchestra.sqlite"]
         and stable_file_record(authoring)==b["pairedFiles"]["authoring.sqlite3"], "Actual paired database bytes differ before runtime start.")
    db=sqlite3.connect(database.as_uri()+"?mode=ro",uri=True)
    db.execute("PRAGMA query_only=ON");db.execute("BEGIN")
    try:
        need(db.execute("SELECT project_id,directory FROM session WHERE id=?",(SID,)).fetchone()==(PROJECT,str(CASE)), "Native Session location differs.")
        need(db.execute("SELECT COUNT(*) FROM credential").fetchone()[0]==9
             and db.execute("SELECT COUNT(*) FROM credential WHERE value IS NOT ?",("{}",)).fetchone()[0]==0,
             "Nine existing redacted credential identities are required.")
        need(db.execute("SELECT COUNT(*) FROM credential WHERE id=?",(B.CREDENTIAL_ID,)).fetchone()[0]==1, "Existing active credential identity is missing.")
        sessions=[fingerprint_session(db,v) for v in b["boundary"]["sessions"]]
        pending=db.execute("SELECT COUNT(*) FROM session_input WHERE promoted_seq IS NULL").fetchone()[0]
        need(pending==0, "Pending native input prevents restoration.")
        need(db.execute("SELECT COUNT(*) FROM session WHERE id=?",(NEW_CHILD,)).fetchone()[0]==0, "The approved V10 dispatch child already exists.")
        for e in b["nativeEvidence"]:
            row=db.execute("SELECT seq,type,data FROM event WHERE aggregate_id=? AND id=?",(SID,e["id"])).fetchone()
            need(row and row[0]==e["seq"] and row[1]==e["type"] and sha(row[2].encode())==e["rawDataSHA256"], "Approved V10 native fact changed.")
        tail=db.execute("SELECT type,data FROM event WHERE aggregate_id=? AND seq=7447",(SID,)).fetchone()
        need(tail and tail[0]=="session.next.step.ended.2" and parse(tail[1]).get("finish")=="stop", "Final parent is not the preserved idle boundary.")
    finally:db.close()
    with sqlite3.connect(authoring.as_uri()+"?mode=ro",uri=True) as db:
        db.execute("PRAGMA query_only=ON")
        need(db.execute("PRAGMA quick_check").fetchall()==[("ok",)], "Final authoring database is invalid.")
    return {"boundary":{"sessions":sessions},"nativeInputsPending":pending,
            "nativeEvidence":b["nativeEvidence"],"pairedFiles":b["pairedFiles"]}

def state(b,require_database):
    case=verify_case(b);arms=verify_arms(b);absence=verify_new_arm_absent()
    candidate=pathlib.Path(B.CANDIDATE_PATH)
    need(git(candidate,"rev-parse","HEAD").decode().strip()==B.CANDIDATE
         and git(candidate,"rev-parse","HEAD^{tree}").decode().strip()==B.RESULT_TREE
         and git(candidate,"status","--porcelain=v1","--untracked-files=all")==b"", "Failed diagnostic worktree differs.")
    config_path=ROOT/("config/orchestra/orchestra.json" if require_database else "operator/orchestra.json")
    config=read(config_path)
    need(sha(config)==CONFIG_SHA256 and sha(read(ROOT/"operator/orchestra.json"))==CONFIG_SHA256, "Actual current configuration bytes differ.")
    judge=parse(config)["relay"]["judge"]
    need({k:judge.get(k) for k in b["configuration"]["judge"]}==b["configuration"]["judge"]
         and judge["projectID"]==PROJECT and judge["projectDirectory"]==str(CASE), "Actual current judge route differs.")
    result={"currentCase":case,"arms":arms,"absentV10Arm":absence,"configuration":b["configuration"],
            "restoredCohortFiles":verify_restored_files(b),"runtimeObjectRecovery":verify_runtime_objects(b)}
    if require_database:result.update(verify_native(b))
    return result

def install(args,b,identity):
    cold()
    raw=sys.stdin.buffer.read(B.MAX_ARCHIVE+1)
    need(0<len(raw)<=B.MAX_ARCHIVE, "Composed archive exceeds its bound.")
    payload=archive_payload(raw,b)
    entries,extra,values=payload["baseEntries"],payload["extraEntries"],payload["values"]
    targets=payload["targets"]
    refs_raw=values[B.role(entries,"case-refs-snapshot")["name"]]
    need(sha(refs_raw)==REFS_SHA256, "Historical source refs changed.")
    refs={}
    for line in refs_raw.decode().splitlines():
        oid,ref=line.split(" ",1)
        need(B.OID.fullmatch(oid) and (ref=="HEAD" or re.fullmatch(r"refs/[A-Za-z0-9._/-]+",ref)) and ref not in refs,
             "Unsafe preserved Git ref.")
        refs[ref]=oid
    need(refs.pop("HEAD")==CASE_HEAD, "Preserved source HEAD differs.")
    for entry,destination,value in targets.values():
        if entry["role"]=="captured-case-index":regular(destination)
        elif destination.exists() or destination.is_symlink():
            need(entry.get("role")=="effective-config" and read(destination)==value, "Unexpected existing cold recovery target.")
    need(not pathlib.Path(B.CANDIDATE_PATH).exists(), "Historical diagnostic destination is occupied.")
    marker={"schema":"sol-transport-recovery-install-attempt-r11","createdAt":now(),"executionHost":identity,
            "sourceHost":SOURCE_HOST,"historicalCohortSourceHost":HISTORICAL_HOST,"bindingSHA256":args.binding_sha256,
            "installationArchiveSHA256":b["installationArchive"]["sha256"],"nativeInputsCreated":False}
    write_new(ROOT/"operator/recovery-r11-install-attempt.json",encoded(marker),base=ROOT)
    for entry,destination,value in targets.values():
        if entry["role"]=="captured-case-index":continue
        if not destination.exists():write_new(destination,value,entry["mode"],ROOT)
    for role in ("repository-refs-bundle","candidate-bundle"):
        path=base_target(B.role(entries,role),b)
        git(CASE,"bundle","verify",str(path));git(CASE,"bundle","unbundle",str(path))
    for item in b["runtimeObjects"]["bundles"]:
        path=ROOT/item["destinationRelative"]
        git(RUNTIME,"bundle","verify",str(path));git(RUNTIME,"bundle","unbundle",str(path))
    import_runtime_packs(b)
    for oid in set(refs.values())|{CASE_HEAD,B.CANDIDATE}:
        need(git(CASE,"cat-file","-t",oid).decode().strip() in ("commit","tag"), "Preserved ref object is missing.")
    symbolic={v["name"]:v["target"] for v in b["gitSymbolicRefs"]}
    for line in git(CASE,"for-each-ref","--format=%(refname)\t%(symref)").decode().splitlines():
        ref,_,target=line.partition("\t")
        if target:git(CASE,"symbolic-ref","--delete",ref)
    existing={}
    for line in git(CASE,"show-ref").decode().splitlines():
        oid,ref=line.split(" ",1);existing[ref]=oid
    commands=["start"]
    for ref,oid in sorted(existing.items()):
        if ref not in refs or ref in symbolic:commands.append("delete "+ref+" "+oid)
    for ref,oid in sorted(refs.items()):
        if ref not in symbolic:commands.append("update "+ref+" "+oid)
    commands+=["prepare","commit"]
    subprocess.run(["git","--no-optional-locks","--no-replace-objects","-C",str(CASE),"update-ref","--stdin"],
                   input=("\n".join(commands)+"\n").encode(),stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True)
    for ref,target in symbolic.items():
        need(ref in refs and target in refs and refs[ref]==refs[target], "Preserved symbolic reference differs.")
        git(CASE,"symbolic-ref",ref,target)
    git(CASE,"worktree","add","--detach",B.CANDIDATE_PATH,B.CANDIDATE)
    index=next(e for e in extra if e["role"]=="captured-case-index")
    B.replace_case(CASE/".git/index",values[index["name"]],index["mode"])
    write_new(ROOT/"operator/recovery-r11/cohort-manifest.private.json",payload["original"],0o400,ROOT)
    write_new(ROOT/"operator/recovery-r11/supplement-manifest.private.json",payload["supplementRaw"],0o400,ROOT)
    observed=state(b,False)
    need(not (ROOT/"orchestra.sqlite").exists() and not (ROOT/"config/orchestra/orchestra.json").exists()
         and not (ROOT/"operator/upload-complete").exists(), "Filesystem recovery crossed the native startup boundary.")
    proof={"schema":"sol-private-current-state-restoration-r11","completedAt":now(),"executionHost":identity,
           "sourceHost":SOURCE_HOST,"historicalCohortSourceHost":HISTORICAL_HOST,"bindingSHA256":args.binding_sha256,
           "cohortManifestSHA256":COHORT_SHA256,"supplementManifestSHA256":b["supplement"]["manifestSHA256"],
           "installationArchiveSHA256":b["installationArchive"]["sha256"],"restoredEntries":len(entries)+len(extra),
           **observed,"candidate":b["candidate"],"rawIndexRestoredLast":True,
           "indexReference":"V10 captured index at 2026-12-02T06:23:55.149195+00:00; exact semantic parity recorded",
           "finalHostIndexByteIdentityClaimed":False,"fullSourceFilesystemCaptureClaimed":False,
           "diagnosticWorktreeRecreatedFromPreservedCommit":True,"gitWorktreeAdministrativeBytesClaimedEqual":False,
           "nativeDatabasesPrecreated":False,"runtimeStarted":False,"nativeInputsCreated":False,"nativeVerdictCreated":False}
    write_new(ROOT/"operator/current-private-state-restored-r11.json",encoded(proof),0o400,ROOT)
    print(json.dumps(proof))

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--phase",required=True,choices=("stage","inspect","install","verify"))
    p.add_argument("--run",type=int,required=True);p.add_argument("--job",type=int,required=True);p.add_argument("--attempt",type=int,required=True)
    p.add_argument("--workflow-source",required=True);p.add_argument("--branch",required=True);p.add_argument("--binding-sha256",required=True)
    args=p.parse_args();need(sys.platform.startswith("linux"),"Cold transport recovery runs only on its isolated Linux host.")
    need(B.valid_sha(args.binding_sha256),"Binding SHA-256 required.");identity=host(args)
    if args.phase=="stage":
        cold();raw=sys.stdin.buffer.read(2*1024*1024+1)
        need(len(raw)<=2*1024*1024 and sha(raw)==args.binding_sha256,"Stage bytes differ from approved binding.")
        validate_binding(parse(raw));write_new(ROOT/"operator/rehost-binding-r11.json",raw,0o400,ROOT)
        print(json.dumps({"schema":"sol-transport-recovery-binding-stage-r11","executionHost":identity,
                          "bindingSHA256":args.binding_sha256,"nativeInputsCreated":False}));return
    b=binding(args)
    if args.phase=="inspect":
        cold();print(json.dumps({"schema":"sol-transport-recovery-cold-inspection-r11","executionHost":identity,
                                "bindingSHA256":args.binding_sha256,"runtimeStarted":False,"nativeInputsCreated":False}));return
    if args.phase=="install":install(args,b,identity);return
    private=parse(read(ROOT/"operator/current-private-state-restored-r11.json"))
    need(private["bindingSHA256"]==args.binding_sha256 and private["cohortManifestSHA256"]==COHORT_SHA256
         and private["supplementManifestSHA256"]==b["supplement"]["manifestSHA256"] and private["executionHost"]==identity,
         "Actual cold restore receipt differs.")
    observed=state(b,True)
    preservation={"nativeEventsUnchanged":True,"nativeV10AuthorityUnchanged":True,"historicalCohortManifestUnchanged":True,
                  "recoveredIndexBytesUnchanged":True,"refsUnchanged":True,"approvedCleanCaseRestored":True,
                  "historicalHeldOverlayBytesPreserved":True,"parkedArmPreserved":True,"failedV9ArmPreserved":True,
                  "absentV10ArmPreserved":True}
    result={"schema":"sol-current-state-restoration-r11","observedAt":now(),"sourceHost":SOURCE_HOST,"executionHost":identity,
            "historicalCohortSourceHost":HISTORICAL_HOST,"runtime":b["runtime"],"case":b["case"],"parentSessionID":SID,"projectID":PROJECT,
            **observed,"candidate":b["candidate"],"cohort":b["cohort"],"supplement":b["supplement"],
            "pairedCheckpoint":b["pairedCheckpoint"],"bindingSHA256":args.binding_sha256,
            "restoredCredentials":{"count":9,"nonPlaceholderValues":0,"activeCredentialID":B.CREDENTIAL_ID},
            "preservation":preservation,"fullSourceFilesystemCaptureClaimed":False,"finalHostIndexByteIdentityClaimed":False,
            "runtimeProcessPresent":(ROOT/"orchestra.pid").exists(),"nativeInputsCreated":False,"nativeVerdictCreated":False,
            "qualificationComplete":False}
    print(json.dumps(result))

if __name__=="__main__":
    try:main()
    except Exception as error:
        print("Cold approved V10 transport recovery refused; preserve attempt and reconcile. "+type(error).__name__,file=sys.stderr)
        raise SystemExit(1)
