"""Assemble already-reviewed data. Does not import or run product code."""
from pathlib import Path
import hashlib
import json
import shutil
import tarfile

ROOT = Path('/workspace/scratch/3059f8fa30dc')
DEST = ROOT / 'r35-publish/docs/specs/atlas-2/execution/evidence/r35/performance'


def read(path):
    return json.loads(path.read_text())


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


images = ROOT / 'r35-image-review/results'
inventory = read(images / 'image-inventory.json')
plan = read(images / 'representative-plan.json')
root_review = read(images / 'root-visual-review.json')
independent = read(images / 'independent-visual-review.json')
assert independent['failedImages'] == 0
viewed = {}
for reviewer, entries in [('root', root_review['files']), ('r33_recovery_review', independent['entries'])]:
    for entry in entries:
        assert entry['directlyViewed'] is True
        row = viewed.setdefault(entry['path'], {'path': entry['path'], 'sha256': entry['sha256'], 'reviewers': []})
        assert row['sha256'] == entry['sha256']
        row['reviewers'].append(reviewer)
assert set(viewed) == {row['path'] for row in plan['queue']}
assert len(viewed) == 13
representatives = {}
for row in viewed.values():
    representatives.setdefault(row['sha256'], row['path'])
assert len(representatives) == 11
assert len(inventory['records']) == 306
assert all(row['sha256'] in representatives and row['hashMatchesReceipt'] and row['bytesMatchReceipt']
           and row['fullBytesEqualToClassRepresentative'] and row['fullRGBEqualToClassRepresentative']
           for row in inventory['records'])
visual = {
    'schema': 'atlas-r35-completed-bitmap-review-v1',
    'runId': 47133493251,
    'snapshot': '0bcf20c15fb5211da09fd0643662943881ab6c22',
    'result': 'ALL_RECORDED_BITMAPS_LINKED_TO_REVIEWED_USEFUL_STATES',
    'originalPngCount': 306, 'originalBytesVerified': True,
    'distinctByteClasses': 11, 'distinctRgbClasses': 11,
    'directlyViewedDistinctOriginalFiles': 13,
    'viewRecordsAcrossReviewers': 14,
    'otherOriginalsLinkedByCompleteByteEquality': 293,
    'explanation': 'Thirteen original files were opened directly. One was viewed by both reviewers; two planned files repeat an already represented byte class. This covers eleven distinct visual classes. Other identical originals are not counted as direct views.',
    'originalsAndInitialInventoryModified': False,
    'inputs': [{'path': p.name, 'sha256': sha(p)} for p in [images/'image-inventory.json', images/'representative-plan.json', images/'root-visual-review.json', images/'independent-visual-review.json']],
    'directlyViewed': list(viewed.values()),
    'coverage': [{'path': row['path'], 'sha256': row['sha256'], 'operation': row['operation'], 'repeat': row['repeat'],
                  'sampleIndex': row['sampleIndex'], 'directlyViewed': row['path'] in viewed,
                  'reviewedRepresentative': representatives[row['sha256']]} for row in inventory['records']],
    'limits': ['Captured-state utility only; no physical-presentation or human-findability certification.',
               'Only the recorded viewport/theme and visible portions of maps were reviewed.',
               'Manifest identity is established through audited receipt/DOM binding, not by visually reading a full manifest hash.'],
}
write(images/'final-review.json', visual)
shutil.copytree(images, DEST/'images', dirs_exist_ok=True)
shutil.copyfile(ROOT/'r35-image-review/prepared/inventory_images.py', DEST/'images/inventory_images.py')
audit = ROOT/'r35-performance-audit'
report = read(audit/'review.initial.json')
assert report['checks']['total'] == report['checks']['passed'] == 4181
assert report['checks']['failed'] == []
assert sha(audit/'review.initial.json') == '6b14185b90a65db35758d2ffb9f182c44cd7d2206488a03b897e9dee223fdbca'
for name in ['review.initial.json', 'comparison-r33-r35.json', 'contract.json', 'exact-source-provenance.json', 'archive-binding.json', 'execution-manifest.json']:
    shutil.copyfile(audit/name, DEST/name)
archive_path = DEST/'audit-reproducer.tar.xz'
source_files = sorted(path for path in audit.rglob('*') if path.is_file())
with tarfile.open(archive_path, 'w:xz', preset=6) as archive:
    for path in source_files:
        entry = archive.gettarinfo(str(path), arcname=str(path.relative_to(audit)))
        entry.uid = entry.gid = entry.mtime = 0
        entry.uname = entry.gname = ''
        with path.open('rb') as stream:
            archive.addfile(entry, stream)
with tarfile.open(archive_path, 'r:xz') as archive:
    members = archive.getmembers()
    assert len(members) == len(source_files)
    for member in members:
        assert archive.extractfile(member).read() == (audit/member.name).read_bytes()
summary = {
    'schema': 'atlas-r35-final-performance-review-v1',
    'sourceRevision': report['sourceRevision'], 'snapshot': report['snapshot'], 'runId': report['runId'],
    'collection': report['collection'], 'population': report['population'], 'checks': report['checks'],
    'operations': {name: {'samples': row['observed'], 'budgetP95ms': row['budgetP95ms'],
                          'bitmapP95ms': row['bitmapReceiptMs']['p95NearestRank'],
                          'domP95ms': row['domObservationMs']['p95NearestRank'],
                          'primaryNumericalState': row['bitmapNumericalState'],
                          'supplementalEventTimingP95': None if name == 'indexedFirstUsefulMap' else
                          {'lowerMs': row['eventTiming']['lowerMs']['p95NearestRank'], 'upperMs': row['eventTiming']['upperMs']['p95NearestRank'], 'numericalState': row['eventTiming']['numericalState']}}
                   for name, row in report['operations'].items()},
    'bitmapReview': {'result': visual['result'], 'path': 'images/final-review.json', 'sha256': sha(images/'final-review.json'),
                     'directFiles': 13, 'distinctClasses': 11, 'equivalentOtherFiles': 293},
    'corpus': report['corpus'], 'firstMapResourceDiagnostics': report['firstMapResources']['diagnostics'],
    'numericalAudit': {'path': 'review.initial.json', 'sha256': sha(audit/'review.initial.json'), 'originalUnmodified': True},
    'auditReproducer': {'path': archive_path.name, 'bytes': archive_path.stat().st_size, 'sha256': sha(archive_path), 'membersVerified': len(source_files)},
    'qualification': 'NOT_CERTIFIED', 'res05': 'OPEN', 'campaignAcceptance': 'NOT_GRANTED', 'humanSessions': '0/5',
    'limits': ['Bitmap receipt, DOM observation and Event Timing remain distinct; no overhead is subtracted.',
               'The first-map primary bound exceeds 2000 ms. Cached-scope primary bound is within 500 ms. Local-selection primary bound exceeds 100 ms; its supplemental interval reaches 100 ms without margin.',
               'Observed differences from R33 do not isolate causality: source, native-host branches, corpus and independent preparation differ.',
               'Matching product files in later documentation compositions does not transfer the measured corpus, manifest or timing values.'],
}
write(DEST/'review.json', summary)
print(json.dumps({'visualFiles':13,'visualClasses':11,'population':report['population'], 'auditArchiveBytes':archive_path.stat().st_size, 'auditArchiveMembers':len(source_files), 'qualification':summary['qualification']}))
