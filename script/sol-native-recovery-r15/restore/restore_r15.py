"""R15 checkpoint restoration contract and isolated access to qualified source primitives.

The checkpoint and preserved plan/CURRENT originate from closed executor
47037069403 at 7756. Earlier validation and filesystem evidence retains its own
origin. The active 7756 and archived 7911 executions share a sealed ancestor.
This module has no import-time filesystem, database or process action.
"""
import base64
import contextlib
import copy
import datetime
import hashlib
import io
import json
import os
from pathlib import Path
import re
import sqlite3
import stat
import types

ROOT = Path('/home/runner/work/_temp/sol-native-recovery')
CASE = Path('/home/runner/work/hugr-orchestra/hugr-orchestra')
RUNTIME = ROOT / 'runtime'
TRANSPORT = ROOT / 'operator/transport-r15'
HISTORICAL_EXECUTION_DIRECTORY = TRANSPORT / 'historical-execution-checkpoint-7911'
HISTORY = ROOT / 'operator/history-r15/source-46952562052'
SID = 'ses_ddcdd167effe1eV28PIu3oGtEJ'
PROJECT = '6d2de99a197af9c167f4291bc31321b4dd341c0c'
SOURCE_HOST = {'attempt': 1, 'branch': 'sol-v10-transport', 'jobID': 144015895933, 'runID': 47037069403,
               'workflowSource': '6a3a5dad5f08d86f5e8cdc3df70fce67182f8b09'}
OVERLAY_SOURCE_HOST = {'attempt': 1, 'branch': 'sol-v10-transport', 'jobID': 143717983196, 'runID': 46952562052,
                       'workflowSource': 'fbc3bee464dea4ff0d4fe027de49174882a92262'}
PARENT_SEQUENCE = 7756
PARENT_EVENT_ID = 'evt_23a4a8bea001pDxmUd0tNgclcf'
PARENT_SEALED_PREFIX_SHA256 = '0d93caeabbaea241e21663ecd18c788494594a8ed4f784dc2132ba7c8a489b40'
HISTORICAL_EXECUTION_HOST = {'attempt': 1,
 'branch': 'sol-v10-transport',
 'jobID': 144259511930,
 'runID': 47108146458,
 'workflowSource': '09a08c5117aa7d38f77421ea154aa46afe97d308'}
SHARED_SEALED_ANCESTOR = {'eventCount': 7757,
 'lastEventID': 'evt_23a4a8bea001pDxmUd0tNgclcf',
 'lastSealHash': 'b0514de0c885fedb88ce789f95d300458d46d327ac5e5a7d9a68bb38cf6d5e24',
 'rawEventsSHA256': '0d93caeabbaea241e21663ecd18c788494594a8ed4f784dc2132ba7c8a489b40',
 'throughSequence': 7756}
HISTORICAL_EXECUTION = {'checkpointSourceHost': {'attempt': 1,
                          'branch': 'sol-v10-transport',
                          'jobID': 144259511930,
                          'runID': 47108146458,
                          'workflowSource': '09a08c5117aa7d38f77421ea154aa46afe97d308'},
 'checkpoint': {'artifactZIP': {'artifactID': 15755320814,
                                'bytes': 1040931732,
                                'sha256': '95366f643179ebea12cf849281018d802e77ef0f7eb3a6fdc99b329524d3209a'},
                'checkpointID': '6249583c4c1245118bc9277594d6fcb8',
                'ciphertextBytes': 1040930963,
                'ciphertextSHA256': '258941d83137bf1aa3fd07f6cfc7ff2d0cf34fb87a0dfab74991f2c799dc9542',
                'decryptedSourceReadbackSHA256': '6c1bca17bc311c783746fd2d37ddaeb4230986c934a52882412bb0116721c9ae',
                'pairedFiles': {'authoring.sqlite3': {'bytes': 651264,
                                                      'sha256': 'ed079f7feba2a521463ef9f7d280431907813e15862e76ccc3a29114e567fe10'},
                                'orchestra.sqlite': {'bytes': 1040023552,
                                                     'sha256': 'e6d1f1fbb8e46e8cbb71a8cdb458b2cfeb700a296f544155fc9f16c6a3464864'}},
                'receiptSHA256': '31bc9371c0cb852c3749ed190752fdd8fedb44ff60b8a6abd94e6143e370f2b0',
                'sourceDeliberateStopAndFinalCustodyPassed': False,
                'sourceKind': 'final-artifact',
                'credentialCount': 9,
                'transportMode': 'private-copy-of-qualified-stream-verified-d327-database-bytes'},
 'terminalPrefix': {'eventCount': 7912,
                    'lastEventID': 'evt_23cdcc97a001c89PGVaLHB61FV',
                    'lastSealHash': 'bef1bded348685f44379efb2d2e6061d3d379e353aa092caec15d9aa50e54de2',
                    'rawEventsSHA256': '8ffc3f09068d0f230c9b143cf9cdca3f1b4496d8e4e921f43d314423606babfe',
                    'throughSequence': 7911},
 'sourceDatabaseInventorySHA256': 'f186b24bafe00aa15b90e630f5a453878fcdd7d1ed7e60becc1455f600f52f0f',
 'nativeBoundaryFactsSHA256': '313dcf15ca624ff4269a294107aab4ab54d335abbbc38d54c1125c1b77314570',
 'streamingProvenanceSHA256': 'f5ade97048e0ae696124456b942d7495d6ed846f56d187d29f84e0d0e3df0408',
 'historicalOnly': True}
HISTORICAL_FILES = {'database-inventory.json': {'bytes': 437229,
                             'sha256': 'f186b24bafe00aa15b90e630f5a453878fcdd7d1ed7e60becc1455f600f52f0f',
                             'mode': 256},
 'native-boundary-facts.json': {'bytes': 227211,
                                'sha256': '313dcf15ca624ff4269a294107aab4ab54d335abbbc38d54c1125c1b77314570',
                                'mode': 256},
 'streaming-provenance.private.json': {'bytes': 895,
                                       'sha256': 'f5ade97048e0ae696124456b942d7495d6ed846f56d187d29f84e0d0e3df0408',
                                       'mode': 256},
 'source-checkpoint-receipt.json': {'bytes': 357,
                                    'sha256': '31bc9371c0cb852c3749ed190752fdd8fedb44ff60b8a6abd94e6143e370f2b0',
                                    'mode': 256},
 'source-checkpoint-restoration.json': {'bytes': 438,
                                        'sha256': '6c1bca17bc311c783746fd2d37ddaeb4230986c934a52882412bb0116721c9ae',
                                        'mode': 256}}
ARCHIVED_MILESTONES = {'validation': {'id': 'evt_maestro_validation_e73b8ca80fd5845de0f95a5e365dd7365bc6bf2f4e787532922373960e5752d8',
                'rawDataSHA256': '78ba07181797d9fcab08186e8fb4c4ee06ed1d1f14559c8e4e015f5e057c692a',
                'sealHash': '61e78cd37645df662a3ae9678d07ae3e9c29e75e71c9ae2a30c02c0674e1ef01',
                'seq': 7811,
                'sessionID': 'ses_ddcdd167effe1eV28PIu3oGtEJ',
                'type': 'maestro.validation.recorded.3'},
 'review': {'id': 'evt_maestro_review_d41f0f8199ef30fd4e6dbe864158cd12cb4d690bbfbe4a90616fcf684d7b124b',
            'rawDataSHA256': '105732a7ccb81c7c48740753794c3aeae051947b883415fd593c282a9ecd8945',
            'sealHash': 'a88ee4785aeae3ec7964d4ec4a663319f9670a23b260fae5f9f21ea87a71898b',
            'seq': 7832,
            'sessionID': 'ses_ddcdd167effe1eV28PIu3oGtEJ',
            'type': 'maestro.review.received.2'}}
