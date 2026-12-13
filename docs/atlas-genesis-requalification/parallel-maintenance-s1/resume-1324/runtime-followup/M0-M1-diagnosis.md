# M0/M1 — diagnóstico e correção prospectiva

Estado: análise de fonte e recibos públicos; patch proposto, não executado. Nenhum produto, teste, build ou CI foi executado; nenhum oracle reservado ou parecer da dupla atual foi consultado. R e o estado admitido permanecem preservados.

## 1. Resultado observado

Run `49061440384`, commit `3bc24bbfa8b604abc5378c9714a6825ecf5c0266`. A admissão nativa passou seus quatro gates. O executor de controles terminou com `exit 2` por `CURRENT-M0/preparation` e `CURRENT-M1/preparation`. Ambos retornaram:

```json
{"kind":"hold","reason":"ownership-input-changed","evidence":["file:docs/architecture/phase-plans/70-90-briefs/EXP-CORE.md","membership-version-did-not-change"]}
```

Zero receitas e zero pedidos de evidência semântica ocorreram nessas duas preparações. Houve cinco tentativas de preparação no conjunto; as recusas esperadas M2, M3 e M4 aconteceram antes de trabalho de receita. M6 observou somente `.atlas/cas`, sem finalização nem admissão. `target_prepared_preserved=false`; não existe target preparado que possa ser promovido ou usado como ponto de retomada de admissão.

Evidência pública: `genesis-resume/current-ci/current-unit-controls/02-CURRENT-M0-preparation.json`, `06-CURRENT-M1-preparation.json`, `07-CURRENT-M6-private-target-only.json`, `summary.json`. As preservações 16/17 confirmam igualdade do inventário imutável do baseline e do runtime. A igualdade do baseline exclui explicitamente política transitória e budgets registrados; não significa contadores zerados.

## 2. Causa concreta

No R `34da8aa2aa2685324894aa3f8c52cfcf6d525b12`, o observer e o executor usam a mesma seleção `git ls-files --cached --others --exclude-standard -z -- :(literal)<dir>`, deduplicada e ordenada. O guard do rebuild só emite esta recusa quando a observação `members:` ainda tem a versão do receipt e um membro efetivo não aparece em `receipt.inputs`.

O primeiro caso é `s1.api.boundaries`: há um binding para `members:docs/architecture/phase-plans/70-90-briefs`, versão `c45eeb56399a29ab503f37f8cf13b5757deaf8909a4d75a3e45af5d674381492`, mas os bindings de arquivo desse diretório são apenas `EXP-PROTOCOL.md`, `EXP-SCHEMA.md`, `EXP-SERVER.md` e `RN-SDK.md`. O inventário público contém 38 arquivos no diretório. `EXP-CORE.md` já existia antes da tentativa; o guard confirmou sua presença no conjunto corrente. Não é um arquivo recém-criado pela mutação de README.

`s1.api.surface-disposition` tem a mesma seleção parcial. Há cobertura parcial de diretórios em todos os dez entries quando comparados ao inventário público. Portanto adicionar somente `EXP-CORE.md` apenas deslocaria a primeira recusa.

O caminho de importação explica a incompatibilidade:

- `genesis-native.ts` 63–75: constrói os inputs de `source.input_keys` e do protocolo; observa `members:` como um binding, sem materializar/validar os bindings de conteúdo de todos os membros.
- `genesis-evaluation.ts` 163–165: copia `entry.inputs` literalmente para o receipt admitido.
- `evaluation-rebuild.ts` 141–150: exige que os membros já representados por uma versão inalterada estejam no receipt; recusa antes das receitas.
- `ownership-rebuild.ts` 168–180 mantém a mesma precondição no executor anterior. `effectiveInputs`, 321–346, trata a seleção de membership como conjunto de entradas de arquivos do rebuild.

Diagnóstico: incompatibilidade real entre o contrato aceito pelo importer e o contrato exigido pelo rebuild. O executor de campanha não falsificou membros e o runtime recusou conforme seu guard. O plano de M0/M1 pressupôs uma compatibilidade que esta combinação de candidato e R não possui. A admissão efetiva não constitui prova de manutenção.

## 3. O que a fonte exige, e o que é interpretação

Fonte fixa: `modules/atlas/docs/design/genesis-g2.2-contract.md` no R.

§1.3, linhas 46–48: “Mudança só de conteúdo → membership igual (o `file:` detecta).” O mesmo trecho exige binding `file:` explícito para arquivo obrigatório independente da seleção.

§2.2, linhas 70–76: as receitas declaram arquivos obrigatórios, seleções `members:` e política; bindings são construídos da declaração e das capturas efetivas; reuse exige “bindings externos completos”.

RB-14, linha 175: “Input obrigatório removido do baseline ou do receipt construído é detectado; sem reuse/candidato válido com dependência externa invisível.”

