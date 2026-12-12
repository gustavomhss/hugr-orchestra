# B1.CONTRACT — objeto concreto solicitado

Esta é evidência adicional para `gene11-continuation`, mesmo candidato E `5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04` e mesmos dois revisores. O objeto abaixo foi lido do endereço público específico do contrato usado nas nove entradas. A raiz não leu qualquer oracle privado. Não foi executado produto, criado review, recibo de admissão ou manifesto, nem alterado o CAS/store.

Os bytes originais são fornecidos integralmente. O identificador CAS utiliza BLAKE3 da representação canônica, distinto do SHA256 dos bytes no arquivo. Uma comparação externa para este objeto ASCII de 350 bytes confirmou o ID `c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062`; essa comparação não é execução nativa nem comprovação semântica. O recibo descreve seu alcance.

Os objetos que dependem das novas decisões finais ainda não existem. O contrato existente deve ser avaliado conforme o protocolo e os textos efetivamente recebidos, sem herança de voto. A captura responde à solicitação do corpo concreto; não afirma satisfação do critério. Mantenha a proibição de ferramentas, CAS, rede, filesystem e delegação. Este suplemento não é FIM B1 nem FIM global. Confirme recebimento e aponte apenas eventual corte; observações serão consideradas com as unidades de código.

BEGIN_LITERAL G11-ACTUAL-CONTRACT
{"kind":"ownership-contract","version":2,"criteria":["ADMIT-EXACT-TRANSFORM","ADMIT-SOURCE-BINDINGS","ADMIT-SEMANTIC-SCOPE","ADMIT-ISOLATED-PLAN"],"evaluation":{"phase":"evaluation","evaluationPlan":"613657cc498650f2e6ec4b0561bc5f8731ed4808eddd4fab15da9858e5b5355d","obligationSet":"182f5882b8dba325470e3eb6d43b643899687c7e2965888b4c8ea5f6e0630f8e"}}
END_LITERAL G11-ACTUAL-CONTRACT

BEGIN_LITERAL G11-ACTUAL-CONTRACT-CAPTURE-RECEIPT
{
  "schema": "genesis-public-contract-materialization/v1",
  "execution_id": "gene11-continuation",
  "recorded_at_utc": "2026-12-12T01:53:24.355984+00:00",
  "object_kind": "ownership-contract",
  "object_version": 2,
  "contract_id": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062",
  "source": "Existing specific public contract object in the isolated evaluation CAS; no other CAS object was read for this capture.",
  "source_path": "/workspace/scratch/c9b200e3f6e3/runtime-review121-evaluation/.atlas/cas/c4/c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062",
  "original_bytes": 350,
  "original_sha256": "e26f04595dedf8312c96aaa7002f3a9fa33405acf6eb8ff2e5292c59cd3936eb",
  "canonical_comparison_bytes": 350,
  "canonical_comparison_sha256": "b72a8f5be2c07f565ab7cd8215c12992f98ee4e817af8cd552b959369f5f9ac8",
  "identity_comparison": {
    "algorithm": "BLAKE3 of sorted compact ASCII JSON for this exact 350-byte public value",
    "result": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062",
    "expected": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062",
    "match": true,
    "domain_limits": "This object contains only ASCII keys/strings and integer version 2, with no mutable side-index fields. This is an external integrity comparison, not a replacement general Atlas canonicalizer.",
    "crypto_dependency_source_sha256": "8d1d9926dc17c86dc79d0500c1a283b0c59b1222d1ad704fd7416991f4a28bfc"
  },
  "project_code_executed": false,
  "native_runtime_executed": false,
  "private_oracle_read": false,
  "cas_or_store_written": false,
  "new_runtime_result_claimed": false,
  "semantic_admission_vote": false,
  "future_objects": "New reviews, receipts and manifest from the final decisions do not exist yet; this capture does not fabricate them."
}
END_LITERAL G11-ACTUAL-CONTRACT-CAPTURE-RECEIPT