CLOSED_EXECUTOR_STATE = {'additiveC2': {'qualification': {'attempt': 1,
                                  'jobID': 144367153602,
                                  'kind': 'source-qualification-only',
                                  'runID': 47138500006,
                                  'sourceCommit': '24d3d0a375ccc55aae6b47674e58c45c5f0f84aa',
                                  'sourceManifestSHA256': 'd65770b50b2975067a2a8d4a634a70e5a96a47b0d4163d70534cc67016ba1c82',
                                  'testsRun': 6},
                'reviewerFiles': [{'bytes': 29941,
                                   'path': '/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/sol-c2-typeerror-r15-d65770b50b297506-typeerror_getter_r15.py',
                                   'sha256': '542ce415ce585dfb82b5cd06ea473d1b6cb7ba56ff3444fc51b35297c7e108fc'},
                                  {'bytes': 98495,
                                   'path': '/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/sol-c2-typeerror-r15-d65770b50b297506-qualification-results.json',
                                   'sha256': '3159f4631e3ad0d928a12bb7e9905fe5692e1d4a797a4562295e35e3ddc7742d'}]},
 'authority': {'bytes': 72497654,
               'sha256': '6d2f82f246e91e502ff5432d10a8e07152b5c794180f947ea3ae54afaaa5de02'},
 'priorNativeRound': {'evidenceSHA256': 'ac9b7af940a26711cf82921b79afabde453d0b92b28156105a60421b944db231',
                      'findings': [{'id': 'C1',
                                    'line': 60,
                                    'path': '/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/sol-c2-r14-ac7e0e1484331ada-784c28453279d9fe.source.oracle.ts',
                                    'severity': 'P1'},
                                   {'id': 'C2',
                                    'line': 15,
                                    'path': 'docs/handoffs/sol-native-review/runtime-authority.json',
                                    'severity': 'P2'},
                                   {'id': 'C18',
                                    'line': 15,
                                    'path': 'docs/handoffs/sol-native-review/runtime-authority.json',
                                    'severity': 'P3'},
                                   {'id': 'C19',
                                    'line': 15,
                                    'path': 'docs/handoffs/sol-native-review/runtime-authority.json',
                                    'severity': 'P3'}],
                      'recorderRefusalEventID': 'evt_23c6d2952001GSxJ51l3IFBpAA',
                      'recorderRefusalSHA256': 'a7c091bb58a9c3d0ca97b1625076620380453d29bc08258d49a2d261aa7e7575',
                      'recorderRefusalSequence': 728,
                      'reviewOutcome': 'terminal-without-review-receipt',
                      'reviewTerminalPrefix': {'eventCount': 7800,
                                               'lastEventID': 'evt_23c6e34e2001SqfnDhV7FI9s5E',
                                               'lastSealHash': 'f72c7246f90348f3ccb6d924da5339d7a732699559f29038d2523eb46009ef07',
                                               'rawEventsSHA256': '8b763f072275d59173632c6238487a91bd26ee027945af4408aa802dee07f534',
                                               'throughSequence': 7799},
                      'reviewTerminalSequence': 7799,
                      'reviewerSessionID': 'ses_lucy_review_37c410e0789c313b0d77606aa64373038584b708ef309e1985d2d600845a7070',
                      'validationRecordID': 'evt_maestro_validation_3148b3cee3518b88f4600ef8ab1cddae75b5e4845068fa74e7418dfa2586cf1c',
                      'validationSequence': 7768}}
ARCHIVED_FROZEN_RECEIPTS = {'archivedAuthorityExportSHA256': '6d2f82f246e91e502ff5432d10a8e07152b5c794180f947ea3ae54afaaa5de02',
 'archivedAuthorityBundleSHA256': '135eedc4592c3e7f72fbbd9d3ebb42d802dce2322f6efb0f061b163ebe3ae52e',
 'recorderRefusalSHA256': 'a7c091bb58a9c3d0ca97b1625076620380453d29bc08258d49a2d261aa7e7575'}
HISTORICAL_STREAMING_SOURCE_MANIFEST_SHA256 = '5bf9be7a200a8015cb0e3db8726b2375fa1cd17c00586b51d9873d25a274060d'
PLAN_AND_CURRENT = [
    {'id': 'evt_maestro_plan_revision_9e517a747f62e12068ed112c1c2557c50f6a764489e761ab145d2f05192e2be9',
     'seq': 7734, 'sessionID': SID, 'type': 'maestro.plan_revision.recorded.3',
     'rawDataSHA256': 'c459e4b11c85e43d4bfb23f88c968e9a42108c7b2d2aaa1b61d99114ac46e675',
     'sealHash': '0b4e23e58bb5f19b33cd132f804fae658ae80ef41acd77e5aa388193149ed5f9'},
    {'id': 'evt_maestro_context_463750744ba7486475415539200ba85cd03b7eceab1adaf301257f3f01b60051',
     'seq': 7747, 'sessionID': SID, 'type': 'maestro.context.recorded.2',
     'rawDataSHA256': '0320ec170bd37a131471e9967c551960058cd70828e75065f2007047893b43e5',
     'sealHash': '53a18c87f0ea4fef2fc2718033bce2c3d989cc394bd6a29e138bbda20667467b'},
]
ORIGINAL_OBSERVER_VERDICT = 'refused-complete-native-plan-input-differs'
ORIGINAL_OBSERVER_STDERR_SHA256 = '1b258125182048845e418a4936132b7b631415aca676b4644bb85d14d45466d8'
HISTORICAL_LINEAGE = {
    'originalTransportSourceHost': {'runID': 46870857460, 'jobID': 143434617692, 'attempt': 2},
    'runtimeDeltaSourceHost': {'runID': 46811122274, 'jobID': 143221740085, 'attempt': 1},
    'filesystemOverlaySourceHost': OVERLAY_SOURCE_HOST,
    'historicalValidationProofHost': OVERLAY_SOURCE_HOST,
    'historicalExecutionCheckpointHost': HISTORICAL_EXECUTION_HOST,
}
RESTORER_R13_MANIFEST = '14e47f72cdf524f3c1ec6a38881bc4b9c9a8b692ad5e56d77e5ccf9d7ff042ab'
HISTORICAL_BINDING_SHA256 = '592d492c81befabb10343553276b067f7112c5ddb0974d130cefa1f8bf0fce6e'
HELPER_R13_SHA256 = '5a9735da4d7bb74108d8cdb070a6a1739e8050929a6523b07bbbbed1df47fff2'
DRIVER_R13_SHA256 = '0573956493444e4cc1a8fe1cce396d3043b2912be9d10ab64a02f5f6086bbdd4'
EPOCH_HELPER_SHA256 = '7b9a9481b409bd84f97a239eaaf1a067e082bf3a7cf7e8d2c3b6081df122e454'
CHECKPOINT_OPERATOR_SHA256 = '9bf491fe5ab0038ee3826abda6df2332a884d86adada1e303d947529388e6986'
INVENTORY_SHA256 = '04e0cfc1fe663d1942c9bd8d31f40a44c6f2bb8338b4a6e88269d4b48f6ade2b'
FACTS_SHA256 = '4cd8b9750357fd486b4aaffa969015cee88ae2014b2f40608f4ef35412a9db1c'
OVERLAY_SOURCE_INVENTORY_SHA256 = '924bad04f275a00ddb44c65d3605050cef3406e6316f5c67e55981472542aff4'
OVERLAY_SOURCE_FACTS_SHA256 = '5155be9e262b86c51b4f6d8845c5464979019a75aacafcbca11acccb85bfde95'
OVERLAY_MANIFEST_SHA256 = '3cec5f5f889121e6131f8a4bff181cdafe4a90a7cab205d0b901f368012519e6'
OVERLAY_ARCHIVE = {'bytes': 14565270, 'sha256': 'b3c1662e45bf6b49fc90fa79151eea06f49f6bae5bb078030012694d8c5579f9'}
INDEX_SHA256 = '28fd4707aadd6cfaa12bdd564dd32df01ed198f9d4f5992143911de807a2e2fe'
OLD_INDEX_SHA256 = '8172d4007c780cdce979334ff866d826cd723a8d2e3c08d45d6a7c0f9ae47992'
FILESYSTEM_ROSTER_SHA256 = 'eebb5d08e15bdf0d0d35caf4f8150514344837feccd92bbda4713f13a73c8f9d'
FILESYSTEM_ROSTER_MEMBERS = 373
INDEX_BYTES = 2149336
INDEX_POLICY = {'schema': 'sol-pre-dispatch-index-stat-policy-r15',
    'baselineSHA256': INDEX_SHA256, 'baselineBytes': INDEX_BYTES, 'currentMode': 0o600,
    'baselineCopyMode': 0o400, 'allowedDifference': 'first24BytesPerEntryOnly-excludingSHA1Trailer',
    'scope': 'before-first-current-Task', 'writer': 'unknown', 'canonicalIndexWritePermitted': False,
    'comparatorSourceSHA256': EPOCH_HELPER_SHA256}