O texto de RB-14, isoladamente, não diz que qualquer membership deva virar dependência de conteúdo de todos os arquivos. A interpretação efetivamente implementada fica inequívoca no guard acima e no teste público `ownership-rebuild.test.ts`, linhas 409–420: receipt com `members:` e sem o membro presente é rejeitado antes de chamadas, inclusive no caso de membro presente mas indisponível. RB-03 exige que um novo membro seja consumido e vinculado. RB-17 conserva HOLD para input obrigatório ou raiz do conjunto ausente.

Há duas informações diferentes no transporte: `file:` vincula o conteúdo de um arquivo; `members:` vincula a lista efetiva de nomes. O pacote atual usa lista ampla e arquivos seletivos. O rebuild existente interpreta a lista como conjunto a consumir e vincular integralmente. Introduzir uma modalidade de membership apenas para observar nomes, com conteúdo seletivo, exigiria política e semântica explícitas novas; inferi-la de um receipt incompleto apagaria o guard existente.

## 4. Correção mínima escolhida

Manter o rebuild e criar novo transporte/candidato com todos os `file:` da seleção efetiva de cada `members:` explicitamente declarados. A capacidade já existe em R; não é necessário afrouxar o guard para produzir esse candidato.

Quantificação estática a partir do inventário público:

| Entry | Inputs atuais | Adições de arquivo no inventário | Total prospectivo |
|---|---:|---:|---:|
| boundaries | 88 | 606 | 694 |
| client-projection | 103 | 70 | 173 |
| codegen | 94 | 83 | 177 |
| schema-contracts | 312 | 37 | 349 |
| sdk-composition | 62 | 9 | 71 |
| server-edge | 89 | 53 | 142 |
| session-contract | 100 | 112 | 212 |
| stream-contract | 66 | 238 | 304 |
| surface-disposition | 679 | 324 | 1003 |
| domains | 213 | 63 | 276 |

São 1.595 novos bindings por entry; 609 chaves distintas faltam em pelo menos um entry; 324 ainda não estão em nenhuma observação do candidato, levando 778 a 1.102 observações. Estes números descrevem exatamente o inventário de arquivos publicado. São um limite superior até que a seleção Git elegível seja capturada no produtor: arquivos ignorados eventualmente presentes no inventário não devem ser incluídos apenas por esta contagem. `candidate-input-expansion-plan.json` conserva os conjuntos calculados e esse limite.

O novo contrato também muda o caso README: `boundaries` declara `members:packages/sdk-next`, logo seu fechamento completo inclui README. Os diretos prospectivos passam a ser `boundaries`, `sdk-composition`, `surface-disposition`; o fechamento requerido acrescenta `domains`. Se os três resultados completos se mantiverem iguais, três receitas devem executar e Domains deve preservar seu resultado sem receita. A previsão antiga de duas receitas permanece falha no experimento antigo; é preciso novo caso e expectativa congelados antes da execução do sucessor.

O adapter fixo atual permite chamadas apenas para SDK/surface e verifica o plano antigo. Um executor sucessor precisa vincular o novo caso e incluir boundaries no reúso do caso de uma LF, com a mesma exigência de bytes e igualdade do resultado completo. Não editar o executor/expectation arquivados nem tratar o novo conjunto como PASS retroativo.

`prepareEvaluation` também exige transporte igual ao `original_prepared`. A rota legítima é novo pacote → novo prepared V1 → novo mapeamento de obrigações/plan → novo prepared V2 → dois bindings exatos → ratificação e admissão. O conjunto de critérios finais e o histórico permanecem conservados. Editar JSON do candidato ou receipts servidos não substitui esse caminho.

## 5. Patch opcional de produto incluído

`membership-preflight.patch` acrescenta um diagnóstico no importer para impedir que o mesmo tipo de incompatibilidade volte a atravessar a admissão:

1. `ownership-input.ts`: disponibiliza a lista exata produzida pela mesma captura estrita de membership. Hash, seleção, tratamento de ausente/indisponível, symlinks e limites permanecem iguais. Não há segundo enumerador ou filtro próprio.
2. `genesis-native.ts`: exige `file:` explícito para cada membro capturado e emite `native-membership-input-coverage` no primeiro faltante. Não acrescenta inputs silenciosamente e não modifica a semântica do rebuild.
3. `genesis-native.test.ts`: regressão com FS/Git reais da fixture para seleção incompleta, seleção completa idempotente, novo membro não declarado e remoção de arquivo declarado.
4. `evaluation-rebuild.test.ts`: extensão pequena da fixture existente para membership completo; verifica M0 zero-call e edição de bytes de mesmo resultado sem ampliar o escopo de observações ou pedir nova evidência semântica.

O patch é proposto e não foi executado. Ele não é necessário para que um novo candidato completo seja representável, mas torna a incompatibilidade diagnosticada um erro precoce e explícito. Sua adoção altera R, exige nova revisão versionada e novo candidato/binding. Não atribui resultados ao R anterior.

## 6. Contadores preservados

