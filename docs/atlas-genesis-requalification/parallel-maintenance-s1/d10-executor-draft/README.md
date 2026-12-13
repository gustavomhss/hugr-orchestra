# Ponte CI adaptativa de D10 — rascunho executável somente em Actions

## Escopo

Este conjunto restaura **somente o baseline ainda não admitido** da preparação `49067655665`, artifact privado `16657025966`, e usa R2 `6bbb5dfb61d003b88ae5414a37605b442e95ece9`. O candidato permanece `ea2bae7b52381668c42d1db0120418ba803891d711c51c44e11e088d077a2c44`. A raiz física continua `/tmp/genesis-membership-v2-1324cbe454b9/baseline`, porque faz parte do prepared existente; `source` e `target` não são restaurados.

O archive original é verificado integralmente por tamanho/SHA. A extração seleciona apenas o prefixo `baseline`, recusa caminhos e links indevidos e compara todos os arquivos selecionados com o inventário original. O estado nativo inicial deve conter exclusivamente CAS. Nenhum descriptor, projection, policy ou ledger admitido é restaurado. Os resultados e custos das gerações históricas continuam nos respectivos artifacts; não são reclassificados como inexistentes.

`generation-allocation.json` aloca deterministicamente `a82d3b438e0123abe446ac99e164028c3be1fd1ef0f13b3ed93f796d9f8d2db1` para a primeira execução de `S1-04-D10`. A string e o algoritmo exatos constam na proveniência. Esse identificador é uma alocação do coordenador, não um resultado nativo, assinatura, voto ou ratificação.

Todos os arquivos deste diretório foram apenas escritos e conferidos estaticamente. **Nenhum produto, teste, consulta Atlas, admissão ou CI foi executado na autoria.** Não existe `config.json` final, binding efetivo ou ratificação emitida neste rascunho.

## Arquivos de execução e dependência reutilizada

O executor é `ci-d10-bridge.py`, com os modos `bootstrap`, `slot`, `close` e `export`. O workflow de destino é `.github/workflows/genesis-d10-adaptive.yml`, copiado sem mudança de bytes de `ci-workflow.template.yml`. Os demais arquivos têm como destino o mesmo nome em `docs/atlas-genesis-requalification/parallel-maintenance-s1/d10-executor-draft/`.

Reutiliza-se por import o helper já existente `membership-admission/ci-admit-controls.py`, **48.217 bytes**, SHA-256 `34ac19c0dc4afdfca03d8610ff9304f55fe9096b7522ac962a55491bcbd37681`, somente depois de conferir seus bytes. São usados seus utilitários de validação, hashing, aquisição/extração, inventário e binding. Seus `main`, `execute`, `export_state` e ratificação antiga não são chamados. O arquivo original não foi modificado.

O código recusa execução fora de Linux GitHub Actions, em branch diferente de `genesis-d10-1324` ou com `GITHUB_RUN_ATTEMPT` diferente de `1`. A configuração também fixa essa tentativa e branch. ROOT é o único escritor remoto e publica **uma única execução** desta alocação; pushes posteriores com a mesma configuração não são uma autorização de replay. Não há reset, retry ou criação automática de outra geração.

## O que falta preencher antes de publicar

`config.template.json` contém pins reais de runtime, origem, prepared, plano, obrigações, policies, pedido inicial e transporte. Seus `null` são deliberados: faltam os cinco arquivos efetivos de revisão e a ratificação nominal. A validação impede qualquer operação enquanto houver campo não resolvido.

Os cinco destinos nativos novos são:

- `evaluation-admission-d10-01/J1-request.md`
- `evaluation-admission-d10-01/J1-response.md`
- `evaluation-admission-d10-01/J2-request.md`
- `evaluation-admission-d10-01/J2-response.md`
- `evaluation-admission-d10-01/binding.json`

O mesmo par reconsidera **dez células `ADMIT-ISOLATED-PLAN` por juiz**, com trinta células compatíveis preservadas por juiz. Cada resposta efetiva e o binding nativo continuam cobrindo as quarenta células daquele juiz. `review-transition.json` apenas declara esse escopo: não fornece votos. O executor exige os oitenta PASS efetivos, hashes de requests/responses, decisão por hash da resposta e vínculos exatos de contrato, resultado e inputs dos dez itens. A aprovação literal do suplemento deve cobrir a geração, as policies, esta ponte e o complemento prospectivo de transporte; o validador mecânico não amplia o texto dos pareceres.

