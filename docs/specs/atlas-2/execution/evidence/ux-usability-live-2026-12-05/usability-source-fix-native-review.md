# Revisão independente — qualificação nativa da correção de fonte

**Parecer: PASS da regressão técnica nativa, com vínculo de fonte, integridade do artefato e restauração conferidos.**

Revisor: `reconcile_github`. Revisão dos originais já produzidos no CI; nenhum app, teste, build ou typecheck foi reexecutado localmente. Este parecer fecha o gate nativo da continuidade da seção e do foco do leitor, sem ampliar a qualificação para resultados de usabilidade ou aceite visual.

## Execução e fonte

- [Run 47588170591, job 145888023825](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47588170591/job/145888023825): `completed/success`, confirmado pela API do GitHub.
- Runner: **`ed0b1ea203e24397f0d911358c6b5dcdebf656bc`**. O compare remoto confirma um único commit acima de **`25f4bde95a7a076b54f7815506a169dad84e5d4f`**, alterando somente `.ci-run.json`. Produto e spec correspondem ao candidato revisado.
- Configuração efetiva: Linux x64, Chromium, Playwright 1.59.1, bundle de produção, `e2e/playwright.production.config.ts`, um worker, `repeatEach=1`, `retries=0`.
- Runtime: **1 caso aprovado, 0 ignorados, 0 inesperados, 0 flaky**; resultado da tentativa `passed`, `retry=0`, sem erros. Duração total do relatório: 621.021,62 ms, cerca de 10,4 minutos; duração do caso: 585.418 ms. `stability.json`: `clean/admitted`, 1 executado, 1 tentativa e 0 retried.
- Artefato **15961897089**, `playwright-ubuntu-24.04-1`: **16.007.856 bytes**, SHA-256 **`27b063ad282e3daeef7fcc6426de37f2b12fce23d3a18e9c2084bcd814e41403`**. ID, run, SHA do runner, tamanho e digest foram confrontados com a API; tamanho e digest também foram recalculados sobre o ZIP local.

Os originais estão em [native-qualified](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47588170591/artifacts/15961897089), disponível no pacote em `evidence/usability-fix-qualification/native-qualified/`. Os três recibos `atlas-native-*.json` citados na tabela de integridade pertencem a `packages/app-shell/e2e/test-results/orchestra-atlas-native-fin-2f09f-paration-production-channel-chromium/` dentro desse diretório; os demais caminhos da tabela partem da raiz do artefato.

## Continuidade e foco comprovados pelo caso

`atlas-native-t2-preparation.json` registra `state: technical-proof-collected`, `sectionContinuity.state: verified`, `pageErrors: []` e `errors: []`. Todos estes indicadores estão em `true`: `openerRetained`, `focusReturned`, `disclosuresPreserved`, `currentFileKeyboardFocus`, `closedByEscape` e `closedByButton`.

O teste aprovado verificou foco no h3 após Ler arquivo atual e depois da resposta, Escape a partir desse foco, fechamento por botão em outro ciclo e retorno ao mesmo acionador ainda conectado. O recibo guarda posição inicial `{top: 233, left: 0}`. O spec exige desvio máximo de 1 px depois de ambos os fechamentos; esse assert foi concluído, embora o recibo não armazene separadamente a posição final de cada eixo.

As contagens abaixo são **acumuladas na janela monitorada depois da leitura inicial da seção**, não a quantidade de requests de toda a jornada. Renderer: `packages/app-shell/src/orchestra/chapters/atlas/v2/ownership-document.tsx`. Os cinco outros caminhos são registro, `atlas.tsx`, `workspace.tsx`, `workspace-content.tsx` e `model.ts`.

| Fronteira observada | Renderer | Cada outro caminho | Total |
|---|---:|---:|---:|
| Fonte aberta | 0 | 0 | 0 |
| Ler arquivo atual concluído | 1 | 0 | 1 |
| Fechado por Escape | 1 | 0 | 1 |
| Fonte reaberta | 1 | 0 | 1 |
| Fechado por botão | 1 | 0 | 1 |
| Atualizar leitura concluído | 2 | 1 | 7 |

