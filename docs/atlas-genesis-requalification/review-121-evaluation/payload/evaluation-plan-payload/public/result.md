# S1-121-R3 — resultado público da dupla

Os dois julgadores concluíram **PASS documental para Schema, Session e Surface**, com 21 critérios explícitos por corpo e por juiz: **126 células documentais no total**. Ambos também concluíram **PASS restrito à correção prospectiva observada de entrega e atividade do juiz em R3**. Os **HOLDs operacionais e de campanha permanecem**, assim como os HOLDs históricos de processo de R2.

Esta é uma consolidação de custódia dos pareceres originais. Não acrescenta um terceiro voto, não muda corpos e não preenche decisões nativas com um PASS documental.

## Resultado por eixo

| Eixo | J1 | J2 | Alcance preservado |
|---|---|---|---|
| Schema | PASS documental | PASS documental | Corpo exato, componente textual e de fonte dos 21 critérios |
| Session | PASS documental | PASS documental | Sucessor exato de 7.039 bytes, com correções anteriores ao despacho |
| Surface | PASS documental | PASS documental | Disposição e reconciliação delimitadas, com os desconhecidos expressos |
| Procedimento prospectivo R3 | PASS restrito | PASS restrito | Entrega literal, fontes fixadas, mesmo par, FIM e nenhuma ferramenta declarada pelo juiz nesta etapa |
| Operação e campanha | HOLD | HOLD | Não qualificadas por estes pareceres |
| Histórico R2 | Preservado | Preservado | Sem retroagir freeze, transporte, julgamentos ou conformidade |

Não ficou achado obrigatório de alteração dos três corpos nem REQUEST_EVIDENCE documental aberto. A sugestão editorial de J2 sobre a precisão de `Event.latest` é opcional e não condiciona PASS. Nenhuma edição foi aplicada.

## Identidades do pacote e dos corpos

O freeze anterior ao despacho é `6a18b9c6efbc077898f4f7ede565c2a397a9ba85`, tree `8008216a8f40bdd155c6a53393631e017b711783`, parent `011c5d8dfd62d67c5e8aede1c08231ab8105af78`. O baseline de comparação permanece `96f273df8a5896e6aef0343b60d5a424ba5e2f66`; o pin histórico é `1cde2ff7a71bcf7aecb5d030917b577165135d38`.

| Corpo | Bytes UTF-8 | SHA-256 |
|---|---:|---|
| `s1.api.schema-contracts` | 10075 | `1206109b07417146217dedcdf90904f2df18efbad8b6a5dd48e5663d04fe9858` |
| `s1.api.session-contract` | 7039 | `ed01b806b845da757893e112a57cd0e8604c3daba81e58f86922ecf4c313d745` |
| `s1.api.surface-disposition` | 11282 | `76f690e740435f97754fabc330113fe0b435d971cb77e7db473d57b3ea628c07` |

A custódia reextraiu os três corpos delimitados do pacote congelado e conferiu tamanho/hash. Conferiu também, de modo mecânico, as 63 linhas de cada parecer, seus 21 IDs por corpo e as identidades citadas. O detalhe está em [coverage-verification.json](coverage-verification.json); as matrizes extraídas e os motivos literais estão em [result.json](result.json).

## Sequência efetiva e suplemento

O [parecer original J2](j2/opinion-original.md) foi emitido após os nove blocos públicos, o pacote reservado e FIM. Ele registra honestamente a evidência R2 retida e a leitura literal R3; não afirma nova leitura do corpus anterior inteiro.

J1 preservou um [REQUEST_EVIDENCE original](j1/request-evidence-original.md) para três vínculos que não retinha com precisão: a distribuição de 114 referências de Schema, a distribuição/compartilhamento de 293 referências de Surface e a identidade do input corrente `types.ts`. A interrupção do turno não mudou seu handle nem retirou o pedido; sua [confirmação de continuidade](j1/recovery-confirmation.md) está preservada.

O [suplemento 01](supplement-01/packet.md) entregou 11 intervalos literais de cinco fontes já congeladas em R2, com identidade de fonte e coordenadas exatas. Contém 17.840 bytes; SHA-256 `7c867c9b1946516eb2c815adf3e648f813b552ca1fe2fcfaa2921b368fe53f3b`. As substrings de fonte somam 12.516 bytes. Nenhuma nova contagem ou execução de produto foi realizada.