Depois dos pareceres, ROOT preenche os refs reais, produz `principal-ratification.json` a partir do template e autoriza exatamente esta admissão e o consumidor limitado. A decisão exigida é `RATIFY_THIS_EXACT_ISOLATED_D10_ADMISSION`, ratificador `/root`, operação `admit`, classe composta T2/advisory com ratificação plena. A ratificação liga os arquivos exatos, o restore CAS-only, a geração, o consumidor e os limites. O template contém decisão/ratificador/autorização `null`; não é credencial nem autorização.

Por último, ROOT salva `config.json` com os hashes finais e `config.sha256` contendo o SHA-256 desses bytes, seguido de newline. Os pins de executor e workflow no template precisam corresponder aos arquivos finais. Não substituir refs desconhecidos por valores inventados ou por pareceres de outro candidato/escopo.

## Inicialização e política única de leitura

`bootstrap` verifica origem e runtime qualificado, instala somente os cinco arquivos de revisão em namespace não observado pelos inputs do candidato, invoca `init-store` uma vez e confere o descriptor com device/inode efetivos. Em seguida instala as policies exatas de admissão e invoca a CLI nativa `admit` uma vez. Exige os quatro gates reais e emissão efetiva. O manifesto e a geração usados no consumo vêm dessa resposta real, nunca de previsão do coordenador.

`ATLAS_RATIFY_TOKEN=/root` aparece somente no ambiente desse subprocesso de admissão. Todos os subprocessos usam uma allowlist pequena de ambiente, sem herdar GitHub, Actions, provider tokens ou ratificação. O token read-only do workflow permanece no processo Python que baixa artifacts ou lê a mailbox; não é encaminhado ao produto.

Após a admissão, há uma transição explícita para os bytes de `read-policy.json`. Essa policy permite somente `index`/`read` para `S1-04-D10`, modo `deep`, na mesma geração e raiz. Ela não muda novamente entre consultas. O plano original fornece `read_limits.deep`: **2 index / 3 reads / 100.000 bytes de corpo**. O ledger inicial deve estar vazio; depois apenas o ledger D10 pode existir.

## Cinco slots adaptativos no mesmo job

O job tem limite de **60 minutos**. O executor fixa um prazo único de **3.300 segundos a partir do bootstrap**, incluindo sua própria preparação, e faz polling de **10 segundos**. Isso reserva aproximadamente cinco minutos para preservação/upload, descontado o setup inicial do job. Não há novo job entre consultas.

O slot 1 executa exatamente os bytes declarados em `initial-request.json`:

```json
{"operation":"index","query":{"scope":"orchestra.s1","need":"component"}}
```

Cada chamada grava uma tentativa antes do subprocesso, captura stdout/stderr/exit, PID, query, snapshot de autoridade e ledger antes/depois. O workflow publica os dois arquivos de resposta daquele slot por `actions/upload-artifact` no SHA `ea165f8d65b6e75b540449e92b4886f43607fa02`. O artifact fica acessível durante a run. Só então o próximo slot espera a escolha seguinte. Não há chave, necessidade ou leitura pré-escolhida depois do índice inicial.

ROOT entrega ao mesmo contexto `/root/d10_consumer` **somente stdout original e recibo público daquela consulta**, por dois caminhos exatos. `consumer-file-transport.md` deve ser enviado prospectivamente antes do primeiro resultado, conservando o prompt inicial no histórico. A permissão é ler integralmente apenas esses dois arquivos, por trechos sequenciais se necessário. Isso é transporte de resposta já executada, não nova consulta ou acesso à fonte. O mecanismo é limitado por instruções; não afirma sandbox técnico.

Os artifacts por resposta têm nomes `genesis-d10-response-<run>-<attempt>-01` até `-05`. A entrega usa `stdout.json` e `receipt.json`, sem interpretação intermediária. O receipt informa se a resposta ficou completa e se há continuidade autorizada. Os stdout/stderr originais de admissão e demais comandos permanecem no artifact privado.

## Mailbox declarativa

ROOT publica por GitHub MCP na branch **`genesis-d10-mailbox`**, separada da branch executora. Caminho: `requests/<GITHUB_RUN_ID>/<seq com quatro dígitos>.json`. Após o primeiro índice, a sequência seguinte é `0002.json`; depois de cada query, avança exatamente uma vez. O `run` é uma string com o ID real, e `previousResponseSha256` é o hash dos bytes integrais do último stdout, presente no recibo entregue.

O template de consulta tem campos estritos `schema`, `seq`, `run`, `candidate`, `generation`, `previousResponseSha256`, `operation` e `query`. ROOT copia `operation`/`query` da escolha real do consumidor; os `null` do template não são consultas. O template de encerramento omite `query` e usa `operation: "finish"`. Não há comandos, código, paths de policy, credenciais ou admissão pela mailbox.