PAIR = {
    'orchestra.sqlite': {'bytes': 977240064, 'sha256': 'fcb7ca93e2526a38def78c90ed85453826198120a46f7f150a1c86b885829fb7'},
    'authoring.sqlite3': {'bytes': 651264, 'sha256': 'ed079f7feba2a521463ef9f7d280431907813e15862e76ccc3a29114e567fe10'},
}
CHECKPOINT = {'sourceKind': 'final-artifact', 'checkpointID': 'd45fa3d57a29444688b5c46f6d12e781',
    'receiptSHA256': 'a1da5a5997f3183b77e9a903ca411508b44879aa071d0b93f9418caaf5090512',
    'ciphertextSHA256': '0127070f8ab34417647db5e2f92764f54203203a2798efe22aaf53cb1038339e',
    'ciphertextBytes': 978132146,
    'artifactZIP': {'artifactID': 15703963657, 'bytes': 978132914,
                    'sha256': '747ba16779564dad9b2ee280cf47d3e15e5f13dca533b79f83a422ce028170e6'},
    'pairedFiles': PAIR,
    'decryptedSourceReadbackSHA256': '45c6f3e908e31d8888f8631789f72996e174e8d370f84815852086c1f8e02788',
    'sourceDeliberateStopAndFinalCustodyPassed': False,
    'credentialCount': 9, 'transportMode': 'private-copy-of-d327-verified-exact-database-bytes'}