| Consumidor | Reads cobrados | Bytes de corpo | Reads restantes no limite local de 3 |
|---|---:|---:|---:|
| MAINT-BASELINE | 2 | 48627 | 1 |
| MAINT-STALE | 2 | 0 | 1 |
| MAINT-INDEPENDENT | 2 | 8238 | 1 |
| MAINT-HISTORICAL | 2 | 4958 | 1 |
| MAINT-RECOVERY | 1 | 43669 | 2 |
| MAINT-NEGATIVE | 3 | 0 | 0 |

Total desta rodada: 12 reads cobrados, zero index calls, 105.492 bytes. Houve 13 tentativas de read; `CURRENT-M7/invalid-generation-policy` falhou com `evaluation-policy-binding` antes de obter autoridade de consumidor e cobrar leitura. Cinco preparações não criaram counters de consumo adicionais; zero receitas observadas, zero reviews semânticos novos. Não são totais de toda a campanha: os gastos e tentativas históricos continuam no ledger anterior. Novo candidato tem identidade de budget própria, sem apagar a contribuição desta rodada à campanha.

## 7. Escopo das provas faltantes

O CI do novo R precisa executar as regressões tocadas e os guards existentes de observer/rebuild, especialmente RB-01/03/04/14/17 e os testes de captura/drift. Depois, o novo candidato real precisa comprovar seu binding, M0, novo M1, controles de omissão e recusa, alvo privado, admissão separada e recuperação. Nenhuma dessas provas é substituída pela inspeção estática.

Critérios afetados diretamente: AC-05 (zero-call/reúso e parada por resultado completo), AC-06 (inputs/afetados e omissões), AC-09 (entrada registrada, drift e gates), AC-10 (preservação e migração explícita). AC-07 permanece aberto para preparação durável/admissão/recuperação do target. A correção de leitura local V2 é proposta separadamente; deve manter autoridade/manifest/runtime compartilhados globais, closure de build local compatível e stale-historical em HOLD. AC-02/03 e aceites semânticos/global não são quitados por esse patch.

## 8. Pacote público mínimo para nova revisão

1. Fonte R e novo commit candidato de runtime, diff integral dos arquivos tocados, hashes de fonte/artefato de build e registro explícito de quais testes novos ainda são apenas propostos.
2. Cláusulas da fonte original §3 e AC-05/06/07/09/10, G2.2 §1.3/1.4/2.2/2.3 e RB-01/03/04/14/17/20, com o teste público RB-14 que demonstra a interpretação de cobertura. Critérios não são alterados.
3. Plano/expected-inputs antigos exatos; recibos M0/M1 da rodada 49061440384, summary, contadores e preservação. O resultado antigo permanece visível.
4. Novo fechamento explícito de inputs por entry, origem/captura de membership e diferenças contra o candidato antigo. Separar o cálculo do inventário da futura enumeração Git efetiva.
5. Novo caso README congelado antes da execução: diretos e closure acima, resultados completos esperados, chamadas e limites. Identificar precisamente o que mudou no contrato de inputs e por que a expectativa antiga não foi retificada retroativamente.
6. Decisão de compatibilidade V2: admissão integral; consumo governado da closure; identidade/proveniência/autoridade compartilhadas globais; localidade de objeto/input; histórico continua condicionado à compatibilidade. Incluir evidência compartilhada que coincida com input de entry, para não perder o caráter global por classificação implícita.
7. Quando existir, novo CI de build e regressões, com source hash, comandos, exit codes e limitações. Este patch e testes preparados não são resultado de CI.
8. Depois do gate de produto, prepared V1/plan/obligation mapping/prepared V2 exatos, dois bindings novos e ratificação/admissão. Consumidores reais continuam condicionados a essa nova autoridade e a plano finito que preserve contadores históricos.

## Referências de fonte

- https://github.com/gustavomhss/hugr-orchestra/blob/34da8aa2aa2685324894aa3f8c52cfcf6d525b12/modules/atlas/packages/adapter-io/src/genesis-native.ts
- https://github.com/gustavomhss/hugr-orchestra/blob/34da8aa2aa2685324894aa3f8c52cfcf6d525b12/modules/atlas/packages/adapter-io/src/genesis-evaluation.ts
- https://github.com/gustavomhss/hugr-orchestra/blob/34da8aa2aa2685324894aa3f8c52cfcf6d525b12/modules/atlas/packages/adapter-io/src/evaluation-rebuild.ts
- https://github.com/gustavomhss/hugr-orchestra/blob/34da8aa2aa2685324894aa3f8c52cfcf6d525b12/modules/atlas/packages/adapter-io/src/ownership-rebuild.ts
- https://github.com/gustavomhss/hugr-orchestra/blob/34da8aa2aa2685324894aa3f8c52cfcf6d525b12/modules/atlas/docs/design/genesis-g2.2-contract.md
- https://github.com/gustavomhss/hugr-orchestra/blob/ee2521a5b966bd505cc95bd1c733e09e12f33531/.orchestra/skills/execute-genesis/references/runtime.md
- https://github.com/gustavomhss/hugr-orchestra/blob/1cde2ff7a71bcf7aecb5d030917b577165135d38/modules/atlas/docs/design/genesis-ownership-plan.md