J1 recebeu o complemento e concluiu os três pedidos como atendidos no [parecer original completo](j1/opinion-original.md). J2 recebeu o mesmo conteúdo em seguida e emitiu [adendo separado](j2/supplement-addendum-original.md), mantendo todas as decisões e as 63 células originais. Uma primeira tentativa de envio a J2 falhou por limite de threads; ela não foi contabilizada como entregue. A sequência está no [recibo suplementar](supplement-01/delivery-receipt.json).

I81/R61/L86 foram novas entregas literais de trechos de registros públicos preexistentes. Não se atribui retroativamente a leitura bruta desses arquivos à R2. B03/U02 já integravam os 37 blocos efetivos de R2 e tiveram seus intervalos selecionados retransmitidos. O manifesto preparado e os recibos históricos permanecem nos seus estados originais; os novos eventos têm registros separados.

## Limitações do procedimento

Os juízes registraram a leitura dos conteúdos delimitados e declararam não usar ferramentas em R3. A custódia verificou identidades dos arquivos e substrings, e o remetente/receptores atestaram a entrega visível. O host não forneceu exportação ou hash dos bytes dos payloads das mensagens: não há alegação de prova criptográfica adicional ponta a ponta.

R3 mantém o mesmo par e o conteúdo de R2 efetivamente retido, com transparência sobre a antiga leitura por ferramentas. O PASS prospectivo não torna R2 retroativamente conforme, não cria contexto novo, não comprova isolamento técnico e não reestabelece a cronologia independente pré-produção do oracle.

Os três objetos reservados permaneceram sob custódia e foram os mesmos para ambos. As conclusões de compatibilidade histórica são públicas; conteúdos reservados não integram estes arquivos. Essa compatibilidade não é um experimento de consumidor cego.

## Obrigações operacionais preservadas

As matrizes tratam da parte textual e de fonte dos critérios. Reader real, consumo `ownership.index`/`ownership.read`, budgets, controles, observação integral dos inputs, binding, autoridade, publicação governada, execução de produto, fronteiras de transporte e liberação de dependentes conservam suas provas próprias.

Core Session e Server PTY continuam com notas direcionadas; não foram promovidos a comparação atual completa. O registro do input corrente de 485.537 bytes identifica o arquivo, sem demonstrar sua leitura integral por observer. Os estados históricos de guard/limite permanecem atribuídos ao acervo então recebido.

Os pareceres não avaliam nem negam provas operacionais posteriores que tenham sido produzidas fora da entrega R3. Qualquer reúso dessas provas precisa de sua própria análise de aplicabilidade, versão e escopo. Este fechamento não lhes concede um voto implícito.

Qualquer admissão ou binding futuro precisa de entradas exatas, escopo explícito e decisões próprias. Um eventual conjunto nativo de 51 obrigações permanece um input separado: estas 126 células documentais não podem ser convertidas em PASS integral dos critérios nativos. Não houve commit, merge, publicação, ativação ou execução de runtime por esta consolidação.

## Os 14 casos públicos para o plano posterior

[consumer-public-cases.json](consumer-public-cases.json) preserva perguntas e budgets originais de D01–D09 mais P1, V1, S1-O3, F1 e A1. Não foi enviado como evidência adicional de R3 nem contém respostas reservadas.

| Grupo | Quantidade | Limite individual de index/read/body bytes |
|---|---:|---|
| D01–D09, uso direto de intermediários | 9 | 2 / 3 / 30000 |
| P1, V1, S1-O3, F1, A1, cinco classes do protocolo | 5 | 2 / 6 / 80000 |

As perguntas originais pedem consulta, plano, análise de patch, diagnóstico ou delimitação de escopo. Não mandam aplicar uma mudança nem provocar uma falha de produto. O protocolo exige consumo Atlas real e resposta registrada; um plano não pode ser contado como implementação. As cinco classes não são substituídas pelos nove casos diretos.

Os nove targets explícitos são L1 sem predecessores de build no grafo preservado. As outras cinco perguntas não declaram target/camada obrigatória; sua suficiência com as nove L1 será estabelecida pelo consumo e pelos julgadores. Domains é L1 e depende de três API; LocalContracts é L2 e depende das nove API mais Domains. Impact e manutenção têm dependências adicionais, inclusive Core. Esses artefatos não recebem admissão ou cobertura de consumo por este arquivo. Os casos originais fora do recorte de 14 continuam identificados como excluídos do recorte, sem dispensa.

S1-O3 conserva o rótulo original de regressão histórica; os demais rótulos de freeze são declarações originais, não uma nova prova de cronologia. Os mesmos handles J1/J2 permanecem disponíveis para continuação, sem substituição de juízes ou votos.