PRESERVED = json.loads('{"runtime":{"commit":"541ca9da4779a96a11eb6e0df36ec3c9aaf14127","tree":"5151455c82e888bcfdfd019fb46870326bf9de59"},"case":{"head":"3c199f8ba92a808da542b387ef869dacf73cf9a2","tree":"e31ac27d009ee9112a62ebce499f7f0b12225614"},"configuration":{"judge":{"backend":"orchestra","credentialID":"cred_2342217a90011cSCOUs58E33uJ","maxTokens":32768,"model":"grok-4.7","providerID":"xai","variant":null,"votes":1},"paths":["/home/runner/work/_temp/sol-native-recovery/operator/orchestra.json","/home/runner/work/_temp/sol-native-recovery/config/orchestra/orchestra.json"],"sha256":"a06c7f0f010baf6609b475724ae1e9e2840e0d02e2309a8cef7dcb53293a3ede"},"hostedReview":{"required":true,"worktree":"/home/runner/work/hugr-orchestra/hugr-orchestra","receiptDirectory":"/home/runner/work/_temp/sol-native-recovery/hosted-review-receipts","publicKey":{"path":"/home/runner/work/_temp/sol-native-recovery/operator/hosted-review-public-key","bytes":60,"sha256":"79b28c90f02cb1b765894195a412b85909e2cb430dce8a4287a7414d887f9a4a","mode":256},"envelopes":[{"path":"/home/runner/work/_temp/sol-native-recovery/hosted-review-receipts/3c199f8ba92a808da542b387ef869dacf73cf9a2.json","bytes":5149,"sha256":"338877dd830f05cc171ec48e3e03fcb457f5a177c36460c20f600c6f10c4b3d6","mode":256}],"env":{"ORCHESTRA_REVIEW_CI_REQUIRED":"1","ORCHESTRA_REVIEW_CI_WORKTREE":"/home/runner/work/hugr-orchestra/hugr-orchestra","ORCHESTRA_REVIEW_CI_DIRECTORY":"/home/runner/work/_temp/sol-native-recovery/hosted-review-receipts","ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE":"/dev/null","ORCHESTRA_REVIEW_CI_GUARD_BASE":"d9785b747627c52e97b7647e94872973fb840c80"}},"custodyRecipient":{"path":"/home/runner/work/_temp/sol-native-recovery/operator/recipient.agepub","bytes":63,"sha256":"647a4ae36611483d04f2a31234f7df31976ab9140b8896c036dd83fbc735295b","mode":256},"gitSymbolicRefs":[{"name":"refs/remotes/origin/HEAD","target":"refs/remotes/origin/sol-native-review-base"}],"runtimeObjects":{"bundles":[],"packs":[{"bytes":1014156,"destinationRelative":"operator/recovery-r11/runtime-objects/historical-snapshots.pack","manifest":{"bytes":6404,"destinationRelative":"operator/recovery-r11/runtime-objects/sourcepack-manifest.json","sha256":"cc0e5b391ec40b80e810a8ea468f02bfa4107bc420ac3142b582508683526042"},"packID":"ca7386d28c531bf37efaf386dd2af7b6129534a9","roster":{"bytes":32218,"destinationRelative":"operator/recovery-r11/runtime-objects/objects-roster.json","sha256":"2f1891a822e0506e8520e80bbda5d9defe86198262ae7aeb921063b3dfdeb4d1"},"sha256":"297a7526b5b629402ac92179d8005e7d93046ecb7844f873c86f80bb10556dd0"}],"provenanceSHA256":"cc0e5b391ec40b80e810a8ea468f02bfa4107bc420ac3142b582508683526042","requiredBlobs":[]},"historicalDiagnostic":{"attestationSHA256":"be75c4b810966d7ff16f25d94d292cb6cdb99381d5fb9ac757399c18d01ac296","commit":"23df6a9351df48396fb96b0ae2c57d8a04105ae7","diagnosticLogSHA256":"8213954c4b3d001fadae5f76e06a242988310d6eb09e61cd1860be67b56c37e5","diagnosticStatus":"FAIL","path":"/home/runner/work/_temp/sol-candidate-diagnostic.rvy_myfl","tree":"1597b52eefbd131ac840770edea43dd7d4ca7371"},"legacy":{"bindingSHA256":"fd29f4a2befd194a398821366110e6bf5743215fffc27846a6826da3d3dcdf09","cohortManifestSHA256":"9c52a321c0835e1dfec1a71f321b7bb7ba468a524c98ce94a10b60f2b9677690","supplementManifestSHA256":"410df9e9afdcbe8ffd3887dd08e606fbe9d62f205bccef780ec8c7973fe7c4a3","archive":{"bytes":813575105,"sha256":"7c3476e7cd0ac6d1acd1c0885c61cd0db8b6ad0e1b7612cc9f5351337975d982"},"encryptedArchive":{"cipherBytes":813773929,"cipherSHA256":"5e189ba4c18aa54924db9c76de13be396982726c1919a5f3ce861ea89d461d6f"},"sourceHost":{"attempt":1,"jobID":143221740085,"runID":46811122274},"historicalCohortSourceHost":{"attempt":1,"jobID":143091863607,"runID":46773168140}},"materializedSupplement":{"sourceManifestSHA256":"810376d65de43551cd53b766d513eb0e311674f6c0499d1d1bf3e118b2a5c888","manifestSHA256":"29b54a56cdc6fc99cc836b31a333a11b494c0e0391aa69707f4baddd849ca6c6","manifestBytes":564037,"readbackSHA256":"f1b2fe522e594eadbe93c7c9c59aaea6daea3e86a7b4eb2b4b042fe938883f31","archive":{"bytes":7740720,"sha256":"09c8dab3ed707f2bdbf018b62e0aa940d0e26c5112229ee319c7f73c17a099a8"},"entries":104},"preservedNativeIdentity":{"activePointerSHA256":"8aac8deb044df8af34b021442fd660d29e87f5322c76e521e94386e91b806d7d","contextHash":"e8fcf3f6f6f14514493b8f20098ad808b82ed22c9de5d480348af81f99176d5f","contextID":"evt_maestro_context_9fa217ea2c6e4f21188fb3f250145b053df8237da23566d51fa0430c52b8e8bc","historicalPointerSHA256":"f4df7364ef41d542ad36015518bcad2cf0559f775e60115933363c2bc43fdad1","indexBytes":2149336,"indexSHA256":"8172d4007c780cdce979334ff866d826cd723a8d2e3c08d45d6a7c0f9ae47992","intentBytes":23842,"intentSHA256":"d3cffe03e03c30a171fdfbdcd2c3ee740c334ac47eadcf02c279f44b2a13ff80","permissionPreparationSHA256":"ff027ffb0387492d813cc9c7f3e52e4279bae516f8c8c8d9167f5a41ac00ef84","planID":"evt_maestro_plan_revision_e53807abc04a6c7c7f4ef177f9dca01a7e6ab17ecf0bcc66d04846b87714dfea","publicKeyBytes":60,"publicKeySHA256":"79b28c90f02cb1b765894195a412b85909e2cb430dce8a4287a7414d887f9a4a","refsSHA256":"d7449c15a1a0656f252ce2f57627279023e4ae608defef42b23236b522af6b66","reviewCall":{"assistantMessageID":"msg_23774a4bb001BXYb9Wi7PN2Eg0","callID":"call-5449432c-3649-4444-ac5c-b79d1c099ac4-0","id":"evt_2377611df001BmHvU8i72dwYUK","rawDataSHA256":"f11c80e8c1fc4ba1a05e0c30d2f97596c76aef8a9994c4c425a05b6efb7a6d6d","seq":7572,"tool":"maestro_request_review","type":"session.next.tool.called.1"},"reviewLeadID":"ses_lucy_review_3e66a3c180f7ea42cbc604c41d5bbb3afb02befaa27b020119d1d60a6ee44eff","validationID":"evt_maestro_validation_4c78ef078fcf8073389be7a23bd04eff4c04062da95296aa4690474dfad1322c","workCardHash":"6a469778c160615ffaae6187a4f904577fc0e50ee0c6e060957fba6812c22f15","workCardID":"sol-native-scope-recovery-v11"}}')
OVERLAY_ROWS = json.loads('[{"name":"payload/01-index.raw","path":"/home/runner/work/hugr-orchestra/hugr-orchestra/.git/index","bytes":2149336,"sha256":"28fd4707aadd6cfaa12bdd564dd32df01ed198f9d4f5992143911de807a2e2fe","mode":384,"role":"current-case-index"},{"name":"payload/02-validation-preparation-r5.json","path":"/home/runner/work/_temp/sol-native-recovery/operator/history-r15/source-46952562052/native-proof/validation-preparation-r5.json","bytes":11648012,"sha256":"559d54e39bbc1896068600403be8dda06d82e9b9a64470cf4db562771de6005c","mode":256,"role":"historical-native-proof"},{"name":"payload/03-validation-observation-unbound-r5.json","path":"/home/runner/work/_temp/sol-native-recovery/operator/history-r15/source-46952562052/native-proof/validation-observation-unbound-r5.json","bytes":626199,"sha256":"62f16afff8f4ddbbcaae2fdac0ae9d363ecfa7833ca7174c6b6bcb55121a9ec0","mode":256,"role":"historical-native-proof"},{"name":"payload/04-validation-attempt-r5.json","path":"/home/runner/work/_temp/sol-native-recovery/operator/history-r15/source-46952562052/native-proof/validation-attempt-r5.json","bytes":46114,"sha256":"02b7f87ad3c2327243574497627edf8fb9b3cb410ea013fb04dd2a1b164b3b40","mode":256,"role":"historical-native-proof"},{"name":"payload/05-refused-validation-observer-r5.stderr","path":"/home/runner/work/_temp/sol-native-recovery/operator/history-r15/source-46952562052/native-proof/refused-validation-observer-r5.stderr","bytes":1409,"sha256":"1782b8b9580a54d0cc21933773c33b17061f0c14b83614b0d54a534bd1f788be","mode":256,"role":"historical-native-proof"},{"name":"payload/06-strict-epoch-facts.json","path":"/home/runner/work/_temp/sol-native-recovery/operator/history-r15/source-46952562052/strict-epoch-facts.json","bytes":2551,"sha256":"6e2eff140c7e83c86772ee7988b0b59cfbe595b4da3691d1210fd3053effd07d","mode":256,"role":"historical-index-evidence"},{"name":"payload/07-index-epoch-receipt.json","path":"/home/runner/work/_temp/sol-native-recovery/operator/history-r15/source-46952562052/index-epoch-receipt.json","bytes":5034,"sha256":"64133e1e7d401621a1930958d6e545809629107aeed538bb77e611e47dc82af6","mode":256,"role":"historical-index-evidence"},{"name":"payload/08-binding.json","path":"/home/runner/work/_temp/sol-native-recovery/operator/history-r15/source-46952562052/transport-r13/binding.json","bytes":26367,"sha256":"592d492c81befabb10343553276b067f7112c5ddb0974d130cefa1f8bf0fce6e","mode":256,"role":"historical-transport"},{"name":"payload/09-map.json","path":"/home/runner/work/_temp/sol-native-recovery/operator/history-r15/source-46952562052/transport-r13/map.json","bytes":22182,"sha256":"9bc1a19f738199ee1c57aff4c003021f3b6b2fcd85e44236155489039c9e4bb4","mode":256,"role":"historical-transport"},{"name":"payload/10-restoration-readback.json","path":"/home/runner/work/_temp/sol-native-recovery/operator/history-r15/source-46952562052/transport-r13/restoration-readback.json","bytes":28199,"sha256":"5592c884b9218cdf3d66740444ffe3e06c4b1436486104dc9f7113bc1586e133","mode":256,"role":"historical-transport"}]')
HEX64 = re.compile(r'[a-f0-9]{64}')
HEX40 = re.compile(r'[a-f0-9]{40}')
BUNDLE_PATHS = {
    'binding': 'binding.json', 'mapping': 'map.json', 'restoration': 'restoration-readback.json',
    'inventory': 'database-inventory.json', 'facts': 'native-boundary-facts.json',
    'checkpointReceipt': 'source-checkpoint-receipt.json', 'sourceRestoration': 'source-checkpoint-restoration.json',
    'filesystemManifest': 'filesystem-manifest.private.json', 'pairedInstallation': 'paired-source-installation.json',
}
TRANSPORT_KEYS = ('bindingSHA256', 'transportMapSHA256', 'restorationReadbackSHA256')
SOURCE_KEYS = ('sourceDatabaseInventorySHA256', 'nativeBoundaryFactsSHA256')

def need(value, message):
    if not value:
        raise ValueError(message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def encoded(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False, indent=2) + '\n').encode()

def parse(raw):
    return json.loads(raw)

def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()

def digest(value):
    return isinstance(value, str) and HEX64.fullmatch(value) is not None

def relative(value):
    path = Path(value)
    need(isinstance(value, str) and not path.is_absolute() and '..' not in path.parts
         and '.' not in path.parts and str(path) == value and value, 'Safe relative member required')
    return value

def asset(raw):
    return {'bytes': len(raw), 'sha256': sha(raw), 'dataB64': base64.b64encode(raw).decode()}

def unpack(value, expected=None, limit=32 * 1024 * 1024):
    need(isinstance(value, dict) and set(value) == {'bytes', 'sha256', 'dataB64'}
         and type(value['bytes']) is int and 0 <= value['bytes'] <= limit
         and digest(value['sha256']) and isinstance(value['dataB64'], str), 'Bounded raw asset required')
    raw = base64.b64decode(value['dataB64'], validate=True)
    need(len(raw) == value['bytes'] and sha(raw) == value['sha256']
         and (expected is None or sha(raw) == expected), 'Raw asset bytes differ')
    return raw

