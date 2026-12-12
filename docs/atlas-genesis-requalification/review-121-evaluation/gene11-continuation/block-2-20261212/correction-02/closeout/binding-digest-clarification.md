# Esclarecimento das duas representações do run-binding

Este é um esclarecimento mecânico dos mesmos bytes e do mesmo helper congelados; nenhum candidato, configuração, recibo, orçamento ou decisão anterior foi alterado.

O digest de um arquivo JSON com indentação e LF final difere do digest da serialização canônica do objeto JSON. `correction_context.run_binding_sha256` é deliberadamente o segundo. O pacote comum identifica os bytes literais do arquivo pelo primeiro. Não são duas alegações de hash sobre a mesma representação.

| Representação | Bytes | SHA256 |
|---|---:|---|
| Arquivo original run-binding.json, sem transformação | 1147 | `700e5dcf1d8b8bd7c937ce68700245af67b4ebe141f097b6eebd4bc0c373975b` |
| Objeto reserializado por ensure_ascii=False, sort_keys=True, separators=(',',':'), UTF-8, sem LF final | 1067 | `204e6b63e1d536eafd143c2ba85032e5caff5c350e10bd63df798616b81b6cbf` |

O método é a serialização Python explícita do adapter, não uma alegação de RFC 8785. Os quatro settings armazenam o digest canônico:

```json
[
  {
    "case": "S1-04-P1",
    "stored_canonical_run_binding_sha256": "204e6b63e1d536eafd143c2ba85032e5caff5c350e10bd63df798616b81b6cbf",
    "settings_file_sha256": "1d8040b3842b5e31060a97fad080d9c9c0fea361d2f627485b89b05638b80abb"
  },
  {
    "case": "S1-04-V1",
    "stored_canonical_run_binding_sha256": "204e6b63e1d536eafd143c2ba85032e5caff5c350e10bd63df798616b81b6cbf",
    "settings_file_sha256": "402aae03a9675692d2fe62bc899b3b23a7a3e3463b243e2e7aa5fa5c0ef30085"
  },
  {
    "case": "S1-O3",
    "stored_canonical_run_binding_sha256": "204e6b63e1d536eafd143c2ba85032e5caff5c350e10bd63df798616b81b6cbf",
    "settings_file_sha256": "4c5eeb34b2786df073fa58e303153697bf7014ba30e5006b080061b051dca684"
  },
  {
    "case": "S1-04-A1",
    "stored_canonical_run_binding_sha256": "204e6b63e1d536eafd143c2ba85032e5caff5c350e10bd63df798616b81b6cbf",
    "settings_file_sha256": "5e15f88715db45a0bc5075d1785b949b74ca6744021b1180099868d22dda06d7"
  }
]
```

## Código exato do adapter já congelado

Arquivo `consumer-execution-02/correction_reader.py`, SHA256 `3b94b9f3d78670f94055587fccd2723d68a8c3e6f0d636c32ea642654b42469b`. Os bytes foram comparados com a entrada homônima do checkpoint publicado no commit 77ece42a3a088d2bd28c5f0a443f84d70c097ad2 e são idênticos. O trecho abaixo mostra a canonicalização, a escrita e a conferência do vínculo:

```text
29: def canonical(value):
30:     return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()
123:                                'run_binding_sha256': sha(canonical(control)), 'old_receipts_relabelled': False}}
142:     require(settings['correction_context']['run_binding_sha256'] == sha(canonical(control)), 'Run binding changed.')
```

## Mesmos bytes originais do objeto

BEGIN ORIGINAL RUN-BINDING
{
  "prepared": "/workspace/scratch/0aad3fcda615/genesis-block2/repairs/successor-evaluation-02/prepared.json",
  "admission_stdout": "/workspace/scratch/0aad3fcda615/genesis-block2/repairs/successor-admit-02-complete-policy/stdout-original.json",
  "admission_receipt": "/workspace/scratch/0aad3fcda615/genesis-block2/repairs/successor-admit-02-complete-policy/receipt.json",
  "prepared_sha256": "21cf0d0ad852be836a03719be2ef9690c9951a033cedd86a5d51ff6de7be5662",
  "carrier": "/workspace/scratch/0aad3fcda615/genesis-block2/repairs/candidate-02-evaluation",
  "generation": "fb766a582a8641ee7e3b9d9378fe20161b73b4ccaa44cac92b909ee05dab7e9d",
  "manifest": "b788d3c14a667f3cb91351846059ce9105690f9013d51016dad24e908e0f8671",
  "candidate_id": "e4efc9df466afab2f9ef5ec85f177229699625a1572194e0ec19ffb4dc019795",
  "admission_stdout_sha256": "caa18394cc89ac0b58966ccf479d2e0408fa231d11596d1f2aac3ce5dc2b771f",
  "admission_receipt_sha256": "2b0c94cfa73b9014ec2689f0cfdb0fc5717a0c6d3f49284a8334441b54a4d85e",
  "carrier_identity": {
    "device": 65040,
    "inode": 736232
  },
  "store_identity": {
    "device": 65040,
    "inode": 736496
  }
}
END ORIGINAL RUN-BINDING

A operação acima foi leitura e cálculo local de hashes, não uma nova operação Atlas ou teste do produto. A diferença de representação explica os dois valores; ela não concede uma atestação externa do host.
