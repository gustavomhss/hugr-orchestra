# Genesis — fechamento documental da correção 02 do bloco 2

As quatro pendências documentais desta rodada foram resolvidas pela mesma dupla. **P1, O3 e A1 receberam PASS na execução nova. V1 recebeu FIX-FIRST na resposta inicial e PASS para a entrega formada pela resposta preservada mais um complemento solicitado após revisão.** O complemento é identificado como posterior ao feedback; não representa uma nova tentativa cega nem aprovação retroativa da primeira resposta.

## Decisões e mudança de comportamento

| Caso | Resultado da primeira resposta nova — J1/J2 | Entrega documental final — J1/J2 | O que ficou resolvido |
|---|---|---|---|
| P1 — propriedade opcional em DTO | PASS / PASS | PASS / PASS | Autoridade Schema/Protocol, ausência e undefined, defaults de decodificação versus construção e diferenças Promise/Effect. |
| V1 — fronteira do Client | FIX-FIRST / FIX-FIRST | PASS / PASS após complemento | Rejeição de Core/Server em runtime, composição em SDK e distinção explícita da dependência de desenvolvimento usada pelo gerador. |
| O3 — manutenção de session.prompt | PASS / PASS | PASS / PASS | Propagação contrato/handler/Core, revisão condicional de identidade/admissão e gates remotos direcionados. |
| A1 — limites de concorrência | PASS / PASS | PASS / PASS | Coordenação local ao processo e abstenção de certificar exclusão entre hosts ou efeitos externos exactly-once. |

Os [pareceres originais J1](verdicts/J1-round01-original.json) e [J2](verdicts/J2-round01-original.json) permanecem íntegros, incluindo o FIX-FIRST de V1. O [complemento literal de V1](V1-addendum.md) usa somente o corpo já consultado e não acrescentou consultas, releituras, testes ou mudanças de candidato. Os [pareceres posteriores de J1](verdicts/J1-amendment01-original.json) e [J2](verdicts/J2-amendment01-original.json) aprovam explicitamente essa entrega após feedback. Não houve terceiro voto nem mudança dos critérios originais.

A correção documental das três fontes e as preparações nativas estão no [checkpoint anterior](../pre-admission/README.md), commit `77ece42a3a088d2bd28c5f0a443f84d70c097ad2`. Esta etapa completa a admissão, o consumo e os pareceres sobre o sucessor. O complemento de V1 corrige uma omissão da resposta; a informação já existia no material servido e não exigiu outra alteração de fonte.

## Execução real do Atlas

O candidato de nove entradas foi admitido em ambiente isolado. Foram realizadas uma preparação nativa v1, uma preparação v2 e uma inicialização de store. Houve duas tentativas de admissão com HOLD/authz e uma terceira com emissão bem-sucedida. Na primeira faltava a política ordinária do novo store. Na segunda, a configuração parcial não continha o campo obrigatório t0Heuristic e o parser aplicou o padrão que nega o acesso. A configuração completa reproduziu os bytes da política já autorizada do predecessor, com um único principal/escopo, e os gates shape, truth, authz e ratify passaram. As duas recusas ficaram preservadas.

| Caso | Índices | Leituras | Bytes de corpos | Limite original por caso |
|---|---:|---:|---:|---|
| P1 | 1 | 5 | 39.727 | 2 índices / 6 leituras / 80.000 bytes |
| V1 | 1 | 1 | 6.057 | 2 índices / 6 leituras / 80.000 bytes |
| O3 | 2 | 6 | 44.685 | 2 índices / 6 leituras / 80.000 bytes |
| A1 | 1 | 4 | 24.233 | 2 índices / 6 leituras / 80.000 bytes |
| **Total** | **5** | **16** | **114.702** | Todos dentro dos limites |

Foram **21 chamadas nativas**, com sete corpos efetivamente consultados. A call-003 de O3, um índice por maintenance, retornou HOLD/ownership-selection e consumiu a segunda chamada de índice. Os outros vinte retornos foram index/ready com exit 0. Os quatro ledgers persistidos pelo Atlas coincidem com a soma dos recibos. Não houve reset de orçamento, repetição automática, novas chamadas após o feedback ou conversão de recusa em aprovação.

Cada consumidor começou com seu próprio handle e escolheu suas consultas. As respostas originais, os stdout completos, recibos, políticas por chamada e declarações de processo estão preservados. As declarações relatam releituras de entregas truncadas e, em P1/V1/O3, uma mensagem inicial Ready enviada por ferramenta sob uma instrução preparatória sem ferramentas. Os revisores preservaram esse desvio e qualificaram seus PASS: o mecanismo foi delimitado por instruções em workspace compartilhado, sem atestado de isolamento do sistema operacional ou dos bytes entregues pelo provedor.