def regular(path, limit=32 * 1024 * 1024):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, 'Physical absolute file required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_uid == os.getuid() and before.st_nlink == 1
             and not stat.S_IMODE(before.st_mode) & 0o022 and before.st_size <= limit, 'Owned bounded regular file required')
        raw = stream.read(limit + 1); after = os.fstat(stream.fileno())
    current = path.lstat()
    keys = ('st_dev', 'st_ino', 'st_size', 'st_mode', 'st_uid', 'st_gid', 'st_nlink', 'st_mtime_ns', 'st_ctime_ns')
    need(all(getattr(before, key) == getattr(after, key) == getattr(current, key) for key in keys)
         and len(raw) == before.st_size <= limit, 'File changed while reading')
    return raw, {'path': str(path), 'bytes': len(raw), 'sha256': sha(raw), 'mode': stat.S_IMODE(before.st_mode)}

def read_exact(path, oracle, limit=32 * 1024 * 1024):
    raw, info = regular(path, limit)
    need(all(info[key] == oracle[key] for key in ('sha256', 'bytes', 'mode') if key in oracle), 'Pinned file differs')
    return raw

def closed_executor_round():
    return {'executionHost': copy.deepcopy(HISTORICAL_EXECUTION_HOST),
            'validation': copy.deepcopy(ARCHIVED_MILESTONES['validation']),
            'approvedReview': copy.deepcopy(ARCHIVED_MILESTONES['review']),
            'terminalPrefix': copy.deepcopy(HISTORICAL_EXECUTION['terminalPrefix']),
            **copy.deepcopy(CLOSED_EXECUTOR_STATE), **ARCHIVED_FROZEN_RECEIPTS,
            'historicalOnly': True}


def verify_historical_execution_files(directory):
    info = directory.lstat()
    need(directory.resolve(strict=True) == directory and stat.S_ISDIR(info.st_mode)
         and info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == 0o700
         and {item.name for item in directory.iterdir()} == set(HISTORICAL_FILES),
         'Exact private historical execution evidence directory required')
    records = {name: parse(read_exact(directory / name, oracle, oracle['bytes']))
               for name, oracle in HISTORICAL_FILES.items()}
    inventory = records['database-inventory.json']
    facts = records['native-boundary-facts.json']
    receipt = records['source-checkpoint-receipt.json']
    readback = records['source-checkpoint-restoration.json']
    checkpoint = HISTORICAL_EXECUTION['checkpoint']
    stream = records['streaming-provenance.private.json']
    need(facts['schema'] == 'sol-native-boundary-facts-7911'
         and inventory['kind'] == 'sol-read-only-final-checkpoint-inventory-7911'
         and facts['checkpointSourceHost'] == facts['nativeProofHost'] ==
             inventory['checkpointSourceHost'] == inventory['nativeProofHost'] == HISTORICAL_EXECUTION_HOST
         and facts['executionHost'] is None and inventory['executionHost'] is None
         and facts['planCurrentOrigin'] == SOURCE_HOST
         and facts['sourceDatabaseInventorySHA256'] == HISTORICAL_EXECUTION['sourceDatabaseInventorySHA256']
         and facts['sealedParentPrefixes']['7756'] == SHARED_SEALED_ANCESTOR
         and facts['sealedParentPrefixes']['7911'] == HISTORICAL_EXECUTION['terminalPrefix'],
         'Historical executor and shared sealed ancestor differ')
    need(facts['sourceCheckpoint'] ==
             {key: value for key, value in checkpoint.items() if key not in ('sourceKind', 'credentialCount', 'transportMode')}
         and facts['streamedRestore'] == {'sourceManifestSHA256': HISTORICAL_STREAMING_SOURCE_MANIFEST_SHA256,
             'provenanceSHA256': HISTORICAL_EXECUTION['streamingProvenanceSHA256'], 'provenance': stream}
         and receipt['checkpointID'] == readback['checkpointID'] == stream['sourceCheckpointID'] == checkpoint['checkpointID']
         and receipt['ciphertextSHA256'] == readback['ciphertextSHA256'] == checkpoint['ciphertextSHA256']
         and stream['pairedFiles'] == checkpoint['pairedFiles'] and stream['originalAgeTimeoutSeconds'] == 120
         and readback['restored'] is True and readback['providerExecutionStarted'] is False,
         'Exact historical checkpoint and streaming readback differ')
    records = {row['role']: {key: value for key, value in row.items() if key != 'role'}
               for row in facts['preservedNativeMilestones']}
    need([records['plan'], records['current']] == PLAN_AND_CURRENT
         and all(records[role] == pin for role, pin in ARCHIVED_MILESTONES.items())
         and facts['closedExecutorState'] == CLOSED_EXECUTOR_STATE
         and facts['archivedAuthorityDisposition'] == 'actual-approve-on-closed-executor'
         and facts['historicalAuthorityPortable'] is False
         and facts['currentExecutionAuthorityCreated'] is False,
         'Historical VALID, APPROVE and refusal must retain their original scope')
    return copy.deepcopy(HISTORICAL_EXECUTION)


def validate_host(host):
    need(isinstance(host, dict) and set(host) == {'runID', 'jobID', 'attempt', 'workflowSource', 'branch'},
         'Complete observed executionHost required')
    need(all(type(host[key]) is int and host[key] > 0 for key in ('runID', 'jobID', 'attempt'))
         and host['runID'] not in (46773168140, 46811122274, 46860061545, 46870857460, 46952562052, 47037069403, HISTORICAL_EXECUTION_HOST['runID'])
         and HEX40.fullmatch(host['workflowSource']) and host['branch'] == 'sol-v10-transport',
         'A distinct observed execution host is required')
    return host

def validate_binding(binding):
    b = binding
    need(b.get('schema') == 'sol-native-transport-binding-r15' and b.get('version') == 15,
         'R15 binding schema required')
    validate_host(b['executionHost'])
    need(b['checkpointSourceHost'] == b['nativeProofHost'] == SOURCE_HOST
         and b['historicalLineage'] == HISTORICAL_LINEAGE, 'Historical host identities differ')
    need(b['hostRoot'] == str(ROOT) and b['caseDirectory'] == str(CASE)
         and b['parentSessionID'] == SID and b['projectID'] == PROJECT, 'Original paths/session/project differ')
    need(b['sourceDatabaseInventorySHA256'] == INVENTORY_SHA256
         and b['nativeBoundaryFactsSHA256'] == b['sourceBoundaryFactsSHA256'] == FACTS_SHA256,
         'Actual final checkpoint inventory/facts required')
    need(b['pairedCheckpoint'] == CHECKPOINT and b['historicalTransportBindingSHA256'] == HISTORICAL_BINDING_SHA256,
         'Final checkpoint or original transport attribution differs')
    need(all(b[key] == value for key, value in PRESERVED.items()), 'Preserved filesystem/runtime authority differs')
    expected_case = {'head': PRESERVED['case']['head'], 'tree': PRESERVED['case']['tree'], 'branch': 'DETACHED',
                     'indexSHA256': INDEX_SHA256, 'refsSHA256': PRESERVED['preservedNativeIdentity']['refsSHA256'],
                     'statusSHA256': sha(b''), 'overlays': []}
    need(b['currentCase'] == expected_case and b['indexPolicy'] == INDEX_POLICY,
         'Restored captured case or pre-dispatch index policy differs')
    need(b['overlay'] == {'manifestSHA256': OVERLAY_MANIFEST_SHA256, 'manifestBytes': 8283,
                          'archive': OVERLAY_ARCHIVE, 'members': 10}, 'Exact retained overlay required')
    need(b['filesystemRoster'] == {'members': FILESYSTEM_ROSTER_MEMBERS, 'sha256': FILESYSTEM_ROSTER_SHA256},
         'Actual complete pre-host filesystem roster required')
    boundary = b['boundary']
    need(isinstance(boundary, dict) and boundary['nativeInputsPending'] == 0
         and isinstance(boundary['sessions'], list) and len(boundary['sessions']) == 13
         and len({row['id'] for row in boundary['sessions']}) == 13, 'Complete thirteen-session source boundary required')
    parent = next((row for row in boundary['sessions'] if row['id'] == SID), None)
    need(parent and parent['head'] == PARENT_SEQUENCE and parent['headEventID'] == PARENT_EVENT_ID
         and parent['headType'] == 'session.next.step.ended.2', 'Captured idle parent boundary differs')
    need(isinstance(b['currentPolicy']['rules'], list) and len(b['currentPolicy']['rules']) == 13,
         'Existing thirteen-rule policy required')
    pins = b['sourcePins']
    need(digest(pins['sourceManifestSHA256']) and digest(pins['helperSHA256'])
         and digest(pins['filesystemHelperSHA256']) and digest(pins['driverSHA256'])
         and pins['historicalRestoreManifestSHA256'] == RESTORER_R13_MANIFEST
         and pins['checkpointOperatorSHA256'] == CHECKPOINT_OPERATOR_SHA256
         and pins['inventoryAlgorithmSourceSHA256'] == DRIVER_R13_SHA256
         and pins['indexComparatorSHA256'] == EPOCH_HELPER_SHA256, 'Qualified source provenance differs')
    need(all(b.get(key) is False for key in ('nativeInputsCreated', 'nativeVerdictCreated',
         'runtimeStarted', 'providerExecutionStarted', 'automaticRetryPermitted', 'historicalAuthorityPortable')),
         'Restoration cannot create or transfer native authority')
    return b

