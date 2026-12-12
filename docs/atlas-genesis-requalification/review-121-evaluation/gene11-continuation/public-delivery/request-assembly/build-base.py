"""Assemble preserved public request records; never execute reviewed code."""
from pathlib import Path
import datetime
import hashlib
import json

BASE = Path('/workspace/scratch/da364b89d40c/gene11-continuation')
D = BASE / 'public-delivery'
OUT = D / 'request-assembly'
NAMES = ['request-representation.txt', 'index.json', 'README.md', 'verification.json']
for name in NAMES:
    assert not (OUT / name).exists(), f'Refuse to overwrite {name}'
NOW = datetime.datetime.now(datetime.timezone.utc).isoformat()
REVIEWERS = {k: f'/root/gene11_admit_{k}' for k in ['j1', 'j2']}
records, catalog, streams = {}, {}, {k: [] for k in REVIEWERS}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def pointer_key(value):
    return value.replace('~', '~0').replace('/', '~1')


def record(path, selector=None, role='delivery_record'):
    p = Path(path)
    if not p.is_absolute():
        p = D / p
    p = p.resolve()
    key = str(p)
    if key not in records:
        data = p.read_bytes()
        records[key] = dict(id=f'R{len(records)+1:03d}', path=key,
                            bytes=len(data), sha256=sha(data), role=role)
    result = {'artifact': records[key]['id']}
    if selector is not None:
        result['selector'] = selector
    return result


def ack_selector(path, reviewer, **filters):
    data = json.loads((D / path).read_text())
    if isinstance(data, list):
        i = next(i for i, row in enumerate(data)
                 if row['reviewer'] == reviewer
                 and all(row[k] == v for k, v in filters.items()))
        return f'/{i}/text'
    assert reviewer in data['acks']
    return '/acks/' + pointer_key(reviewer)


def add(k, path, unit, kind='evidence', ack=None, selector=None,
        support=(), sender='/root/gene_current_state', variant=None,
        corrects=None):
    p = D / path
    key = str(p)
    if key not in catalog:
        data = p.read_bytes()
        data.decode('utf-8')
        catalog[key] = dict(id=f'M{len(catalog)+1:03d}', source_path=key,
                            unit=unit, kind=kind, bytes=len(data),
                            sha256=sha(data), recipients=[],
                            representation_basis='Saved local message representation used for manual transport; not host-exported payload bytes.')
        if variant:
            catalog[key]['variant'] = variant
            catalog[key]['representation_basis'] = 'Preserved operator reconstruction of the known actual erroneous transcription; original and later correction remain distinct.'
    row = catalog[key]
    if REVIEWERS[k] not in row['recipients']:
        row['recipients'].append(REVIEWERS[k])
    ordinal = len(streams[k]) + 1
    event = dict(event_id=f'{k.upper()}-{ordinal:03d}', ordinal=ordinal,
                 type='sent_message', sender=sender, recipient=REVIEWERS[k],
                 message=row['id'], unit=unit,
                 delivery_records=[record(p) for p in support],
                 host_payload_attestation=False)
    if ack:
        event['receipt'] = record(ack, selector, 'author_response' if kind == 'subscope_closing' else 'author_acknowledgment')
        event['receipt_status'] = 'AUTHOR_SUBSCOPE_RESPONSE_PRESERVED' if kind == 'subscope_closing' else 'AUTHOR_RECEIPT_PRESERVED'
    else:
        event['receipt_status'] = 'PARENT_DISPATCH_RECORDED_READING_RECEIPT_PENDING'
    if corrects:
        event['corrects_message_path'] = str(D / corrects)
    streams[k].append(event)