## Identidades e vínculo de hashes

- Candidato v2: `e4efc9df466afab2f9ef5ec85f177229699625a1572194e0ec19ffb4dc019795`.
- Geração: `fb766a582a8641ee7e3b9d9378fe20161b73b4ccaa44cac92b909ee05dab7e9d`.
- Manifesto: `b788d3c14a667f3cb91351846059ce9105690f9013d51016dad24e908e0f8671`.
- Fonte C: `96f273df8a5896e6aef0343b60d5a424ba5e2f66`; runtime R: `34da8aa2aa2685324894aa3f8c52cfcf6d525b12`.

A diferença entre o digest do arquivo run-binding com indentação/LF e o digest de sua serialização canônica foi [reconciliada explicitamente](binding-digest-clarification.md). O adapter congelado armazena e confere o digest canônico nos quatro settings. Nenhum hash foi trocado para fazer a verificação passar. A dupla aceitou o esclarecimento documental; ele não é uma nova atestação externa do host.

## Evidência preservada e verificação

O [arquivo de execução](evidence.tar.gz) contém 471 arquivos e 14.020.014 bytes originais: admissão e recusas, consumidores, sete corpos em pacotes de revisão, perguntas, declarações e snapshot completo do store isolado. O arquivo comprimido tem 1.924.922 bytes, SHA256 `f47d5951d57b93259288e48cca4332904b9c995a82f1545ca4391af5ef12104f`. Cada membro foi comparado byte a byte com seu original; o [índice](evidence-index.json) conserva os hashes individuais.

Os [registros de revisão e complemento](review-evidence.tar.gz) têm seu [índice próprio](review-evidence-index.json). A separação mantém visível que a execução terminou antes dos pareceres e que V1 precisou de um complemento. O [estado estruturado](state.json) deriva das decisões reais, não constitui um terceiro parecer.

**Guard Linux: SUCCESS no commit `8f388f9cafaf78dc668baf72a9fce99f67ded79a`.** A [execução 49042724960](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49042724960), tentativa 1, concluiu com sucesso no job `150852733540`: Ubuntu 24.04, Bun 1.3.14 e `bun run check:guards --base origin/dev`. O resultado foi **78 regras, 1.197 caminhos alterados, zero bloqueios, 16 avisos e zero erros**. Os avisos são seis de arquivos binários, nove de tamanho de arquivo e um de double cast em um payload de implementação preservado. Permanecem registrados, sem afirmar ausência de avisos.

O [recibo](ci/receipt.json), o [log completo decodificado](ci/job.log), o [workflow](ci/workflow.yml) e os metadados de [run](ci/run.json) e [job](ci/jobs.json) preservam a prova. O commit de controle foi `dcdcca1a000065c7cc67ace429705469bd93e007`; o checkout efetivamente testado foi `8f388f9cafaf78dc668baf72a9fce99f67ded79a`. O log fixa origin/dev em `3d5ef87cfc293f94957010c5efa807ffb3aea8a2` e a base comum em `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. A atualização posterior apenas anexa o recibo e muda o estado do relatório. O guard anterior ligado a `178d3e65cf5abb90eeac38a995c49d05252cc706` permanece histórico. Este guard não equivale a uma suíte completa de produto; os comandos de geração/typecheck/testes mencionados pelos consumidores são recomendações, e não execuções realizadas por eles.

## Alcance do fechamento e próximo lote

Os dez PASS da rodada original continuam vinculados ao candidato original e não foram repetidos ou relabelados. Esta correção produziu três PASS cegos novos e um PASS documental após feedback. **Não se afirma que catorze consumidores novos passaram sob o mesmo candidato.** O bloco 1 e os registros da primeira execução permanecem preservados.

O próximo lote já registrado é manutenção e consistência: AC-05, AC-06, AC-07, AC-09 e AC-10, para reúso, conjunto afetado/rebuild, recuperação/coerência, recusas e preservação/migração. Deve começar confrontando provas compatíveis existentes e executar apenas lacunas reais em configuração governada própria. As perguntas de manutenção não substituem essas operações. O plano dos catorze consumidores não concedia operações de manutenção, e nenhuma foi executada nesta rodada.

A [sequência restante já preservada](../../review-01/remaining-work.md) inclui depois as camadas API posteriores e o restante de S1, consolidação de S2–S5 e integração por ROOT. S5 significa CLI, Omni, distribuição e infraestrutura. Os oito casos antes excluídos tiveram suas perguntas recuperadas, mas isso não os despachou. Os 190 corpos recuperados e as 51 obrigações de aceite são medidas distintas; não geram porcentagem de trabalho ou 51 tarefas novas. Este fechamento não concede aceite global, produção, PR, merge, landing ou ativação.
