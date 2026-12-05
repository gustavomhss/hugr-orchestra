# C6 — qualificação nativa em Linux

**PASS: 3 casos aprovados, zero falhas, zero skips de execução, zero flaky e zero retries.** O job de testes e o job de limpeza terminaram com sucesso. Este resultado pertence somente à lane nativa C6; não altera os resultados das demais lanes nem concede aceitação dos cinco perfis.

## Proveniência

| Item | Valor |
|---|---|
| Repositório | `gustavomhss/hugr-orchestra` |
| Fonte do produto | `168e818b7be9ce0ecef67f03d2bfde4b3f498956` |
| Árvore do produto | `5becbddbed0fcb0fc1527e2fbf898f375cd2e4f6` |
| Snapshot de execução | `61e90dc3e61b07e2ebb862debbf9880164fb41ad` |
| Árvore do snapshot | `ce144660223722b67d8c55f5a23823373e491914` |
| Run | [47469483697](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47469483697), primeira tentativa, evento push |
| Job Linux | `145514320275`, Ubuntu 24.04, success |
| Job de limpeza | `145517990860`, success |
| Artefato | `15912015908`, `playwright-ubuntu-24.04-1` |
| ZIP | `24.199.421` bytes, 159 arquivos extraídos |
| SHA-256 do ZIP | `1f8a07078d91c0f0d94c9bf290c51b574ad4c8119833bc4890679677cb3082e3` |

O digest SHA-256 e o tamanho do ZIP coincidem com os metadados do GitHub. A extração recusou caminhos absolutos, travessia de diretórios e symlinks. Cada arquivo extraído foi novamente comparado ao índice de integridade. O ZIP integral foi preservado, inclusive os 18 PNGs originais e suas duplicatas de anexos/relatório, sem executar código do artefato.

O checkout do log, o commit do runtime e o identificador de fonte do stability apontam para o snapshot acima. O compare remoto registra apenas a adição de `.ci-run.json` entre a fonte do produto e o snapshot. O pedido canônico seleciona exatamente os três arquivos registrados abaixo, com configuração de produção.

## Execução efetiva

| Spec | Resultado | Tentativas | Retry |
|---|---|---:|---:|
| `atlas-native-finding.spec.ts` | passed | 1 | 0 |
| `atlas-native-project-switch.spec.ts` | passed | 1 | 0 |
| `atlas-ownership-native.spec.ts` | passed | 1 | 0 |

O runtime registra Chromium, bundle production, um worker, repeatEach 1 e retries 0. O stability está `clean`, `admitted: true`, com executed 3, attempts 3, skipped 0, flaky 0 e retried 0. Os três placeholders `skipped` do relatório de seleção são entradas de listagem, não testes pulados durante a execução. O rótulo `shard: local` pertence ao reporter; os testes foram executados em GitHub Actions Linux.

## Comprovantes funcionais

**Escrita e recuperação de responsabilidades.** A interface enviou uma preparação e uma execução nativas para o destino `worktree`, sem iniciar sessão. O recibo materialized contém três destinos: `SKILL.md`, `OWN-COVERAGE.json` e `OWN-SNAPSHOT.json`. O teste compara o conteúdo gravado à prévia e o readback nativo aos hashes de escrita. A conferência dos dados do artefato confirmou a igualdade dos hashes de readback registrados.

Depois de uma edição de controle explícita em um arquivo, a abertura em novo contexto de navegador preservou o conteúdo, tamanho, inode e modifiedMs de todos os arquivos. O reinício gracioso do processo preservou pedido, prévia e recibo, sem reseed e com zero novas preparações ou execuções. Descartar a prévia histórica não alterou os arquivos e também não fez novas chamadas prepare/execute. O mesmo operationId foi mantido em todas essas etapas.

**Destinos e identidade completos.** O caso nativo aprovado abre e fecha por Enter os destinos do recibo, confere os nomes acessíveis e o texto integral, verifica foco dos controles de cópia de caminhos e exige viewport ratio 1 para o caminho e o operationId. Isso é repetido nos estados inicial, recuperação de navegador e recuperação após reinício. Esta lane não faz roundtrip da área de transferência. A imagem final R57 mantém esses detalhes fechados, portanto não serve como medição do tamanho de fonte do conteúdo expandido.

**Troca de projeto.** Uma resposta nativa tardia do projeto anterior, bloqueada com `preparation-unavailable`, não substituiu o projeto escolhido, seu manifesto, sua prévia nem a navegação. O segundo projeto recebeu zero execute; não foram gerados arquivos. O controle temporário de preparação foi restaurado, os dois servidores foram fechados e não houve pageErrors.