for k, reviewer in REVIEWERS.items():
    for n in range(1, 4):
        ack = 'unit-01/acknowledgments-complete.json'
        add(k, f'unit-01/block-{n:03d}-message.txt', 'B1.01-CONTRACT-IDENTITIES',
            ack=ack, selector=ack_selector(ack, reviewer, block=n),
            support=('unit-01/send-events.json', 'unit-01/completion-record.json'))
    add(k, 'unit-01/fim-message.txt', 'B1.01-CONTRACT-IDENTITIES', 'subscope_closing',
        ack=f'unit-01/{k}-response-original.md',
        support=('unit-01/fim-events.json', 'unit-01/completion-record.json'))
    for n in range(1, 7):
        ack = f'plan/acknowledgments-part-{n:02d}' + ('-original.json' if n == 4 else '.json')
        path = f'plan/part-{n:02d}-message.txt'
        variant = None
        if k == 'j2' and n == 4:
            path = 'plan/part-04-message-j2-original-transcribed.txt'
            variant = dict(intended_common_path=str(D / 'plan/part-04-message.txt'),
                           event_record=record('plan/part-04-j2-transcription-error.json'),
                           known_difference='First obligation was transcribed as obrigação.')
        add(k, path, 'B1.PLAN', ack=ack, selector=ack_selector(ack, reviewer),
            support=('plan/completion-record.json',), variant=variant)
        if variant:
            add(k, 'plan/part-04-j2-correction-message.txt', 'B1.PLAN', 'explicit_correction',
                ack='plan/part-04-j2-correction-ack.json', selector='/text',
                support=('plan/completion-record.json', 'plan/part-04-j2-transcription-error.json'), corrects=path)
    add(k, 'actual-contract/message.txt', 'B1.CONTRACT',
        ack='actual-contract/completion-record.json', selector='/acks/' + pointer_key(reviewer),
        support=('actual-contract/completion-record.json',))
    for n in range(1, 5):
        ack = f'admission-reader/acknowledgments-block-{n:03d}.json'
        add(k, f'admission-reader/block-{n:03d}-message.txt', 'B1.ADMISSION-READER',
            ack=ack, selector=ack_selector(ack, reviewer),
            support=('admission-reader/delivery-record-before-response.json', 'admission-reader/completion-record.json'))
    add(k, 'admission-reader/fim-message.txt', 'B1.ADMISSION-READER', 'subscope_closing',
        ack=f'admission-reader/{k}-response-original.md',
        support=('admission-reader/delivery-record-before-response.json', 'admission-reader/completion-record.json'))
    sender = '/root' if k == 'j2' else '/root/gene_current_state'
    for n in range(1, 3):
        add(k, f'shape-state/block-{n:03d}-message.txt', 'B1.SHAPE-STATE',
            ack=f'shape-state/{k}-ack-block-{n:03d}.md', sender=sender,
            support=('shape-state/completion-record.json',))
    add(k, 'shape-state/fim-message.txt', 'B1.SHAPE-STATE', 'subscope_closing',
        ack=f'shape-state/{k}-response-original.md', sender=sender,
        support=('shape-state/completion-record.json',))
    for n in range(1, 5):
        path = f'composed-ports/block-{n:03d}-message.txt'
        ack = f'composed-ports/{k}-ack-block-{n:03d}.md'
        variant = None
        if (k == 'j1' and n == 2) or (k == 'j2' and n == 3):
            path = f'composed-ports/block-{n:03d}-message-{k}-original-transcribed.txt'
            ack = f'composed-ports/{k}-ack-block-{n:03d}-original.md'
            error = f'composed-ports/block-{n:03d}-{k}-transcription-error.json'
            variant = dict(intended_common_path=str(D / f'composed-ports/block-{n:03d}-message.txt'),
                           event_record=record(error),
                           known_difference='Added /rawTree after scipPath in CODE-019 comment.' if k == 'j1' else 'missing/foreign indexer instead of missing/foreign dump in CODE-020 comment.')
        add(k, path, 'B1.COMPOSED-PORTS', ack=ack, sender=sender,
            support=('composed-ports/completion-record.json',), variant=variant)
        if variant:
            add(k, f'composed-ports/block-{n:03d}-{k}-correction-message.txt', 'B1.COMPOSED-PORTS', 'explicit_correction',
                ack=f'composed-ports/block-{n:03d}-{k}-correction-ack.md', sender=sender,
                support=('composed-ports/completion-record.json', error), corrects=path)
    add(k, 'composed-ports/fim-message.txt', 'B1.COMPOSED-PORTS', 'subscope_closing',
        ack=f'composed-ports/{k}-response-original.md', sender=sender,
        support=('composed-ports/completion-record.json',))
    add(k, 'cadence/message.txt', 'CONSOLIDATED_B1_CADENCE', 'cadence_instruction',
        ack=f'cadence/{k}-ack.md', sender=sender, support=('cadence/completion-record.json',))
    for n in range(1, 4):
        add(k, f'native-preparation/block-{n:03d}-message.txt', 'B1.NATIVE-PREPARATION',
            ack=f'native-preparation/{k}-ack-block-{n:03d}.md', sender=sender,
            support=('native-preparation/completion-record.json',))
    for sub in ['governed-writes', 'replay-export-ui', 'other-writers', 'maintenance-implementation', 'historical-reader-tests', 'historical-lifecycle-tests']:
        for n in range(1, 4):
            add(k, f'{sub}/block-{n:03d}-message.txt', 'B1.' + sub.upper(),
                ack=f'{sub}/{k}-ack-block-{n:03d}.md', support=(f'{sub}/completion-record.json',))
    add(k, 'whole-unit-note/message.txt', 'WHOLE_UNIT_TRANSPORT', 'transport_instruction',
        ack=f'whole-unit-note/{k}-ack-original.md', support=('whole-unit-note/completion-record.json',))
    for sub in ['historical-runtime-receipts', 'public-inventory']:
        add(k, f'whole-units/{sub}-message.txt', 'B1.' + sub.upper(),
            ack=f'{sub}/{k}-ack-whole-unit.md', support=(f'{sub}/completion-record.json',))
    if k == 'j1':
        add(k, 'whole-units/decision-provenance-message.txt', 'B1.DECISION-PROVENANCE',
            ack='decision-provenance/j1-ack-whole-unit.md', support=('manual-to-direct-handoff.json',))
    add(k, 'direct-reading/authorization-message.txt', 'AUTHORIZED_PUBLIC_READING', 'prospective_authorization',
        sender='/root', support=('direct-reading/authorization-dispatch.json',))