def project_boundary(facts):
    """Explicit schema projection; all raw source facts remain separately pinned."""
    source = facts['boundary']; rows = []
    keys = {'id', 'head', 'eventCount', 'headEventID', 'headEventType', 'headType',
            'headRawDataSHA256', 'rawEventsSHA256', 'sealHash'}
    for original in source['sessions']:
        need(set(original) == keys and original['headEventType'] == original['headType'],
             'Raw source boundary type/shape differs')
        row = {key: value for key, value in original.items() if key != 'headEventType'}
        row['encoding'] = 'canonical-json-array-id-seq-type-raw-data-lf'
        rows.append(row)
    return {'sessions': rows, 'nativeInputsPending': source['nativeInputsPending']}

def validate_facts(raw, binding):
    need(sha(raw) == FACTS_SHA256, 'Actual final native facts required')
    value = parse(raw)
    need(value['schema'] == 'sol-native-boundary-facts-7756' and value['executionHost'] is None
         and value['checkpointSourceHost'] == value['nativeProofHost'] == SOURCE_HOST
         and value['historicalValidationProofHost'] == OVERLAY_SOURCE_HOST
         and value['historicalCheckpointID'] == CHECKPOINT['checkpointID']
         and value['sourceDatabaseInventorySHA256'] == INVENTORY_SHA256, 'Facts attribution differs')
    need(project_boundary(value) == binding['boundary'], 'Explicit source boundary projection differs')
    parent = value['parentBoundary']
    need(parent['id'] == SID and parent['head'] == PARENT_SEQUENCE
         and parent['headEventID'] == PARENT_EVENT_ID and parent['finish'] == 'stop'
         and parent['sealHash'] == SHARED_SEALED_ANCESTOR['lastSealHash']
         and value['sealedParentPrefixSHA256'] == PARENT_SEALED_PREFIX_SHA256,
         'Exact sealed terminal source boundary required')
    need(value['preservedPlanAndCurrent'] == PLAN_AND_CURRENT
         and value['originalObserverVerdict'] == ORIGINAL_OBSERVER_VERDICT
         and value['originalObserverStderrSHA256'] == ORIGINAL_OBSERVER_STDERR_SHA256
         and value['currentExecutionAuthorityCreated'] is False,
         'Exact archived plan, CURRENT and original observer refusal required')
    for name in ('currentPolicy', 'nativeEvidence', 'parentSessionID', 'projectID'):
        need(value[name] == binding[name], 'Source fact projection differs: ' + name)
    need(value['reviewCallsAfterValidation'] == value['reviewReceiptsAfterValidation'] == []
         and value['databaseOpenedReadOnly'] is True and value['providerExecutionStarted'] is False
         and value['nativeInputSubmitted'] is False, 'Source absence/readonly evidence differs')
    return value

def validate_inventory(raw, facts):
    need(sha(raw) == INVENTORY_SHA256, 'Actual final database inventory required')
    value = parse(raw)
    need(value['kind'] == 'sol-read-only-final-checkpoint-inventory-7756'
         and value['checkpointSourceHost'] == value['nativeProofHost'] == SOURCE_HOST
         and value['executionHost'] is None and value['journalMode'] == 'delete'
         and value['digestAlgorithmSourceSHA256'] == DRIVER_R13_SHA256, 'Inventory provenance differs')
    for name, field in (('orchestra.sqlite', 'database'), ('authoring.sqlite3', 'authoringDatabase')):
        need(all(value[field][key] == PAIR[name][key] for key in ('bytes', 'sha256')), 'Inventoried pair differs')
    need(len(value['credentials']) == 9 and all(row['valueClass'] == 'placeholder'
         and row['valueSHA256'] == sha(b'{}') and 'value' not in row for row in value['credentials']),
         'Nine redacted credential metadata records required')
    need(value['pendingInputs'] == value['enabledScheduledTasks'] == value['runningScheduledTasks'] == 0,
         'Captured pending/scheduler boundary differs')
    need(len(value['relevantSessionPrefixes']) == len(facts['boundary']['sessions']) == 13,
         'Complete relevant prefix roster required')
    for row in facts['boundary']['sessions']:
        current = value['relevantSessionPrefixes'][row['id']]
        need(all(current[key] == row[key] for key in ('id', 'head', 'eventCount', 'headEventID',
              'sealHash', 'rawEventsSHA256')), 'Facts/inventory prefix differs')
    return value

def validate_overlay(raw):
    need(sha(raw) == OVERLAY_MANIFEST_SHA256 and len(raw) == 8283, 'Exact private overlay manifest required')
    value = parse(raw)
    need(value['schema'] == 'sol-native-filesystem-overlay-r15'
         and value['checkpointSourceHost'] == value['nativeProofHost'] == OVERLAY_SOURCE_HOST
         and value['executionHost'] is None and value['sourceDatabaseInventorySHA256'] == OVERLAY_SOURCE_INVENTORY_SHA256
         and value['nativeBoundaryFactsSHA256'] == OVERLAY_SOURCE_FACTS_SHA256, 'Overlay provenance differs')
    need([{key: row[key] for key in ('name', 'path', 'bytes', 'sha256', 'mode', 'role')}
          for row in value['entries']] == OVERLAY_ROWS, 'Exact ten retained overlay members required')
    for row in value['entries']:
        need(row['source']['bytes'] == row['bytes'] and row['source']['sha256'] == row['sha256'],
             'Overlay raw source attribution differs')
    return value

def baseline_projection(inventory):
    return {'schema': 'sol-complete-native-baseline-r15', 'databaseOpenedReadOnly': True,
            'providerExecutionStarted': False, 'nonCredentialTables': len(inventory['nonCredentialTables']),
            'sessions': len(inventory['allSessionIDs']), 'aggregateHeads': len(inventory['allAggregateHeads']),
            'credentials': 9, 'nativeInputsPending': 0, 'enabledSchedules': 0, 'runningSchedules': 0,
            'sourceDatabaseInventorySHA256': INVENTORY_SHA256, 'schemaSHA256': inventory['schemaSHA256'],
            'migrationJournalSHA256': inventory['migrationJournalSHA256'], 'nativeReviewTerminal': False,
            'algorithmSourceSHA256': DRIVER_R13_SHA256}

