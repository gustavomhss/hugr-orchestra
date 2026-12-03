#!/usr/bin/env python3
"""Read-only Atlas bitmap inventory. Run only after the R35 artifact is received.

This program does not render, edit, recompress or visually review any image.
Its two JSON outputs contain integrity facts and a PENDING direct-review plan.
"""
from __future__ import annotations

import argparse
import collections
import hashlib
import io
import json
from pathlib import Path

from PIL import Image


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def canon(value) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'))


def decoded(path: Path):
    with Image.open(path) as im:
        im.load()
        return im.size, im.convert('RGB').tobytes(), im.convert('RGBA').tobytes()


def features(row):
    return {f"cell:{row['operation']}:{row['repeat']}", 'state:' + canon(row['expected'])}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--artifact-dir', required=True, type=Path)
    parser.add_argument('--output-dir', required=True, type=Path)
    parser.add_argument('--run-id', required=True, type=int)
    parser.add_argument('--expected-pngs', type=int, default=306)
    parser.add_argument('--expected-repeats', type=int, default=3)
    parser.add_argument('--expected-per-operation-repeat', type=int, default=34)
    args = parser.parse_args()
    root = args.artifact_dir.resolve(strict=True)
    out = args.output_dir.resolve()
    if out == root or root in out.parents:
        raise ValueError('Keep derived output outside the original artifact directory')

    receipt_paths = sorted(root.rglob('atlas-performance-receipt.json'))
    if not receipt_paths:
        raise ValueError('No Atlas performance receipt found')
    records, receipts, errors = [], [], []
    byte_reps, rgb_reps = {}, {}
    mapped_paths, sample_keys = set(), set()
    all_pngs = {p.resolve() for receipt in receipt_paths for p in receipt.parent.glob('*.png')}
    for receipt_path in receipt_paths:
        receipt_bytes = receipt_path.read_bytes()
        receipt = json.loads(receipt_bytes)
        repeat = receipt['repeatEachIndex']
        profile = receipt['profile']
        viewport, scale = profile['viewport'], profile['deviceScaleFactor']
        dimensions = [round(viewport['width'] * scale), round(viewport['height'] * scale)]
        samples = receipt['samples']
        receipts.append({'path': receipt_path.relative_to(root).as_posix(),
                         'sha256': sha(receipt_bytes), 'bytes': len(receipt_bytes),
                         'repeat': repeat, 'sampleCount': len(samples),
                         'counts': dict(collections.Counter(s['operation'] for s in samples)),
                         'profile': {k: profile.get(k) for k in ('viewport', 'deviceScaleFactor', 'theme', 'renderer')},
                         'originalBitmapReview': receipt.get('bitmapReview'),
                         'originalQualification': receipt.get('qualification'),
                         'originalErrors': receipt.get('errors'), 'originalError': receipt.get('error')})
        for sample in samples:
            bitmap = sample.get('bitmap')
            sample_key = (repeat, sample['operation'], sample['index'])
            if sample_key in sample_keys:
                errors.append({'kind': 'duplicateSampleKey', 'key': sample_key})
            sample_keys.add(sample_key)
            if not bitmap or not bitmap.get('path'):
                errors.append({'kind': 'sampleWithoutBitmap', 'key': sample_key})
                continue
            recorded_path = bitmap['path'].replace('\\', '/')
            path = (receipt_path.parent / Path(recorded_path).name).resolve()
            relative = path.relative_to(root).as_posix()
            row = {'path': relative, 'absolutePath': str(path), 'receiptPath': receipt_path.relative_to(root).as_posix(),
                   'repeat': repeat, 'operation': sample['operation'], 'sampleIndex': sample['index'],
                   'state': sample.get('state'), 'expected': sample.get('expected'),
                   'usefulBitmapReceiptMs': sample.get('usefulBitmapReceiptMs'),
                   'originalBitmapReview': bitmap.get('review'), 'directlyViewed': False,
                   'visualReview': 'PENDING'}
            records.append(row)
            if not recorded_path.endswith(relative):
                errors.append({'kind': 'receiptPathMismatch', 'path': relative, 'recordedPath': recorded_path})
            if path in mapped_paths:
                errors.append({'kind': 'multiplyReferencedPNG', 'path': relative})
            mapped_paths.add(path)
            if not path.is_file():
                errors.append({'kind': 'missingPNG', 'path': relative})
                continue
            raw = path.read_bytes()
            row.update({'sha256': sha(raw), 'bytes': len(raw),
                        'hashMatchesReceipt': sha(raw) == bitmap['sha256'],
                        'bytesMatchReceipt': len(raw) == bitmap['bytes']})
            if not row['hashMatchesReceipt'] or not row['bytesMatchReceipt']:
                errors.append({'kind': 'receiptIntegrityMismatch', 'path': relative})
            try:
                with Image.open(io.BytesIO(raw)) as im:
                    if im.format != 'PNG':
                        raise ValueError('Not a PNG')
                    im.verify()
                with Image.open(io.BytesIO(raw)) as im:
                    im.load()
                    if getattr(im, 'n_frames', 1) != 1:
                        raise ValueError('Animated image requires separate frame analysis')
                    rgb, rgba = im.convert('RGB').tobytes(), im.convert('RGBA').tobytes()
                    colour = {k: im.info.get(k) for k in ('gamma', 'srgb', 'chromaticity') if k in im.info}
                    if im.info.get('icc_profile'):
                        colour['iccProfileSha256'] = sha(im.info['icc_profile'])
                    row.update({'width': im.width, 'height': im.height, 'mode': im.mode,
                                'decodedRGBSHA256': sha(rgb), 'decodedRGBASHA256': sha(rgba),
                                'alphaIsOpaque': im.convert('RGBA').getchannel('A').getextrema() == (255, 255),
                                'colourMetadata': colour, 'colourMetadataSha256': sha(canon(colour).encode()),
                                'dimensionsMatchProfile': [im.width, im.height] == dimensions,
                                'pngStructureVerified': True})
                if not row['dimensionsMatchProfile']:
                    errors.append({'kind': 'dimensionMismatch', 'path': relative, 'expected': dimensions})
                byte_key = row['sha256']
                byte_rep = byte_reps.setdefault(byte_key, relative)
                row['fullBytesEqualToClassRepresentative'] = raw == (root / byte_rep).read_bytes()
                rgb_key = f"{row['width']}x{row['height']}:{row['decodedRGBSHA256']}"
                rgb_rep = rgb_reps.setdefault(rgb_key, relative)
                if rgb_rep == relative:
                    pixels_equal = True
                else:
                    rep_size, rep_rgb, _ = decoded(root / rgb_rep)
                    pixels_equal = rep_size == (row['width'], row['height']) and rgb == rep_rgb
                row.update({'byteClassRepresentative': byte_rep, 'rgbClassKey': rgb_key,
                            'rgbClassRepresentative': rgb_rep, 'fullRGBEqualToClassRepresentative': pixels_equal,
                            'visualIdentityKey': f"{rgb_key}:{row['decodedRGBASHA256']}:{row['colourMetadataSha256']}"})
                if not row['fullBytesEqualToClassRepresentative'] or not pixels_equal:
                    errors.append({'kind': 'hashClassEqualityMismatch', 'path': relative})
            except Exception as exc:
                row['pngStructureVerified'] = False
                errors.append({'kind': 'pngDecodeFailure', 'path': relative, 'detail': str(exc)})

    operations = ('indexedFirstUsefulMap', 'cachedScope', 'localSelection')
    cell_counts = collections.Counter((r['operation'], r['repeat']) for r in records)
    for operation in operations:
        for repeat in range(args.expected_repeats):
            if cell_counts[(operation, repeat)] != args.expected_per_operation_repeat:
                errors.append({'kind': 'cellCountMismatch', 'operation': operation, 'repeat': repeat,
                               'actual': cell_counts[(operation, repeat)], 'expected': args.expected_per_operation_repeat})
    if len(receipt_paths) != args.expected_repeats:
        errors.append({'kind': 'receiptCountMismatch', 'actual': len(receipt_paths)})
    if len(all_pngs) != args.expected_pngs or len(records) != args.expected_pngs:
        errors.append({'kind': 'totalCountMismatch', 'pngFiles': len(all_pngs), 'sampleRecords': len(records),
                       'expected': args.expected_pngs})
    unreferenced = sorted(p.relative_to(root).as_posix() for p in all_pngs - mapped_paths)
    if unreferenced:
        errors.append({'kind': 'unreferencedCanonicalPNGs', 'paths': unreferenced})

    valid = [r for r in records if r.get('pngStructureVerified')]
    byte_groups, rgb_groups, visual_groups = collections.defaultdict(list), collections.defaultdict(list), collections.defaultdict(list)
    for row in valid:
        byte_groups[row['sha256']].append(row)
        rgb_groups[row['rgbClassKey']].append(row)
        visual_groups[row['visualIdentityKey']].append(row)

    # Every byte class gets a representative. Prefer coverage of operation/repeat
    # and expected-state variants before adding a clearly labelled duplicate.
    selected, covered = {}, set()
    def select(row, reason):
        item = selected.setdefault(row['path'], {'record': row, 'selectionReasons': []})
        if reason not in item['selectionReasons']:
            item['selectionReasons'].append(reason)
        covered.update(features(row))
    for byte_hash, group in sorted(byte_groups.items(), key=lambda kv: (len(kv[1]), kv[0])):
        row = min(group, key=lambda r: (-len(features(r) - covered), r['repeat'], r['sampleIndex'], r['path']))
        select(row, 'Representative of a distinct complete-PNG-byte class')
    required = set().union(*(features(r) for r in valid)) if valid else set()
    while required - covered:
        row = min(valid, key=lambda r: (-len(features(r) - covered), r['repeat'], r['sampleIndex'], r['path']))
        select(row, 'Additional member needed to cover an operation/repeat cell or expected-state variant')

    queue = []
    for item in selected.values():
        row = item['record']
        queue.append({**{k: row[k] for k in ('path', 'absolutePath', 'repeat', 'operation', 'sampleIndex', 'expected',
                                             'sha256', 'bytes', 'width', 'height', 'mode', 'decodedRGBSHA256',
                                             'decodedRGBASHA256', 'rgbClassKey', 'visualIdentityKey')},
                      'selectionReasons': item['selectionReasons'],
                      'byteClassMemberCount': len(byte_groups[row['sha256']]),
                      'rgbClassMemberCount': len(rgb_groups[row['rgbClassKey']]),
                      'directlyViewed': False, 'visualReview': 'PENDING'})

    def classes(groups, key):
        return [{'key': group_key, 'representativePath': group[0]['path'],
                 'memberCount': len(group), 'memberPaths': [r['path'] for r in group],
                 'plannedDirectReviewPaths': [r['path'] for r in group if r['path'] in selected],
                 'operationRepeatCells': sorted({f"{r['operation']}:{r['repeat']}" for r in group}),
                 'equalityVerified': all(r.get(key) for r in group)}
                for group_key, group in sorted(groups.items())]

    receipts_unchanged = all(sha((root / r['path']).read_bytes()) == r['sha256'] for r in receipts)
    images_unchanged = all(sha((root / r['path']).read_bytes()) == r['sha256'] for r in records if 'sha256' in r)
    if not receipts_unchanged or not images_unchanged:
        errors.append({'kind': 'originalChangedDuringRead', 'receiptsUnchanged': receipts_unchanged, 'pngsUnchanged': images_unchanged})
    inventory = {'schemaVersion': 1, 'kind': 'atlas-r35-bitmap-integrity-and-identity-inventory',
        'runId': args.run_id, 'artifactDirectory': str(root),
        'result': 'INTEGRITY_PASS_VISUAL_REVIEW_PENDING' if not errors else 'INTEGRITY_FAILURE_VISUAL_REVIEW_PENDING',
        'originalArtifactModified': False, 'originalBitmapReviewModified': False,
        'receiptsUnchangedSHA256Verified': receipts_unchanged, 'pngsUnchangedSHA256Verified': images_unchanged,
        'receipts': receipts, 'integrity': {'pngFiles': len(all_pngs), 'referencedRecords': len(records),
            'uniqueMappedPaths': len(mapped_paths), 'unreferencedPaths': unreferenced, 'errors': errors,
            'totalPNGBytes': sum(r.get('bytes', 0) for r in records), 'byteClassCount': len(byte_groups),
            'rgbClassCount': len(rgb_groups), 'visualIdentityClassCount': len(visual_groups)},
        'operationRepeatGroups': [{'operation': op, 'repeat': rep, 'count': count,
            'byteClassCount': len({r.get('sha256') for r in valid if (r['operation'], r['repeat']) == (op, rep)}),
            'rgbClassCount': len({r['rgbClassKey'] for r in valid if (r['operation'], r['repeat']) == (op, rep)})}
            for (op, rep), count in sorted(cell_counts.items())],
        'byteClasses': classes(byte_groups, 'fullBytesEqualToClassRepresentative'),
        'rgbClasses': classes(rgb_groups, 'fullRGBEqualToClassRepresentative'),
        'records': records, 'directlyViewedFiles': 0,
        'method': 'Pillow PNG verify and complete decode; SHA256 of original file bytes, raw row-major RGB bytes and RGBA bytes. Dimensions are part of the RGB class key. Complete bytes/RGB arrays are compared within each hash class. No image is written.',
        'limits': ['Integrity/identity only. Every visual result remains PENDING until a person or image-capable reviewer opens the original full-resolution file.',
                   'Equal decoded RGB alone ignores alpha and colour interpretation. RGBA hashes, opacity and colour metadata are retained; complete PNG-byte classes remain separate.',
                   'Identical members are mapped by exact equality, not counted as independently viewed files. Timing, off-screen content, transient frames, accessibility and human findability are not certified.']}
    plan = {'schemaVersion': 1, 'kind': 'atlas-r35-full-resolution-review-plan', 'runId': args.run_id,
        'status': 'PENDING_DIRECT_REVIEW', 'integrityResult': inventory['result'],
        'plannedFiles': len(queue), 'plannedDistinctByteClasses': len({q['sha256'] for q in queue}),
        'plannedDistinctRGBClasses': len({q['rgbClassKey'] for q in queue}),
        'additionalMembersOfAlreadyRepresentedByteClasses': len(queue) - len(byte_groups),
        'plannedOperationRepeatCells': sorted({f"{q['operation']}:{q['repeat']}" for q in queue}),
        'directlyViewedFiles': 0, 'queue': queue,
        'instruction': 'Open the original paths at full resolution. Record actual viewed paths and observations separately; mark only those files directlyViewed. Equality may map other members to a reviewed representative but must not increase the direct-view count. Do not modify original receipts or PNGs.',
        'priorReviewReferences': {'r33': '/workspace/scratch/1d6e890bded1/r33-evidence-publish/docs/specs/atlas-2/execution/evidence/r33/performance/image-review.json',
                                 'focalE2E': '/workspace/scratch/3059f8fa30dc/execution/page-visual-review.json'},
        'priorReviewsApplyToThisArtifact': False}
    out.mkdir(parents=True, exist_ok=True)
    for name, value in [('image-inventory.json', inventory), ('representative-plan.json', plan)]:
        (out / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'outputDirectory': str(out), 'result': inventory['result'], 'pngs': len(all_pngs),
                      'byteClasses': len(byte_groups), 'rgbClasses': len(rgb_groups), 'plannedFiles': len(queue),
                      'integrityErrors': len(errors), 'directlyViewedFiles': 0}))
    return 0 if not errors else 1


if __name__ == '__main__':
    raise SystemExit(main())