assert all(len(v) == 52 for v in streams.values())
assert len(catalog) == 57
recovery = json.loads((BASE / 'recovery.json').read_text())
bootstrap = {}
for k, reviewer in REVIEWERS.items():
    row = next(x for x in recovery['new_reviewers'] if x['handle'] == reviewer)
    bootstrap[k] = dict(recipient=reviewer, position='Before ordinal 1; exact original spawn message unavailable',
                        source_record=record(BASE / 'recovery.json'),
                        reported_configuration={key: row[key] for key in ['role', 'fork_turns']},
                        reported_author_acknowledgment=row['bootstrap_ack'],
                        literal_request_text_available=False, invented_reconstruction=False)
allow_path = BASE / 'proposed-public-packet-reading.json'
allow_bytes = allow_path.read_bytes()
assert len(json.loads(allow_bytes)['allowed_files']) == 47
assert sha(allow_bytes) == '29b0947e2c1ed947737b229d12a9b54f6a9dd8722803709cb319bc61b5272283'
assert (BASE / 'request.md').read_bytes() in (D / 'unit-01/block-001-message.txt').read_bytes()
unused = [str(p) for p in sorted(D.rglob('*.txt'))
          if OUT not in p.parents and 'message' in p.name and str(p) not in catalog]
header = ('GENE11 REQUEST REPRESENTATION — BASE THROUGH PUBLIC READING AUTHORIZATION\n'
          'execution_id: gene11-continuation\n'
          'Archival assembly, not a message sent to either reviewer. Saved message bytes appear once.\n'
          'The final JSON index supplies per-recipient order, variants, corrections, receipts and trace limits.\n'
          'Spawn payloads are unavailable and not reconstructed. No host payload attestation is claimed.\n'
          'Authorized files are not presumed read. No direct read receipt or criterion/global FIM is included at this cutoff.\n\n')
bundle = bytearray(header.encode())
for row in catalog.values():
    data = Path(row['source_path']).read_bytes()
    bundle.extend(f"BEGIN_SAVED_MESSAGE {row['id']} bytes={len(data)} sha256={sha(data)}\n".encode())
    start = len(bundle)
    bundle.extend(data)
    end = len(bundle)
    bundle.extend(f"\nEND_SAVED_MESSAGE {row['id']}\n\n".encode())
    row['literal_span_in_request_representation'] = [start, end]
    row['span_convention'] = 'UTF-8 bytes [start,end); excludes archival wrappers'