def validate_filesystem_manifest(value, binding):
    need(value['schema'] == 'sol-restored-filesystem-roster-r15'
         and value['checkpointSourceHost'] == value['nativeProofHost'] == SOURCE_HOST
         and value['executionHost'] == binding['executionHost']
         and value['overlayManifestSHA256'] == OVERLAY_MANIFEST_SHA256
         and value['historicalTransportBindingSHA256'] == HISTORICAL_BINDING_SHA256,
         'Filesystem roster provenance differs')
    rows = value['members']
    need(isinstance(rows, list) and rows and [row['path'] for row in rows] == sorted({row['path'] for row in rows}),
         'Complete unique sorted filesystem roster required')
    for row in rows:
        path = Path(row['path'])
        need(path.is_absolute() and '..' not in path.parts
             and (path.is_relative_to(ROOT) or path.is_relative_to(CASE)), 'Filesystem roster path exceeds scope')
        need(type(row['bytes']) is int and row['bytes'] >= 0 and digest(row['sha256'])
             and type(row['mode']) is int and row['mode'] in (0o400, 0o600, 0o644, 0o755)
             and isinstance(row['origins'], list) and row['origins'], 'Filesystem member descriptor differs')
    by_path = {row['path']: row for row in rows}
    for row in OVERLAY_ROWS:
        actual = by_path.get(row['path'])
        need(actual and all(actual[key] == row[key] for key in ('bytes', 'sha256', 'mode')), 'Overlay member missing from roster')
    for path, pin in ((HISTORY / 'original-index-8172.raw', OLD_INDEX_SHA256),
                      (TRANSPORT / 'source-case-index.raw', INDEX_SHA256)):
        row = by_path.get(str(path))
        need(row and row['bytes'] == INDEX_BYTES and row['sha256'] == pin and row['mode'] == 0o400,
             'Immutable historical/source index copy missing')
    need(value['rosterSHA256'] == sha(encoded(rows)) == FILESYSTEM_ROSTER_SHA256
         and value['membersCount'] == len(rows) == FILESYSTEM_ROSTER_MEMBERS,
         'Filesystem roster digest differs')
    return value

def validate_restoration(binding, mapping, restored, inventory, filesystem, paired):
    validate_binding(binding)
    common = ('executionHost', 'checkpointSourceHost', 'nativeProofHost', 'historicalLineage', 'hostRoot',
              'caseDirectory', 'runtime', 'case', 'parentSessionID', 'projectID', 'boundary', 'currentPolicy',
              'nativeEvidence', 'hostedReview', 'custodyRecipient', 'pairedCheckpoint', 'configuration',
              'currentCase', 'indexPolicy', 'sourcePins', 'sourceDatabaseInventorySHA256', 'nativeBoundaryFactsSHA256')
    for document, schema in ((mapping, 'sol-transport-recovery-map-r15'), (restored, 'sol-current-state-restoration-r15')):
        need(document['schema'] == schema and all(document[key] == binding[key] for key in common),
             'Current restoration projection differs')
        need(document['bindingSHA256'] == sha(encoded(binding))
             and document['helperSHA256'] == binding['sourcePins']['helperSHA256']
             and document['filesystemManifestSHA256'] == sha(encoded(filesystem))
             and document['pairedInstallationSHA256'] == sha(encoded(paired)), 'Restoration raw links differ')
        need(all(document.get(key) is False for key in ('nativeInputsCreated', 'nativeVerdictCreated',
             'providerExecutionStarted', 'runtimeStarted', 'historicalAuthorityPortable')), 'Restoration authority claim differs')
    need(restored['transportMapSHA256'] == sha(encoded(mapping))
         and restored['wholeNativeBaseline'] == paired['wholeNativeBaseline'] == baseline_projection(inventory),
         'Whole native baseline differs')
    validate_filesystem_manifest(filesystem, binding)
    need(paired['schema'] == 'sol-paired-source-installation-r15'
         and paired['executionHost'] == binding['executionHost']
         and paired['checkpointSourceHost'] == paired['nativeProofHost'] == SOURCE_HOST
         and paired['bindingSHA256'] == sha(encoded(binding))
         and paired['sourceCheckpointReceiptSHA256'] == CHECKPOINT['receiptSHA256']
         and paired['sourceDecryptionReadbackSHA256'] == CHECKPOINT['decryptedSourceReadbackSHA256'],
         'Paired installation provenance differs')
    for name, expected in PAIR.items():
        info = paired['pairedFiles'][name]
        need(info['path'] == str(ROOT / name) and info['mode'] == 0o600
             and all(info[key] == expected[key] for key in ('bytes', 'sha256')), 'Paired installation descriptor differs')
    native_authoring = paired['nativeAuthoringDatabase']
    need(native_authoring['path'] == str(ROOT / 'data/orchestra/relay' / PROJECT / 'authoring.sqlite3')
         and native_authoring['mode'] == 0o600 and all(native_authoring[key] == PAIR['authoring.sqlite3'][key]
         for key in ('bytes', 'sha256')), 'Native authoring copy differs')
    need(all(paired.get(key) is False for key in ('nativeInputsCreated', 'nativeVerdictCreated', 'runtimeStarted')),
         'Paired copy cannot create native authority')
    binary = mapping['nativeBinary']
    need(isinstance(binary['path'], str) and Path(binary['path']).is_absolute()
         and digest(binary['sha256']) and type(binary['bytes']) is int and binary['bytes'] > 0
         and type(binary['mode']) is int and binary['mode'] & 0o111
         and restored['nativeBinary'] == binary, 'Actual native executable descriptor differs')
    need(restored['restoredCredentials'] == {'count': 9, 'nonPlaceholderValues': 0,
         'activeCredentialID': 'cred_2342217a90011cSCOUs58E33uJ'}, 'Restored credential projection differs')
    return restored

def validate_bundle(bundle, expected_source_host=None, expected_native_proof_host=None):
    need(isinstance(bundle, dict) and set(bundle) == {'schema', 'assets'}
         and bundle['schema'] == 'sol-transport-restoration-bundle-r15'
         and set(bundle['assets']) == set(BUNDLE_PATHS), 'Complete restoration raw bundle required')
    raws = {name: unpack(value) for name, value in bundle['assets'].items()}
    values = {name: parse(raw) for name, raw in raws.items()}
    b = validate_binding(values['binding'])
    need(raws['binding'] == encoded(b), 'Canonical new binding required')
    facts = validate_facts(raws['facts'], b)
    inventory = validate_inventory(raws['inventory'], facts)
    need(expected_source_host in (None, b['checkpointSourceHost'])
         and expected_native_proof_host in (None, b['nativeProofHost']), 'Requested historical hosts differ')
    need(sha(raws['checkpointReceipt']) == CHECKPOINT['receiptSHA256']
         and sha(raws['sourceRestoration']) == CHECKPOINT['decryptedSourceReadbackSHA256'],
         'Actual d327 restoration raw evidence required')
    receipt, source = values['checkpointReceipt'], values['sourceRestoration']
    need(receipt['checkpointID'] == source['checkpointID'] == CHECKPOINT['checkpointID']
         and receipt['ciphertextSHA256'] == source['ciphertextSHA256'] == CHECKPOINT['ciphertextSHA256']
         and source['restored'] is True and source['sqliteIntegrity'] == 'ok'
         and source['providerExecutionStarted'] is False, 'Actual source decryption result differs')
    for key in ('mapping', 'restoration', 'filesystemManifest', 'pairedInstallation'):
        need(raws[key] == encoded(values[key]), 'Canonical new restoration document required')
    m, r = values['mapping'], values['restoration']
    validate_restoration(b, m, r, inventory, values['filesystemManifest'], values['pairedInstallation'])
    pins = dict(zip(TRANSPORT_KEYS, (sha(raws['binding']), sha(raws['mapping']), sha(raws['restoration']))))
    pins.update(sourceDatabaseInventorySHA256=sha(raws['inventory']), nativeBoundaryFactsSHA256=sha(raws['facts']))
    return {'schema': 'sol-transport-restoration-proof-r15', 'executionHost': b['executionHost'],
            'checkpointSourceHost': b['checkpointSourceHost'], 'nativeProofHost': b['nativeProofHost'],
            'historicalLineage': b['historicalLineage'], 'transportPins': pins, 'checkpoint': b['pairedCheckpoint'],
            'activeSourceCheckpoint': copy.deepcopy(b['pairedCheckpoint']),
            'historicalExecutionCheckpoint': copy.deepcopy(HISTORICAL_EXECUTION),
            'sharedSealedAncestor': copy.deepcopy(SHARED_SEALED_ANCESTOR),
            'terminalPrefix': copy.deepcopy(SHARED_SEALED_ANCESTOR), 'planCurrentOrigin': copy.deepcopy(SOURCE_HOST),
            'closedExecutorRound': closed_executor_round(), 'archivedReviewObserved': True,
            'archivedPlanPrefixSHA256': PARENT_SEALED_PREFIX_SHA256,
            'sourceBoundary': b['boundary'], 'currentPolicy': b['currentPolicy'], 'nativeEvidence': b['nativeEvidence'],
            'case': b['currentCase'], 'runtime': dict(b['runtime'], nativeBinary=m['nativeBinary']),
            'filesystem': {'manifestSHA256': sha(raws['filesystemManifest']),
                'rosterSHA256': values['filesystemManifest']['rosterSHA256'],
                'members': values['filesystemManifest']['membersCount'], 'overlayManifestSHA256': OVERLAY_MANIFEST_SHA256},
            'restoredCredentials': r['restoredCredentials'], 'indexPolicy': b['indexPolicy'],
            'sourceManifestSHA256': b['sourcePins']['sourceManifestSHA256'],
            'originalReviewAbsent': facts['reviewCallsAfterValidation'] == facts['reviewReceiptsAfterValidation'] == [],
            'preservedPlanAndCurrent': facts['preservedPlanAndCurrent'],
            'sealedParentPrefixSHA256': facts['sealedParentPrefixSHA256'],
            'originalObserverVerdict': facts['originalObserverVerdict'],
            'originalObserverStderrSHA256': facts['originalObserverStderrSHA256'],
            'historicalAuthorityPortable': False}

