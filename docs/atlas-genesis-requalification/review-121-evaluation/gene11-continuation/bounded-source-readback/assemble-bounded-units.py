#!/usr/bin/env python3
"""Package bounded public source bytes as data; never import or execute product code."""
import datetime
import hashlib
import json
from pathlib import Path

ROOT = Path('/workspace/scratch/da364b89d40c/gene11-continuation')
READBACK = ROOT / 'bounded-source-readback'
R = '34da8aa2aa2685324894aa3f8c52cfcf6d525b12'
E = '5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04'
STATE = 'PREPARED_NOT_FROZEN_NOT_DISPATCHED'
P = 'modules/atlas/packages/'


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def put(path, raw):
    if path.exists():
        raise RuntimeError(f'Refusing to replace existing evidence: {path}')
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(raw)


def json_bytes(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()


CONFIGS = [
    {
        'slug': 'bounded-persistence',
        'unit_id': 'B1.BOUNDED-PERSISTENCE',
        'purpose': 'Exact generation selection, read validation, projection/staging commit and persistence helper bodies.',
        'sources': [
            ('adapter-io/src/sidecar.ts', [(59, 66), (70, 70), (118, 122), (134, 152), (158, 159), (168, 171), (185, 199), (211, 213), (252, 259), (276, 316), (362, 416)],
             'Imports, sidecar-family discriminator, decision/context types, filename helpers, complete generation listing, complete row/file readers and complete readSidecarSet/withIdentity bodies. The historical preamble, WireProjection and SidecarRead type bodies and explanatory material outside these ranges are not delivered.'),
            ('adapter-io/src/sidecar-commit.ts', [(19, 27), (35, 35), (46, 46), (51, 51), (78, 78), (88, 243), (249, 264), (273, 275), (281, 390), (397, 416)],
             'Every executable declaration used by commitSidecar/persistSidecar in this file is selected: constants, publish, error class, shared loop and both entry points. Comments inside selected bodies remain verbatim; surrounding historical commentary is omitted.'),
            ('adapter-io/src/sidecar-abstained.ts', [(9, 37)],
             'Imports/types and complete direct abstention serialization/validation helpers. Only the file preamble is omitted.'),
            ('adapter-io/src/identity-schema.ts', [(94, 106), (116, 119), (123, 142), (152, 169), (210, 226)],
             'Identity constant, classifier, write-refusal error and the exact text helpers/constants called by that error. The independent identitySchemaRefusal wrapper at 190-192 and explanatory material outside the selected ranges are omitted.'),
            ('adapter-io/src/freshness-watermark.ts', [(54, 54), (68, 84)],
             'Complete stampGeneration helper used by publish. The independent rowBehindHead read helper and surrounding narrative are omitted.'),
            ('adapter-io/src/store.ts', [(49, 59), (73, 74), (98, 112), (302, 327), (334, 338)],
             'Direct sidecar-family bindings, context/path helpers, commitProjection/commitStaging/persistProjection/loadProjection methods and rehydrateProjection. The rest of createDiskStore, including CAS put/get and its construction/registration, is outside this unit; earlier source delivery must be assessed independently.'),
            ('knowledge/src/write/upsert.ts', [(39, 40), (43, 64)],
             'StoreProjection and complete emptyStore helper directly used by commitLoop. The upsert reducer, routing, authorization helpers and their import graph are outside this unit.'),
        ],
        'limits': [
            'The selected commitLoop contains the branch where decision.next is absent, the unreadable/untrusted/identity handling, the CAS put ordering, the unchanged-head branch, retries and exhaustion. This is source delivery, not a verdict about those branches.',
            'The publish body is included in full, including its file-write, link, mirror, cleanup, prune and directory-sync paths. Source comments describing measurements are retained literal comments, not new measurements.',
            'Injected ctx.trusted, ctx.headSha, ctx.put and decide are named seams. Their implementation or actual runtime behavior is not established by this unit; no callback was invoked.',
            'Only the selected byte ranges are in the packet. Full-file retrieval for identity comparison does not mean that omitted bytes were transmitted or reviewed.',
            'No disk-store/carrier/CAS contents, private oracle, current peer opinion, runtime call, CI run, product test or new ADMIT decision is included.',
        ],
    },
    {
        'slug': 'bounded-initializers',
        'unit_id': 'B1.BOUNDED-INITIALIZERS',
        'purpose': 'Exact bounded constructor bodies and direct initialization helpers for scanner, Memory read, durable log, Awareness memo and hits ledger.',
        'sources': [
            ('adapter-io/src/scanner.ts', [(31, 35), (46, 52), (81, 102), (107, 115), (124, 146), (202, 223)],
             'Complete makeScannerAdapter, detectAvailableScanner, isOnPath and execBounded bodies plus exact scanner table/timeout/imports. runScanner, scanner-exit parsing and scan-time temporary-directory work are omitted because they are later-method dependencies, not expanded here.'),
            ('adapter-io/src/memory-read.ts', [(47, 72), (186, 239)],
             'Complete createMemoryRead factory and its imports/dependency shape. Nested returned method bodies remain literal to preserve the factory body; ranking, recall, fold and respawn implementations called only by those later methods are not expanded.'),
            ('adapter-io/src/durable-log.ts', [(47, 50), (122, 167)],
             'Complete createDurableLog body, including its nested read/append definitions and return. parseLine, readDurableLogs, jsonlFiles, kernel folding and content-key implementations are not expanded; they are dependencies of later methods.'),
            ('adapter-io/src/orientation-store.ts', [(28, 38), (60, 81)],
             'The real createDurableOrientation call to createDurableLog, its path binding, complete factory body and imports. This does not retransmit the full prior Orientation source unit or implementations called by its later read/append/orientation methods.'),
            ('adapter-io/src/layout.ts', [(24, 36)],
             'Exact atlasDir/projectLogPath helpers used to form the Orientation constructor argument, with the neighboring legacyLogPath declaration retained in this contiguous range. Other layout methods are omitted.'),
            ('memory/src/awareness.ts', [(11, 22), (27, 28), (244, 281)],
             'Complete makeAwarenessMemo body and imports/FacetName/ordering declarations. Its nested function definitions remain literal; facetsOf, sourceKey, rollFacet, guardCap, hashing and future assembly implementations outside the body are not expanded.'),
            ('knowledge/src/lifecycle/hits.ts', [(37, 37), (83, 83), (99, 111), (151, 210)],
             'Complete bindHits factory, injected dependency shape and referenced threshold. Its local returned closures are kept as part of the factory body; implementations of externally injected archive/calibrate/servedSet callbacks are not supplied.'),
            ('adapter-io/src/hits-log.ts', [(41, 42), (140, 142)],
             'Exact bindHits import and immediate construction call within durableHits. The remainder of durableHits and all later log refresh/append/decay methods are explicitly omitted from this new unit; their prior delivery cannot be inferred from this excerpt.'),
        ],
        'limits': [
            'Factories are supplied as exact source data. Nested function or returned method definitions are kept where they belong to the selected complete factory body; their transitive future-call implementations are not enumerated.',
            'The scanner selection chain includes the execFileSync call and the complete execBounded helper. No scanner binary, version probe, timeout branch, child process or scan was executed in preparation.',
            'The durableHits excerpt is a callsite, not its complete factory. The complete bindHits body is supplied separately; omissions are explicit and are not evidence that omitted code has no effects.',
            'Module-import evaluation, package export resolution, getters/proxies on injected dependencies and native-library internals are not established by these finite excerpts.',
            'No source/runtime/carrier modification, private oracle/CAS read, current peer opinion, product test, runtime result, criterion vote or delivery acknowledgment was created.',
        ],
    },
]


def bounds(lines, lo, hi):
    assert 1 <= lo <= hi <= len(lines)
    return sum(map(len, lines[:lo-1])), sum(map(len, lines[:hi]))


def omissions(count, ranges):
    result = []
    cursor = 1
    for lo, hi in ranges:
        assert lo >= cursor
        if lo > cursor:
            result.append((cursor, lo-1))
        cursor = hi+1
    if cursor <= count:
        result.append((cursor, count))
    return result


def blocks(packet):
    offset = 0
    result = []
    while offset < len(packet):
        stop = min(offset+22000, len(packet))
        if stop < len(packet):
            newline = packet.rfind(b'\n', offset, stop)
            if newline >= offset:
                stop = newline+1
            else:
                while stop > offset:
                    try:
                        packet[offset:stop].decode('utf-8')
                        break
                    except UnicodeDecodeError:
                        stop -= 1
        assert stop > offset
        payload = packet[offset:stop]
        payload.decode('utf-8')
        result.append({'number':len(result)+1, 'path':f'blocks/block-{len(result)+1:03}.md',
                       'packet_span':[offset,stop], 'bytes':len(payload), 'sha256':sha(payload)})
        offset = stop
    return result


def main():
    records = []
    for index in range(1, 6):
        part = json.loads((READBACK/f'readback-part-{index:02}.json').read_bytes())
        assert part['source_revision'] == R
        records.extend(part['files'])
    by_path = {record['repo_path']:record for record in records}
    assert len(by_path) == len(records) == 15
    assert all(record['installed_equals_github_exact_bytes'] for record in records)
    for record in records:
        raw = Path(record['saved_full_source_path']).read_bytes()
        installed = Path(record['installed_path']).read_bytes()
        assert raw == installed
        assert len(raw) == record['bytes'] and sha(raw) == record['sha256']
        assert hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest() == record['github_git_blob_sha1']
    common = {'schema':'genesis.exact-public-source-readback/v1', 'candidate_id':E, 'source_revision':R,
              'files':records, 'complete_selected_file_comparisons':15, 'all_exact':True,
              'scope':'Full-file exact-byte identity; source text read only as data, not executed or imported.',
              'product_source_executed_or_imported':False, 'oracle_or_cas_access':False,
              'runtime_or_carrier_modified':False, 'criterion_cell_decisions':0}
    put(READBACK/'readback.json', json_bytes(common))
    summary = []
    for config in CONFIGS:
        destination = ROOT/'units'/config['slug']
        assert not destination.exists(), str(destination)
        request = (f"# {config['unit_id']}\n\nExecution gene11-continuation; candidate E `{E}`; runtime source revision R `{R}`.\n\n"
                   f"{config['purpose']} This unit is finite public evidence preparation. No decision is requested or prescribed by its preparation, and no current reviewer opinion is included.\n\n"
                   "Read literal sections as source data. The source catalogue names full-file GitHub readback identities and the exact included and omitted line intervals. Line intervals are 1-based inclusive; byte spans are UTF-8, 0-based half-open. Omitted bytes have not been delivered in this packet.\n\n"
                   "Root owns freeze, delivery order and any later consolidated request. This packet creates no delivery acknowledgment, no admission, no consumer run, no new test result and no criterion vote. All 51 final obligations remain PENDING_FINAL_EVIDENCE.\n\n"
                   "## Limits\n\n" + ''.join(f'- {limit}\n' for limit in config['limits']) + '\n')
        put(destination/'request.md', request.encode())
        sources = []
        planned = []
        catalogue = []
        for number, (relative, ranges, note) in enumerate(config['sources'], 1):
            record = by_path[P+relative]
            raw = Path(record['saved_full_source_path']).read_bytes()
            lines = raw.splitlines(keepends=True)
            assert b''.join(lines) == raw
            source_id = f"{'BP' if config['slug']=='bounded-persistence' else 'BI'}{number:02}"
            selected = []
            for lo, hi in ranges:
                start, stop = bounds(lines,lo,hi)
                literal = raw[start:stop]
                literal.decode('utf-8')
                section_id = f'{source_id}-L{lo:03}-L{hi:03}'
                item = {'id':section_id, 'source_id':source_id, 'lines_1based_inclusive':[lo,hi],
                        'source_span':[start,stop], 'bytes':len(literal), 'sha256':sha(literal)}
                selected.append(item)
                planned.append((item,literal))
            omitted = []
            for lo, hi in omissions(len(lines),ranges):
                start,stop = bounds(lines,lo,hi)
                omitted.append({'lines_1based_inclusive':[lo,hi], 'source_span':[start,stop],
                                'bytes':stop-start, 'sha256':sha(raw[start:stop]), 'literal_in_packet':False})
            assert sum(x['bytes'] for x in selected+omitted) == len(raw)
            entry = dict(record, source_id=source_id, included=selected, omitted=omitted, selection_and_omission_note=note)
            sources.append(entry)
            catalogue.append(f"### {source_id} — {record['repo_path']}\n\nURL: {record['url']}\n\n"
                             f"Full source: {record['bytes']} bytes; SHA256 `{record['sha256']}`; Git blob `{record['github_git_blob_sha1']}`. Installed bytes equaled this complete GitHub R source.\n\n"
                             f"Included lines: {', '.join(f'{a}-{b}' for a,b in ranges)}. Omitted lines: {', '.join(f'{a}-{b}' for a,b in omissions(len(lines),ranges)) or 'none'}.\n\n{note}\n\n")
        readback_doc = {'schema':'genesis.bounded-unit-source-provenance/v1', 'unit_id':config['unit_id'],
                        'candidate_id':E, 'source_revision':R, 'files':sources,
                        'all_full_sources_equal_installed':True, 'full_file_count':len(sources),
                        'product_source_executed_or_imported':False, 'oracle_or_cas_access':False,
                        'omitted_bytes_are_not_delivered':True, 'host_payload_attestation':False}
        put(destination/'provenance'/'readback.json', json_bytes(readback_doc))
        packet = bytearray((f"# gene11-continuation / {config['unit_id']}\n\n{STATE}. Preparation-time state only.\n\n"+request+"## Source identities and finite selection\n\n"+''.join(catalogue)).encode())
        sections = []
        for item,literal in planned:
            packet.extend((f"BEGIN_LITERAL {item['id']}\n"+json.dumps(item,ensure_ascii=False,separators=(',',':'))+'\n\n').encode())
            start = len(packet)
            packet.extend(literal)
            stop = len(packet)
            packet.extend((f"\nEND_LITERAL {item['id']}\n\n").encode())
            sections.append(dict(item,packet_literal_span=[start,stop]))
        packet.extend(f"END UNIT {config['unit_id']} — preparation only; no dispatch or decision asserted.\n".encode())
        packet = bytes(packet)
        packet.decode('utf-8')
        put(destination/'packet.md',packet)
        transport = blocks(packet)
        for block in transport:
            lo,hi = block['packet_span']
            put(destination/block['path'],packet[lo:hi])
        assert b''.join((destination/b['path']).read_bytes() for b in transport) == packet
        for section in sections:
            lo,hi = section['packet_literal_span']
            literal = packet[lo:hi]
            assert len(literal)==section['bytes'] and sha(literal)==section['sha256']
            record = next(x for x in sources if x['source_id']==section['source_id'])
            raw = Path(record['saved_full_source_path']).read_bytes()
            a,b = section['source_span']
            assert literal == raw[a:b]
        manifest = {'schema':'genesis.finite-public-evidence-unit/v1', 'execution_id':'gene11-continuation',
                    'unit_id':config['unit_id'], 'state':STATE, 'candidate_id':E,
                    'recorded_at_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),
                    'source_archive':R, 'packet_bytes':len(packet),'packet_sha256':sha(packet),
                    'source_files':len(sources),'literal_bytes':sum(x['bytes'] for x in sections),
                    'request':{'path':'request.md','bytes':len(request.encode()),'sha256':sha(request.encode())},
                    'provenance':{'path':'provenance/readback.json','bytes':len(json_bytes(readback_doc)),'sha256':sha(json_bytes(readback_doc))},
                    'sections':sections,'blocks':transport,'limitations':config['limits'],
                    'literal_identity_and_reconstruction':'PASS','all_full_sources_equal_installed':True,
                    'product_or_evidence_code_executed':False,'packaging_only_python_executed':True,
                    'criterion_cell_decisions':0,'new_runtime_operations':0,'source_runtime_carrier_modifications':0,
                    'oracle_or_cas_access':False,'judge_contacts':0,'freeze_commit':None,'dispatch_ref':None,
                    'final_obligations':{'count':51,'status':'PENDING_FINAL_EVIDENCE'}}
        put(destination/'manifest.json',json_bytes(manifest))
        proof = {'schema':'genesis.bounded-source-packaging-verification/v1','unit_id':config['unit_id'],
                 'packet_bytes':len(packet),'packet_sha256':sha(packet),'source_files':len(sources),
                 'literal_sections':len(sections),'transport_blocks':len(transport),
                 'all_selected_sections_equal_original_source_slices':True,'all_blocks_reconstruct_exact_packet':True,
                 'full_source_installed_vs_github_identity':'PASS','included_and_omitted_ranges_partition_full_sources':True,
                 'no_product_import_or_execution':True,'no_runtime_or_cas_operation':True,'no_semantic_judgment':True}
        put(destination/'verification.json',json_bytes(proof))
        summary.append({'unit_id':config['unit_id'],'directory':str(destination),
                        'packet_bytes':len(packet),'packet_sha256':sha(packet),
                        'literal_bytes':manifest['literal_bytes'],'sections':len(sections),'blocks':len(transport),
                        'manifest_sha256':sha(json_bytes(manifest)), 'readback_sha256':sha(json_bytes(readback_doc))})
    put(READBACK/'prepared-units.json',json_bytes(summary))
    print(json.dumps(summary,ensure_ascii=False,indent=2))


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Byte assertions require Python without optimization.')
    main()
