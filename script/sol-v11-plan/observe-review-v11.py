#!/usr/bin/env python3
"""Read the actual round and evidence delivery in admitted child prompts; never inject."""
import json

from native_v11_common import HEAD, HOSTED_DIGEST, SID, brief, load_state, parser, prepare_args, read_json, remote, require, save, save_exact, sha, watcher_tail

REMOTE = r'''
lead = payload['leadID']
state = payload['state']
report = report_readback(state)
def message_text(message):
    # Native user records store the admitted prompt directly in data.text.
    if isinstance(message.get('text'), str):
        return message['text']
    content = message.get('content', [])
    if isinstance(content, str):
        return content
    return '\n'.join(part['text'] for part in content if isinstance(part, dict) and part.get('type') == 'text' and isinstance(part.get('text'), str))
def block(text, name):
    matches = re.findall(r'<data name="'+re.escape(name)+r'">\n([\s\S]*?)\n</data>', text)
    return matches[0] if len(matches) == 1 else None
def prompt_observation(message_id, sequence, message):
    text = message_text(message)
    stage = text.split('\n', 1)[0]
    if text.startswith('Stage: entry.'):
        name = 'work card'
    elif text.startswith('Stage: hunt,'):
        name = 'validated work card'
    elif text.startswith(('Stage: verify,', 'Stage: variant verify,')):
        name = 'validated work card'
    elif text.startswith('Stage: finish.'):
        name = None
    else:
        name = None
    section = block(text, name) if name else None
    measured = section if section is not None else text
    exact_validated = None
    if name == 'validated work card' and section is not None:
        try:
            decoded = json.loads(section)
            if isinstance(decoded, str):
                measured = decoded
                exact_validated = hashlib.sha256(decoded.encode()).hexdigest() == state['workCardHash']
        except ValueError:
            pass
    result = {'messageID': message_id, 'sequence': sequence, 'stage': stage,
        'promptSHA256': hashlib.sha256(text.encode()).hexdigest(), 'promptBytes': len(text.encode()),
        'expectedBlock': name, 'expectedBlockPresent': section is not None if name else None,
        'reportPathPresent': report['path'] in measured, 'reportSHA256Present': report['sha256'] in measured,
        'privatePromptText': text}
    if name == 'validated work card':
        result['exactPreparedCard'] = exact_validated
    if name == 'work card' and section is not None:
        result['exactPreparedCard'] = hashlib.sha256(section.encode()).hexdigest() == state['workCardHash']
    if name in ('context sheet', 'intent and acceptance') and section is not None:
        try:
            parsed = json.loads(section)
            result['blockKeys'] = list(parsed) if isinstance(parsed, dict) else None
            result['blockJSONValid'] = True
        except ValueError:
            result['blockJSONValid'] = False
    result['deliveryStatus'] = 'visible' if result['reportPathPresent'] and result['reportSHA256Present'] else 'missing-in-admitted-prompt'
    return result
with database() as db:
    events = events_after(db, sid, payload['afterSequence'])
    head = db.execute('SELECT MAX(seq) FROM event WHERE aggregate_id=?', (sid,)).fetchone()[0]
    lead_row = db.execute('SELECT id,parent_id,agent FROM session WHERE id=?', (lead,)).fetchone()
    if lead_row:
        need(lead_row[1] == sid and lead_row[2] == 'lucy', 'Observed lead relation differs')
    children = []
    for cid, parent, agent, created in db.execute('SELECT id,parent_id,agent,time_created FROM session WHERE id=? OR parent_id=? ORDER BY time_created', (lead, lead)):
        recent = [{'id': i, 'seq': s, 'type': t, 'data': json.loads(d)} for i, s, t, d in db.execute('SELECT id,seq,type,data FROM event WHERE aggregate_id=? ORDER BY seq DESC LIMIT 12', (cid,))]
        prompts = [prompt_observation(mid, seq, json.loads(data)) for mid, seq, data in db.execute("SELECT id,seq,data FROM session_message WHERE session_id=? AND type='user' ORDER BY seq", (cid,))]
        text_row = db.execute("SELECT data FROM event WHERE aggregate_id=? AND type='session.next.text.ended.1' ORDER BY seq DESC LIMIT 1", (cid,)).fetchone()
        reads = []
        for event in events_after(db, cid, 0):
            data = event['data']
            if event['type'] == 'session.next.tool.called.1' and data.get('tool') == 'read' and isinstance(data.get('input'), dict) and data['input'].get('path') == report['path']:
                reads.append({'eventID': event['id'], 'sequence': event['seq'], 'callID': data.get('callID')})
        for item in reads:
            outcomes = db.execute("SELECT id,seq,type FROM event WHERE aggregate_id=? AND json_extract(data,'$.callID')=? AND type IN ('session.next.tool.success.1','session.next.tool.failed.1','session.next.tool.failure.1') ORDER BY seq", (cid, item['callID'])).fetchall()
            item['outcomes'] = [{'id': i, 'seq': s, 'type': t} for i, s, t in outcomes]
        children.append({'id': cid, 'parent': parent, 'agent': agent, 'created': created,
            'recent': list(reversed(recent)), 'prompts': prompts, 'reportReadCalls': reads,
            'lastText': json.loads(text_row[0]).get('text', '') if text_row else '',
            'toolCalls': db.execute("SELECT COUNT(*) FROM event WHERE aggregate_id=? AND type='session.next.tool.called.1'", (cid,)).fetchone()[0]})
print(json.dumps({'observedAt': observed_at(), **host_identity(), 'parentHead': head, 'events': events,
    'leadID': lead, 'leadObserved': bool(lead_row), 'children': children, 'qualificationReport': report,
    'active': active_sessions()}, ensure_ascii=False))
'''


