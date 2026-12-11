# Pacote de pedido ADMIT preparado

`packet.md`: 392818 bytes, SHA256 `e47e04b560b39af769165021c2af96b8fcbfc59e6f7de9f9784a0f64cdbef168`.
20 blocos, máximo 24347 bytes UTF-8; cada bloco ≤25000.

`request.md` explica escopo e método de resposta. `binding-rows.json` contém as nove
identidades exatas; `response-schema.json` não preenche votos. `disclosure.json`
enumera projeções e fontes não transmitidas. `sources-manifest.json` fixa os hashes
dos públicos lidos; `section-map.json` relaciona as fontes/intervalos aos blocos.

Plano inteiro: 107581 bytes. Nove corpos inteiros: 66131 bytes.
15 trechos herdados: 49344 bytes. E/prepared integral, observations/input arrays,
runtime identity integral e originais de pareceres omitidos estão declarados;
nenhum hash ou projeção é tratado como prova de leitura.

O primeiro verifier falhou por igualdade de registros completos; o registro da
falha é entregue literal. A verificação posterior preservou 706 chaves/versões,
permitindo apenas a omissão observada do sha256 auxiliar em dez duplicatas.
Não houve nova invocação para essa correção, conforme os recibos públicos.

Estado: preparado para revisão de root; sem freeze, scan ou despacho. Não há voto,
admissão, consumidor, operação de runtime, Git ou leitura de privado/oracle/CAS
por esta montagem. Root/custodiante devem usar os blocos numerados, registrar a
entrega real e aguardar a resposta independente da mesma dupla. REQUEST_EVIDENCE
continua disponível. As 51 obrigações permanecem PENDING_FINAL_EVIDENCE.