Recontei os sete itens do array original `requests`: correspondem à última linha. Portanto, as voltas de abrir/fechar não acrescentaram leituras da cadeia; a leitura explícita acrescentou somente o renderer; o refresh legítimo releu os seis caminhos esperados.

## Bytes novos e restauração

O recibo marca `refresh.changed=true` e `refresh.restored=true`. A revisão também confrontou bytes independentes do próprio artefato:

- Captura original do renderer: **16.370 bytes**, SHA-256 `e0711fde06e38d6309276ac7020d617f9b19a4ec6b7c945a63cfd20cdaa581f7`, igual a `refresh.before`.
- Acrescentar o comentário literal usado pelo spec àqueles bytes resulta em **16.408 bytes**, SHA-256 `74c5aedf667a15de16b200e5813068b432640ec396ef8e6c02e97b49b771c6e6`, igual a `refresh.after`.
- A leitura posterior `atlas-t2-source-4-ownership-document.tsx.txt` é byte a byte igual à captura original `atlas-section-source-4-ownership-document.tsx.txt`. Isso reforça a restauração além do indicador booleano.
- O registro capturado mantém SHA-256 `abb6807ffd8717978b00cc2b01b8cb02c645d0629a7c4371aedac79e5446fd55`, igual ao valor guardado em `refresh.registryDigest`. O caso aprovado também exige manifesto inalterado durante esse refresh.

Assim, o gate verifica atualização de bytes reais no checkout nativo com registro/manifesto mantidos, seguida de restauração, sem uma resposta de API substituída pelo teste.

## Limpeza e integridade dos recibos

O recibo nativo termina em `completed`; registra `originalStorePreserved`, `trackedSourcesPreserved` e `onlyGeneratedIndexRemoved` como `true`. A camada de avaliação registra preservação do store e das fontes, com `onlyNewProjectionRemoved=true`. O recibo principal informa `native.cleanup: completed`. O processo termina com código 0, sem sinal ou corte de stdio, depois de `cleanup-complete`; a prova de preservação vem dos recibos de limpeza, não apenas desse código de saída.

| Original conferido | SHA-256 |
|---|---|
| `atlas-native-t2-preparation.json` | `26c63fe078831b890b035acb105315d92568d9368901cc5d80da260a0e892108` |
| `atlas-native-receipt.json` | `ce196238d35ac7c49beedab4ef9acd6c5cf852b1078f8f3f14674d4707c303d2` |
| `atlas-native-process-exit.json` | `facf7769adea8829c65ebe2cb36778906dd259c88cbbee58c7be013b34b08d86` |
| `packages/app-shell/e2e/test-results/stability.json` | `be0490e72f412d6f119ffc2755147a2ca9846f08cf4391e0d6d19799951bb741` |
| `test-ci-evidence/request.json` | `96f99043d364133631ef8b81a2b974164d9e22a94855c73c28aecfd15ff9b202` |
| `test-ci-evidence/playwright-runtime.json` | `9950312140572d1f986eec15ce95b7c7db8290bbdd17dd3cb19ee9d1ebf071fa` |
| `test-ci-evidence/playwright-selection.json` | `75003d9d6a21876b94a857715cc3d9637bf05cda2493873d7651637feacd1d09` |

O digest da seleção efetiva coincide com `build.runnerSelectionSha256` no recibo. O arquivo de seleção é uma enumeração anterior à execução; seu contador de casos ainda não executados não substitui os resultados de runtime e estabilidade acima.

## Limites preservados

O cenário mantém os metadados originais **`TECHNICAL_PREPARATION_ONLY`**, **`humanSessions: 0`**, **`humanAcceptance: NOT_GRANTED`** e `humanEvaluationReady: false`. Eles descrevem esta preparação/regressão automatizada; não apagam o aceite visual já concedido pelo proprietário nem substituem ou reclassificam as dez tentativas originais da rodada de usabilidade.

A evidência é de um caso em Chromium/Linux com backend nativo e store de avaliação novo. Não atesta recuperação do store histórico, contagem histórica de C05, desempenho aprovado, outras plataformas ou aprovação de uma nova rodada de usabilidade. Os gates anteriores que falharam continuam preservados. Nenhum original foi alterado por esta revisão.