def main():
    args = prepare_args(parser(__doc__).parse_args())
    state = load_state(args)
    pointer = read_json(args.out / "active-review.json")
    require(pointer["workCardID"] == state["workCardID"] and pointer["workCardHash"] == state["workCardHash"] and pointer["runtimeRevision"] == state["runtimeRevision"], "Active review pointer differs")
    # Exact pinned runtime formula: plan profile has no release suffix. This is a query key,
    # not an invented Session/tool identity; leadObserved is true only after the DB row exists.
    lead = "ses_lucy_review_" + sha("\0".join((SID, pointer["validationRecordID"], "plan", HEAD + ":actions:" + HOSTED_DIGEST)).encode())
    value = remote(args, REMOTE, {"state": state, "leadID": lead}, label="review-observation")
    save(args, "review-observation.json", value)
    reviews = [event for event in value["events"] if event["type"].startswith("maestro.review.received.") and event["data"].get("validationRecordID") == pointer["validationRecordID"]]
    if len(reviews) == 1:
        save_exact(args, "native-review.json", reviews[0])
    summary = {k: value[k] for k in ("observedAt", "runID", "jobID", "attempt", "runtimeRevision", "parentHead", "leadID", "leadObserved", "qualificationReport")}
    summary["reviews"] = [{"id": event["id"], "seq": event["seq"], "verdict": event["data"].get("verdict"), "method": event["data"].get("reviewMethodVersion"), "findings": len(event["data"].get("findings", []))} for event in reviews]
    summary["competingReceipts"] = len(reviews) > 1
    summary["parentRecent"] = [brief(event) for event in value["events"][-5:]]
    summary["children"] = []
    for child in value["children"]:
        prompts = [{k: v for k, v in item.items() if k != "privatePromptText"} for item in child["prompts"]]
        summary["children"].append({"id": child["id"], "head": child["recent"][-1]["seq"] if child["recent"] else 0,
            "toolCalls": child["toolCalls"], "recent": [brief(event) for event in child["recent"][-3:]],
            "promptDelivery": prompts, "reportReadCalls": child["reportReadCalls"],
            "stageStatus": "admitted" if prompts else "not-yet-admitted"})
    summary["active"] = list(value["active"])
    summary["watcherTail"] = watcher_tail(args)
    print(json.dumps(summary, ensure_ascii=False))


if __name__ == "__main__":
    main()
