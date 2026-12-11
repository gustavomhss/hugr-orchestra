from pathlib import Path
import argparse, json, hashlib, re

parser = argparse.ArgumentParser(description='Reconstruct the fixed public S1-121-R2 transport; this is not product execution or semantic approval.')
parser.add_argument('--source-directory', type=Path, required=True)
parser.add_argument('--output-directory', type=Path, required=True)
args = parser.parse_args()
inspection = args.source_directory
output = args.output_directory
output.mkdir(parents=True, exist_ok=True)
reuse = json.loads((inspection / 'review-121/coverage-map.json').read_text())['prior_reuse']
packet = (inspection / 'review-121/dispatch-packet.md').read_bytes()
plan = json.loads((inspection / 'review-121/dispatch-plan.json').read_text())
blockdir = output / 'blocks'
blockdir.mkdir(exist_ok=True)
for item in plan['blocks']:
    part = packet[item['byte_start']:item['byte_end_exclusive']]
    assert len(part) == item['byte_length'] and hashlib.sha256(part).hexdigest() == item['sha256'], item['block']
    (blockdir / ('block-%02d.txt' % item['block'])).write_bytes(part)
known = {}
ranges = []

def add(data, origin):
    value = data.encode('utf-8') if isinstance(data, str) else data
    digest = hashlib.sha256(value).hexdigest()
    known.setdefault(digest, (value, origin))

def strings(value, origin):
    if isinstance(value, str):
        add(value, origin)
    elif isinstance(value, dict):
        for key, item in value.items():
            strings(item, origin + '/' + str(key))
    elif isinstance(value, list):
        for index, item in enumerate(value):
            strings(item, origin + '/' + str(index))

def fences(data, origin):
    lines = data.splitlines(keepends=True)
    for index, line in enumerate(lines):
        start = re.match(r'^(`{3,}|~{3,})[^\n]*\n$', line)
        if not start:
            continue
        delim = start.group(1)
        for end in range(index + 1, len(lines)):
            if re.fullmatch(re.escape(delim) + r'\s*', lines[end]):
                value = ''.join(lines[index + 1:end])
                add(value, origin + ':fence:' + str(index + 1))
                if value.endswith('\n'):
                    add(value[:-1], origin + ':fence:' + str(index + 1) + ':no-final-lf')
                break

for rel in ['s1-review-request-118.md', 's1-review-supplement-120.md', 'review-119/dispatch-packet.md', 'review-121/dispatch-packet.md', 'review-118-r1/requests/message-C.txt']:
    fences((inspection / rel).read_text(), rel)

supplement = json.loads((inspection / 's1-review-supplement-120.json').read_text())
strings(supplement, 's1-review-supplement-120.json')
registry = {row['id']: row for row in supplement['source_registry']}
for row in supplement['literal_excerpts']:
    source = registry[row['source_id']]
    value = row['literal_text'].encode('utf-8')
    assert hashlib.sha256(value).hexdigest() == row['sha256']
    ranges.append((source['commit'], source['path'], row['byte_start_inclusive'], row['byte_end_exclusive'], value, 's1-review-supplement-120.json:' + row['id']))

plan119 = json.loads((inspection / 'review-119/dispatch-plan.json').read_text())
for row in plan119['literal_excerpts']:
    if row['sha256'] in known:
        value, origin = known[row['sha256']]
        ranges.append((row['source_commit'], row['source_path'], row['byte_start'], row['byte_end_exclusive'], value, origin))

missing = []
records = []
sections = []
for row in reuse:
    found = known.get(row['sha256'])
    if found is None and 'source' in row:
        for commit, path, start, end, value, origin in ranges:
            if commit == row['source']['commit'] and path == row['source']['path'] and start <= row['byte_start'] <= row['byte_end_exclusive'] <= end:
                literal = value[row['byte_start']-start:row['byte_end_exclusive']-start]
                if hashlib.sha256(literal).hexdigest() == row['sha256']:
                    found = (literal, origin + ':subrange')
                    break
    if found is None:
        missing.append(row)
        continue
    literal, origin = found
    assert len(literal) == row['byte_length'], row['id']
    metadata = {key: row[key] for key in ['id', 'kind', 'source', 'historical_source', 'current_source', 'byte_start', 'byte_end_exclusive', 'old_byte_start', 'old_byte_end_exclusive', 'new_byte_start', 'new_byte_end_exclusive', 'byte_length', 'sha256', 'applies_to'] if key in row}
    metadata['reconstructed_from'] = origin
    records.append(metadata)
    text = literal.decode('utf-8')
    longest = max([len(m.group(0)) for m in re.finditer(r'`+', text)] or [2])
    delim = '`' * max(4, longest + 1)
    section = '\n## ' + row['id'] + '\n\n' + json.dumps(metadata, ensure_ascii=False, indent=2) + '\n\n' + delim + '\n' + text + ('' if text.endswith('\n') else '\n') + delim + '\n'
    sections.append(section)

(output / 'reuse-missing.json').write_text(json.dumps(missing, ensure_ascii=False, indent=2) + '\n')
if missing:
    print(json.dumps({'resolved':len(records),'missing':len(missing),'missing_ids':[r['id'] for r in missing]}, ensure_ascii=False))
    raise SystemExit(1)
else:
    preface = '# S1-121-R2 — complete reconstructed prior public content\n\nThese are newly reconstructed literal evidence inputs for new reviewer identities. No prior semantic votes or prior reviewer memory are transferred. The original S1-121 packet remains unchanged. All 207 records are present in their original order; each exact evidence payload matches its recorded SHA-256 and byte length. Markdown fence separators are transport, not evidence bytes.\n'
    appendix = preface + ''.join(sections)
    (output / 'reconstructed-reuse.md').write_text(appendix)
    chunks = []
    chunk = preface
    for section in sections:
        if len((chunk + section).encode()) > 32000 and chunk:
            chunks.append(chunk)
            chunk = ''
        chunk += section
    if chunk:
        chunks.append(chunk)
    chunkdir = output / 'reuse-blocks'
    chunkdir.mkdir(exist_ok=True)
    blocks=[]
    for number, chunk in enumerate(chunks, 1):
        data=chunk.encode('utf-8'); name='reuse-%02d.txt'%number
        (chunkdir/name).write_bytes(data)
        blocks.append({'path':'reuse-blocks/'+name,'byte_length':len(data),'sha256':hashlib.sha256(data).hexdigest()})
    manifest={'schema':'genesis.review.public-reconstruction.v1','batch_id':'S1-121-R2','source_snapshot':'bdde4d70f96972b28283684604f73546004b3306','previous_handles_unavailable':True,'prior_vote_transfer':False,'records':records,'record_count':len(records),'literal_evidence_bytes':sum(r['byte_length'] for r in records),'appendix':{'path':'reconstructed-reuse.md','byte_length':len(appendix.encode()),'sha256':hashlib.sha256(appendix.encode()).hexdigest()},'blocks':blocks,'state':'PREPARED_NOT_YET_FULLY_READ_BY_NEW_JUDGES'}
    (output / 'reconstruction.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+'\n')
    print(json.dumps({'resolved':len(records),'missing':0,'literal_evidence_bytes':manifest['literal_evidence_bytes'],'appendix':manifest['appendix'],'blocks':len(blocks)},ensure_ascii=False))
