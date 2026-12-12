#!/usr/bin/env python3
"""Assemble frozen public text selections; no product, Git, CAS or network access.

Read only selected-sources.json and its explicit public source paths. Every source
must match the declared complete-file SHA256 and byte length. The packet contains
those exact bytes between external delimiters. Blocks are contiguous UTF-8 slices
of the packet, with no inserted per-block header, newline or suffix.
"""
import hashlib
import json
from pathlib import Path

if not __debug__:
    raise RuntimeError('Run without -O / PYTHONOPTIMIZE: assertions are required for byte verification.')

HERE = Path(__file__).resolve().parent
WORKSPACE = HERE.parents[2]
STATE = 'PREPARED_NOT_FROZEN_NOT_DISPATCHED'
TARGET_BYTES = 22000
HARD_MAX_BYTES = 25000


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode('utf-8')


def write_json(name, value):
    (HERE / name).write_bytes(encoded(value))


def identity(path):
    raw = path.read_bytes()
    return {'path': path.name, 'byte_length': len(raw), 'sha256': sha(raw)}


def assert_public_path(relative):
    path = Path(relative)
    assert not path.is_absolute() and '..' not in path.parts
    assert len(path.parts) >= 4
    assert path.parts[:2] == ('review121-evaluation', 'supplement-01')
    assert path.parts[2] in {
        'delivery', 'ev01-02', 'code-delivery', 'runtime-modules',
        'enforcement-code', 'historical-runtime-evidence', 'source-provenance'
    }
    assert not any(part in {'admission-results', 'private-review121',
                           'review118-private', 'cas', 'oracle'} for part in path.parts)
    result = (WORKSPACE / path).resolve()
    assert result.is_relative_to(WORKSPACE)
    return result


def cut_utf8(raw, start):
    limit = min(start + TARGET_BYTES, len(raw))
    if limit == len(raw):
        return limit, 'END_OF_PACKET'
    newline = raw.rfind(b'\n', start, limit)
    if newline >= start:
        return newline + 1, 'AFTER_ORIGINAL_NEWLINE'
    end = limit
    while end > start:
        try:
            raw[start:end].decode('utf-8')
            return end, 'UTF8_BYTE_CONTINUATION_OF_LONG_LINE'
        except UnicodeDecodeError as error:
            assert error.reason == 'unexpected end of data'
            end -= 1
    raise AssertionError('No UTF-8-safe packet partition')