**Leitura OWN nativa fria.** A resposta real foi `ok`, com `readRefusal: null` no escopo `packages/app-shell/src/orchestra/chapters/atlas`. Não há responsável declarado, invariantes, gotchas, memória ou relações nessa resposta. Há conteúdos da árvore e ponteiros de drill; o pack inteiro não é vazio. A tela mostra essas ausências sem inventar regras. O disclosure “Origem do documento” foi aberto e fechado com Enter, e a unidade integral foi conferida. O percurso completo contém também ações de ponteiro e não é apresentado como uma jornada somente de teclado.

**Finalidade e implementação da seção.** A ausência de finalidade em C01 é exibida como “Finalidade não registrada”; a fonte permanece investigável. O caminho de implementação termina em `ownership-document.tsx`, com três relações `depends-on` atravessadas. O comprovante registra imports e usos JSX/calls da árvore atual selecionada. Isso não atesta a revisão histórica, o bundle em execução ou uma cadeia de chamadas do backend.

## Comparação independente dos seis arquivos da seção

Os seis conteúdos capturados são idênticos byte a byte às fontes independentes. Quatro foram comparados ao frozen C6. Os dois ausentes no frozen foram recuperados pelo MCP do GitHub no snapshot exato e comparados aos arquivos do artefato.

| Arquivo | Bytes | SHA-256 | Fonte independente |
|---|---:|---|---|
| `chapter-route.tsx` | 7484 | `abb6807ffd8717978b00cc2b01b8cb02c645d0629a7c4371aedac79e5446fd55` | MCP, snapshot exato |
| `atlas.tsx` | 13347 | `a7d8568b7c10a61f9480dd18d65c4b4155bd74b2f92db2e178397dda044b7057` | MCP, snapshot exato |
| `v2/workspace.tsx` | 35081 | `005683c761f8f63e7a750f623057f958d1850f91a9d146bdd9053e4fa7da7008` | frozen C6 |
| `v2/workspace-content.tsx` | 19831 | `6237578a8c5196b5a29a6f0b0ff036a556645501d8b9d5b5239559211ae9294c` | frozen C6 |
| `v2/ownership-document.tsx` | 16465 | `c8defc2f607786d01fdafabbb6417b0119ea04d104c53355188342df3bbd8fdf` | frozen C6 |
| `v2/model.ts` | 13756 | `ee5f22632d7cce51d31cb213ddacf8dece752b2161b50b3dac1afd83b35a0243` | frozen C6 |

Os caminhos completos, Git blob IDs e referências locais estão em `source-content-integrity.json`. Os cinco arquivos atravessados pela navegação também coincidem com as capturas independentes da seção.

## Evidências preservadas

- `receipt.json`: resumo estruturado completo, identidade do pedido e resultado por caso.
- `run-raw.json`, `jobs-raw.json`, `artifacts-raw.json`: respostas MCP originais; versões normalizadas correspondentes ao lado.
- `source-compare.json`: delta remoto de produto para snapshot.
- `job-145514320275.log` e `job-145517990860-cleanup.log`: logs integrais, bytes UTF-8 exatos do MCP; hashes em `log-integrity.json`.
- `c6-native-15912015908.zip` e `artifact-integrity.json`: ZIP integral, digest GitHub e hashes dos 159 arquivos extraídos.
- `original-png-index.json`: 18 capturas originais, dimensões e hashes.
- `priority-captures.json`: correspondência atual de R57 e R84–87 sem sobrescrever a galeria anterior.
- `technical-checks.json`: 247 verificações de consistência dos dados salvos, todas aprovadas. São verificações de artefato, não 247 testes do produto.
- `status-final.json`: estado final dos dois jobs e contagem real do runtime.
- `visual-review.md`: leitura visual delimitada das seis capturas inspecionadas.

## Limites

A execução usa dados nativos ou corpora derivados isolados; não usa o store de produção nem o Desktop instalado. T1 e T2 continuam sem resultado ou tempo individual verificável de participante. Duração automática não é tempo de tarefa dos cinco perfis. O estímulo mascarado continua pendente de sua revisão específica.

A limpeza nativa confirmou preservação do store original e das fontes rastreadas, removendo apenas a projeção nova. Ambos os servidores da troca de projeto, o host de escrita e o job de limpeza terminaram. O setup dos binários Omni e do nonce passou; esta lane não afirma uma qualificação separada do controle positivo Omni.

Nenhum produto, teste, build, typecheck, generator ou browser foi executado localmente durante a qualificação. Foram usados metadados e downloads pelo MCP, além de leitura, hashes, extração de dados e inspeção das imagens locais.
