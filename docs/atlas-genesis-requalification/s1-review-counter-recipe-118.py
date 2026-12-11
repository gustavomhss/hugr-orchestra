"""Reproduce only requested static inventories from pinned generated source bytes.

No product module is imported or executed. No semantic admission is performed.
"""

import hashlib
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INPUTS = ROOT / '_inputs'
OUTPUT = ROOT / '_work/review118-counter-recheck.json'
OLD_COMMIT = '1cde2ff7a71bcf7aecb5d030917b577165135d38'
BASELINE = '96f273df8a5896e6aef0343b60d5a424ba5e2f66'
CANDIDATE_COMMIT = 'a0e9ed5502203d2f30eb394c17236e7966da6743'
NOTE_PATH = ROOT / 'docs/atlas-genesis-requalification/s1-static-comparison-followup-72.json'
NOTE_BLOB = '823421461ea31a0bc8ce6f42c11d64a0f7c8933b'


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def blob(raw):
    return hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()


def canon(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()


note_raw = NOTE_PATH.read_bytes()
assert blob(note_raw) == NOTE_BLOB
notes = json.loads(note_raw)['entries']
sources = {}
source_texts = {}


def source(path, expected_blob, directory, commit, expected_sha256=None):
    local = INPUTS / directory / path
    raw = local.read_bytes()
    assert blob(raw) == expected_blob, local
    if expected_sha256 is not None:
        assert digest(raw) == expected_sha256, local
    text = raw.decode('utf-8')
    assert '\r' not in text, ('Unexpected line ending needs explicit handling', local)
    identity = path + '\0' + expected_blob
    identifier = 'source-' + digest(identity.encode())[:16]
    assert identifier not in sources or sources[identifier]['git_blob_sha'] == expected_blob
    sources[identifier] = {
        'id': identifier, 'path': path, 'commit': commit,
        'git_blob_sha': expected_blob, 'sha256': digest(raw), 'byte_length': len(raw),
        'local_path': str(local.relative_to(ROOT)),
    }
    source_texts[identifier] = text
    return identifier


populations = {}
for index, name in [(0, 'promise'), (1, 'types'), (2, 'effect')]:
    note = notes[index]
    old = source(note['path'], note['historical_git_blob'], 'review118-counter-historical', OLD_COMMIT, note['historical_sha256'])
    current = source(note['path'], note['current_git_blob'], 'review118-current', BASELINE)
    support = [source(s['path'], s['git_blob_sha'], 'review118-counter-supporting', s['commit']) for s in note['supporting_sources']]
    populations[name] = {'historical_root': old, 'current_root': current, 'current_supporting_sources': support}


def line_number(text, offset):
    return text.count('\n', 0, offset) + 1


def assert_balanced_type(text):
    """Reject incomplete type blocks; strings/comments do not affect delimiters."""
    stack = []
    quote = None
    index = 0
    while index < len(text):
        char = text[index]
        if quote:
            if char == '\\':
                index += 2
                continue
            if char == quote:
                quote = None
        elif text.startswith('//', index):
            end = text.find('\n', index)
            index = len(text) if end < 0 else end
            continue
        elif text.startswith('/*', index):
            end = text.find('*/', index + 2)
            assert end >= 0, 'Unclosed block comment'
            index = end + 2
            continue
        elif char in ['"', "'"]:
            quote = char
        elif char == '`':
            raise ValueError('Template literal in type block requires a different parser; no guessed handling')
        elif char in '{[(':
            stack.append(char)
        elif char in '}])':
            assert stack and stack.pop() == {'}': '{', ']': '[', ')': '('}[char], 'Unbalanced type delimiter'
        index += 1
    assert quote is None and not stack, 'Incomplete type block'


def type_blocks(source_ids):
    result = {}
    for identifier in source_ids:
        text = source_texts[identifier]
        boundaries = list(re.finditer(r'^(?:import|export)\b', text, re.M))
        extracted = 0
        for index, boundary in enumerate(boundaries):
            end = boundaries[index + 1].start() if index + 1 < len(boundaries) else len(text)
            block = text[boundary.start():end]
            match = re.match(r'export type ([A-Za-z_$][A-Za-z0-9_$]*)\s*=', block)
            if not match:
                reexport = re.fullmatch(r'export(?: type)?\s*\{[\s\S]*?\}\s*from\s*"[^"]+"\s*', block)
                assert block.startswith('import ') or reexport, ('Unexpected top-level construct', identifier, block[:80])
                continue
            name = match[1]
            assert name not in result, ('Duplicate declaration', name)
            assert_balanced_type(block)
            normalized = '\n'.join(line.rstrip() for line in block.splitlines()).strip()
            result[name] = {
                'name': name,
                'source_id': identifier,
                'start_line': line_number(text, boundary.start()),
                'end_line': line_number(text, end - 1),
                'normalized_sha256': digest(normalized.encode()),
                '_normalized': normalized,
            }
            extracted += 1
        # No declaration opener can be silently omitted by the boundary parser.
        assert extracted == len(re.findall(r'^export type [A-Za-z_$][A-Za-z0-9_$]*\s*=', text, re.M)), identifier
    return result


PROPERTY = r'(?:"([^"]+)"|([A-Za-z_$][A-Za-z0-9_$]*))'


def property_name(match, first=1):
    return match[first] or match[first + 1]


def return_lines(identifier):
    text = source_texts[identifier]
    lines = text.splitlines()
    starts = [index for index, line in enumerate(lines) if line == '  return {']
    assert len(starts) == 1, ('Ambiguous generated return-object population', identifier, starts)
    start = starts[0]
    endings = [index for index in range(start + 1, len(lines)) if lines[index] == '  }']
    assert endings, ('Unclosed generated return object', identifier)
    return lines, start, endings[0]


def promise_methods(identifier, group, start, end, indent, lines):
    pattern = re.compile('^' + ' ' * indent + PROPERTY + r': \(')
    starts = [(index, pattern.match(lines[index])) for index in range(start, end) if pattern.match(lines[index])]
    result = {}
    for position, (index, match) in enumerate(starts):
        stop = starts[position + 1][0] if position + 1 < len(starts) else end
        block = '\n'.join(lines[index:stop])
        method = property_name(match)
        # A method in this population must contain one generated transport call and descriptor.
        assert len(re.findall(r'\b(?:request|sse)<', block)) == 1, (identifier, group, method)
        assert len(re.findall(r'\bmethod: "[A-Z]+"', block)) == 1, (identifier, group, method)
        assert len(re.findall(r'\bpath: [`"]', block)) == 1, (identifier, group, method)
        key = group + '.' + method
        assert key not in result, key
        result[key] = {
            'key': key, 'public_group': group, 'public_method': method,
            'source_id': identifier, 'start_line': index + 1, 'end_line': stop,
            'source_block_sha256': digest(block.encode()),
        }
    assert starts, ('No methods extracted from inline object', identifier, group)
    assert all(not line.strip() for line in lines[start:starts[0][0]]), ('Unexpected material preceding first method', identifier, group)
    return result


def promise_inventory(root_id, supporting_ids):
    lines, start, end = return_lines(root_id)
    pattern = re.compile(r'^    ' + PROPERTY + r': (\{|([A-Za-z_$][A-Za-z0-9_$]*)\(request, sse\),)$')
    groups = {}
    result = {}
    index = start + 1
    while index < end:
        if not lines[index].strip():
            index += 1
            continue
        match = pattern.fullmatch(lines[index])
        assert match, ('Unparsed root group entry', root_id, index + 1, lines[index])
        group = property_name(match)
        assert group not in groups, group
        if match[3] == '{':
            stop = next((i for i in range(index + 1, end) if lines[i] == '    },'), None)
            assert stop is not None, ('Missing group delimiter', root_id, group)
            methods = promise_methods(root_id, group, index + 1, stop, 6, lines)
            assert not result.keys() & methods.keys()
            result.update(methods)
            groups[group] = {'kind': 'INLINE', 'method_count': len(methods)}
            index = stop + 1
        else:
            groups[group] = {'kind': 'DELEGATED', 'factory': match[4], 'entry_text': lines[index].strip()}
            index += 1
    supplied = []
    for identifier in supporting_ids:
        text = source_texts[identifier]
        factories = re.findall(r'^export function ([A-Za-z_$][A-Za-z0-9_$]*)\(', text, re.M)
        assert len(factories) == 1, identifier
        matching = [group for group, value in groups.items() if value.get('factory') == factories[0]]
        assert len(matching) == 1, ('Supporting module not uniquely wired at root', identifier)
        group = matching[0]
        split_lines, split_start, split_end = return_lines(identifier)
        methods = promise_methods(identifier, group, split_start + 1, split_end, 4, split_lines)
        assert not result.keys() & methods.keys()
        result.update(methods)
        groups[group]['supporting_source_id'] = identifier
        groups[group]['method_count'] = len(methods)
        supplied.append(group)
    return result, groups


def effect_inventory(root_id, supporting_ids):
    root_text = source_texts[root_id]
    client = re.search(r'^const adaptClient = \(raw: RawClient\) => \(\{([\s\S]*?)^\}\)', root_text, re.M)
    assert client, 'Missing root adapter'
    group_pattern = re.compile(r'^  ' + PROPERTY + r': adaptGroup(\d+)\(raw\["([^"]+)"\]\),$', re.M)
    groups = {}
    remainder = client[1]
    for match in group_pattern.finditer(client[1]):
        public_group = property_name(match)
        group_id, raw_group = match[3], match[4]
        assert group_id not in groups
        groups[group_id] = {'public_group': public_group, 'raw_group': raw_group}
        remainder = remainder.replace(match[0], '', 1)
    assert not remainder.strip(), ('Unparsed adaptClient material', remainder)
    endpoints = {}
    adapters = {}
    for identifier in [root_id] + supporting_ids:
        text = source_texts[identifier]
        top = list(re.finditer(r'^(?:type |const |export )', text, re.M))
        found = 0
        for index, boundary in enumerate(top):
            end = top[index + 1].start() if index + 1 < len(top) else len(text)
            block = text[boundary.start():end]
            match = re.match(r'const Endpoint(\d+_\d+) = \(raw: RawClient\["([^"]+)"\]\)', block)
            if not match:
                continue
            endpoint, raw_group = match.groups()
            operations = re.findall(r'\braw\["([^"]+)"\]\(', block)
            assert len(operations) == 1, ('Ambiguous raw operation', identifier, endpoint, operations)
            assert endpoint not in endpoints, ('Duplicate endpoint ordinal', identifier, endpoint)
            endpoints[endpoint] = {
                'endpoint_ordinal': endpoint, 'raw_group': raw_group,
                'raw_operation': operations[0], 'raw_key': raw_group + '/' + operations[0],
                'source_id': identifier, 'start_line': line_number(text, boundary.start()),
                'end_line': line_number(text, end - 1), 'source_block_sha256': digest(block.encode()),
            }
            found += 1
        assert found == len(re.findall(r'^const Endpoint\d+_\d+ = ', text, re.M)), identifier
        adapter_pattern = re.compile(r'^(?:export )?const adaptGroup(\d+) = \(raw: RawClient\["([^"]+)"\]\) => \(\{([\s\S]*?)\}\)', re.M)
        found_adapters = list(adapter_pattern.finditer(text))
        assert len(found_adapters) == len(re.findall(r'^(?:export )?const adaptGroup\d+ = ', text, re.M)), identifier
        for match in found_adapters:
            ordinal, raw_group, body = match.groups()
            assert ordinal not in adapters, ('Duplicate group ordinal', ordinal)
            assert ordinal in groups and groups[ordinal]['raw_group'] == raw_group
            aliases = {}
            alias_pattern = re.compile(PROPERTY + r': Endpoint(\d+_\d+)\(raw\)')
            leftover = body
            for alias in alias_pattern.finditer(body):
                name = property_name(alias)
                endpoint = alias[3]
                assert name not in aliases and endpoint in endpoints
                assert endpoint.split('_')[0] == ordinal and endpoints[endpoint]['raw_group'] == raw_group
                aliases[name] = endpoint
                leftover = leftover.replace(alias[0], '', 1)
            assert not leftover.replace(',', '').strip(), ('Unparsed adapter member', identifier, ordinal, leftover)
            adapters[ordinal] = aliases
    result = {}
    used_endpoints = []
    for ordinal, aliases in adapters.items():
        for method, endpoint in aliases.items():
            group = groups[ordinal]['public_group']
            key = group + '.' + method
            assert key not in result
            result[key] = {'key': key, 'public_group': group, 'public_method': method, **endpoints[endpoint]}
            used_endpoints.append(endpoint)
    assert len(used_endpoints) == len(set(used_endpoints))
    assert set(used_endpoints) == set(endpoints), 'Unreachable or unparsed endpoint declaration'
    assert len({value['raw_key'] for value in result.values()}) == len(result), 'Duplicate raw operation identity'
    excluded = {value['public_group']: value['raw_group'] for ordinal, value in groups.items() if ordinal not in adapters}
    return result, excluded


try:
    old_types = type_blocks([populations['types']['historical_root']])
    current_types = type_blocks([populations['types']['current_root']] + populations['types']['current_supporting_sources'])
    common_names = set(old_types) & set(current_types)
    identical = sorted(name for name in common_names if old_types[name]['_normalized'] == current_types[name]['_normalized'])
    changed = sorted(common_names - set(identical))
    added = sorted(set(current_types) - set(old_types))
    removed = sorted(set(old_types) - set(current_types))
    for record in list(old_types.values()) + list(current_types.values()):
        del record['_normalized']

    old_promise, old_groups = promise_inventory(populations['promise']['historical_root'], [])
    current_promise, current_groups = promise_inventory(populations['promise']['current_root'], populations['promise']['current_supporting_sources'])
    old_effect, old_excluded = effect_inventory(populations['effect']['historical_root'], [])
    current_effect, current_excluded = effect_inventory(populations['effect']['current_root'], populations['effect']['current_supporting_sources'])
    excluded_promise_old = {k: v['entry_text'] for k, v in old_groups.items() if v['kind'] == 'DELEGATED'}
    excluded_promise_current = {k: v['entry_text'] for k, v in current_groups.items() if v['kind'] == 'DELEGATED' and 'supporting_source_id' not in v}
    assert excluded_promise_old == excluded_promise_current, 'Excluded pre-existing Promise delegates changed at root'
    assert old_excluded == current_excluded, 'Excluded pre-existing Effect delegates changed at root'
    assert set(excluded_promise_old) == set(old_excluded), 'Promise/Effect excluded populations differ'

    promise_added = sorted(set(current_promise) - set(old_promise))
    effect_added = sorted(set(current_effect) - set(old_effect))
    promise_removed = sorted(set(old_promise) - set(current_promise))
    effect_removed = sorted(set(old_effect) - set(current_effect))
    type_counts = {
        'historical_named_declarations': len(old_types), 'current_named_declarations': len(current_types),
        'identical': len(identical), 'changed': len(changed), 'added': len(added), 'removed': len(removed),
    }
    operation_counts = {
        'historical_promise_methods': len(old_promise), 'current_promise_methods': len(current_promise),
        'historical_effect_endpoints': len(old_effect), 'current_effect_endpoints': len(current_effect),
        'promise_added': len(promise_added), 'effect_added': len(effect_added),
        'promise_removed': len(promise_removed), 'effect_removed': len(effect_removed),
        'new_public_operation_key_sets_equal': promise_added == effect_added,
        'historical_public_operation_key_sets_equal': set(old_promise) == set(old_effect),
        'current_public_operation_key_sets_equal': set(current_promise) == set(current_effect),
    }
    # Expected values are compared only after the source-derived inventories exist.
    expected = {
        'operation_additions': 69,
        'type_declarations': {'identical': 497, 'changed': 22, 'added': 131, 'removed': 0},
    }
    matches = (
        operation_counts['promise_added'] == expected['operation_additions']
        and operation_counts['effect_added'] == expected['operation_additions']
        and operation_counts['new_public_operation_key_sets_equal']
        and all(type_counts[key] == value for key, value in expected['type_declarations'].items())
    )
    result = {
        'schema': 'genesis-s1-review-bounded-counter-recheck/v1',
        'state': 'REQUESTED_COUNTERS_REPRODUCED_FROM_PINNED_BYTES' if matches else 'REQUESTED_COUNTER_DISCREPANCY_RECORDED',
        'candidate_snapshot_commit': CANDIDATE_COMMIT,
        'historical_source_commit': OLD_COMMIT,
        'current_source_baseline': BASELINE,
        'scope': 'Only new-operation inventories in generated Promise/Effect projections and named generated type declaration equality/addition/removal counts.',
        'specification_note': {'path': str(NOTE_PATH.relative_to(ROOT)), 'git_blob_sha': NOTE_BLOB, 'sha256': digest(note_raw), 'entry_indices': [0, 1, 2], 'use': 'Population locators and comparison method only; recorded results were not input to extraction or classification.'},
        'source_inputs': list(sources.values()),
        'population': populations,
        'methods': {
            'types': 'Read each complete column-zero export type NAME = block until the next column-zero import/export or EOF, reject unknown top-level forms and unbalanced delimiters, remove trailing whitespace per line and blank boundary padding, and compare the remaining complete text by declaration name. Retain leading indentation and all tokens. Reexport-only statements and previously split unrelated modules are outside this declared population.',
            'promise': 'Parse the unique two-space-indented generated return object, each four-space group entry, and each direct method property at the generated method indentation. Require exactly one transport call and request descriptor per method. Include root inline groups and only the three explicitly selected current split factories wired from the root; retain unchanged historical delegate entrypoints as excluded population.',
            'effect': 'Parse every const Endpoint ordinal declaration in root and the three selected split modules; obtain its sole raw operation call and RawClient group. Resolve every parsed adapter property to an endpoint, then resolve the root adaptClient public group. Reject duplicate keys, unmatched adapter material, missing group mappings, unparsed endpoint openers, or endpoints not referenced exactly once.',
            'operation_identity': 'Compare Promise and Effect additions by exact generated public group + method key. Preserve the corresponding Effect raw group/operation identity. Ordinal names are locators only; no optional-field or semantic normalization is performed for this bounded operation-count task.',
        },
        'requested_claims': expected,
        'computed': {'types': type_counts, 'operations': operation_counts},
        'types': {
            'identical_names': identical, 'changed_names': changed, 'added_names': added, 'removed_names': removed,
            'historical_declaration_inventory': [old_types[k] for k in sorted(old_types)],
            'current_declaration_inventory': [current_types[k] for k in sorted(current_types)],
        },
        'operations': {
            'promise_added_keys': promise_added, 'effect_added_keys': effect_added,
            'promise_removed_keys': promise_removed, 'effect_removed_keys': effect_removed,
            'new_key_differences': {'promise_only': sorted(set(promise_added) - set(effect_added)), 'effect_only': sorted(set(effect_added) - set(promise_added))},
            'new_operations': [{'key': k, 'promise': current_promise[k], 'effect': current_effect[k]} for k in sorted(set(promise_added) & set(effect_added))],
            'historical_promise_keys': sorted(old_promise), 'current_promise_keys': sorted(current_promise),
            'historical_effect_keys': sorted(old_effect), 'current_effect_keys': sorted(current_effect),
            'excluded_existing_delegate_groups': sorted(excluded_promise_old),
            'added_by_public_group': dict(sorted(Counter(current_promise[k]['public_group'] for k in promise_added).items())),
        },
        'limitations': [
            'This is a bounded static source inventory with generated-format checks, not a general TypeScript compiler or proof of program semantics.',
            'Only the counters explicitly requested were reproduced. No method-behavior equivalence, type soundness, schema parity, regeneration, route exposure, or runtime compatibility was tested.',
            'Hash identity and the supplied name/key lists support reproduction of the counts; they issue no semantic admission or J1/J2 result.',
            'No product code or test was executed. No reserved oracle was read. Candidate bodies, ledgers and protocols were not modified.',
        ],
        'semantic_admission': 'PENDING',
    }
except (AssertionError, ValueError) as error:
    result = {
        'schema': 'genesis-s1-review-bounded-counter-recheck/v1',
        'state': 'PARSER_LIMITATION_NO_COUNTER_CONCLUSION',
        'error': str(error),
        'source_inputs': list(sources.values()),
        'population': populations,
        'semantic_admission': 'PENDING',
    }

script_raw = Path(__file__).read_bytes()
result['script'] = {'path': str(Path(__file__).relative_to(ROOT)), 'sha256': digest(script_raw), 'byte_length': len(script_raw)}
output_raw = (json.dumps(result, ensure_ascii=False, indent=2) + '\n').encode()
OUTPUT.write_bytes(output_raw)
print(json.dumps({'path': str(OUTPUT.relative_to(ROOT)), 'state': result['state'], 'sha256': digest(output_raw), 'git_blob_sha': blob(output_raw), 'byte_length': len(output_raw), 'computed': result.get('computed'), 'error': result.get('error')}, ensure_ascii=False, indent=2))