def main():
    config_path = HERE / 'selected-sources.json'
    config_raw = config_path.read_bytes()
    config = json.loads(config_raw)
    assert config['state'] == STATE
    assert config['assembly_ready'] is True, 'Public source selection is not complete yet.'
    selections = config['sections']
    assert len({s['id'] for s in selections}) == len(selections)
    prefix = (
        '# S1-121-E — Supplement01: public literal evidence\n\n'
        f'State: {STATE}.\n'
        f'Candidate E: {config["candidate_id"]}.\n\n'
        'This is one concatenable UTF-8 packet. Source bytes occur only inside '
        'the declared BEGIN_LITERAL / END_LITERAL boundaries. Headers, boundaries '
        'and the separator newline before END_LITERAL are external to each source. '
        'No source newline is added or removed. Exact packet/source byte spans '
        'are recorded in sections.json.\n\n'
        'Transport blocks contain contiguous packet bytes only. Concatenate their '
        'raw bytes in numeric order without inserting text. A long line may cross '
        'UTF-8-safe byte boundaries; blocks.json explicitly identifies these '
        'continuations. A block boundary is not a new source line. No global FIM '
        'or receipt of host delivery is produced by this artifact.\n\n'
    ).encode('utf-8')
    packet = bytearray(prefix)
    sections = []
    for selection in selections:
        source = assert_public_path(selection['path'])
        raw = source.read_bytes()
        assert len(raw) == selection['byte_length'], selection['path']
        assert sha(raw) == selection['sha256'], selection['path']
        raw.decode('utf-8')
        assert b'\x00' not in raw
        header_data = {k: v for k, v in selection.items() if k != 'id'}
        header_data['source_file_span_0based_half_open'] = [0, len(raw)]
        header_data['source_text_rule'] = 'Complete selected file, unchanged bytes; provenance/omissions remain explicit below or in its values.'
        heading = (f'## {selection["id"]}\n'
                   + json.dumps(header_data, ensure_ascii=False, separators=(',', ':'))
                   + f'\nBEGIN_LITERAL {selection["id"]}\n').encode('utf-8')
        frame_start = len(packet)
        packet.extend(heading)
        literal_start = len(packet)
        packet.extend(raw)
        literal_end = len(packet)
        suffix = f'\nEND_LITERAL {selection["id"]}\n\n'.encode('utf-8')
        packet.extend(suffix)
        sections.append({
            **selection,
            'source_file_span_0based_half_open': [0, len(raw)],
            'packet_frame_span_0based_half_open': [frame_start, len(packet)],
            'packet_literal_span_0based_half_open': [literal_start, literal_end],
            'header_byte_length': len(heading),
            'external_suffix_byte_length': len(suffix),
            'source_has_final_newline': raw.endswith(b'\n'),
            'source_final_newline_state_preserved': True,
        })
    packet = bytes(packet)
    packet.decode('utf-8')
    (HERE / 'packet.md').write_bytes(packet)
    section_doc = {
        'schema': 's1-supplement-literal-sections/v1', 'state': STATE,
        'candidate_id': config['candidate_id'],
        'byte_convention': 'UTF-8 bytes; all ranges zero-based half-open',
        'packet': identity(HERE / 'packet.md'),
        'sections': sections,
    }
    write_json('sections.json', section_doc)

    block_dir = HERE / 'blocks'
    block_dir.mkdir(exist_ok=True)
    expected_names = set()
    blocks = []
    start = 0
    while start < len(packet):
        end, split = cut_utf8(packet, start)
        raw = packet[start:end]
        raw.decode('utf-8')
        assert 0 < len(raw) <= TARGET_BYTES <= HARD_MAX_BYTES
        number = len(blocks) + 1
        name = f'block-{number:03d}.txt'
        expected_names.add(name)
        (block_dir / name).write_bytes(raw)
        overlaps = []
        for section in sections:
            lo, hi = section['packet_literal_span_0based_half_open']
            a, b = max(start, lo), min(end, hi)
            if a < b:
                overlaps.append({
                    'section_id': section['id'],
                    'source_file_span_0based_half_open': [a - lo, b - lo],
                    'block_span_0based_half_open': [a - start, b - start],
                })
        blocks.append({
            'id': f'SUP01-{number:03d}', 'path': f'blocks/{name}',
            'packet_span_0based_half_open': [start, end],
            'byte_length': len(raw), 'sha256': sha(raw),
            'payload_is_entire_file': True,
            'utf8_decodable': True,
            'starts_mid_packet_line': start > 0 and packet[start - 1:start] != b'\n',
            'ends_mid_packet_line': end < len(packet) and raw[-1:] != b'\n',
            'split_end_mode': split,
            'source_literal_overlaps': overlaps,
        })
        start = end
    # Never silently remove an old block or overwrite an unrelated file.
    assert {f.name for f in block_dir.iterdir() if f.is_file()} == expected_names
    block_doc = {
        'schema': 's1-supplement-contiguous-blocks/v1', 'state': STATE,
        'candidate_id': config['candidate_id'],
        'packet': identity(HERE / 'packet.md'),
        'target_max_payload_bytes': TARGET_BYTES,
        'hard_max_block_file_bytes': HARD_MAX_BYTES,
        'external_transport_envelopes_included': False,
        'external_transport_envelope_limit_note': 'Block file is the complete literal payload. If an operator adds an external message envelope, measure that assembled message independently and keep it <=25000 UTF-8 bytes; do not modify this payload.',
        'concatenation': 'Join raw block files in listed order with no inserted bytes; result must equal packet.md exactly.',
        'long_line_rule': 'UTF8_BYTE_CONTINUATION_OF_LONG_LINE means only the existing byte stream was partitioned. No substring, JSON string, escape, source value or line ending was rewritten.',
        'blocks': blocks,
    }
    write_json('blocks.json', block_doc)
    manifest = {
        'schema': 's1-evaluation-supplement-delivery/v1', 'state': STATE,
        'candidate_id': config['candidate_id'],
        'reviewers': config['reviewers'],
        'purpose': 'isolated-evaluation-admission',
        'criteria_per_entry': 4, 'entries': 9, 'cells_per_reviewer': 36,
        'final_obligations': {'count': 51, 'status': 'PENDING_FINAL_EVIDENCE'},
        'freeze_commit': None, 'dispatch_ref': None,
        'section_count': len(sections), 'block_count': len(blocks),
        'source_literal_bytes': sum(s['byte_length'] for s in sections),
        'packet': identity(HERE / 'packet.md'),
        'selected_sources': identity(config_path),
        'section_map': identity(HERE / 'sections.json'),
        'block_map': identity(HERE / 'blocks.json'),
        'scripts': [identity(HERE / n) for n in ['assemble-delivery.py', 'verify-delivery.py']],
        'largest_block_file_bytes': max(b['byte_length'] for b in blocks),
        'long_line_byte_partitions': sum(b['split_end_mode'] == 'UTF8_BYTE_CONTINUATION_OF_LONG_LINE' for b in blocks),
        'prior_context_refs': config['prior_context_refs'],
        'control_refs_not_literal_payload': config['control_refs_not_literal_payload'],
        'omissions_and_limits': config['omissions_and_limits'],
        'external_capture_status': 'external-capture-evidence-required',
        'product_executions': 0, 'Git_operations': 0, 'CI_operations': 0,
        'judge_contacts': 0, 'new_votes': 0, 'host_payload_attestation': False,
    }
    write_json('manifest.json', manifest)
    # Verify reconstructed sections and all contiguous transport bytes, without
    # importing or executing any supplied product or evidence script.
    assert b''.join((HERE / b['path']).read_bytes() for b in blocks) == packet
    for section in sections:
        lo, hi = section['packet_literal_span_0based_half_open']
        assert packet[lo:hi] == assert_public_path(section['path']).read_bytes()
    result = {
        'schema': 's1-supplement-assembly-byte-verification/v1', 'state': STATE,
        'packet_sha256': sha(packet), 'packet_bytes': len(packet),
        'all_selected_source_files_matched_declared_identity': True,
        'all_section_literal_bytes_equal_selected_source_files': True,
        'concatenated_block_bytes_equal_packet': True,
        'all_blocks_valid_utf8': True,
        'all_blocks_within_22000_bytes': True,
        'sections': len(sections), 'blocks': len(blocks),
        'long_line_byte_partitions': manifest['long_line_byte_partitions'],
        'scope': 'Mechanical public text packaging only; no evidence sufficiency decision, semantic judgment, product invocation, runtime, CI or host receipt.',
    }
    write_json('verification.json', result)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
