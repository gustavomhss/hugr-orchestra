# Ledger da auditoria de engenharia de 28/11/2026

Este registro confronta ENG-01–ENG-16 com os 64 aceites originais, o código integrado e os recibos de qualificação. Implementação e qualificação focal estão documentadas por componente; a matriz real de release de ENG-08 e a comparação de UI têm recibos próprios, indicados abaixo.

**Critério de encerramento do épico:** todos os aceites e suas fronteiras de evidência satisfeitos, checks integrais `test` e `typecheck` verdes no head final do [PR #1742](https://github.com/gustavomhss/hugr-orchestra/pull/1742), demais gates requeridos satisfeitos e merge registrado. A [aba de checks do PR](https://github.com/gustavomhss/hugr-orchestra/pull/1742/checks) e seu commit de merge são a autoridade para esse estado; as observações fixas deste documento não antecipam o resultado de runs ainda em execução. A qualificação de builds não publica nem assina uma release.

## Corte e proveniência

- Auditoria original: `gustavomhss/hugr-orchestra`, `dev`, commit [`7548c70109caf1cc5f0d09762c62c8a2e923d820`](https://github.com/gustavomhss/hugr-orchestra/commit/7548c70109caf1cc5f0d09762c62c8a2e923d820), data local 2026-11-28 (America/Sao_Paulo).
- O [audit-data.json](audit-data.json) é a cópia integral, sem alteração, do relatório original recuperado. SHA-256: `fdda238541e4890de0abff268063259ec7844accf96b8018bbcc0f712f14b8ee`; 47.247 bytes. Os 64 aceites abaixo são transcritos dessa fonte, sem reduzir o escopo.
- Corte de implementação inspecionado neste ledger: fonte publicada [`f9457a4abc4b04d31651a0adc82ee36546b55863`](https://github.com/gustavomhss/hugr-orchestra/commit/f9457a4abc4b04d31651a0adc82ee36546b55863), correspondente ao commit local `1c7f606dd409e7f075e0f16c1d28a7f36b04c59b`, árvore `49c020f2f6e65bead9ea4c9b352d9e86e1831e22`. Integra a dev `1ceef33c02abf402658e537d52805475fde8c7b5` e os reparos R21–R29 descritos na seção de integração. Os recibos conservam seus próprios sources, snapshots, requests e árvores; as equivalências de arquivos são declaradas por componente. Commits posteriores de documentação preservam esses cortes; a suite integral qualifica a árvore conjunta do head final.
- Coleta focal em 29/11/2026, com corte individual por run em [qualification-runs.json](evidence/qualification-runs.json). O arquivo conserva IDs, attempts, SHAs, árvores, requests exatos, jobs/steps e trechos dos logs. Não se substitui uma falha antiga pelo sucesso de outra árvore.
- Nenhum teste foi executado localmente para este ledger. A revisão de código é estática; as execuções identificadas ocorreram em Actions. O preflight de manifest/lock e os guards locais são verificações estáticas separadas, sem equivalência com testes.
- A retomada usa a implementação original recuperada, integrada à dev e às atualizações coordenadas no PR. Snapshots temporários de CI têm árvores próprias, requests e overlays declarados; não são a árvore de produção. Overlays de build-only não entram no PR.

As fontes publicadas das rodadas focais são imutáveis:

| Rodada | Source publicado | Árvore da fonte |
| --- | --- | --- |
| R1, exceto baseline UI | `dfe2c0ba14b993c17baccc21e74f1869347578e2` | `6f08e5edf8b486f20831e4485c6a9390678baa93` |
| R2 | `de1cd6fd3e8aca724b988aa3ee0cc557f555c351` | `4c9a9421ab42b95e58e316204fcff3c5f4baa4ec` |
| R3 | `fe9367880034fa56a252e7f8640a7b31f8282b92` | `0d9e005adcb93d48f397cbb927bbd1d067abc271` |
| R4 | `64c2c0008cbbda5d5fac7cc21a746599e061b218` | `9cc098815a504ecdbecd541794335783341463fb` |
| R5 | `6bf96c7a4015588897d99d1ffdcdf875009213af` | `daa5f0d56707a7660def7e0ef68ec30cba1ce3d7` |
| R11 | `8651b0623076832f118bf3b9d64e3a5a19d50052` | `2a48344ca0b45e06d269e701418ce700069a1469` |
| R12 | `e47b12371cfc3793861917db8428dcd5c0442f04` | `2a8561c83a3249aaa820156e939bb95f5519ad26` |
| R13 Boundary | `9c0ae2e1b1314ae5ed7ca7e0faae7dcfe4760e70` | `9e8f875c7ad7bf6694d7353d8b27eff36acf7f50` |
| R15 integração | `c18ec1eebd5da2fa1845c9bcf2ffecbddc134e27` | `8a03abf2c3954349dd8d4446eeed4904a0a9a9d7` |
| R16 Activity/guards | `46d70dfaab3ee89b48c3a21605d90039c9497c94` | `4cf9c42baf9b65590950cfe4759fbd8e22bc870b` |
| R17 Core final | `5bc8d250f8ca178535b773b02190c601094ccce2` | `c68144a734d567f6a3055f126b69d077277674d5` |
| R18 planejamento Windows | `364dd7d4e2752c6775d71fb579c1ede0cb25ebe7` | `a5d0650dc79abf9abf9320c26f446f541e4445ad` |
| R19 integração da dev | `731aad2b7de8eae1c9e30e801630dd84a3a87bdf` | `1ff8c95cdc4151abef9e8f9bcf45a6773da7c888` |
| R20 primeiro épico | `f27009509c1a66e8a464ef786f09548a1a6abdf4` | `28766814d8099f065ca52d890b5428b8c472ec20` |
| R21 rede/ambiente | `948389c1288c7c61db5dfb49f97390233fa802e2` | `a0396449ccaeb0cde899ff6bf5ce0e1395af5d75` |
| R22 integração da dev | `b66159465105580613fb8384eb786e26d2a0aa24` | `1cbc104cd2f15f22517b700878b70c518779bd57` |
| R23 contratos/recuperação | `441e473835df3b8ad42ac7969185fa3f4df221e5` | `cf127a56531337aa1716abd7fb2e5e8ad5814712` |
| R24 cenários RAG | `a29a6051bb34b74e6927a484bc6fad62f1578ea2` | `08965680f0e84d107fc06f1537dd05e147fd48b6` |
| R25 integração focal | `ebe57602685d35ba7e780a2213de476f380d700d` | `a57ebabf4484384e59470ce99aa6226c52eb7a9d` |
| R26 planejamento Windows | `b4f7405fd77432e8f99bf96c41ca298198c90afa` | `33034f2893167bca22bbfb50cc844bdc127f0be9` |
| R27 integração C03/ORT | `ceed27e25bdfc7c94c957c36b5be70d04b1e5fe2` | `5a6fc994d5570ee3fc465686978bf24ba9b7924e` |
| R28 ancoragem UI | `7e4abbbf262d03e1e52433a087ca274a23a890b8` | `dbaec606b39e2a5b281520fde26757d53e3d38b9` |
| R29 prova nativa ORT | `f9457a4abc4b04d31651a0adc82ee36546b55863` | `49c020f2f6e65bead9ea4c9b352d9e86e1831e22` |


## Como interpretar a evidência

**Implementado** descreve código presente. **PASS focal** descreve somente a seleção, plataforma, snapshot e attempt vinculados ao run. **Qualificação integral** pertence aos checks do head final do PR. Um caso skipped/todo não vira pass, e um run verde não prova casos que ele não selecionou. As condições de encerramento são verificadas nos recibos correspondentes, sem extrapolar entre árvores.

Cada snapshot possui SHA e árvore distintos da fonte, registrados no JSON com seu request canônico. Todos os runs focais da tabela estão no attempt 1. Contagens de testes abaixo são dos logs; a conclusão do workflow é registrada separadamente dos skips e da qualidade dos testes.

## Runs observados

| Lane / run | Snapshot e request exato | Resultado observado |
| --- | --- | --- |
| [maestro-r1 / 46216426182](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46216426182) | [`0d81dcc6bb3e` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/0d81dcc6bb3e2e53a83685982d894421818f08b1/.ci-run.json) | PASS: 12 testes / 2 arquivos; typecheck do pacote PASS; Omni não aplicável à seleção. |
| [script-r1 / 46216418780](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46216418780) | [`91ba1656cdee` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/91ba1656cdee0c3a9dc6c62cf81f26362af854c9/.ci-run.json) | PASS: 32 testes / 4 arquivos; typecheck Script PASS. |
| [atlas-generated-r1 / 46216437409](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46216437409) | [`22a97dd42dc3` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/22a97dd42dc3cd18496f8b49975d8c1aa7ccc5d0/.ci-run.json) | PASS: 1 teste; Omni 7 spawns / 0 delegados; artefato da boundary retido. |
| [atlas-quality-r1 / 46216432993](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46216432993) | [`56709963fb64` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/56709963fb64dcc2c140796e6ff174530f1749ca/.ci-run.json) | FAIL: 589 arquivos passam, 2 falham, 2 skipped; 4.548 testes passam, 4 falham, 17 skipped, 3 todo; id-integrity falha. Wrapper 0 pass / 1 fail. |
| [ui-baseline-dev / 46216440993](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46216440993) | [`fcf4f18e531c` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/fcf4f18e531cd17052ecf2ac3d06de405742d352/.ci-run.json) | FAIL real: 4/6 passaram, 2 timeouts; 9,5 min de testes. Baseline da dev ad1190f, sem reclassificação. |
| [recovery-r2 / 46217352529](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217352529) | [`0ecaa9638a6e` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/0ecaa9638a6e51abf3f9acf8aa52f3d1d19ccc2f/.ci-run.json) | PASS: 55 testes / 8 arquivos; Omni 85 spawns / 0 delegados. |
| [security-r2 / 46217355616](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217355616) | [`6e34355756eb` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/6e34355756eb7b9b957d4d0aec32dcc3f5ed1985/.ci-run.json) | PASS: 91 pass + 2 skip / 8 arquivos; typecheck Core PASS; Omni 29 spawns / 0 delegados. |
| [board-r2 / 46217359305](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217359305) | [`b29b57462184` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/b29b5746218435acaaf2c4d083d2f6679134d54e/.ci-run.json) | FAIL no typecheck CLI; testes não executados. Typechecks Schema/Core anteriores passaram. |
| [claude-r2 / 46217362497](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217362497) | [`ec749eb15dc7` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/ec749eb15dc741aefd57a3a4eff71464164654ec/.ci-run.json) | PASS: 49 testes / 5 arquivos. |
| [llm-r2 / 46217365251](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217365251) | [`20384227e1fd` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/20384227e1fd151346a8a8d54a6f3caa686e0470/.ci-run.json) | PASS: 21 testes / 2 arquivos. |
| [frontend-r2 / 46217368146](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217368146) | [`fbd136ac0eb9` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/fbd136ac0eb95858d6c0c26ab929742f1f9a7221/.ci-run.json) | PASS: 77 unitários + 23 browser / 13 arquivos; typecheck App Shell PASS; Omni não aplicável aos testes de browser. |
| [ui-after-r2 / 46217371855](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217371855) | [`1ea6bd4c3940` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/1ea6bd4c39400320b9409cb5119bbd8080580ae8/.ci-run.json) | PASS histórico: 6/6, retries=0, 3,9 min de testes; fixture sem GET recovery, não é a comparação final. |
| [history-pilot-r2 / 46217375107](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217375107) | [`12f76cafcc4e` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/12f76cafcc4edfdc2223468890b24e716f8be14c/.ci-run.json) | PASS da execução: 12 testes / 3 arquivos + piloto 50 mil × 1 Session; não fecha aceite de desempenho. |

### Rodadas R3–R5

| Lane / run | Snapshot e request exato | Resultado observado |
| --- | --- | --- |
| [board-r3 / 46218643241](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218643241) | [`585db9b36760` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/585db9b3676093e0668d792ef62491c0e67b6649/.ci-run.json) | FAIL: 74 pass / 1 fail / 6 arquivos; quatro typechecks PASS. O teste warm/cold expôs uma nova aresta workspace aceita pelo frozen do Bun; não dispensado. |
| [core-flock-r3 / 46218646259](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218646259) | [`2f9aaa83a7e1` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/2f9aaa83a7e174826e67e78a4a567963673cb23d/.ci-run.json) | PASS: Linux 14/14; Windows 12 pass + 2 skip; Core typecheck PASS nos dois. Pausa SIGSTOP e crash no mesmo inode comprovados no Linux. |
| [cli-daemon-r3 / 46218649120](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218649120) | [`cb32cfd3b430` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/cb32cfd3b43002a5e2135dd1fbfdf86deadfc465/.ci-run.json) | PASS: Linux 11/11; Windows 9 pass + 2 skip; CLI typecheck PASS nos dois. Skips de permissão/symlink preservados. |
| [frontend-r3 / 46218653083](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218653083) | [`28229a6c0a4a` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/28229a6c0a4a0d7a0d5aa1adb1d084d26cc1b744/.ci-run.json) | PASS: 77 unitários + 24 browser = 101 / 13 arquivos; typecheck App Shell PASS, incluindo os fixes posteriores a R2. |
| [ui-after-r3 / 46218656213](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218656213) | [`cc348e73e838` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/cc348e73e8388ef22a66d57595e5ecdc8b1831ce/.ci-run.json) | FAIL real: 6/6 falham, retries=0, métricas ausentes. Harness antigo encerra SSE e provoca reconnect; não é a comparação final corrigida. |
| [atlas-quality-r3 / 46218659409](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218659409) | [`80822aebd2e2` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/80822aebd2e2dd16b4d1d26ae1c867de553f9054/.ci-run.json) | FAIL: 4.549 pass / 3 fail / 17 skip / 3 todo; arquivos 589 pass / 2 fail / 2 skip. Wrapper 0/1. Histórico preservado. |
| [llm-r4 / 46219444583](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219444583) | [`8ce123414d38` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/8ce123414d38bf9c966399203eed73f6aa348a82/.ci-run.json) | PASS: 35 testes / 4 arquivos; typecheck LLM PASS; inclui histogramas de espera e contador de erros do provider. |
| [security-r4 / 46219448723](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219448723) | [`5e7f62f60e1b` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/5e7f62f60e1b498a4035b3deee73cc4f1b663a5d/.ci-run.json) | PASS: 2 testes / 1 arquivo; Core typecheck PASS; filho concorrente durante fetch pausado; Omni 1 spawn / 0 delegados. |
| [board-r5 / 46220235302](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46220235302) | [`cb1ae926cd4b` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/cb1ae926cd4b4ffe948c9b65d11985b0f3815ebc/.ci-run.json) | PASS: 77 testes / 6 arquivos; typechecks Schema, Core, CLI e App Shell e2e PASS; Omni 1.176 spawns / 0 delegados. |
| [script-r5 / 46220239234](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46220239234) | [`7cc4b1c905e4` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/7cc4b1c905e449e472705351174e0fc838d6c725/.ci-run.json) | PASS: 1 teste de identidade da instalação; typecheck Script PASS. |
| [atlas-quality-r5 / 46220243260](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46220243260) | [`cfadc0690072` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/cfadc069007260a97976e9df5567bd98f5892cfa/.ci-run.json) | PASS: 4.552 testes + 17 skip + 3 todo; 591 arquivos + 2 skip; wrapper 1/0; id-integrity OK (3.144 links, 0 ratcheted); Omni 21 spawns / 0 delegados. |
| [core-otlp-r5 / 46220246287](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46220246287) | [`05c089e34009` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/05c089e340095b4a428d65feb232acb634739fc7/.ci-run.json) | PASS: 4 testes / 1 arquivo, 12 expect; Core typecheck PASS; lifecycle/periódico/cancelamento/configuração de métricas. |
| [server-otlp-r5 / 46220249694](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46220249694) | [`faaf363d712e` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/faaf363d712e70974edbd486b32c788c8328da7b/.ci-run.json) | PASS: 1 teste, 24 expect; Server typecheck PASS; RequestExecutor real e receptor HTTP OTLP. |

As duas omissões da lane security R2 são os testes de backend indisponível/HOLD, em um runner com sandbox ativo. Flock Windows omite o teste de owner pausado via SIGSTOP e o de root sem permissão; daemon Windows omite permissões POSIX e symlink no temp path. Os casos Linux correspondentes passaram. Atlas conserva 17 skips e 3 todo, incluindo limites de filesystem case-sensitive reportados pelo próprio harness; essas lacunas não viram passes. O controle Omni prova o caminho de spawn observado, não supre casos omitidos nem muda a conclusão de runs falhos.

Os guards estáticos do integrador R5 reportaram 78 regras / 265 caminhos / 0 gates / 3 avisos / 0 erros; R6, 78 / 272 / 0 / 3 / 0. Os avisos são duas dependências e o fixture que deliberadamente simula skip após falha para provar `unstable`, revisado sem dispensa do gate. Esses números são controles locais de mudança, separados da execução de testes em Actions.

### Instaladores diretos e integração de recovery

| Lane / run | Snapshot e request exato | Resultado observado |
| --- | --- | --- |
| [frozen-direct-r11 / 46222958541](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46222958541) | [`362648d59846` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/362648d59846aa258838ae01a00eae9e77f7a128/.ci-run.json) | Workflow FAIL: Linux 25/25 em 3,70 s; Windows 23 pass / 2 fail em 12,08 s. Core/CLI/Script typechecks PASS nos dois. Windows falhou ao extrair linhas CRLF do fixture, antes dos comandos nativos e do guard Nix; nenhum timeout. Omni Linux 233/0; Windows 199/0. |
| [frozen-direct-r12-windows / 46223765217](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46223765217) | [`9cb41fab757e` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/9cb41fab757ec432f4eb190752fe7a53513d8809/.ci-run.json) | PASS: Windows 25/25 em 21,23 s; Core/CLI/Script typechecks PASS; Omni 233 spawns / 0 delegados, 15 escopos declarados. Correção restrita à leitura CRLF; os guards de produção mantêm os mesmos comandos e recusas. |
| [boundary-roundtrip-r13 / 46223794819](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46223794819) | [`521ed95bf459` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/521ed95bf4591e5b77fc54435b5eb4217a7499ac/.ci-run.json) | PASS nos dois hosts: 1 teste / 42 expect por host e typecheck Boundary PASS. Windows 71.764,19 ms; Linux 79.202,95 ms. Omni não aplicável ao pacote, que não carrega esse controle antes dos testes. |

R11/R12 selecionam os mesmos cinco arquivos: `ci-install-direct`, `setup-bun-cache`, `session-parent-placement`, `session-recovery` e `session-runner-recovery`. O request usa timeout padrão de 30 s e o job canônico mantém 45 min. Os três casos novos ficaram dentro desse orçamento:

| Caso novo | Linux R11 | Windows R12 |
| --- | ---: | ---: |
| Comandos reais de instalação dos produtores nativos, warm/cold e recusas | 846,96 ms | 6.383,03 ms |
| Guard de bytes Nix sem Git | 145,54 ms | 645,28 ms |
| Recusa no entrypoint real CLI antes de modelos/dist | 68,75 ms | 266,73 ms |

O fixture executa os comandos de instalação extraídos dos callers, mantendo flags reais, e prova recusas antes de materializar dependências. Isso não é um build Alpine nem uma derivação Nix completa. A seleção de integração também cobre sete casos de placement, oito de recovery e o runner terminal/held com reconciliação manual, sem promover inbox ou repetir efeitos incertos. R11 Windows continua registrado como falha; o PASS R12 não altera essa observação.

Boundary R13 integra apenas o reparo de geração e seu teste de `ec924058`/PR #1727, com autoria e proveniência preservadas. O teste amplia a prova de dez para dezoito exports e mantém a geração em ordem dentro da invocação; não afirma um mutex entre processos. A geração oficial no integrador também foi verificada sem drift. Guards locais R13: 78 regras / 285 caminhos / 0 gates / 3 avisos / 0 erros, separados dos testes Actions.

### Integrações antes da qualificação integral

R15 adota reparos restritos do [PR #1727](https://github.com/gustavomhss/hugr-orchestra/pull/1727), com proveniência por commit registrada em [qualification-runs.json](evidence/qualification-runs.json). A revisão compara código e logs anteriores; os resultados desses runs permanecem falhas e não viram qualificação da nova fonte.

Maestro Linux passa a distribuir os arquivos em bins baseados em medições, cada qual com controle positivo Omni real, depois de [uma lane única exceder oito minutos](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46211958293/job/141187516578). Mantêm-se oito minutos por step, dez por job, todos os arquivos e o escopo suite. Dois arquivos Core que chamam Bun.build são executados em processos próprios no mesmo shard, após erros de parsing de outro módulo observados nos jobs [141198618253](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46215486917/job/141198618253) e [141207389851](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46215486917/job/141207389851). A isolação não remove asserções, arquivos ou controle de spawn nem aumenta deadlines.

O Projector volta a consultar e decodificar a linha SQL atual, removendo um cache que não respeitava rollback nem o filtro de Session. O fixture de agendamento aguarda o drain existente com um fence, sem iniciar outra execução; mantém asserções de autoridade, contagem de provider e durabilidade. O fallback de Quarantine fica fora da condição de suporte para exibir o estado correto, sem introduzir controles adicionais. A seleção Core de R15 foi definida para verificar a integração com resume, agendamento e recovery; o planner tem seleção Script própria.

Os guards passam a reconhecer o job Desktop Linux já existente somente com `strict` e `declared` nos locais corretos, com mutações negativas. O ledger de nomes históricos protege apenas os campos capturados e as três linhas de checkout em seus arquivos exatos. As 15 linhas, em oito arquivos S4, são byte idênticas à baseline `7548c701`; os testes recusam campo, caminho, timestamp cruzado e texto de produto novos. Não foram incorporadas as exceções Activity do guard Omni nem o hunk de timeout. Guards estáticos R15: 78 regras / 300 caminhos / 0 gates / 3 avisos / 0 erros; isso não substitui as execuções Actions.

| Lane / run | Snapshot e request exato | Resultado observado |
| --- | --- | --- |
| [core-integration-r15 / 46225766199](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46225766199) | [`e495c38ce33c` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/e495c38ce33cd62804cab5514dc596955ccc6bd0/.ci-run.json) | PASS nos dois hosts: 116/116, 747 expect, 8 arquivos; Core typecheck PASS. Linux 47,20 s, Omni não aplicável (0 spawns); Windows 87,59 s, Omni PASS 48 spawns / 0 delegados, sem teste declarante. |
| [script-planner-r15 / 46225769566](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46225769566) | [`63236ed42264` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/63236ed422647717579f9b27af9ccc517d40a83f/.ci-run.json) | PASS nos dois hosts: 27/27, 363 expect, 1 arquivo; Script typecheck PASS. Linux 110 ms, Windows 525 ms; Omni não aplicável ao pacote. Request conserva 5 s por teste. |

O run Core usa timeout padrão de 30 s, mas o caso síncrono `every ledger entry still matches something` reportou 27.868,38 ms no Linux e **43.612,69 ms no Windows** e ainda passou. Esse PASS observado não significa que o caso Windows coube em 30 s. A coleta de todos os matches era desnecessária para uma pergunta de existência; sua substituição por uma busca que para no primeiro match tem qualificação posterior, sem mudar regex, paths, asserções ou timeout. O run Script qualifica o planner, sem antecipar a execução de cada bin da suite integral. Nenhum desses recibos é transferido à extração posterior de APIs não processuais de Activity.

R16 separa a seleção pura de isolamento em [activity-isolation-policy.ts](../../../packages/core/src/activity-isolation-policy.ts) e a API nativa de filesystem em [activity-quarantine-native.ts](../../../packages/core/src/activity-quarantine-native.ts). Migra seus callers reais de CLI/Core e os três testes que não criam processos; mantém a política, a carga do addon e as recusas de capacidade ausente. O guard de spawn permanece intacto, sem exceções novas nem processo artificial. A busca de existência no guard histórico muda somente `matchAll` materializado para `search`; todos os regex, caminhos, asserções e deadlines permanecem. Guards estáticos R16: 78 regras / 315 caminhos / 0 gates / 3 avisos / 0 erros. As seleções Core/Server correspondentes, com typechecks dos callers, possuem recibos próprios.

| Lane / run | Snapshot e request exato | Resultado observado |
| --- | --- | --- |
| [activity-core-r16 / 46226747525](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46226747525) | [`45092f898ecf` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/45092f898ecf256e7119c030d8ddda24ba3b35f8/.ci-run.json) | FAIL nos dois hosts. Linux: 28 pass / 1 skip / 1 fail, 166 expect, 32,76 s. Windows: 28 pass / 2 fail, 178 expect, 49,40 s. Core/CLI typechecks PASS; Omni não aplicável (0/0). |
| [activity-server-r16 / 46226750048](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46226750048) | [`d7a15eec7fca` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/d7a15eec7fca0e49e77053bfb1e87d9053538ca0/.ci-run.json) | Workflow PASS. Windows executou 2/2 testes, 42 expect, 1,209 s. Linux manteve 2 skips originais e 0 testes aprovados; 161 ms. Server typecheck PASS em ambos; Omni não aplicável (0/0). |

O guard Core deixou de apontar os três imports Activity, mas ainda recusou `scoped-history-acquisition.test.ts`, que acessava uma API nativa de filesystem pelo módulo de processos. No Windows, `activity-empty-ledger.test.ts:44` também recebeu `rows=[]` onde esperava a linha `Unknown` após confirmação. Essas duas falhas permanecem registradas no source R16; os typechecks aprovados não tornam o workflow verde. O caso nativo `quarantine-empty` executou no Windows e conservou seu skip Linux. O guard histórico passou com 24.582,56 ms no Linux e 35.206,39 ms no Windows; o segundo tempo continua acima dos 30 s nominais, sem timeout reportado. A execução Server Linux prova imports/typecheck, sem alegar testes nativos aprovados nessa plataforma.

R17 move a aquisição nativa de histórico para [ReviewScopedHistory.acquire](../../../packages/core/src/review-toolkit/scoped-history.ts), preservando o corpo, os fences de cancelamento/deadline e o cancelamento seguido de join antes do descarte do scratch. O loader continua sendo o único importador do addon; o caller e os seis usos no teste passam ao owner de domínio. O guard de spawn permanece intacto, sem processo artificial ou exceção nova.

A falha Activity Windows vinha dos paths POSIX literais gravados pelo fixture. Restore exige caminhos absolutos já normalizados para o host e recusava esses dados antes de projetar a linha `Unknown`. O [fixture corrigido](../../../packages/core/test/activity-empty-ledger.test.ts) constrói os paths com `path.join` dentro do diretório temporário e mantém snapshots/recibos consistentes. Não houve mudança na implementação Activity, nas asserções, nos skips ou nos deadlines após R16.

A seleção final [Core R17 / 46227410398](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46227410398) tem request imutável no snapshot [`4fe65e33dc7e` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/4fe65e33dc7e762ef4961069b532ec43979d11cf/.ci-run.json): `omni-expect-guard`, `scoped-history-acquisition`, `activity-empty-ledger` e `activity-restore`, mais typecheck Core nos dois hosts. O padrão permanece 30 s; o caso de quota conserva seu override original de 120 s. O workflow e o cleanup passaram: **23/23 testes, 106 asserções, zero falhas/skips e typecheck Core PASS em cada host**, com 7,02 s no Linux e 26,64 s no Windows. O guard completo e a projeção da linha `Unknown` passaram; Omni é não aplicável, com zero spawns/delegados. Os guards estáticos R17 reportaram 78 regras / 318 caminhos / 0 gates / 3 avisos / 0 erros e continuam separados desse resultado Actions.

R18 altera somente [test-timings.json](../../../packages/script/src/test-timings.json) e o [teste do planner](../../../packages/script/test/test-plan.test.ts): atribui a `lucy-fix-review-evidence.test.ts` no Windows um piso de agendamento de 305,8 s e exige seu shard exclusivo. A medição de origem é [46209052069 / job 141178484378](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46209052069/job/141178484378): 305,825 s entre o início do arquivo e o quinto caso aprovado; o sexto começou e o step atingiu oito minutos. O arquivo já havia esperado cerca de 172 s de outros testes. Na [execução isolada 46211958293 / job 141187519401](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46211958293/job/141187519401), os seis casos passaram em 240,73 s sob o mesmo limite. O piso estima capacidade de planejamento e não promete a duração de uma execução futura.

Essa adaptação preserva a proveniência de `39e746bac449ef2f289f6dc1889e9fcd661152bc`, de Gustavo Schneiter. Mantém todos os testes, asserções, deadlines individuais, oito minutos por step e dez por job; o aumento de timeout Atlas daquele commit ficou excluído. O código Core qualificado em R17 permanece byte idêntico. O focal Script correspondente qualifica a distribuição calculada; a execução dos bins completos pertence à suite integral do PR.

[Planner R18 / 46228409054](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46228409054), snapshot [`635e17772177` / .ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/635e1777217774b89dee20f46db4cd60e3cb8389/.ci-run.json), passou nos dois hosts e no cleanup: **27/27 testes, 364 asserções, zero falhas/skips e typecheck Script PASS por host**, em 102 ms no Linux e 344 ms no Windows. O timeout por teste continua em 5 s. As 363 asserções do recibo R15 permanecem registradas; a nova asserção exige o bin exclusivo. A igualdade dos blobs de planner, tempos e teste entre R18/R19 está registrada no JSON, sem promover esse resultado a validação da árvore R19 inteira.

R19 integra a dev `e87d140fcb163ee750cf3a7909a5583b626e8bc9` como pai real, após o merge upstream de [#1727](https://github.com/gustavomhss/hugr-orchestra/pull/1727), e preserva o pacote Lucy de [#1744](https://github.com/gustavomhss/hugr-orchestra/pull/1744). O delta para R18 contém quinze arquivos: suporte/skills/testes/smoke Lucy, o fixture de links de Activity, a classificação de fontes históricas no guard Bun e duas asserções positivas adicionais de Empty/Restore. O fixture de links separa symlink/junction de hard link e mantém ambas as recusas; o guard Bun distingue captures históricos de pacotes executáveis e exige explicitamente a boundary. Empty/Restore agora verifica `Out` e preview válido antes da transição já coberta para `Unknown`, mantendo os paths canônicos e as recusas posteriores. Os guards Omni e os deadlines originais permanecem preservados. Os typechecks/testes focais anteriores continuam vinculados às suas árvores; a integração conjunta e essas asserções adicionais são verificadas pelos checks integrais do head final. Guards estáticos R19: 78 regras / 332 caminhos / 0 gates / 3 avisos / 0 erros.

### Integração após o primeiro épico: R20–R29

Esta seção acrescenta a evidência de integração aos **64 aceites originais**, que permanecem transcritos sem alteração. O corte executivo R29 é a fonte publicada [`f9457a4abc4b04d31651a0adc82ee36546b55863`](https://github.com/gustavomhss/hugr-orchestra/commit/f9457a4abc4b04d31651a0adc82ee36546b55863), correspondente ao commit local `1c7f606dd409e7f075e0f16c1d28a7f36b04c59b`, árvore `49c020f2f6e65bead9ea4c9b352d9e86e1831e22`. Os recibos e suas identidades estão consolidados em [integration-qualification.json](evidence/integration-qualification.json). PASS focal, comparação de UI e aprovação integral continuam sendo conclusões distintas.

#### Primeiro épico: resultado preservado

O [primeiro run integral / 46229013596](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46229013596), attempt 1, terminou **failure**. A paginação completa da API registrou **89 jobs: 60 success, 26 failure, 3 cancelled e zero skipped**. As 26 falhas correspondem a 16 jobs Core, dois App Shell e oito dos demais pacotes/gates; os três cancelamentos pertencem ao Maestro Windows. As execuções corretivas abaixo não mudam essas conclusões históricas.

O head do run é [`f27009509c1a66e8a464ef786f09548a1a6abdf4`](https://github.com/gustavomhss/hugr-orchestra/commit/f27009509c1a66e8a464ef786f09548a1a6abdf4); o checkout efetivo usou o merge ref [`17cc4117735020f6da62d6869aa77ca017ed51c0`](https://github.com/gustavomhss/hugr-orchestra/commit/17cc4117735020f6da62d6869aa77ca017ed51c0), com a árvore testada `28766814d8099f065ca52d890b5428b8c472ec20`. A diferença entre head e checkout foi reconciliada, sem exigir igualdade artificial entre commits de papéis distintos.

Os nove shards E2E desse primeiro run passaram: 580 casos executados, três skips preservados, zero retry/flake e nenhum relatório reaproveitado. Isso pertence àquela árvore. Os 1.436 steps skipped da API são etapas do workflow, não testes aprovados; tampouco foi produzida uma soma global de testes a partir de logs parciais, sobrepostos ou cancelados.

#### Integração da dev e correções de contratos

A integração incorporou a dev [`c314d610a56dd01c547c8688e7a4ed3e79227d35`](https://github.com/gustavomhss/hugr-orchestra/commit/c314d610a56dd01c547c8688e7a4ed3e79227d35), seguida de [`1ceef33c02abf402658e537d52805475fde8c7b5`](https://github.com/gustavomhss/hugr-orchestra/commit/1ceef33c02abf402658e537d52805475fde8c7b5). O primeiro merge preserva as mudanças upstream de custody, UI e revisão, com os fences de recovery da campanha. O segundo acrescenta os avaliadores de compliance e seus contratos/recibos, incluindo duas novas specs Maestro; o único conflito textual desse merge, no prefixo Git `command -p`, foi resolvido com a forma upstream equivalente, mantendo as recusas de higiene.

O [SessionProjector no corte R29](https://github.com/gustavomhss/hugr-orchestra/blob/f9457a4abc4b04d31651a0adc82ee36546b55863/packages/core/src/session/projector.ts) continua lendo a linha SQL autoritativa. O cache upstream por handle e message ID não foi reintroduzido: publicar apenas após commit não resolve, sozinho, leituras sem filtro de Session, alterações dentro da transação, replay, remoção ou SQL externo. Os eventos e o wake upstream foram mantidos. A última integração preserva os blobs de projector, recovery, Omni e filtragem de ambiente; essa equivalência de arquivos não transforma um focal anterior em aprovação de toda a árvore integrada.

Os reparos foram vinculados às causas observadas:

- **Rede e ambiente.** O fixture de proxy passa a isolar seu estado de processo. Skill discovery encerra retries quando o corpo excede um limite permanente de bytes/admissão, preservando a política para falhas transitórias. Os fixtures usam grants explícitos para a herança necessária. Valores vinculados a executáveis verificados, como `OXLINT_TSGOLINT_PATH`, os pins do Backend Toolkit e `ORT_CONFIG_DIR`, entram pelo canal validado `commandEnvironment`; não houve liberação do ambiente global. As provas reais de endpoint e ORT estão nas linhas R26/R29 abaixo.
- **Recovery e recibos.** Os fixtures SessionRunner/Claude foram alinhados ao contrato de efeito incerto. Um hook ou autorização isolado não constitui recibo conclusivo: uma execução com efeito real e sem `tool_result` continua held, conserva a tentativa e recusa replay. Os casos positivos emitem os frames/recibos reais; erro conhecido continua distinguido de efeito desconhecido. O teste de fila espera o wake já autorizado, sem abrir outra execução. Board usa plano e recibos completos dos pacotes exigidos, com negativos para recibos ausentes, parciais ou ligados a outro plano.
- **Owners de domínio e Activity.** As APIs não processuais de filesystem, isolamento e peer de socket ficam nos módulos de domínio; o caller CLI adquire a capacidade de peer explicitamente. O guard Omni continua exigindo controles de spawn nos testes processuais. Não se introduziu spawn artificial nem exceção ao guard para acomodar uma API sem processo.
- **Limites de tamanho e geração.** Os arquivos que ultrapassaram `check:godfile` foram reorganizados por responsabilidade: contratos/cópia/coordenação de requisições da UI, execução confinada de revisão e fixture coesivo do SessionRunner. O gerador Client ganhou a partição de modelos; o gerador SQL usa as fases Board de tabelas e índices na mesma ordem e transação. Os outputs foram produzidos pelos geradores canônicos, sem edição manual, aumento de waiver ou remoção de testes. Core R25 cobre geração/roundtrip e ordem SQL; Client R25 executa a geração canônica e verifica ausência de drift, além de types e testes.

O reparo Server adiciona os cenários reais de recovery ao exerciser, usando a mesma instância de banco do host e mantendo autenticação, recusas de reconciliação inválida e ausência de promoção/replay. Os 19 cenários RAG passam a ser casos individuais pelo shard canônico do exerciser, preservando os dois `pipelineUpdate`, os asserts e o default de 30 s; o agregado que excedeu esse limite não recebeu um timeout maior.

#### Falhas intermediárias mantidas no histórico

| Corte / run | Snapshot / request | Observação preservada |
| --- | --- | --- |
| [Rede/ambiente R21 / 46230108276](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46230108276) | [`ed319509ee48`](https://github.com/gustavomhss/hugr-orchestra/blob/ed319509ee489f8c3d7e14e5d7d05ea33bc0ff09/.ci-run.json) | TC PASS nos dois hosts. Linux: 106 pass / 1 fail no type-aware; Windows: 101 pass / 7 skips / 0 fail. O run permanece FAIL. |
| [Core R22 / 46231309390](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46231309390) | [`a00e2e869c47`](https://github.com/gustavomhss/hugr-orchestra/blob/a00e2e869c47282fdaa65f728da03f4caf0cd9ba/.ci-run.json) | Typecheck falhou nos dois hosts; testes não executados. |
| [Core R23 / 46232262869](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46232262869) | [`75fb471e9e10`](https://github.com/gustavomhss/hugr-orchestra/blob/75fb471e9e108a7689bc450083d38ef82e196f7a/.ci-run.json) | Typecheck ainda falhou nos fixtures Board: faltava expor `AppProcess.Service` no ambiente do `testEffect`. O reparo `5b16da681b` acrescenta `AppProcess.node` ao grupo exposto; Database já estava presente. Testes não executados nessa rodada. |
| [App R22 / 46231312315](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46231312315) | [`21543df719af`](https://github.com/gustavomhss/hugr-orchestra/blob/21543df719af92aa0c07599073b8c7fafc7aa7c3/.ci-run.json) | **TC passou**; houve 98 pass / 7 fail por host: cinco casos atingiram `activityIsolationRequested is not defined` e dois controles afterAll registraram a ausência de spawn resultante. |
| [Claude R23 / 46232272172](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46232272172) | [`22d6082dc7e2`](https://github.com/gustavomhss/hugr-orchestra/blob/22d6082dc7e2c232650867fc3511f30a93ba2244/.ci-run.json) | O frame do fixture omitia `BetaMessage.context_management`; TC falhou nos dois hosts e os testes não rodaram. |
| [ORT R27 / 46235429190](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46235429190) | [`dd99bf7734f4`](https://github.com/gustavomhss/hugr-orchestra/blob/dd99bf7734f4f1c548188f0d52dbb99e3a451f42/.ci-run.json) | TC falhou na leitura tipada de `launch.env.ORT_CONFIG_DIR`; testes skipped. R29 move a mesma asserção para o mapa concreto `childEnv`, sem cast nem alteração produtiva. |

Após a correção de Activity, [App R23 / 46232268032](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46232268032), snapshot [`fb0d38b39c2b`](https://github.com/gustavomhss/hugr-orchestra/blob/fb0d38b39c2ba28d4cedbdeb053eaecd4e1bc519/.ci-run.json), passou TC e 103/103 casos por host. A diferença entre os 105 resultados reportados em R22 e os 103 em R23 vem dos dois afterAll falhos; não corresponde a exclusão de casos.

#### Qualificações focais concluídas

Todos os runs desta tabela concluíram com cleanup SUCCESS. Os resultados por host e as seleções exatas permanecem nos requests e recibos; skips continuam separados de passes.

| Corte / run | Snapshot / request | Qualificação observada |
| --- | --- | --- |
| [Server R24 / 46232364365](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46232364365) | [`2cf9dbe9869a`](https://github.com/gustavomhss/hugr-orchestra/blob/2cf9dbe9869a8d106cde3566bf4edf76d54daa48/.ci-run.json) | Linux e Windows: TC + 23 pass, zero fail/skip, três arquivos. Inclui os 19 casos RAG, model execution/recovery e o fixture Docker sem daemon. |
| [Core R25 / 46234034238](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46234034238) | [`5bc6add97594`](https://github.com/gustavomhss/hugr-orchestra/blob/5bc6add97594b2b06732f678a55733bfe24d1d4e/.ci-run.json) | TC PASS nos dois hosts, 43 arquivos. Linux: 419 pass / 12 skips / 0 fail, 2.548 asserts; Windows: 414 pass / 18 skips / 0 fail, 2.392 asserts. Inclui recovery, Board, rede, ambiente, Activity, guard Omni e geração SQL. |
| [App R25 / 46234059223](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46234059223) | [`32a1b2166023`](https://github.com/gustavomhss/hugr-orchestra/blob/32a1b2166023e2388fa6b1048430e2972739d50d/.ci-run.json) | TC App/E2E PASS nos dois hosts; 18 unidades em quatro arquivos e 103 fixtures browser em dois arquivos, zero fail/skip. Os controles nativos registram 3 e 2 spawns por host, zero delegated. |
| [Claude R25 / 46234063755](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46234063755) | [`c750d295cf00`](https://github.com/gustavomhss/hugr-orchestra/blob/c750d295cf0037e352733b0f3a65bab578a27665/.ci-run.json) | Linux e Windows: TC + 55 pass, 839 asserts, cinco arquivos, zero fail/skip. Inclui efeito real sem recibo SDK que permanece held e não se repete. |
| [Client R25 / 46234067965](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46234067965) | [`8e19825fedc7`](https://github.com/gustavomhss/hugr-orchestra/blob/8e19825fedc77d64dc8a254c6e766bc8a9b533fa/.ci-run.json) | Linux e Windows: TC, geração canônica sem drift e 29 pass / 107 asserts em quatro arquivos, zero fail/skip. |
| [Planner R26 / 46234222797](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46234222797) | [`f9f8fab1cbd2`](https://github.com/gustavomhss/hugr-orchestra/blob/f9f8fab1cbd2cb90d8a43869df73b06756fe55e3/.ci-run.json) | Linux e Windows: TC Script + 28 pass / 373 asserts, zero fail/skip. Qualifica o algoritmo/dados sobre 133 arquivos Maestro desse corte; não executa os 13 bins Windows. |
| [Hosted R26 / 46235121183](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46235121183) | [`63d2d148d0a3`](https://github.com/gustavomhss/hugr-orchestra/blob/63d2d148d0a309aba9dda11275c85bf465182244/.ci-run.json) | Linux: TC Core + cinco casos reais Cassandra/Scylla/PostgreSQL, 62 asserts, zero fail/skip, 322,91 s; 121 spawns Omni / zero delegated. Default 120 s e overrides originais de 20/30 min preservados. |
| [App R28 / 46235591234](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46235591234) | [`9a271ccd5fc1`](https://github.com/gustavomhss/hugr-orchestra/blob/9a271ccd5fc164781f5479b686832bf79afa7c5c/.ci-run.json) | Linux e Windows: TC App/E2E, 11 unidades de offset/índices e nove fixtures Solid DOM, 43 asserts por host, zero fail/skip. Omni não aplicável, sem spawn. Essas fixtures não substituem o navegador real. |
| [ORT R29 / 46235761967](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46235761967) | [`890748cdf9a5`](https://github.com/gustavomhss/hugr-orchestra/blob/890748cdf9a52b0c02a8c68a871a947cbca53de9/.ci-run.json) | Linux x64: TC Core + 8 pass, 1.000 asserts, zero fail/skip, 42,65 s; nove spawns Omni com nonce correspondente. Executor real, standalone e negativos de ambiente; 467 JARs verificados e exits 0/2/1 para entrada válida/violação/malformada. |

ORT R29 ativa os dois casos nativos pelos seletores canônicos e usa Java 25 pinado. A prova observa os dois comandos reais do executor com `ORT_CONFIG_DIR === cwd`; o standalone verifica o mesmo pin antes das três avaliações reais. Isso qualifica essa integração Linux, sem afirmar que todos os avaliadores C03 ou outras plataformas foram exercitados. O caso público C03 nativo é opt-in e a spec axe usa configuração Playwright própria; um full comum não os aprova implicitamente.

#### UI: qualificação separada na fonte R28

A regressão de ancoragem ficou exposta na comparação R22 e no diagnóstico posterior: o virtualizador já aplicava o delta de tamanho e o wrapper o somava novamente. O reparo aplica a correção uma vez e invalida o scroll agendado após gesto, troca de owner ou cleanup. O [benchmark final / 46235715623](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46235715623), snapshot [`29128f225477`](https://github.com/gustavomhss/hugr-orchestra/blob/29128f2254773c4eb755b44b61960d354df8009c/.ci-run.json), concluiu **6/6 casos e 90/90 trials**, zero retry/flake/skip, com stability `clean` e `admitted=true`. O [focal production follow/smoke / 46235730251](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46235730251), snapshot [`f2d1c4fd941c`](https://github.com/gustavomhss/hugr-orchestra/blob/f2d1c4fd941c9152cc17c5210021bff169ff35c8/.ci-run.json), passou **6/6**, também sem retry/flake/skip. Ambos concluíram cleanup.

Os dois runs usam a fonte R28 publicada [`7e4abbbf262d03e1e52433a087ca274a23a890b8`](https://github.com/gustavomhss/hugr-orchestra/commit/7e4abbbf262d03e1e52433a087ca274a23a890b8). O benchmark conserva os 61 blobs efetivos do harness e o runtime observado da baseline, com o overlay do parent Playwright config declarado; o focal follow/smoke usa a configuração de produção sem esse overlay. A [baseline R22 / 46231361112](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46231361112) permanece **5/6 casos, 70/90 trials**, com a falha e os 20 trials ausentes preservados. Não se calcula melhoria global a partir dessa baseline incompleta. Fontes, overlays, métricas, falhas anteriores e limites da comparação pertencem ao [relatório de UI](ui-performance.md) e ao [recibo próprio](evidence/ui-performance.json).

#### Planejamento R29 e gate integral final

A calibração Windows usa durações observadas e pisos de planejamento; não altera deadlines de execução. O [focal de medição / 46233370484](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46233370484) concluiu os nove casos e forneceu as medições completas que faltavam. O planner mantém os singletons e todos os arquivos. Após a segunda integração da dev, o planejamento canônico do corte R29 descobre **135 arquivos Maestro e propõe 13 shards Windows**; os dois arquivos C03 novos continuam identificados como não medidos. O algoritmo, os pesos e seu teste mantêm os blobs qualificados em R26, enquanto o inventário é reavaliado na nova fonte.

Para o full desse corte, a matriz prevê **81 unit jobs**, incluindo **16 shards Core Linux e 16 Core Windows**, além de **nove shards E2E**. São resultados de planejamento, não jobs já executados nem promessa de concorrência simultânea. A contagem final depende dos jobs efetivamente instanciados e deve ser reconciliada pela API completa do novo run, separando status, conclusion, attempt, head e checkout. A contagem histórica 60/26/3 pertence somente ao primeiro épico.

O controle estático R28 registrou 78 regras, 360 paths, zero gates, quatro warnings e zero erros. Os avisos permanecem explícitos: duas dependências, a exceção existente do fixture que prova o reporter de instabilidade e a mudança de `it` para `scopedIt` nos testes Board, revisada como preservação dos cenários com um negativo adicional. Não foi acrescentada uma exceção para silenciar o detector de declaração. Esse controle estático não é teste Actions.

As qualificações focais concluídas permitem submeter a árvore integrada ao gate final; não encerram o épico. O encerramento continua dependendo de `test`, `typecheck` e demais checks requeridos verdes no head final do [PR #1742](https://github.com/gustavomhss/hugr-orchestra/pull/1742/checks), com os recibos da árvore efetivamente executada e o merge registrado. Nenhum aceite original foi removido, redefinido ou convertido em PASS por um teste skipped, por cleanup ou por equivalência parcial de arquivos.

### Histórico da UI até R9

A baseline histórica usa a dev real `ad1190f33675b7dab05b526c2135263869336ad5`: 4 passaram e 2 atingiram timeout. O candidato R2 passou 6/6 com retries=0. Esses resultados permanecem visíveis lado a lado; nessas rodadas não há baseline verde a partir da qual calcular uma melhoria global. O tempo de 3,9 min é duração de execução dos testes, não uma medida de latência de troca de tab.

Após R2, constatou-se que a fixture não implementava GET de recovery. `4d46eacbb6` adicionou resposta idle. R3 terminou com 6 falhas: o mock SSE finito encerrava a conexão logo após `connected`, gerando reconnects a cada 250 ms pelo SDK e novas consultas de histórico. A correção `f48fd76170` usa SSE HTTP vivo, heartbeat e fechamento aguardado; preserva produção, probes, budgets, repetições e retries. R7 incluiu o grafo desse harness no tsconfig e2e após TS6307; R8 corrigiu tipos do fixture agora incluído e expôs uma espera incompleta por ServerResponse.close. R9 corrigiu essa espera e passou typecheck:e2e e os 2 testes reais do transporte. O relatório preserva as falhas e separa a fonte do benchmark R6 da qualificação de cleanup R9.

A comparação histórica R6 está preservada em [ui-performance.md](ui-performance.md), com baseline de produção e candidato sob o mesmo harness. A qualificação atual R28 está descrita acima e no mesmo relatório. [Baseline 46220496308](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46220496308) terminou com 2/6 casos e 20 medições; um caso excedeu 180 s e três excederam 360 s. [Candidato 46220500300](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46220500300) passou 6/6, com 90 medições, zero retries e qualidade clean. [SSE unit/typecheck R9 46222049097](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46222049097) passou 2/2 e typecheck:e2e. A comparação não imputa métricas dos quatro cenários incompletos da baseline nem sustenta percentual global de melhoria; nenhum resultado R2/R3 é renomeado como R6 ou R28.

O [package.json de App Shell](../../../packages/app-shell/package.json) inclui `typecheck:e2e` no typecheck normal e o teste nomeado do transporte SSE no comando normal `test`. `test:unit` preserva seu escopo `src`; a lane Windows canônica continua nessa seleção unitária. A prova focal SSE R9 e os testes de browser aqui registrados são Linux; esses gates não são apresentados como execução de browser/SSE no Windows.

### Piloto de histórico

Os [registros brutos](evidence/history-pilot.json) pertencem a [history-pilot-r2: 46217375107](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217375107): 50.000 mensagens, uma Session, três amostras warm Core e dez Claude, sob o mesmo harness. Baseline importa os módulos históricos de `7170738e0ac4dc1d43aca87961855e96f5fa4180`.

| Medida do piloto | Baseline | Candidato | Limite da conclusão |
| --- | ---: | ---: | --- |
| Core cold p50 | 432,792 ms | 499,458 ms | +15,4%; uma amostra por variante |
| Core warm p50 | 2,366 ms | 4,301 ms | +81,8%; três amostras, regressão preservada |
| Core warm p95 | 3,419 ms | 5,595 ms | Amostragem pequena |
| Claude already-delivered warm p50 | 7.126,352 ms | 0,156 ms | Seleção de histórico já entregue; sem request ao provider |
| Claude migração de estado legado | não aplicável | 42,184 ms | Custo separado, não ocultado no warm |

Bytes estimados de payload retido não são heap medido. Os contadores de cache/decodificação que não existem no módulo baseline ficam `null`, sem valores estimados inventados. O piloto continua preservado; a matriz completa posterior está em [performance.md](performance.md) e [history-matrices.json](evidence/history-matrices.json), com 54 registros, amostras individuais e proveniência.

Os objetivos de componente adotados em [session-history-benchmarks.md](../../specs/v2/session-history-benchmarks.md) passaram: cache estimado ≤32 MiB em 9/9 células (máximo 28,68 MiB), decodificação de boundary + delta em 5/5 células com hit elegível e p95 warm Claude já entregue ≤baseline pareado em 9/9. Quatro células Core sofrem misses/evicções; suas regressões warm p95 são +51,15%, +61,05%, +17,06% e +23,45%, todas publicadas. Não se afirma melhora universal, heap menor, leitura inteira O(delta) ou SLO de latência de provider/produção.

## Validade dos recibos de ENG-03, ENG-04 e ENG-14

### Pedido e conclusão do workflow

O produtor [.github/actions/ci-receipt/action.yml](../../../.github/actions/ci-receipt/action.yml) chama [packages/core/src/board/ci-identity.ts](../../../packages/core/src/board/ci-identity.ts) com inputs efetivos, SHA/tree, jobs, run_id e run_attempt. Ele recalcula scopeSha; não aceita o hash alegado pelo chamador sem essa comparação. O artifact inclui requestId/scopeSha/attempt no nome.

O consumidor [packages/core/src/board/ci-workflow.ts](../../../packages/core/src/board/ci-workflow.ts) exige título/nonce exatos e mesmo commit; lê o attempt corrente, todos os jobs retornados e o conjunto de jobs exigidos; recusa lista incompleta/paginada, job ausente/duplicado, artifact expirado ou sem digest, e relê o run antes de concluir. Uma consulta indisponível mantém pending, inclusive para um pass anterior. Capacidade ausente no contrato implica recusa, sem injetar input desconhecido em workflows de consumidores.

**Fronteira confiada:** o consumidor confere metadados do artifact (nome e digest SHA-256) retornados pelo GitHub e persiste sua identidade; ele não baixa nem decodifica seu payload JSON. A validade dos inputs efetivos depende do produtor versionado pelo commit e da capacidade declarada pelo contrato da base. Isso é uma prova do protocolo entre produtor confiado e consumidor, não validação de JSON arbitrário nem atestação independente de um workflow hostil. Download de payload não é apresentado como algo implementado.

Os runs `test-ci` deste ledger não são os recibos `orchestra-ci:...` de Board. São qualificação dos testes e contratos que produzem/consomem esses recibos. Board R2 não executou os testes; Board R5 executou os cenários de consumidor/DB e passou os 77 testes da seleção. Não se atribui a esses testes um dispatch real do protocolo Board no GitHub.

### Obrigações e escopo

[packages/core/src/board/ci-scope.ts](../../../packages/core/src/board/ci-scope.ts) vincula obrigações à base, árvore, comando e affected set. [packages/core/src/board/ci.ts](../../../packages/core/src/board/ci.ts) exige cada pacote do plano e o workflow contratado, além de recusar pending/error necessário. Uma seleção por arquivos é diagnóstico, não satisfaz a obrigação de um pacote inteiro. Nenhum pacote afetado resulta em `none: no workspace package affected`, explicitamente registrado.

O protocolo permite reuso somente quando sua identidade ainda corresponde. Mesma árvore pode preservar recibo scoped; workflow também exige o commit corrente. Não há autorização para promover um verde parcial a verde integral.

### Estabilidade, cache e promoção

[packages/script/src/test-stability.ts](../../../packages/script/src/test-stability.ts) recalcula contagens do recibo, exige clean para cache/release, identifica run/attempt/shard de origem e verifica inputKey no reuso. Baseline conhecida pode admitir diagnóstico unstable não crítico, com owner/motivo/expiração; isso não transforma unstable em clean e não o torna apto para promoção.

[.github/workflows/release-promote.yml](../../../.github/workflows/release-promote.yml) exige fonte/candidato e produtores correspondentes, scope integral e todos os shards planejados com recibos clean. A validação registra o attempt em cada recibo; o helper de promoção não recebe um attempt global esperado. Não se afirma uma atestação de que todos os shards vieram do mesmo attempt; eventual reexecução parcial exige examinar a proveniência de cada shard.

A baseline de flakes está vazia. Não foram criadas exceções de flakes nem supressões de testes para esconder os fails da campanha. Board R5 executou os fixtures do reporter real e de promoção; Script R1 qualificou seus helpers. A suite ampla e a qualidade dos shards do head final continuam sujeitas aos checks do PR, sem promoção de unstable a clean.

## Aceites, implementação e gaps por proposta

### ENG-01: Atlas: tornar recuperável a publicação de conhecimento

Prioridade original: **P1**.

**Aceite original**

1. **A1.** Interromper o processo em cada fronteira: CAS, projeção, blob, log e confirmação de exportação.
2. **A2.** Após restart, cada operação concluída deve ser recuperável em um clone limpo; nenhum arquivo parcial pode ser aceito só porque existe.
3. **A3.** Retry exato não duplica fatos ou decisões e mantém ator/proveniência originais.
4. **A4.** Falhas de disco devem produzir resultado explícito; a recuperação não pode fabricar um aceite que nunca existiu.

**Implementação inspecionada.** A projeção grava a intenção de publicação na mesma geração. A drenagem valida/repara blobs portáteis, registra o evento com identidade e proveniência estáveis e confirma a exportação em uma geração posterior. Falhas ficam pendentes; startup e operações de exportação podem retomar a drenagem.

Fontes: [modules/atlas/packages/adapter-io/src/knowledge-publication.ts](../../../modules/atlas/packages/adapter-io/src/knowledge-publication.ts); [modules/atlas/packages/adapter-io/src/knowledge-log.ts](../../../modules/atlas/packages/adapter-io/src/knowledge-log.ts); [modules/atlas/packages/adapter-io/src/store.ts](../../../modules/atlas/packages/adapter-io/src/store.ts); [modules/atlas/packages/adapter-io/src/compose.ts](../../../modules/atlas/packages/adapter-io/src/compose.ts).

Testes relevantes: [modules/atlas/packages/adapter-io/test/knowledge-publication.test.ts](../../../modules/atlas/packages/adapter-io/test/knowledge-publication.test.ts); [modules/atlas/packages/e2e-blackbox/test/knowledge-publication-crash.test.ts](../../../modules/atlas/packages/e2e-blackbox/test/knowledge-publication-crash.test.ts).

**Evidência executada.** [atlas-quality-r5: 46220243260](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46220243260) passou a lane completa, incluindo publicação, falhas de disco, replay e crash harness Linux nos pontos cas, committed, blob, log e acknowledged; reabre o store e verifica replay em clone. Os asserts das duas gerações legítimas exigem snapshot preservado no ack, mesmo evento no log e blob completo correspondente ao CAS; recusas continuam sem escrita. [atlas-generated-r1: 46216437409](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46216437409) conserva a prova da boundary. Os FAILs R1/R3 permanecem na tabela.

**Situação e limites.** Qualificação focal Atlas completa observada em R5. Mixed writers de versões antigas sem outbox não estão suportados. SIGKILL não prova resistência a perda de energia nem filesystem distribuído; os skips do harness permanecem explícitos.

### ENG-02: Atlas: impedir regressão durante replay concorrente

Prioridade original: **P1**.

**Aceite original**

1. **A1.** Interleaving determinístico A-planeja/B-confirma/A-confirma preserva a linha de B ou produz conflito explícito.
2. **A2.** Cobrir também conflito que obriga o sidecar a repetir o callback e sucessor cuja linha ainda não está no log.
3. **A3.** Replays idempotentes e recuperação em clone limpo continuam funcionando.
4. **A4.** Não basta mover knowledgeRegresses para dentro do callback se o histórico usado continuar desatualizado.

**Implementação inspecionada.** O replay retém a identidade observada da projeção e do staging e a compara novamente dentro de cada callback de commit/CAS. Uma sucessora ou staging concorrente é preservado; o planejamento antigo não pode sobrescrevê-lo. O fix de staging está integrado em 417590d1c6.

Fontes: [modules/atlas/packages/adapter-io/src/knowledge-replay.ts](../../../modules/atlas/packages/adapter-io/src/knowledge-replay.ts); [modules/atlas/packages/adapter-io/src/sidecar-commit.ts](../../../modules/atlas/packages/adapter-io/src/sidecar-commit.ts).

Testes relevantes: [modules/atlas/packages/adapter-io/test/knowledge-log.test.ts](../../../modules/atlas/packages/adapter-io/test/knowledge-log.test.ts).

**Evidência executada.** Os casos de interleaving determinístico e retry de CAS passam na lane completa [atlas-quality-r5: 46220243260](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46220243260), incluindo staging preexistente/vazio, sucessor fora do log, chaves não relacionadas e idempotência. Os resultados globais FAIL de R1/R3 não são sobrescritos.

**Situação e limites.** Qualificação focal Atlas completa observada em R5. O mecanismo funciona entre processos por gerações/CAS; não depende de mutex apenas em memória. O aceite da árvore final é regido pelos checks do PR.

### ENG-03: CI: identificar o pedido, o run e o escopo de cada verificação

Prioridade original: **P1**.

**Aceite original**

1. **A1.** Run parcial anterior nunca satisfaz pedido integral.
2. **A2.** Dois pedidos simultâneos no mesmo SHA não trocam recibos.
3. **A3.** Atraso de listagem mantém pending; cancelamento e retry seguem o attempt correto.
4. **A4.** Matriz incompleta ou input divergente é recusado.

**Implementação inspecionada.** Cada pedido tem CheckID e scopeSha calculado sobre workflow, source, tree, nome do input, inputs semânticos ordenados e conjunto de jobs. O consumidor vincula run_id/attempt ao título exato, confere jobs e artifact de conclusão e revalida runs que já tinham passado. Contrato sem capacidade declarada não recebe input de nonce desconhecido.

Fontes: [packages/core/src/board/ci-identity.ts](../../../packages/core/src/board/ci-identity.ts); [packages/core/src/board/ci-workflow.ts](../../../packages/core/src/board/ci-workflow.ts); [.github/actions/ci-receipt/action.yml](../../../.github/actions/ci-receipt/action.yml); [.github/workflows/typecheck.yml](../../../.github/workflows/typecheck.yml); [.orchestra/ci.json](../../../.orchestra/ci.json).

Testes relevantes: [packages/core/test/board-ci.test.ts](../../../packages/core/test/board-ci.test.ts); [packages/core/test/board-queue.test.ts](../../../packages/core/test/board-queue.test.ts).

**Evidência executada.** [board-r5: 46220235302](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46220235302) passou os cenários de run parcial anterior, pedidos diferentes no mesmo SHA, inputs/jobs divergentes, atraso de listagem, attempt posterior, jobs ausentes e artifact expirado/sem digest; seleção total 77/77 e quatro typechecks. R2 parou no typecheck CLI; R3 teve um fail separado no fixture frozen; ambos permanecem registrados.

**Situação e limites.** Contrato do consumidor qualificado com Board/DB reais e respostas GitHub controladas. Não é uma demonstração de dispatch real do protocolo Board no GitHub. O artifact é confiado pelo produtor versionado e por metadados GitHub vinculados a nonce/scope/attempt; seu payload não é baixado pelo consumidor, conforme a fronteira explicitada acima.

### ENG-04: CI: fazer scoped-green provar o escopo necessário

Prioridade original: **P1**.

**Aceite original**

1. **A1.** Mudança em dois pacotes possui obrigações explícitas para ambos; teste não relacionado não as satisfaz.
2. **A2.** Error, pending e ausência de recibo de obrigação necessária impedem verde.
3. **A3.** Mudança de árvore invalida recibos anteriores; docs-only mantém o none explícito.
4. **A4.** Não disparar a suite completa por unidade de trabalho para resolver esse contrato.

**Implementação inspecionada.** O plano deriva o affected set da árvore exata e da base do contrato. planSha vincula base, árvore, comando e obrigações. Cada pacote necessário precisa de recibo próprio. Seleção não relacionada é recusada; seleção de arquivos é diagnóstica e não prova a obrigação integral do pacote. Docs-only grava explicitamente none.

Fontes: [packages/core/src/board/ci-scope.ts](../../../packages/core/src/board/ci-scope.ts); [packages/core/src/board/ci.ts](../../../packages/core/src/board/ci.ts); [packages/core/src/board/queue.ts](../../../packages/core/src/board/queue.ts).

Testes relevantes: [packages/core/test/board-ci.test.ts](../../../packages/core/test/board-ci.test.ts); [packages/core/test/board-queue.test.ts](../../../packages/core/test/board-queue.test.ts).

**Evidência executada.** [board-r5: 46220235302](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46220235302) executa os testes que alteram Core e Server, recusam pacote alheio, exigem ambos os recibos, verificam mudança de árvore e none. A seleção total passou 77/77; a ausência de Run tests em R2 permanece no histórico.

**Situação e limites.** Contrato focal de obrigações qualificado. Error/pending necessário impede scoped-green. O estado derivado não substitui a suite por épico nem o fluxo de merge; o fechamento usa os checks integrais do PR.

### ENG-05: Maestro: reservar limites antes de executar ferramentas

Prioridade original: **P1**.

**Aceite original**

1. **A1.** Cem chamadas concorrentes com saldo dez permitem no máximo dez entradas na ferramenta.
2. **A2.** Cancelamento não vaza reservas; reset não recebe incrementos atrasados de geração anterior.
3. **A3.** Duas escritas não consomem a mesma leitura se o contrato exige uma nova leitura após cada mutação.
4. **A4.** O lock não permanece retido durante I/O de longa duração.

**Implementação inspecionada.** O conductor reserva orçamento antes de entrar na ferramenta, libera reserva em erro/cancelamento segundo a geração e consome o stamp de leitura do board atomicamente. A reserva não mantém um lock durante I/O de ferramenta.

Fontes: [modules/maestro/coordination/src/v2/conductor.ts](../../../modules/maestro/coordination/src/v2/conductor.ts).

Testes relevantes: [modules/maestro/coordination/test/v2-conductor.test.ts](../../../modules/maestro/coordination/test/v2-conductor.test.ts); [modules/maestro/coordination/test/v2-conductor-concurrency.test.ts](../../../modules/maestro/coordination/test/v2-conductor-concurrency.test.ts).

**Evidência executada.** [maestro-r1: 46216426182](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46216426182): 12/12 e typecheck. Inclui 100 leituras concorrentes com saldo 10, cancelamento, conclusão tardia de geração anterior, duas escritas sobre o mesmo stamp e leitura que cruza uma mutação.

**Situação e limites.** Aceites funcionais cobertos pela seleção observada. A regressão da árvore final pertence à suite por épico; a seleção não é evidência de budgets de todos os subsistemas.

### ENG-06: Engines: aplicar o turno terminal também aos built-ins Claude

Prioridade original: **P1**.

**Aceite original**

1. **A1.** steps:1 impede side effects nas duas rotas e deixa a resposta final textual funcionar.
2. **A2.** MCP e built-ins respeitam a mesma condição terminal sem cobrar uma operação duas vezes.
3. **A3.** O resultado do limite é registrado duravelmente; novos steers reiniciam somente o orçamento previsto.
4. **A4.** Scope, permissions e sandbox mantêm os bloqueios já existentes.

**Implementação inspecionada.** A autoridade terminal/no-tools chega ao ExecutionHost, a execute e authorize, incluindo built-ins Claude. A continuação de uma revisão mantém essa autoridade ao atravessar compaction. Uma nova entrada não é promovida implicitamente para o turno terminal de resumo.

Fontes: [packages/core/src/session/runner/llm.ts](../../../packages/core/src/session/runner/llm.ts); [modules/engine-adapters/claude-code/src/v2/host.ts](../../../modules/engine-adapters/claude-code/src/v2/host.ts).

Testes relevantes: [modules/engine-adapters/claude-code/test/v2-host-gate.test.ts](../../../modules/engine-adapters/claude-code/test/v2-host-gate.test.ts); [modules/engine-adapters/claude-code/test/v2-host-scope.test.ts](../../../modules/engine-adapters/claude-code/test/v2-host-scope.test.ts); [packages/core/test/session-runner-execution-host.test.ts](../../../packages/core/test/session-runner-execution-host.test.ts); [packages/core/test/session-runner-recovery.test.ts](../../../packages/core/test/session-runner-recovery.test.ts).

**Evidência executada.** [claude-r2: 46217362497](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217362497) passou 49/49; [recovery-r2: 46217352529](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217352529) passou 55/55. Os testes exercitam bloqueio de ferramentas, autorização canônica, ferramentas MCP, texto final e resumo terminal de recovery.

**Situação e limites.** Cobertura funcional focal observada. steps continua significando provider-turn; não foi redefinido como número de ciclos internos do SDK. Permissions/scope/sandbox permanecem contratos independentes; a regressão integrada é verificada no head final do PR.

### ENG-07: Rede: isolar o transporte protegido e unificar a defesa de downloads

Prioridade original: **P1 condicional**.

**Aceite original**

1. **A1.** Com um fetch protegido parado, provider e subprocesso concorrentes continuam usando o proxy original; o ambiente pai não muda.
2. **A2.** DNS mudando entre verificação e conexão nunca faz um redirect público chegar ao sentinel interno.
3. **A3.** Cobrir cadeias de redirects, A/AAAA mistos, cancelamento e conexão por IP literal.
4. **A4.** Downloads HTTPS normais e catálogos locais concedidos explicitamente continuam funcionando.

**Implementação inspecionada.** O transporte usa configuração própria, dial no endereço aprovado e hostname original para Host/SNI/TLS, sem modificar process.env. Discovery usa o mesmo transporte protegido; catálogos locais concedidos mantêm sua semântica. Importação do transporte direto também é qualificada no bundle Bun.

Fontes: [packages/core/src/effect/http-guarded-client.ts](../../../packages/core/src/effect/http-guarded-client.ts); [packages/core/src/skill/discovery.ts](../../../packages/core/src/skill/discovery.ts).

Testes relevantes: [packages/core/test/http-guarded-client.test.ts](../../../packages/core/test/http-guarded-client.test.ts); [packages/core/test/guarded-network-isolation.test.ts](../../../packages/core/test/guarded-network-isolation.test.ts); [packages/core/test/guarded-network-bundle.test.ts](../../../packages/core/test/guarded-network-bundle.test.ts); [packages/core/test/skill-discovery.test.ts](../../../packages/core/test/skill-discovery.test.ts).

**Evidência executada.** [security-r2: 46217355616](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217355616) passou dial pinning, redirect privado recusado, IPv4/IPv6/mapeados, cancelamento, IP literal, TLS com CA fixture, hostname incorreto e bundle real. [security-r4: 46219448723](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219448723) passou os 2 testes da seleção com Core typecheck e Omni 1/0, incluindo o filho real concorrente durante o fetch pausado. Essa execução fecha a lacuna exata de A1 que R2 não observava.

**Situação e limites.** Cobertura focal dos quatro aceites observada. O filho lê apenas o subconjunto de proxy do pai durante a pausa e faz request pelo proxy local; demais variáveis do runner não entram no diagnóstico. A prova não depende de modificar process.env global no transporte.

### ENG-08: Release: congelar todos os insumos e validar cache quente/frio

Prioridade original: **P1/P2**.

**Aceite original**

1. **A1.** Cache quente e frio recusam manifest incoerente antes de testes/build; CI não modifica lockfiles.
2. **A2.** Mudança no script de pós-instalação invalida a instalação que depende dele.
3. **A3.** Todos os targets reportam o mesmo modelsSnapshotSha256; alterar o endpoint durante a matriz não muda o candidato.
4. **A4.** Rebuild usa o snapshot retido e recusa insumo ausente/invalidado; o cache continua reutilizável quando sua identidade corresponde.

**Implementação inspecionada.** Antes de restaurar node_modules, um bootstrap sem dependências compara mapas declarados, closure de workspaces, catalogs, overrides e patches aplicáveis ao lock resolvido. O frozen real continua obrigatório em cache quente/frio, e o diff final impede regravar manifest/lock. Os produtores workspace que instalam diretamente executam o mesmo preflight e post-diff. CLI valida antes de carregar modelos ou remover dist; CLI/Nix comparam um digest dos bytes de manifests/locks antes e depois da instalação, permitindo source local coerente não commitado e source Nix sem .git. A identidade de cache inclui manifests, patches, scripts e o próprio validador. Release retém um catálogo models.dev e seu manifest/digest; CLI/Desktop o consomem sem fallback de rede.

Fontes: [.github/actions/setup-bun/action.yml](../../../.github/actions/setup-bun/action.yml); [packages/script/src/ci-install-lock.ts](../../../packages/script/src/ci-install-lock.ts); [packages/script/src/ci-install-inputs.ts](../../../packages/script/src/ci-install-inputs.ts); [packages/script/src/models-snapshot.ts](../../../packages/script/src/models-snapshot.ts); [.github/workflows/release-cli.yml](../../../.github/workflows/release-cli.yml); [.github/workflows/release-desktop.yml](../../../.github/workflows/release-desktop.yml); [.github/workflows/release-promote.yml](../../../.github/workflows/release-promote.yml).

Instalações diretas: [runtime-products.yml](../../../.github/workflows/runtime-products.yml), [tree-sitter-artifacts.yml](../../../.github/workflows/tree-sitter-artifacts.yml), [musl-release.sh](../../../apps/cli/distribution/musl-release.sh), [bootstrap musl](../../../apps/cli/test/fixture/distribution-musl/bootstrap.sh), [build.ts](../../../apps/cli/script/build.ts) e [node_modules.nix](../../../nix/node_modules.nix). O helper não cria processos nem instala pacotes; os comandos dos callers mantêm suas flags.

Testes relevantes: [packages/core/test/setup-bun-cache.test.ts](../../../packages/core/test/setup-bun-cache.test.ts); [packages/core/test/ci-install-direct.test.ts](../../../packages/core/test/ci-install-direct.test.ts); [packages/core/test/release-models-snapshot.test.ts](../../../packages/core/test/release-models-snapshot.test.ts); [packages/script/test/ci-install-inputs.test.ts](../../../packages/script/test/ci-install-inputs.test.ts); [packages/script/test/models-snapshot.test.ts](../../../packages/script/test/models-snapshot.test.ts); [packages/script/test/release-artifact-identity.test.ts](../../../packages/script/test/release-artifact-identity.test.ts).

**Evidência executada.** [board-r5: 46220235302](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46220235302) passou os fixtures reais warm/cold e do gerador, dentro de 77/77 testes e quatro typechecks; [script-r5: 46220239234](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46220239234) passou identidade da instalação e typecheck. Os controles recusam novas arestas workspace/closure sem alterar bytes do lock, aceitam o próprio repo coerente, usam registry local/Bun real para patches unused/used e recusam nova aplicação ausente no lock ou referência alterada. O gerador real é executado duas vezes com catálogo retido e endpoints indisponíveis distintos; insumo ausente/blank/hash incorreto é recusado. Esses testes qualificam A1/A2 e o contrato de insumos, sem se passar por compilação da matriz.

A1 também foi qualificado nos callers que instalam sem o action comum. [R11 Linux 46222958541](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46222958541/job/141221549701) passou 25/25; [R12 Windows 46223765217](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46223765217/job/141224071065) passou os mesmos 25/25 após corrigir a extração CRLF do fixture. Ambos passaram typechecks Core/CLI/Script e Omni 233/0, com timeout padrão de 30 s. `ci-install-direct.test.ts` executa os quatro comandos de instalação dos workflows e os dois limites de instalação dos scripts musl, em cache quente/frio, e recusa nova aresta workspace antes da instalação. O caso CLI roda o entrypoint real com e sem `--skip-install` e preserva o artefato sentinel, provando que a recusa precede os imports de modelos e a substituição de dist. O caso Nix executa o guard sem `.git`, aceita source local coerente e recusa mudança dos bytes ainda semanticamente coerentes. O FAIL Windows R11 23/25 permanece no histórico; não foi reclassificado.

**Situação e limites.** A matriz real passou 8 CLI + 5 Desktop e o rebuild passou 8 CLI, com catálogo/manifest idênticos; o feed Desktop falhou originalmente e passou na qualificação corretiva com os artifacts originais. O [recibo build-only](#qualificação-real-de-release-eng-08) separa essas conclusões dos helpers e dos checks integrais. O preflight acompanha os mapas/identidades do formato Bun pinado; não é um resolvedor universal nem réplica de toda metadata do Bun. Patches não resolvidos são omitidos na projeção conforme Bun, mas seus bytes permanecem na chave de cache. Geração que explicitamente retém uma mudança de lock não é prova de instalação frozen. Publicação, assinatura e reprodutibilidade bit a bit não foram acrescentadas aos quatro aceites originais.

### ENG-09: Providers: respeitar Retry-After e coordenar a admissão

Prioridade original: **P1 para operação contínua**.

**Aceite original**

1. **A1.** Retry-After de sessenta segundos não produz request antes da janela; cancelamento interrompe a espera.
2. **A2.** Cem Sessions sob limite oito não excedem oito requests ativos naquela credencial.
3. **A3.** Uma Session ruidosa não monopoliza a fila; filas cheias recusam ou adiam de maneira visível.
4. **A4.** Métricas distinguem espera por rate limit, espera por capacidade e erro do provider.

**Implementação inspecionada.** Retry-After explícito não é reduzido pelo teto do backoff; cancelamento interrompe espera/retry antes do stream. A admissão compartilha quota por provider/credencial, normaliza AWS/HTTP/WebSocket, limita fila total/por caller e alterna callers. O runner vincula caller à Session. O histograma orchestra.llm.request.wait.duration distingue capacity/rate_limit/provider_retry; orchestra.llm.provider.errors conta tentativas HTTP/stream sem duplicar propagação. O serviço Server compõe uma vez o exporter OTLP com endpoint/headers/resource, também nos caminhos daemon/serve/embedded.

Fontes: [packages/llm/src/route/executor.ts](../../../packages/llm/src/route/executor.ts); [packages/llm/src/route/admission.ts](../../../packages/llm/src/route/admission.ts); [packages/core/src/session/runner/llm.ts](../../../packages/core/src/session/runner/llm.ts); [packages/core/src/observability/otlp.ts](../../../packages/core/src/observability/otlp.ts); [packages/server/src/routes.ts](../../../packages/server/src/routes.ts).

Testes relevantes: [packages/llm/test/executor.test.ts](../../../packages/llm/test/executor.test.ts); [packages/llm/test/admission.test.ts](../../../packages/llm/test/admission.test.ts); [packages/llm/test/request-metrics.test.ts](../../../packages/llm/test/request-metrics.test.ts); [packages/llm/test/terminal-stream.test.ts](../../../packages/llm/test/terminal-stream.test.ts); [packages/core/test/effect/otlp-metrics.test.ts](../../../packages/core/test/effect/otlp-metrics.test.ts); [packages/server/test/otlp-metrics.test.ts](../../../packages/server/test/otlp-metrics.test.ts).

**Evidência executada.** [llm-r4: 46219444583](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46219444583) passou 35 testes/4 arquivos e typecheck, incluindo 100 Sessions/8 requests, justiça/cancelamento, Retry-After, espera medida por motivo e erros por tentativa. [core-otlp-r5: 46220246287](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46220246287) passou 4 testes e Core typecheck; [server-otlp-r5: 46220249694](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46220249694) passou RequestExecutor real com receptor HTTP /v1/metrics, 24 expect e Server typecheck. Há prova da exportação, além dos contadores em memória.

**Situação e limites.** Cobertura focal dos quatro aceites observada, com labels fixos e atributos limpos para não exportar Session/credencial. Quota e scheduler são locais ao serviço/processo; não são uma quota distribuída entre instalações.

### ENG-10: Runtime: recuperação explícita depois de crash

Prioridade original: **P1 antes de autonomia 24/7**.

**Aceite original**

1. **A1.** Kill/restart após admissão, promoção, início de efeito externo, efeito concluído e recibo persistido.
2. **A2.** Nenhuma entrada admitida desaparece; nenhum efeito confirmado é duplicado.
3. **A3.** Operação incerta permanece visível até resolução e não é repetida cegamente.
4. **A4.** Retomada continua funcionando com as proteções de orçamento, de engine e de credencial.

**Implementação inspecionada.** Admissão, tentativa, despacho, resultados de ferramentas e resolução possuem estado durável. Um fence SQLite separado protege a execução por owner. Entradas seguras podem retomar; tentativa despachada sem fechamento e efeitos incertos ficam held. A UI mostra a pendência e exige nota e evidência manual para cada recibo sem fonte; stop e summarize não repetem ferramentas.

Fontes: [packages/core/src/session/recovery.ts](../../../packages/core/src/session/recovery.ts); [packages/core/src/session/recovery-control.ts](../../../packages/core/src/session/recovery-control.ts); [packages/core/src/session/execution/fence.ts](../../../packages/core/src/session/execution/fence.ts); [packages/app-shell/src/context/execution-recovery.ts](../../../packages/app-shell/src/context/execution-recovery.ts); [packages/app-shell/src/pages/session/timeline/execution-recovery-notice.tsx](../../../packages/app-shell/src/pages/session/timeline/execution-recovery-notice.tsx); [docs/specs/v2/session-recovery.md](../../../docs/specs/v2/session-recovery.md); [docs/guides/session-recovery.md](../../../docs/guides/session-recovery.md).

Testes relevantes: [packages/core/test/session-recovery.test.ts](../../../packages/core/test/session-recovery.test.ts); [packages/core/test/session-recovery-crash.test.ts](../../../packages/core/test/session-recovery-crash.test.ts); [packages/core/test/session-runner-recovery.test.ts](../../../packages/core/test/session-runner-recovery.test.ts); [packages/app-shell/test-browser/execution-recovery.test.ts](../../../packages/app-shell/test-browser/execution-recovery.test.ts).

**Evidência executada.** [recovery-r2: 46217352529](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217352529) cobre kill/restart em admissão, preparação, despacho, efeito externo e settlement, mais owner pausado/crash no mesmo inode. [frontend-r3: 46218653083](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218653083) passou 101 testes e typecheck, qualificando também refresh/status e aria-label posteriores a R2: formulário EN/pt-BR, erros/retry, Session/server/epoch, POST incerto, evidência unknown e ack da tentativa exata.

A integração posterior de dev preserva os contratos nas seleções [R11 Linux](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46222958541/job/141221549701) e [R12 Windows](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46223765217/job/141224071065): sete testes de placement, oito de recovery e um de runner held/terminal. Esses casos cobrem a herança opt-in da localização e a reconciliação que produz apenas texto, sem ferramenta nem promoção da inbox. A seleção não substitui a prova anterior de SIGKILL entre processos.

**Situação e limites.** Cobertura focal runtime e UI observada. Limites: single-process por store, :memory: privado; named/shared memory, hardlinks e identidade de store desconhecida recusados. Não promete exactly-once de serviços externos nem recuperação distribuída. O benchmark de troca de tabs é evidência separada da correção funcional de recovery.

### ENG-11: Histórico: entregar deltas ao engine e dimensionar o cache por custo

Prioridade original: **P2**.

**Aceite original**

1. **A1.** Medir 1 mil, 10 mil e 50 mil mensagens, alternando 1, 8 e 40 Sessions.
2. **A2.** Registrar p50/p95, bytes decodificados e RSS; o custo incremental deve acompanhar principalmente o delta.
3. **A3.** Cobrir retry, steer consumido, compaction e falha de billing sem duplicação de entrega.
4. **A4.** Definir SLO a partir do baseline e do orçamento de produto, não de um número inventado nesta auditoria.

**Implementação inspecionada.** Claude seleciona e confirma deltas por identidade durável, com migração do estado legado e exceções para mensagens fora de ordem. O leitor Core retém prefixos e limita cache por custo estimado. Harnesses registram fonte, árvore, blob e harness para comparar os módulos sob o mesmo runtime.

Fontes: [packages/core/src/session/history.ts](../../../packages/core/src/session/history.ts); [modules/engine-adapters/claude-code/src/v2/delivery.ts](../../../modules/engine-adapters/claude-code/src/v2/delivery.ts); [modules/engine-adapters/claude-code/src/v2/host.ts](../../../modules/engine-adapters/claude-code/src/v2/host.ts); [packages/core/script/benchmark-session-history.ts](../../../packages/core/script/benchmark-session-history.ts); [modules/engine-adapters/claude-code/script/benchmark-delivery.ts](../../../modules/engine-adapters/claude-code/script/benchmark-delivery.ts); [docs/specs/v2/session-history-benchmarks.md](../../../docs/specs/v2/session-history-benchmarks.md).

Testes relevantes: [packages/core/test/session-history.test.ts](../../../packages/core/test/session-history.test.ts); [packages/core/test/session-runner-cache.test.ts](../../../packages/core/test/session-runner-cache.test.ts); [modules/engine-adapters/claude-code/test/v2-delivery.test.ts](../../../modules/engine-adapters/claude-code/test/v2-delivery.test.ts).

**Evidência executada.** [performance.md](performance.md) e [history-matrices.json](evidence/history-matrices.json) contêm as nove dimensões 1k/10k/50k × 1/8/40, p50/p95, RSS/heap amostrados, bytes decodificados Core e as amostras/proveniência completas. São 54 registros preservando matriz original e final Core; Claude reutiliza os runs originais com blobs host/delivery/harness idênticos. [claude-r2: 46217362497](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217362497) inclui delivery/retry/steer/compaction/billing. O piloto e suas regressões permanecem em evidence/history-pilot.json.

**Situação e limites.** Objetivos de componente de A4 explicitamente adotados no contrato: cache estimado ≤32 MiB passou 9/9; decode boundary+delta em hit passou 5/5 elegíveis; Claude já entregue warm p95 ≤baseline pareado passou 9/9, com 40 amostras por variante. Quatro células Core com evicção/miss e regressão de p95 continuam reportadas. A cópia de referências do prefixo ainda é O(H); não se afirma leitura inteira O(delta), melhoria universal, menor heap ou SLO end-to-end/provider inventado.

### ENG-12: Ferramentas: ambiente mínimo e concessões explícitas de segredos

Prioridade original: **P2**.

**Aceite original**

1. **A1.** Sentinels em URLs de banco e nomes não convencionais não chegam à ferramenta por padrão.
2. **A2.** Um grant injeta apenas a variável prevista e com escopo definido.
3. **A3.** Toolchains suportadas continuam funcionando; o processo pai e os adapters de provider não mudam.
4. **A4.** Valores secretos não aparecem em diagnósticos de concessão/recusa.

**Implementação inspecionada.** Ferramentas recebem um ambiente mínimo de toolchain e grants de nomes exatos no perfil do host. URLs de banco e nomes não convencionais não são herdados por padrão; preload e injeção de código no launcher permanecem recusados. Diagnósticos de concessão/omissão contêm nomes, não valores.

Fontes: [packages/core/src/tool-environment.ts](../../../packages/core/src/tool-environment.ts); [packages/core/src/tool-safety-sandbox.ts](../../../packages/core/src/tool-safety-sandbox.ts); [packages/core/src/tool-safety-profile.ts](../../../packages/core/src/tool-safety-profile.ts).

Testes relevantes: [packages/core/test/tool-environment.test.ts](../../../packages/core/test/tool-environment.test.ts); [packages/core/test/tool-safety-sandbox.test.ts](../../../packages/core/test/tool-safety-sandbox.test.ts); [packages/core/test/tool-safety-sandbox-repairs.test.ts](../../../packages/core/test/tool-safety-sandbox-repairs.test.ts).

**Evidência executada.** [security-r2: 46217355616](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46217355616) passa os sentinels e filhos reais via Omni, incluindo grant DATABASE_URL e recusa de CONNSTR não concedido. A seleção registra 2 skips de caminhos de sandbox indisponível que não se aplicam ao runner Linux com sandbox ativo.

**Situação e limites.** Cobertura focal Linux observada. A suite integrada determina o alcance adicional de plataformas/toolchains; o perfil de ferramenta não altera a autenticação dos adapters de provider.

### ENG-13: Daemon: criar a credencial uma única vez

Prioridade original: **P2**.

**Aceite original**

1. **A1.** Vinte starts concorrentes em diretório vazio convergem na mesma credencial.
2. **A2.** O serviço considerado saudável usa a credencial que clientes leem; modo do arquivo permanece 0600.
3. **A3.** Erro de permissão não gera substituição silenciosa.
4. **A4.** Restart normal reutiliza a credencial; rotação exige transição coordenada.

**Implementação inspecionada.** Obter/criar usa publicação exclusiva de bytes completos e relê o vencedor; só NotFound significa ausência. Rotação verifica listener/registro e retém a credencial quando não confirma a parada. O mutex novo mantém SQLite BEGIN EXCLUSIVE em inode estável, sem TTL. Espera de 30 s é cancelável e produz erro fixo; lease do listener respeita LIFO.

Fontes: [apps/cli/src/services/daemon.ts](../../../apps/cli/src/services/daemon.ts); [apps/cli/src/commands/handlers/serve.ts](../../../apps/cli/src/commands/handlers/serve.ts); [packages/core/src/util/flock.ts](../../../packages/core/src/util/flock.ts); [docs/guides/credentials.md](../../../docs/guides/credentials.md).

Testes relevantes: [apps/cli/test/daemon-password.test.ts](../../../apps/cli/test/daemon-password.test.ts); [apps/cli/test/daemon-port.test.ts](../../../apps/cli/test/daemon-port.test.ts); [packages/core/test/util/flock.test.ts](../../../packages/core/test/util/flock.test.ts).

**Evidência executada.** [core-flock-r3: 46218646259](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218646259) passou Linux 14/14 e Windows 12 pass/2 skip, com Core typecheck em ambos. [cli-daemon-r3: 46218649120](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218649120) passou Linux 11/11 e Windows 9 pass/2 skip, com CLI typecheck. A seleção cobre 20 inicializadores concorrentes, bytes completos, erro de leitura, listener real e startup/rotação; o Flock Linux prova owner pausado por SIGSTOP, timestamps antigos, crash liberando o mesmo inode, cancelamento e erro não-busy, preservando a semântica legada de acquire.

**Situação e limites.** Qualificação focal Linux/Windows observada com os skips explícitos na tabela. O modo 0600 e os casos SIGSTOP/POSIX não são anunciados como prova Windows. Os 20 inicializadores são chamadas concorrentes da API, não 20 processos CLI completos; a prova entre processos é separada, no Flock.

### ENG-14: Qualidade: distinguir passe limpo de passe após retry

Prioridade original: **P2**.

**Aceite original**

1. **A1.** Teste que falha e depois passa recebe estado unstable e não produz cache de passe limpo.
2. **A2.** Reuso aponta ao run original e à sua qualidade.
3. **A3.** Release distingue regressão nova de baseline explícita e expirada.
4. **A4.** A política preserva testes focados por unidade e suite ampla por épico.

**Implementação inspecionada.** O reporter registra testes, skipped, tentativas, flaky e qualidade clean/unstable/failed. Falha seguida de skip no retry também permanece instável. Cache aceita apenas recibo clean com inputKey/shard válidos, guardando origem; baseline requer owner/motivo/expiração de até 14 dias, e flakes críticas não são admitidas. A baseline atual está vazia.

Fontes: [packages/script/src/test-stability.ts](../../../packages/script/src/test-stability.ts); [packages/app-shell/e2e/utils/flaky-reporter.ts](../../../packages/app-shell/e2e/utils/flaky-reporter.ts); [packages/app-shell/e2e/flaky-baseline.json](../../../packages/app-shell/e2e/flaky-baseline.json); [.github/actions/previous-pass/action.yml](../../../.github/actions/previous-pass/action.yml); [.github/workflows/test.yml](../../../.github/workflows/test.yml); [.github/workflows/release-promote.yml](../../../.github/workflows/release-promote.yml).

Testes relevantes: [packages/script/test/test-stability.test.ts](../../../packages/script/test/test-stability.test.ts); [packages/core/test/e2e-stability-reporter.test.ts](../../../packages/core/test/e2e-stability-reporter.test.ts); [packages/core/test/release-promotion.test.ts](../../../packages/core/test/release-promotion.test.ts).

**Evidência executada.** [script-r1: 46216418780](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46216418780) passou helpers de unstable, baseline expirada, cache incorreto e origem de reuso. [board-r5: 46220235302](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46220235302) passou os fixtures do reporter real e de promoção dentro de 77/77 testes. O fixture que falha e depois pula permanece unstable; não cria uma exceção na política. O histórico de Board R2/R3 continua preservado.

**Situação e limites.** Contrato focal de estabilidade/cache/promoção qualificado. Sucesso de workflow não implica clean de todos os testes; requireStableQualification exige recibos clean de todos os shards planejados. O aceite preserva testes focais por unidade e suite ampla por épico, verificada no head final do PR.

### ENG-15: Frontend: preservar IDs canônicos entre snapshot e stream

Prioridade original: **P1**.

**Aceite original**

1. **A1.** Snapshot A seguido apenas de eventos B termina exatamente em A+B.
2. **A2.** Snapshot A+B seguido de ended(B) preserva A e atualiza somente B.
3. **A3.** Repetir para reasoning, conexão nova no meio de execução e gap contendo uma parte inteira.
4. **A4.** Snapshot HTTP pendente com stream concorrente mantém os fences que impedem aplicar resposta antiga.

**Implementação inspecionada.** textID e reasoningID permanecem no estado fonte do adaptador/reducer, incluindo inserção, delta e ended; IDs de apresentação são derivados separadamente. Snapshot/stream concorrentes preservam fences de geração e ownership.

Fontes: [packages/app-shell/src/context/server-event-native.ts](../../../packages/app-shell/src/context/server-event-native.ts); [packages/app-shell/src/context/server-session-v2-reducer.ts](../../../packages/app-shell/src/context/server-session-v2-reducer.ts); [packages/app-shell/src/utils/session-message.ts](../../../packages/app-shell/src/utils/session-message.ts).

Testes relevantes: [packages/app-shell/src/context/server-session-canonical.test.ts](../../../packages/app-shell/src/context/server-session-canonical.test.ts); [packages/app-shell/src/context/server-session-v2-reducer.test.ts](../../../packages/app-shell/src/context/server-session-v2-reducer.test.ts); [packages/app-shell/test-browser/timeline-projection-streaming.test.ts](../../../packages/app-shell/test-browser/timeline-projection-streaming.test.ts).

**Evidência executada.** [frontend-r3: 46218653083](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218653083) passou 101 testes e typecheck, incluindo texto/reasoning, A+B, ended de B, stream com snapshot pendente e projeção visível. A comparação de tabs em build de produção tem recibos e harness próprios em [ui-performance.md](ui-performance.md).

**Situação e limites.** Cobertura funcional focal observada. Baseline histórica UI 4/6, candidato R2 6/6 com fixture incompleta e R3 0/6 com SSE finito permanecem no histórico; não sustentam percentual de melhoria global. Os dados comparáveis usam o harness corrigido em ambos os lados.

### ENG-16: Frontend: manter pendência de resync até o histórico convergir

Prioridade original: **P2**.

**Aceite original**

1. **A1.** Perder evento terminal e falhar todas as tentativas HTTP iniciais; manter SSE conectado e mesma sessão selecionada.
2. **A2.** Depois da recuperação do endpoint, convergir sem navegar nem exigir outra desconexão.
3. **A3.** Enquanto não convergir, informar que o histórico não foi reconciliado.
4. **A4.** Sessões removidas e respostas de geração antiga continuam descartadas.

**Implementação inspecionada.** A pendência de resync é mantida por Session/geração e só termina após aplicação do snapshot correspondente. Fila limitada/backoff, fences de cancelamento e retry explícito evitam depender de outra navegação ou reconexão. O aviso informa histórico ainda não reconciliado.

Fontes: [packages/app-shell/src/context/server-session.ts](../../../packages/app-shell/src/context/server-session.ts); [packages/app-shell/src/context/server-resync.ts](../../../packages/app-shell/src/context/server-resync.ts); [packages/app-shell/src/pages/session/timeline/history-recovery-notice.tsx](../../../packages/app-shell/src/pages/session/timeline/history-recovery-notice.tsx).

Testes relevantes: [packages/app-shell/src/context/server-session-reconnect.test.ts](../../../packages/app-shell/src/context/server-session-reconnect.test.ts); [packages/app-shell/src/context/server-session-incremental.test.ts](../../../packages/app-shell/src/context/server-session-incremental.test.ts); [packages/app-shell/test-browser/session-history-recovery.test.ts](../../../packages/app-shell/test-browser/session-history-recovery.test.ts).

**Evidência executada.** [frontend-r3: 46218653083](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46218653083) inclui falha inicial, recuperação do endpoint com SSE e seleção preservados, remoção de Session e resposta antiga descartada. O browser test valida a mensagem fonte pelo schema canônico e a projeção visível; não inventa um decoder a partir da impressão do proxy Solid. O mesmo run cobre o aviso de revisão de execução de ENG-10.

**Situação e limites.** Cobertura funcional focal observada. Aviso de histórico e revisão de execução incerta são estados diferentes, ambos cobertos. A regressão integrada segue os checks do head final do PR.

## Qualificação real de release ENG-08

O snapshot temporário [`224958f6a04ec4340ce2defa4b5cf247a3d57f74`](https://github.com/gustavomhss/hugr-orchestra/commit/224958f6a04ec4340ce2defa4b5cf247a3d57f74), árvore `677680271d9cd1a9026425378bdfba235b633e34`, altera somente os eventos/bindings de `.github/workflows/release-cli.yml` e `release-desktop.yml`, sobre a fonte `4efe874edf4d99b3c6ffc703c1078aa92f02f4c5`. Usa versão `0.0.0`, publish=false e sign=false, preservando jobs, matrizes, budgets, comandos, guard do produtor e manifest. Esse overlay não integra o PR de produção.

A sequência usa três refs no mesmo SHA: CLI adquire o catálogo e compila os 8 targets de release; Desktop reutiliza o artifact desse run nos 5 targets; CLI recompila os 8 usando o mesmo catálogo retido. O run ID vem estritamente do nome da ref; não se cria outro commit para inseri-lo. O action exige mesmo source SHA, repositório e workflow produtor `.github/workflows/release-cli.yml`. Os 4 targets adicionais do builder interno não são confundidos com os 8 distribuídos pela matriz de release.

O primeiro run é [CLI acquire 46221218625](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221218625), iniciado em 29/11/2026 às 03:37:39 UTC e concluído success às 03:54:22 UTC: 8 targets e assemble passaram, 11/11 jobs. [CLI rebuild 46222445257](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46222445257) também passou 11/11, incluindo os 8 targets e assemble. [Desktop retained 46221529683](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46221529683) usa o mesmo snapshot/catalog e passou os 5 builds de installers; seu workflow falhou depois, no feed, por importar o helper sem instalar dependências. Esse FAIL permanece separado do sucesso dos builds. Desktop iniciou após o job models do produtor, sem depender da conclusão dos builds CLI; o recibo final de acquire foi verificado separadamente.

O [feed corrigido 46225531225](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46225531225/job/141229619593) passou com o setup frozen comum, usando o snapshot `c034c8ccc7c80d954889e8a8a00d11dce98780c0` sobre a fonte R14 `10c1baaf9d20bbd184344d99384e4a24a08b6c3f`. O guard verificou os cinco producers bem-sucedidos, a falha única original do feed e os dez artifacts originais por ID/digest/tamanho/run/SHA. Preservou comandos canônicos e budget de 20 min, validou os nove payloads e emitiu seus checksums. O artifact de feed `15295238117` foi baixado e verificado por digest. Não recompilou installers nem publicou uma release.

Todos os targets reportaram o catálogo `3d30d9b588dbb5300ac3e37d3bc198df4a327ee136be034db85ff527854aaa1d`; o catálogo e o manifest retidos são byte idênticos entre acquire, Desktop e rebuild. Os oito tar archives CLI têm hashes diferentes no rebuild, registrados sem ocultação: esse resultado prova retenção de insumos e rebuild bem-sucedido, sem afirmar binários ou containers bit idênticos. Nos installers Windows, o recibo acompanha a passagem do CLI pré-compilado pelo producer Windows/WSL do mesmo run; não atribui ao installer uma chamada de gerador que ele não realizou.

Esse corte nativo antecede o preflight acrescido aos installers workspace diretos e a verificação de bytes CLI/Nix. A1 tem sua qualificação focal própria: R11 Linux 25/25 e R12 Windows 25/25, mantendo o FAIL Windows R11 23/25 por CRLF. O resultado de f48fd/224958 não é atribuído a esses guards posteriores. A evidência de cada tentativa, as identidades de artifacts e a igualdade de modelsSnapshotSha256 ficam em [release-models.md](release-models.md), [release-models.json](evidence/release-models.json) e nos recibos vinculados no [PR #1742](https://github.com/gustavomhss/hugr-orchestra/pull/1742). A correção do feed e sua qualificação têm recibo separado, sem apagar o FAIL do workflow Desktop original. As negativas de insumo ausente/inválido e de endpoint alterado pertencem ao teste do gerador real em Board R5; a validação de artefatos compilados pertence aos workflows de release. Nenhum critério de promoção, assinatura ou publicação foi adicionado ao aceite original.

## Fechamento e fontes de estado

| Condição | Evidência autoritativa |
| --- | --- |
| Contratos focais ENG-01–ENG-16 | Runs e seleções imutáveis deste ledger, seus limites e arquivos de evidência. |
| Matriz/rebuild ENG-08 | [release-models.md](release-models.md), runs build-only do mesmo snapshot, catálogo/manifest retidos e artefatos de cada target. |
| Desempenho de histórico e UI | [performance.md](performance.md), [ui-performance.md](ui-performance.md) e dados brutos correspondentes, incluindo regressões e runs históricos inválidos para comparação. |
| Regressão integral da árvore de produção | [`test`/`typecheck` e demais checks do head final de #1742](https://github.com/gustavomhss/hugr-orchestra/pull/1742/checks), com proveniência e tentativas inspecionadas. |
| Integração em dev | Estado merged e commit de merge do [PR #1742](https://github.com/gustavomhss/hugr-orchestra/pull/1742). |

O épico está encerrado quando essas condições estiverem satisfeitas. Um resultado em execução, fail, cancelado, skip necessário ou recibo de outra árvore não satisfaz a condição correspondente. Este registro não exige novo commit apenas para copiar o estado vivo dos checks e do merge; os links acima preservam essa autoridade.

Nos checks de `pull_request`, registrar separadamente o `head_sha` do run e o SHA/tree efetivamente feito checkout. Se o checkout usa o merge ref do PR, verificar seus parents e sua relação com o head/base correspondentes; não exigir igualdade artificial entre o head do PR e o commit sintético de merge. Os recibos de escopo e a conclusão integral devem identificar a árvore efetivamente executada.

## Atualização deste ledger

Acrescentar cada rodada com seu próprio snapshot e request imutáveis. Não substituir o FAIL histórico por uma descrição do código corrigido; registrar o novo PASS ao lado da falha superada. Separar as identidades de source, snapshot e árvore final, e não estender o alcance de um recibo a arquivos alterados depois dele. Atualizar o estado de cada aceite somente com evidência correspondente ou uma decisão explícita de escopo.
