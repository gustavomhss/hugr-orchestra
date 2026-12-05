"""Copy bounded original native records for the hosted C6 fixture; never mutate stores."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import sys


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False, allow_nan=False).encode()


def sha(value):
    return hashlib.sha256(value).hexdigest()


def need(condition, message):
    if not condition:
        raise ValueError('Mac C6 export: ' + message)


def rows(db, table, query, parameters=()):
    schema = db.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name=?", (table,)).fetchone()
    need(schema is not None, 'original table absent: ' + table)
    columns = [entry[1] for entry in db.execute('PRAGMA table_info("' + table + '")')]
    values = [list(entry) for entry in db.execute(query, parameters)]
    need(len(values) <= 10000, 'unbounded table projection')
    return schema[0], {'columns': columns, 'rows': values}


def export(binding, publication, recipient, host, checker):
    need(re.fullmatch('age1[0-9a-z]{58}', recipient) is not None, 'owner age recipient required')
    before = host.observe(binding, idle=True)
    sid = binding['sessionID']
    with sqlite3.connect(Path(binding['database']).as_uri() + '?mode=ro', uri=True) as db:
        db.execute('PRAGMA query_only=ON'); db.execute('BEGIN')
        plan = db.execute("SELECT id,seq,data FROM event WHERE aggregate_id=? AND type LIKE 'maestro.plan_revision.recorded.%' ORDER BY seq DESC LIMIT 1", (sid,)).fetchone()
        context = db.execute("SELECT id,data FROM event WHERE aggregate_id=? AND type LIKE 'maestro.context.recorded.%' ORDER BY seq DESC LIMIT 1", (sid,)).fetchone()
        need(plan is not None and context is not None, 'actual plan and CURRENT required')
        plan_body, context_body = json.loads(plan[2]), json.loads(context[1])
        need(publication['planRevisionID'] == plan[0] and publication['contextRecordID'] == context[0]
             and publication['revisionHash'] == plan_body['revisionHash'] and publication['contextHash'] == context_body['contextHash']
             and context_body['status'] == 'CURRENT' and context_body['planRevisionID'] == plan[0], 'publication does not bind latest native authority')
        document = plan_body['workflowBinding']['publication']['documentID']
        catalog = []
        for entry in db.execute("SELECT id,seq,data FROM event WHERE aggregate_id=? AND type LIKE 'session.next.tool.called.%' AND seq<? AND json_extract(data,'$.tool')='maestro_workflows' AND json_extract(data,'$.input.workflow')=? ORDER BY seq DESC", (sid, plan[1], document)):
            call = json.loads(entry[2])
            settled = db.execute("SELECT id,seq,data FROM event WHERE aggregate_id=? AND type LIKE 'session.next.tool.success.%' AND seq>? AND seq<? AND json_extract(data,'$.callID')=? ORDER BY seq", (sid, entry[1], plan[1], call['callID'])).fetchall()
            if len(settled) != 1:
                continue
            payload = json.loads(settled[0][2])
            try:
                workflow = json.loads(payload['content'][0]['text'])['workflows'][0]
            except (KeyError, IndexError, TypeError, json.JSONDecodeError):
                continue
            if workflow.get('id') == document and workflow.get('publishedVersionID') == plan_body['workflowBinding']['publication']['activeVersionID']:
                catalog.append((entry, settled[0]))
            if len(catalog) == 2:
                break
        need(len(catalog) == 2 and catalog[1][1][1] < catalog[0][0][1], 'two distinct successful real catalog calls required')
        current, historical = catalog
        after_seq = publication['catalogAfterSeq']
        need(type(after_seq) is int and historical[1][1] <= after_seq < current[0][1]
             and current[0][0] == publication['catalogCallEventID'], 'independently captured catalog window differs')
        comparison = db.execute('SELECT id FROM session WHERE project_id=? AND id<>? AND time_archived IS NULL ORDER BY id LIMIT 1', (context_body['projectID'], sid)).fetchone()
        need(comparison is not None, 'actual comparison session required')
        identities = [plan[0], context[0], current[0][0], current[1][0], historical[0][0], historical[1][0]]
        placeholders = ','.join('?' for _ in identities)
        selectors = {
            'event': ('SELECT * FROM event WHERE id IN (' + placeholders + ') ORDER BY rowid', identities),
            'event_sequence': ('SELECT * FROM event_sequence WHERE aggregate_id IN (?,?) ORDER BY rowid', [sid, comparison[0]]),
            'session': ('SELECT * FROM session WHERE id IN (?,?) ORDER BY rowid', [sid, comparison[0]]),
        }
        native_schema, native_rows = {}, {}
        for table, (query, parameters) in selectors.items():
            native_schema[table], native_rows[table] = rows(db, table, query, parameters)
    with sqlite3.connect(Path(binding['authoringDatabase']).as_uri() + '?mode=ro', uri=True) as db:
        db.execute('PRAGMA query_only=ON'); db.execute('BEGIN')
        authoring_schema, authoring_rows = {}, {}
        for table in ('documents', 'versions', 'scopes'):
            authoring_schema[table], authoring_rows[table] = rows(db, table, 'SELECT * FROM "' + table + '" ORDER BY rowid')
    after = host.observe(binding, expected_sequence=before['parentHead'], idle=True)
    host.check_pair(before, after)
    value = {'schema': 'sol-mac-c6-projection-r15-v1', 'executionHost': binding['executionHost'],
        'ownerAgeRecipient': recipient, 'planID': plan[0], 'contextID': context[0], 'sessionID': sid,
        'comparisonSessionID': comparison[0], 'currentCatalogCallID': current[0][0], 'afterSeq': after_seq,
        'nativeSchema': native_schema, 'nativeRows': native_rows, 'authoringSchema': authoring_schema, 'authoringRows': authoring_rows,
        'caseManifest': {'head': '3c199f8ba92a808da542b387ef869dacf73cf9a2', 'tree': 'e31ac27d009ee9112a62ebce499f7f0b12225614',
            'originalSource': 'e1efeec56ffc06ecfadfd902911f1a42d6de13fd', 'originalTest': '58d6e3c06a221e6ff4cdde12e36c7f2bdaa92e17',
            'guardBase': 'd9785b747627c52e97b7647e94872973fb840c80', 'worktree': binding['executionHost']['caseWorktree']},
        'publication': publication,
        'sourceReceipt': {'executionHost': binding['executionHost'], 'readOnly': True, 'nativeEventsCreated': False,
            'planID': plan[0], 'contextID': context[0], 'before': before, 'after': after}}
    value['sourceReceipt']['projectionHashes'] = {name: sha(canonical(value[name])) for name in ('nativeSchema', 'nativeRows', 'authoringSchema', 'authoringRows')}
    value['requestID'] = sha(canonical(value))
    need(len(canonical(value)) <= 8 * 1024 * 1024, 'projection exceeds private transport limit')
    checker.check_projection(binding, value, expected_sequence=before['parentHead'])
    return value


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('binding', 'binding-sha', 'publication', 'owner-age-recipient', 'output'):
        parser.add_argument('--' + name, required=True)
    args = parser.parse_args()
    bridge = Path(__file__).resolve().parents[1] / 'sol-native-recovery-r15/native-bridge'
    sys.path.insert(0, str(bridge))
    import mac_host_r15
    import mac_c6_r15
    binding = mac_host_r15.read_binding(args.binding, args.binding_sha)
    publication = json.loads(mac_host_r15.private(args.publication))
    value = export(binding, publication, args.owner_age_recipient, mac_host_r15, mac_c6_r15)
    raw = canonical(value)
    fd = os.open(args.output, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'wb') as stream:
        stream.write(raw); stream.flush(); os.fsync(stream.fileno())
    print(json.dumps({'requestID': value['requestID'], 'bytes': len(raw), 'sha256': sha(raw), 'nativeWrites': False}))


if __name__ == '__main__':
    main()
