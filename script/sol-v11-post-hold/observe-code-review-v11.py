#!/usr/bin/env python3
"""Read the actual first code round while its worker result remains held; no injection."""
import json

from native_post_v11_common import brief, parser, prepare_args, remote, require, save, save_exact, watcher_tail
from code_review_v11 import (
    code_lead_query_key, load_prepared, matching_code_receipt, remote_candidate_preflight,
)

REMOTE_OBSERVE = r'''
state, lead = payload['state'], payload['leadID']
report = report_readback(state)
def text_of(message):
    if isinstance(message.get('text'), str):
        return message['text']
    content = message.get('content', [])
    if isinstance(content, str):
        return content
    return '\n'.join(part['text'] for part in content
                     if isinstance(part, dict) and part.get('type') == 'text' and isinstance(part.get('text'), str))
def prompt_observation(message_id, sequence, message):
    text = text_of(message)
    stage = text.split('\n', 1)[0]
    name = ('work card' if text.startswith('Stage: entry.') else
            'validated work card' if text.startswith(('Stage: hunt,', 'Stage: verify,', 'Stage: variant verify,')) else None)
    matches = re.findall(r'<data name="'+re.escape(name)+r'">\n([\s\S]*?)\n</data>', text) if name else []
    section = matches[0] if len(matches) == 1 else None
    measured, exact = section if section is not None else text, None
    if name == 'validated work card' and section is not None:
        try:
            decoded = json.loads(section)
            if isinstance(decoded, str):
                measured = decoded
                exact = hashlib.sha256(decoded.encode()).hexdigest() == state['workCardHash']
        except ValueError:
            pass
    elif name == 'work card' and section is not None:
        exact = hashlib.sha256(section.encode()).hexdigest() == state['workCardHash']
    return {'messageID': message_id, 'sequence': sequence, 'stage': stage,
            'promptSHA256': hashlib.sha256(text.encode()).hexdigest(), 'promptBytes': len(text.encode()),
            'expectedBlock': name, 'expectedBlockPresent': section is not None if name else None,
            'exactPreparedCard': exact, 'reportPathPresent': report['path'] in measured,
            'reportSHA256Present': report['sha256'] in measured, 'privatePromptText': text}
with database() as db:
    events = events_after(db, sid, payload['afterSequence'])
    head = db.execute('SELECT MAX(seq) FROM event WHERE aggregate_id=?', (sid,)).fetchone()[0]
    pending = db.execute('SELECT COUNT(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0]
    lead_row = db.execute('SELECT id,parent_id,agent FROM session WHERE id=?', (lead,)).fetchone()
    if lead_row:
        need(lead_row[1] == sid and lead_row[2] == 'lucy', 'Actual code lead relation differs')
    children = []
    for cid, parent, agent, created in db.execute(
            'SELECT id,parent_id,agent,time_created FROM session WHERE id=? OR parent_id=? ORDER BY time_created', (lead, lead)):
        recent = [{'id': i, 'seq': s, 'type': t, 'data': json.loads(d)} for i, s, t, d in db.execute(
            'SELECT id,seq,type,data FROM event WHERE aggregate_id=? ORDER BY seq DESC LIMIT 12', (cid,))]
        prompts = [prompt_observation(mid, seq, json.loads(data)) for mid, seq, data in db.execute(
            "SELECT id,seq,data FROM session_message WHERE session_id=? AND type='user' ORDER BY seq", (cid,))]
        text_row = db.execute("SELECT data FROM event WHERE aggregate_id=? AND type='session.next.text.ended.1' "
                              'ORDER BY seq DESC LIMIT 1', (cid,)).fetchone()
        children.append({'id': cid, 'parent': parent, 'agent': agent, 'created': created,
                         'recent': list(reversed(recent)), 'prompts': prompts,
                         'lastText': json.loads(text_row[0]).get('text', '') if text_row else '',
                         'toolCalls': db.execute("SELECT COUNT(*) FROM event WHERE aggregate_id=? "
                                                 "AND type='session.next.tool.called.1'", (cid,)).fetchone()[0]})
print(json.dumps({'schema': 'sol-code-review-observation-v1', 'observedAt': observed_at(),
                 **host_identity(), 'parentHead': head, 'pendingInputs': pending, 'events': events,
                 'leadID': lead, 'leadObserved': bool(lead_row), 'children': children,
                 'qualificationReport': report, 'heldCandidate': held_candidate_observation,
                 'currentCapture': current_c_capture, 'active': active_sessions()}, ensure_ascii=False))
'''


def main():
    args = prepare_args(parser(__doc__).parse_args())
    state, held, publication, value, preparation, files = load_prepared(args)
    lead = code_lead_query_key(state, held, publication)
    source = remote_candidate_preflight(held, publication, require_no_code_review=False) + "\n" + REMOTE_OBSERVE
    observation = remote(args, source, {"state": state, "held": held, "publication": publication, "leadID": lead},
                         label="code-review-observation", timeout=180)
    save(args, "code-review-observation.json", observation)
    related = [event for event in observation["events"]
               if event.get("type", "").startswith("maestro.review.received.")
               and event.get("data", {}).get("stage") == "code"
               and event["data"].get("validationRecordID") == state["validationRecordID"]]
    matching = [event for event in related if matching_code_receipt(event, state, held, publication)]
    if len(matching) == 1 and len(related) == 1:
        save_exact(args, "native-code-review.json", matching[0])
    summary = {key: observation[key] for key in (
        "observedAt", "runID", "jobID", "attempt", "runtimeRevision", "parentHead", "pendingInputs",
        "leadID", "leadObserved")}
    summary.update(stage="code", validationRecordID=state["validationRecordID"],
                   resultTree=held["artifact"]["resultTree"], payloadDigest=publication["payloadDigest"],
                   matchingNativeReceiptCount=len(matching), competingOrMismatchedReceipts=len(related) != len(matching) or len(related) > 1)
    summary["reviews"] = [{"id": event["id"], "seq": event["seq"],
                           "verdict": event["data"].get("verdict"),
                           "method": event["data"].get("reviewMethodVersion"),
                           "findings": len(event["data"].get("findings", [])),
                           "matchesHeldCandidate": event in matching} for event in related]
    summary["parentRecent"] = [brief(event) for event in observation["events"][-5:]]
    summary["children"] = [{
        "id": child["id"], "head": child["recent"][-1]["seq"] if child["recent"] else 0,
        "toolCalls": child["toolCalls"], "recent": [brief(event) for event in child["recent"][-3:]],
        "promptDelivery": [{key: val for key, val in prompt.items() if key != "privatePromptText"}
                           for prompt in child["prompts"]],
        "stageStatus": "admitted" if child["prompts"] else "not-yet-admitted",
    } for child in observation["children"]]
    summary["active"] = list(observation["active"])
    summary["watcherTail"] = watcher_tail(args)
    print(json.dumps(summary, ensure_ascii=False))
    require(not summary["competingOrMismatchedReceipts"],
            "Actual code receipts conflict with the held target; preserved the readback and stopped")


if __name__ == "__main__":
    main()
