#!/usr/bin/env python3
"""Verify only public delivery bytes; optionally restore exact transport blocks.

This is a data-packaging check, not a product test, runtime invocation or vote.
The default reads only this directory. --against-sources also reads the exact
explicit public files in sections.json. --restore-blocks writes only blocks/
under this delivery directory, reproducing packet byte slices unchanged.
"""
import argparse
import hashlib
import json
from pathlib import Path

if not __debug__:
    raise RuntimeError('Run without -O / PYTHONOPTIMIZE: assertions are required for byte verification.')

HERE = Path(__file__).resolve().parent
WORKSPACE = HERE.parents[2]
STATE = 'PREPARED_NOT_FROZEN_NOT_DISPATCHED'


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def read_json(name):
    return json.loads((HERE / name).read_bytes())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--against-sources', action='store_true')
    parser.add_argument('--restore-blocks', action='store_true')
    args = parser.parse_args()
    manifest = read_json('manifest.json')
    assert manifest['state'] == STATE
    for record in [manifest['packet'], manifest['selected_sources'],
                   manifest['section_map'], manifest['block_map'], *manifest['scripts']]:
        path = HERE / record['path']
        assert path.resolve().is_relative_to(HERE)
        raw = path.read_bytes()
        assert len(raw) == record['byte_length'] and sha(raw) == record['sha256'], str(path)
    packet = (HERE / manifest['packet']['path']).read_bytes()
    packet.decode('utf-8')
    sections = read_json('sections.json')['sections']
    selections = read_json('selected-sources.json')['sections']
    assert len(sections) == len(selections) == manifest['section_count']
    for section, selected in zip(sections, selections):
        assert all(section[key] == value for key, value in selected.items())
        lo, hi = section['packet_literal_span_0based_half_open']
        raw = packet[lo:hi]
        assert len(raw) == section['byte_length'] and sha(raw) == section['sha256']
        assert section['source_file_span_0based_half_open'] == [0, len(raw)]
        raw.decode('utf-8')
        if args.against_sources:
            relative = Path(section['path'])
            assert not relative.is_absolute() and '..' not in relative.parts
            assert relative.parts[:2] == ('review121-evaluation', 'supplement-01')
            assert relative.parts[2] in {'delivery', 'ev01-02', 'code-delivery',
                'runtime-modules', 'enforcement-code', 'historical-runtime-evidence', 'source-provenance'}
            source = (WORKSPACE / relative).resolve()
            assert source.is_relative_to(WORKSPACE)
            assert source.read_bytes() == raw
    block_doc = read_json('blocks.json')
    blocks = block_doc['blocks']
    assert len(blocks) == manifest['block_count']
    reconstructed = bytearray()
    cursor = 0
    for block in blocks:
        lo, hi = block['packet_span_0based_half_open']
        assert lo == cursor and lo < hi <= len(packet)
        expected = packet[lo:hi]
        path = HERE / block['path']
        assert path.resolve().is_relative_to(HERE / 'blocks')
        if args.restore_blocks:
            path.parent.mkdir(exist_ok=True)
            if path.exists():
                assert path.read_bytes() == expected
            else:
                path.write_bytes(expected)
        actual = path.read_bytes()
        assert actual == expected
        actual.decode('utf-8')
        assert 0 < len(actual) <= 22000 <= 25000
        assert len(actual) == block['byte_length'] and sha(actual) == block['sha256']
        for overlap in block['source_literal_overlaps']:
            section = next(s for s in sections if s['id'] == overlap['section_id'])
            slo, shi = overlap['source_file_span_0based_half_open']
            blo, bhi = overlap['block_span_0based_half_open']
            base = section['packet_literal_span_0based_half_open'][0]
            assert actual[blo:bhi] == packet[base+slo:base+shi]
        reconstructed.extend(actual)
        cursor = hi
    assert cursor == len(packet) and bytes(reconstructed) == packet
    assert manifest['final_obligations'] == {'count': 51, 'status': 'PENDING_FINAL_EVIDENCE'}
    assert manifest['freeze_commit'] is None and manifest['dispatch_ref'] is None
    print(json.dumps({'state': STATE, 'packet_bytes': len(packet), 'packet_sha256': sha(packet),
        'sections': len(sections), 'blocks': len(blocks),
        'exact_section_identities': True, 'exact_block_reconstruction': True,
        'explicit_public_sources_compared': args.against_sources,
        'no_product_runtime_cas_network_or_judgment': True}, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