index = {
    'artifact': 'Traceable archival request assembly; no change to judging protocol or schemas',
    'execution_id': 'gene11-continuation',
    'candidate_id': '5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04',
    'recorded_at_utc': NOW,
    'cutoff': {'event': 'Both prospective public-reading authorizations dispatched; no reading receipts or FIM B1/GLOBAL included',
               'authorization_freeze': '2c0511822414b5c149b158db1840b5409d6b1532',
               'dispatch_record_freeze': '03d361cd1c6b35ed1486cd2ff57fcf2f291ba3be',
               'dispatch_record': record('direct-reading/authorization-dispatch.json')},
    'base_status': 'RECORDED_MESSAGE_TEXTS_ASSEMBLED_WITH_EXPLICIT_BOOTSTRAP_TRACE_GAP',
    'counts': {'recipient_streams': 2, 'sent_message_events': 104,
               'sent_messages_per_reviewer': {'j1': 52, 'j2': 52},
               'distinct_saved_message_texts': 57,
               'common_saved_texts_sent_to_both': sum(len(x['recipients']) == 2 for x in catalog.values()),
               'recipient_specific_saved_texts': sum(len(x['recipients']) == 1 for x in catalog.values()),
               'original_erroneous_variants': 3, 'explicit_correction_messages': 3,
               'unavailable_bootstrap_payloads': 2, 'direct_file_read_events_included': 0,
               'FIM_B1_messages_included': 0, 'FIM_GLOBAL_messages_included': 0},
    'ordering_basis': 'Within each recipient: observed dispatch sequence and saved unit/ack/correction records. Creation times are not exact dispatch times. No global interleaving or provider message IDs invented.',
    'manual_handoff': {'j1_last_manual': 'B1.DECISION-PROVENANCE', 'j2_last_manual': 'B1.PUBLIC-INVENTORY',
                       'interrupted_j1_send_confirmed_by_actual_ack': True,
                       'j2_decision_provenance_sent_manually': False,
                       'construction_readback_sent_manually_to_either': False,
                       'record': record('manual-to-direct-handoff.json')},
    'bootstrap_gaps': bootstrap,
    'bootstrap_source_limit': 'Parent explicitly reported that the literal initial spawn payload is unavailable in its current context. Configuration and acknowledgments are not a reconstruction. The literal review request was delivered in B1.01; it does not recover the spawn text.',
    'literal_review_request_location': {'source_path': str(BASE / 'request.md'),
                                        'included_within_saved_message': catalog[str(D / 'unit-01/block-001-message.txt')]['id'],
                                        'separately_sent_message_claimed': False},
    'recipient_streams': {REVIEWERS[k]: events for k, events in streams.items()},
    'message_catalog': list(catalog.values()),
    'direct_reading': {'control_manifest_path': str(allow_path), 'control_manifest_bytes': len(allow_bytes),
                       'control_manifest_sha256': sha(allow_bytes), 'allowed_file_count': 47,
                       'status': 'AUTHORIZED_ONLY_PENDING_ACTUAL_AUTHOR_READING_RECEIPTS_AT_CUTOFF',
                       'file_read_events': [], 'coverage_inferred_from_allowlist': False,
                       'authorization_record': record(BASE / 'public-reading-authorization.json')},
    'prepared_without_dispatch_in_this_base': {'status': 'PREPARED_ONLY_NOT_INCLUDED_AS_SENT_REQUESTS',
                                              'paths': unused,
                                              'reason': 'Preparation or existence is not delivery.'},
    'limits': [
        'Original spawn/bootstrap payloads unavailable; not synthesized from configuration or author acknowledgments.',
        'Local saved envelopes and operator reconstructions are not host-exported payloads. SHA256 and sizes identify representations only.',
        'End-marker acknowledgments state visible receipt, not byte-level host delivery or retained semantic coverage.',
        'Three erroneous originals remain in their recipient streams followed by separately acknowledged corrections; corrected envelopes never replace originals.',
        'Acknowledgments and author subreview responses are supporting records, not outgoing request text; peer opinions are not added as request evidence.',
        'Unused prepared envelopes, old block alternatives, unsent intermediate FIMs and future closings are excluded as delivered messages.',
        'The 47-file manifest is authorized control, not proof of any file read.',
        'This cutoff is not the final binding request. Future real reads, supplements and FIM B1/GLOBAL must be appended. No vote is synthesized.'
    ],
    'extension_guidance': [
        'Preserve this base and its hashes. Create a versioned derivative with subsequent events in each recipient order; preserve the old ordinal prefix and literal bytes.',
        'For an actually sent closing/clarification/correction, append its literal saved text and actual dispatch record for each recipient. Link actual replies separately.',
        'For direct reads, attach actual author receipts with identities and only the ranges/sections/selectors reported examined. Hash computation is not content reading.',
        'Include exact newly read bytes, or immutable spans into literal content already included, in the final representation. Keep missing/skipped material explicit; never infer all 47 files read.',
        'Do not invent bootstrap text or provider trace. Preserve that limitation in the final derivative.',
        'Do not fill or alter author decisions or send peer response bodies as evidence.'
    ],
    'extensions': [], 'host_payload_attestation': False
}
index['supporting_record_catalog'] = list(records.values())
index_bytes = (json.dumps(index, ensure_ascii=False, indent=2) + '\n').encode()
bundle.extend(b'BEGIN_REQUEST_INDEX\n')
index_start = len(bundle)
bundle.extend(index_bytes)
index_end = len(bundle)
bundle.extend(b'END_REQUEST_INDEX\n')