def checked_package(directory, expected_sha, schema=None):
    directory = Path(directory)
    need(directory.is_absolute() and directory.resolve(strict=True) == directory, 'Physical source directory required')
    raw = regular(directory / 'source-manifest.json')[0]
    need(sha(raw) == expected_sha, 'Qualified manifest differs')
    manifest = parse(raw)
    need(schema is None or manifest['schema'] == schema, 'Qualified source schema differs')
    files = {}; paths = []
    for row in manifest['files']:
        name = row.get('path', row.get('file')); relative(name); paths.append(name)
        files[name] = read_exact(directory / name, row, 32 * 1024 * 1024)
    need(len(paths) == len(set(paths)) and paths, 'Unique complete source roster required')
    return {'directory': directory, 'manifestRaw': raw, 'manifest': manifest, 'files': files, 'manifestSHA256': expected_sha}

def module(raw, name, path):
    result = types.ModuleType(name); result.__file__ = str(path)
    exec(compile(raw, str(path), 'exec'), result.__dict__)
    return result

class Facade:
    """Per-instance checked dependencies; qualified modules and their globals stay intact."""
    def __init__(self, own, old, epoch, filesystem):
        object.__setattr__(self, '_own', own); object.__setattr__(self, '_old', old)
        object.__setattr__(self, '_epoch', epoch); object.__setattr__(self, '_filesystem', filesystem)
    def __setattr__(self, name, value):
        raise AttributeError('Checked facade is immutable')
    def __getattr__(self, name):
        if name in ('ROOT', 'CASE', 'RUNTIME', 'TRANSPORT', 'SID', 'PROJECT', 'PAIR', 'HEX64'):
            return globals()[name]
        if name == 'INVENTORY_SHA':
            return INVENTORY_SHA256
        if name in ('need', 'sha', 'encoded', 'parse', 'now', 'regular', 'read_exact', 'validate_host',
                    'validate_facts', 'validate_inventory', 'validate_overlay', 'validate_bundle',
                    'validate_filesystem_manifest', 'baseline_projection', 'project_boundary'):
            return globals()[name]
        if name in ('hash_file', 'git', 'write_new', 'parent_directories'):
            return getattr(self._old['helper'], name)
        if name == 'descriptor':
            return self._old['helper'].hash_file
        raise AttributeError(name)
    def validate_binding(self, binding):
        validate_binding(binding)
        pins = binding['sourcePins']
        need(pins['sourceManifestSHA256'] == self._own['manifestSHA256'], 'Current qualified restorer differs')
        for key, file in (('helperSHA256', 'restore_r15.py'), ('filesystemHelperSHA256', 'filesystem_r15.py'),
                          ('driverSHA256', 'driver_r15.py')):
            need(pins[key] == sha(self._own['files'][file]), 'Actual source member differs')
        return binding
    def load_context(self, directory, expected_pins):
        directory = Path(directory)
        need(directory == TRANSPORT, 'Canonical R15 transport namespace required')
        verify_historical_execution_files(HISTORICAL_EXECUTION_DIRECTORY)
        raw = {name: regular(directory / path)[0] for name, path in BUNDLE_PATHS.items()}
        bundle = {'schema': 'sol-transport-restoration-bundle-r15', 'assets': {name: asset(value) for name, value in raw.items()}}
        proof = validate_bundle(bundle); self.validate_binding(parse(raw['binding']))
        need(set(expected_pins) in (set(TRANSPORT_KEYS), set(TRANSPORT_KEYS + SOURCE_KEYS))
             and all(proof['transportPins'][key] == value for key, value in expected_pins.items()), 'Explicit transport pins differ')
        context = {name: parse(value) for name, value in raw.items()}
        context.update(hashes={key: proof['transportPins'][key] for key in TRANSPORT_KEYS},
                       helper=self, restorer=self, proof=proof, bundle=bundle)
        return context
    def hosted_files(self, binding):
        self.validate_binding(binding)
        return self._filesystem.hosted_files(self, binding)
    def state(self, binding, require_database=False):
        need(require_database is False, 'Current filesystem verifier does not inspect native databases')
        self.validate_binding(binding)
        return self._filesystem.state(self, binding)
    def verify_cohort_files(self, binding):
        self.validate_binding(binding)
        return self._filesystem.verify_cohort_files(self, binding)
    def verify_protected_cohort(self, binding):
        self.validate_binding(binding)
        return self._filesystem.verify_cohort_files(self, binding, protected_only=True)
    def verify_native(self, db, binding, mode='prefix', idle=True):
        self.validate_binding(binding)
        return self._filesystem.verify_native(self, db, binding, mode, idle)
    def verify_preserved_prefixes(self, db, binding):
        self.validate_binding(binding)
        return self._filesystem.verify_native(self, db, binding, 'prefix', False, allow_current_task=True)
    def verify_current(self, context, *, native_mode='prefix', idle=True):
        need(context['helper'] is self, 'Verified per-instance context required')
        fresh = self.load_context(TRANSPORT, context['proof']['transportPins'])
        need(fresh['proof'] == context['proof'], 'Restoration context changed')
        self._filesystem.host_readback(self, fresh['binding'])
        with contextlib.closing(sqlite3.connect((ROOT / 'orchestra.sqlite').as_uri() + '?mode=ro', uri=True)) as db:
            db.execute('PRAGMA query_only=ON')
            native = self.verify_native(db, fresh['binding'], native_mode, idle)
        return {'proof': fresh['proof'], 'currentState': self.state(fresh['binding'], False),
                'filesystem': self.verify_cohort_files(fresh['binding']), 'nativeBoundary': native}

def bootstrap(source_directory, expected_manifest_sha, legacy_source_directory):
    own = checked_package(source_directory, expected_manifest_sha, 'sol-native-restorer-source-r15')
    old = checked_package(legacy_source_directory, RESTORER_R13_MANIFEST, 'sol-v11-transport-restore-source-r13')
    need(sha(old['files']['restore_helper_r13.py']) == HELPER_R13_SHA256
         and sha(old['files']['driver_r13.py']) == DRIVER_R13_SHA256, 'Historical source primitives differ')
    old['helper'] = module(old['files']['restore_helper_r13.py'], 'r15_intact_r13_helper', old['directory'] / 'restore_helper_r13.py')
    old['driver'] = module(old['files']['driver_r13.py'], 'r15_intact_r13_driver', old['directory'] / 'driver_r13.py')
    epoch_raw = own['files']['qualified/index_stat_epoch_r13.py']
    need(sha(epoch_raw) == EPOCH_HELPER_SHA256, 'Exact qualified pure index comparator required')
    epoch = module(epoch_raw, 'r15_intact_index_epoch', own['directory'] / 'qualified/index_stat_epoch_r13.py')
    filesystem = module(own['files']['filesystem_r15.py'], 'r15_filesystem', own['directory'] / 'filesystem_r15.py')
    helper = Facade(own, old, epoch, filesystem)
    return {'helper': helper, 'files': own['files'], 'manifest': own['manifest'], 'legacy': old}
