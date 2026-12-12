# Continuação gene11 — preparação de revisão independente

Esta pasta contém a preparação da execução `gene11-continuation`, com os IDs efetivos `/root/gene11_admit_j1` e `/root/gene11_admit_j2`. Os REQUEST_EVIDENCE e fontes antigos permanecem intactos. `recovery.json` é mantido por root e não é reescrito pela montagem.

`request.md` define o alcance novo. `response-schema.json` conserva as 36 células por juiz e muda somente as identidades dos reviewers. `build-admission-binding.py` conserva as verificações originais, com dois novos handles e um namespace de evidência distinto; não foi executado. Seu `--request` exige a representação integral de todos os textos realmente entregues, incluindo envelopes e suplementos, não somente o request.md inicial. Root registrará honestamente os limites da representação de payload do host.

`transport-plan.json` fixa quatro critérios para os mesmos nove artefatos por juiz. Somente a primeira unidade B1.01 foi montada. `unit-01-packet.md`, `unit-01-sections.json` e `unit-01-blocks.json` contêm contrato, identidades e a concatenação literal. A resposta da unidade contém observações e pendências, nunca células ADMIT. `batch-01-response-schema.json` fica reservado para o FIM separado de B1 completo; nenhuma resposta parcial satisfaz o builder final.

As próximas unidades serão montadas por ponto de aplicação, em partes de até 90.000 bytes e blocos de até 22.000 bytes, com faixas e omissões. O plano e o código ainda não foram transmitidos nem pré-montados. A cobertura final continua 4 × 9 por cada ID, somente após todos os lotes e FIM global.

`prepare.py` executa operações determinísticas sobre documentos públicos nomeados: leitura de bytes, JSON, hashes, escrita de documentos e verificação de concatenação. Não importa nem executa fonte de produto, testes, scripts de evidência, binding ou runtime. `preparation-verification.json` registra esse alcance.

Estado: PREPARADO, NÃO DESPACHADO. Root revisa e congela pedido, schemas e primeira unidade antes da transmissão. Não foram criados votos, binding, admissão, consumidor, CI ou aceite de obrigação final.