# Validate archival integrity and references, without semantic judgments or product execution.
record_by_id = {row['id']: row for row in records.values()}
for events in streams.values():
    assert [e['ordinal'] for e in events] == list(range(1, 53))
    for event in events:
        for ref in event['delivery_records'] + ([event['receipt']] if 'receipt' in event else []):
            target = record_by_id[ref['artifact']]
            if 'selector' in ref:
                value = json.loads(Path(target['path']).read_bytes())
                for token in ref['selector'].split('/')[1:]:
                    token = token.replace('~1', '/').replace('~0', '~')
                    value = value[int(token)] if isinstance(value, list) else value[token]
                assert isinstance(value, str) and value
for row in catalog.values():
    start, end = row['literal_span_in_request_representation']
    assert bytes(bundle[start:end]) == Path(row['source_path']).read_bytes()
    assert sha(bundle[start:end]) == row['sha256']
for row in records.values():
    assert sha(Path(row['path']).read_bytes()) == row['sha256']
(OUT / 'index.json').write_bytes(index_bytes)
(OUT / 'request-representation.txt').write_bytes(bundle)
readme = '''# Pedidos de gene11 — base até a autorização de leitura direta

Esta base preserva os textos dos pedidos realmente enviados até a autorização prospectiva congelada em `2c0511822414b5c149b158db1840b5409d6b1532`, cujo despacho foi arquivado em `03d361cd1c6b35ed1486cd2ff57fcf2f291ba3be`. É uma montagem arquivística; não foi enviada aos juízes nem é o fechamento final.

| Registro | Quantidade |
| --- | ---: |
| Mensagens de pedido por revisor, incluindo autorização | 52 para J1 e 52 para J2 |
| Eventos de envio | 104 |
| Textos distintos preservados integralmente | 57 |
| Textos comuns a ambos | 47 |
| Textos específicos de um destinatário | 10 |
| Transcrições originais com erro e correções separadas | 3 pares |
| Leituras diretas incluídas nesta base | 0 |
| FIM B1 ou FIM GLOBAL incluídos nesta base | 0 |

## Arquivos e ordem

`request-representation.txt` reúne cada texto salvo uma vez, sem normalizar seus bytes, e termina com o índice completo. As molduras não fazem parte das mensagens. `index.json` é uma cópia separada desse índice. Os spans `[início,fim)` usam offsets de bytes UTF-8. A ordem de cada destinatário está em `recipient_streams`; a ordem de armazenamento do catálogo não é uma ordem cronológica global. `verification.json` registra hashes, referências e verificação da montagem. `build-base.py` preserva o procedimento estático usado e recusa sobrescrever os artefatos.

## Diferenças preservadas

| Revisor | Última unidade manual confirmada | Próximo evento incluído |
| --- | --- | --- |
| `/root/gene11_admit_j1` | B1.DECISION-PROVENANCE integral | Autorização prospectiva |
| `/root/gene11_admit_j2` | B1.PUBLIC-INVENTORY integral | Autorização prospectiva |

Decision-provenance não foi enviada manualmente a J2; construction-readback não foi enviada manualmente a nenhum deles. O envio de decision-provenance a J1 anterior à interrupção foi confirmado pelo ack real, sem reenvio.

As três transcrições com erro permanecem em seus destinatários: plano parte 4 de J2 (`obrigação`), composed-ports bloco 2 de J1 (inserção de `/rawTree`) e composed-ports bloco 3 de J2 (`indexer` em vez de `dump`). Cada original é seguido por sua correção explícita. Respostas e acks estão referenciados como comprovação; seus corpos não são inseridos entre os pedidos nem enviados ao outro juiz.

## Lacunas e limites

O payload literal inicial de criação de cada agente não está disponível no contexto atual da raiz. `recovery.json` preserva configuração e confirmações de prontidão; esses dados não recuperam o texto original. A lacuna está explícita, sem reconstrução. O pedido de revisão foi entregue literalmente em B1.01, dentro do primeiro bloco, e não foi contado duas vezes.

Hashes locais identificam as representações preservadas, não payloads exportados do host ou leitura semântica. Horários de gravação não são apresentados como horários exatos de envio. Não se inventa uma ordenação global entre os agentes. Acks de recebimento não provam retenção de toda a evidência durante a avaliação final.

O manifesto de 47 arquivos é somente controle autorizado nesta fronteira. Os recibos reais de leitura ainda não integram a base. Os fechamentos preparados para leitura direta, os antigos fechamentos e os FIMs intermediários não enviados ficam excluídos como entregas. Também ficam excluídos os blocos pequenos preparados mas não enviados das unidades que passaram ao transporte integral.

## Complementação posterior

Preserve a base e acrescente em uma derivação versionada os recibos reais de leitura com identidades e faixas/seções/seletores, além dos próximos pedidos e fechamentos efetivamente enviados. Inclua os bytes novos ou seus spans imutáveis já existentes. Não transforme autorização ou cálculo de hash em leitura; preserve os eventos originais e as correções. O índice tem campos para extensões e não altera o schema dos revisores.

Esta base ainda não representa o pedido final completo para o builder. A verificação se limita à integridade da montagem e seus registros públicos; não executa produto, código sob revisão, testes, CAS ou builder, nem modifica candidato, schemas ou votos.
'''
(OUT / 'README.md').write_text(readme)
verification = dict(recorded_at_utc=NOW, scope='Static archival integrity only',
                    result='PASS_FOR_BASE_CUTOFF_WITH_DECLARED_TRACE_LIMITS',
                    sent_message_events=104, distinct_literal_messages=57,
                    literal_spans_byte_equal_to_saved_sources=57,
                    recipient_ordinals_contiguous=True, json_receipt_selectors_resolve=True,
                    supporting_record_count=len(records), original_variants_preserved=3,
                    explicit_correction_messages_preserved=3, bootstrap_payloads_unavailable=2,
                    direct_reads_claimed=0, FIM_B1_claimed=0, FIM_GLOBAL_claimed=0,
                    embedded_index_span=[index_start, index_end],
                    embedded_index_equal_to_index_file=bytes(bundle[index_start:index_end]) == index_bytes,
                    host_payload_attestation=False, product_or_reviewed_code_executed=False,
                    files=[])
for name in ['request-representation.txt', 'index.json', 'README.md', 'build-base.py']:
    path = OUT / name
    data = path.read_bytes()
    verification['files'].append(dict(path=str(path), bytes=len(data), sha256=sha(data)))
(OUT / 'verification.json').write_text(json.dumps(verification, ensure_ascii=False, indent=2) + '\n')
for name in NAMES:
    path = OUT / name
    data = path.read_bytes()
    print(json.dumps(dict(path=str(path), bytes=len(data), sha256=sha(data)), ensure_ascii=False))
print(json.dumps(index['counts'], ensure_ascii=False))