O leitor fixa primeiro o commit da branch e lê o arquivo naquele commit; verifica tamanho, hash Git blob, JSON sem chaves duplicadas, contexto, sequência e vínculo à resposta anterior. Preserva os bytes e a proveniência recebidos fora do candidato/runtime. Um arquivo ainda ausente é espera; erro de API diferente de 404 encerra a execução. Uma sequência já consumida nunca é executada novamente.

`index` aceita exatamente `scope` e `need` nativo. `read` exige `scope`, `maxBytes` positivo dentro do saldo e exatamente um de `key`/`need`; `section` opcional e `historical`, se presente, literalmente `true`, conforme a CLI R2. O wrapper não escolhe os valores em lugar do consumidor.

`finish` pode chegar depois de qualquer resposta e desliga os próximos slots. Após cinco chamadas, o step final aceita somente `finish`, nunca uma sexta consulta. O encerramento registra o fim do transporte; a resposta final do consumidor e seu juízo ficam sob a coordenação de ROOT e não são fabricados pelo executor.

## Débitos, recusas e falhas

Tentativas emitidas e débitos nativos são registros diferentes. Toda chamada emitida entra no teto de tentativas deste caso, mesmo que uma recusa anterior à cobrança deixe o ledger igual. Não há crédito para repetir a chamada.

HOLD nativo válido com exit `2` é entregue integralmente. Pode consumir uma chamada sem retornar corpo. READY precisa ter a autoridade exata e débito igual aos bytes UTF-8 do corpo efetivamente retornado; index cobra somente index. Não se contam bytes do JSON, da proveniência ou da entrega como bytes de corpo.

Exit `1`, timeout, JSON parcial, divergência de identidade, débito incompatível ou ledger pendente encerra a ponte. Os stdout/stderr e snapshots observados são preservados. `.lock`/`.next` permanecem na custódia privada; não são removidos nem usados para reparar/repetir. Se houver débito de corpo com HOLD/resultado incompleto, a execução fica explicitamente incerta e sem continuidade, preservando o valor real.

O mesmo host, root, device/inode, descriptor, policy e ledger são conferidos entre processos. A consulta e a mailbox ficam fora da árvore observada. Uma run nova não pode reativar o descriptor exportado nem reaproveitar esta geração como tentativa de continuação.

## Preservação e próximos atos

O workflow contém um step `if: always()` de exportação, seguido de uploads públicos e privados também `always()`. O export preserva primeiro o baseline completo e opaco, inclusive estado parcial, em `d10-baseline-state.tar.gz`; não chama qualquer porta de mutação Atlas. Depois verifica o fingerprint do runtime e a ausência de deriva fora do estado nativo. O archive não autoriza rehost.

Os uploads por consulta já concluídos permitem recuperar respostas mesmo antes do encerramento. Perda forçada do runner pode impedir steps finais; nesse caso não se presume um export completo nem se autoriza replay. O prazo interno deixa tempo para o encerramento normal sem depender do timeout máximo do job.

Antes da publicação, ROOT confere a versão final, fecha o suplemento real, a ratificação e o hash da configuração, fornece o complemento de transporte ao consumidor e publica a branch nova. Depois da execução, o trace e a resposta final serão julgados pelo processo existente. Nenhum PASS de D10, manutenção ou aceitação global é declarado pelo wrapper.

## Referências exatas

- Ponte original: [consumer-instructions-file-transport.md em `96c10d6`](https://github.com/gustavomhss/hugr-orchestra/blob/96c10d6745279a33d8e9f4c8669c09fa43c1d76e/docs/atlas-genesis-requalification/review-121-evaluation/gene11-continuation/block-2-20261212/consumer-instructions-file-transport.md), com `scripts/query-atlas.py` no mesmo diretório.
- Protocolo: [judging.md em `ee2521a`](https://github.com/gustavomhss/hugr-orchestra/blob/ee2521a5b966bd505cc95bd1c733e09e12f33531/.orchestra/skills/execute-genesis/references/judging.md).
- Native CLI: [genesis-evaluation.ts em R2](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/scripts/genesis-evaluation.ts).
- Cobrança/autoridade: `ownership-access.ts`, `ownership-evaluation-policy.ts` e `evaluation-read-budget.ts` no mesmo pin R2, `modules/atlas/packages/adapter-io/src/`.
- Disponibilidade imediata: [README de upload-artifact no SHA utilizado](https://github.com/actions/upload-artifact/blob/ea165f8d65b6e75b540449e92b4886f43607fa02/README.md#L52-L56).
