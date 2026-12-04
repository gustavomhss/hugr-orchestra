# Atlas 2.0 — fechamento das jornadas e da leitura Desktop

Data de trabalho: **2026-12-04**, America/Sao_Paulo. Continuação da sessão
`k8k8k8`, autorizada pelo responsável com agentes em paralelo. O recorte é o
fechamento técnico do redesenho já contratado. C05 e engenharia de performance
permanecem encerrados.

**Qualificação funcional concluída:** 41/41 jornadas de UI, dois percursos
nativos e tipos de sete pacotes passaram em GitHub Actions Linux na fonte
`e3c461cf1f5ccd40c8b4980f702664f4dec805a0`. Os guards passaram tanto no
incremental quanto contra `dev`. A inspeção visual e a publicação do checkpoint
estão registradas no [recibo de fechamento](evidence/ux-closeout/qualification.json).
Esses resultados não concedem aceite visual do responsável nem aceite humano.

## O que foi fechado

O ponto de partida remoto foi `atlas-ux-redesign` em `0a4c8a50`, contendo a
[continuidade da execução e integração nativa](UX-EXECUTION-CONTINUITY.md).
O incremental [#1872](https://github.com/gustavomhss/hugr-orchestra/pull/1872)
estava em `0879adac`, com 38/38 jornadas e tipos aprovados, mas descrição e
checkpoint desatualizados. A retomada reconciliou esses resultados antes de
alterar o produto.

### Origem de Memória e estado atual das operações

O incremental preserva a consulta de Memória durante a passagem por Atividade
e pelo histórico do navegador, abre o checkpoint solicitado sem conservar a
retomada de outro registro e mantém a intenção real de início quando o resultado
da operação é incerto. Uma falha de consulta continua visível e pode ser repetida
sem repetir uma execução. Quando Atividade informa uma entrega confirmada, o
painel consulta o recibo atualizado do host. Uma consulta iniciada antes da
admissão não é convertida em erro de restauração de um recibo posterior.

A revisão independente encontrou mais uma entrada para o primeiro problema:
uma retomada histórica aberta por Atividade podia restaurar a entrada correta
sem que a URL tivesse `hostKind=resume`, ou com uma origem antiga na URL. Ao
abrir outro checkpoint, a decisão de conservar o painel usava esse parâmetro,
em vez da preparação efetivamente restaurada.

O [baseline negativo](evidence/ux-closeout/historical-resume-baseline.json)
acrescentou apenas dois casos ao produto `0879adac`. Ambos chegaram à seleção
do novo checkpoint e falharam porque ainda havia um painel da retomada anterior:
esperado zero, observado um. As asserções posteriores de retorno pelo histórico
e ausência de POST não foram alcançadas nesse negativo.

A correção passa a entrada validada da preparação para Memória e Atividade.
Assim, a origem efetiva decide se a retomada precisa ser desvinculada. O painel
anterior sai ao mudar de checkpoint; voltar pelo histórico recupera a operação
e o conteúdo originais. Os dois casos completos passaram na rodada final, sem
POST de preparação ou execução. Contexto e Ownership conservam suas identidades
próprias; não há reescrita assíncrona da URL para fabricar a origem.

### Hierarquia de leitura

O acabamento usa os tokens existentes do Orchestra. A seleção de agente, as
abas de memória de projeto/tarefa e os campos do checkpoint têm hierarquia mais
clara. Os recibos agrupam estado, ação e identidades. Na largura útil reduzida
pela prévia, Ownership move as ações para baixo do escopo, mantendo o caminho
e o seletor legíveis. Textos longos e etapas da preparação se adaptam ao painel.

O antigo contato visual entre estado de materialização e botão já estava
resolvido no baseline de #1872; não é contabilizado novamente. A Biblioteca
recebeu capturas do índice, busca, observação e fonte, incluindo a fonte em
390 px. Essas capturas fecham uma lacuna de evidência: as imagens anteriores
de Genesis mostravam a área de Operação, não a Biblioteca.

A jornada inglesa remove as preferências de idioma atuais e antigas, mantém
o navegador em `pt-BR` e exige `html lang=en`. Isso comprova o inglês padrão do
produto, sem gravar uma preferência inglesa na fixture. O conteúdo registrado
na fixture conserva seu idioma original. A jornada cobre Memória, checkpoint,
prévia de Ownership e Atividade em 1440 × 900, tema escuro, sem executar a prévia.

A revisão de agentes abriu 20 PNGs finais originais, incluindo 11 comparáveis
ao baseline, cinco da Biblioteca e quatro da jornada inglesa. O root abriu
independentemente cinco desses mesmos arquivos, sem contá-los novamente.
Não foi encontrado defeito novo de contenção ou hierarquia no recorte. Os 13
PNGs do harness têm geometria serializada; os sete de Genesis/Biblioteca têm
inspeção visual e jornada aprovada, sem geometria por PNG. A fonte em 390 px
usa rolagem explícita do teste e não comprova posicionamento automático.

As [capturas e decisões visuais](evidence/ux-closeout/VISUAL-REVIEW.md) estão
preservadas com os originais. O [índice das evidências](evidence/ux-closeout/README.md)
permite abrir cada tela, os recibos nativos e a composição sem baixar os ZIPs.

## Qualificação e fonte

| Identidade | SHA | Alcance |
| --- | --- | --- |
| Produto anterior do incremental | `0879adac6b0d6b8b4483a8461bb5add5e9e39067` | 38/38 anteriores; não qualifica os acréscimos desta rodada. |
| Baseline da retomada histórica | `aff7ccce90ba31d6692c015cb65aff9018854201` | Somente dois testes novos; produto anterior preservado. |
| Correção da origem restaurada | `2c5b2fa52954aa81e1cb473817145ed79574338a` | Entrada efetiva da preparação conduz a desvinculação. |
| Composição final | `e3c461cf1f5ccd40c8b4980f702664f4dec805a0` | Correção, estilos, Biblioteca, inglês e provas nativas. |
| Tree da composição final | `8be199835a70451ec90258b6b8a485b7f0871ef9` | Igualdade exata com a composição local revisada. |

Cada snapshot executado é filho direto da fonte declarada e acrescenta somente
`.ci-run.json`. Requests, trees e fontes estão no recibo de fechamento. A
publicação usou objetos Git e avanço de refs com SHA esperado, sem force-push.
Nenhum teste, build, typecheck ou benchmark de produto foi executado localmente.

| Gate | Snapshot / run | Resultado |
| --- | --- | --- |
| Baseline histórico | `46b7f3ed` · [47362950587](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47362950587) | Duas falhas esperadas no painel antigo; uma tentativa por caso. |
| UI final | `6ed65583` · [47364920885](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47364920885) | 41/41, zero skip, flaky ou retry; cleanup aprovado. |
| UI → HttpApi nativa | `9de648a5` · [47364927756](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47364927756) | 2/2, zero skip, flaky ou retry; quatro processos encerrados e temporários removidos. |
| Tipos combinados | `e6c1913f` · [47364935554](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47364935554) | Schema, Core, Client, Server, app-shell, session-ui e ui; inclui tipos de E2E. |
| Guards incremental | [47364897541](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47364897541) | 78 regras, 26 caminhos, zero gates/erros, um aviso de timeout de teste. |
| Guards contra dev | [47365445701](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47365445701) | 78 regras, 1.238 caminhos, zero gates/erros, 184 avisos discriminados no recibo. |

Os Atlas guards passaram somente a detecção: nenhum caminho ancorado em Own
mudou, e a execução funcional foi dispensada. Isso não é contado como uma prova
nativa. O [recibo de tipos e guards](evidence/ux-closeout/types-guards.json)
preserva essa distinção e os merges sintéticos efetivamente executados.

O UI41 reúne 40 casos com respostas controladas e uma navegação com leitura
nativa sobre corpus derivado. Os dois percursos UI → HttpApi real são a rodada
nativa separada. Nenhum desses corpora é o acervo vivo do responsável. O relatório
de seleção lista testes antes da execução; as contagens acima vêm do relatório
de runtime e de estabilidade, não do relatório de seleção.

## Duas lacunas nativas encerradas

### Recibo persistido após reinício normal

O percurso original grava três arquivos locais uma vez, recupera o recibo em
outro contexto do navegador e preserva uma edição posterior feita pelo teste.
A extensão encerra normalmente o host, inicia outro PID no mesmo origin e
reabre o mesmo SQLite, diretório de dados, corpus e journal. Não há nova emissão,
declaração ou semeadura de dados.

O processo reaberto registra zero preparações, zero execuções, uma leitura de
operação, uma leitura de Atividade e zero mutações de sessão. Intenção, prévia,
recibo e hashes do journal permanecem iguais. Bytes, SHA-256, inode e mtime dos
três arquivos também permanecem iguais após a edição de controle.

Essa prova qualifica **um reinício normal de host isolado**. Não qualifica crash,
perda de energia, reinstalação ou o Desktop instalado. A recusa da primeira
admissão continua diferente de um recibo persistido: seu draft local é recuperável
apenas enquanto o workspace permanece no mesmo documento; reload pode perdê-lo.
Essa limitação declarada não foi alterada nem convertida em nova funcionalidade.

### Outro projeto e servidor durante uma resposta antiga

O segundo percurso usa dois hosts HTTP reais, com processos, corpora, projetos,
contextos e manifestos distintos. A prévia de A é preparada pela UI. O teste
retira temporariamente apenas o JSON dessa preparação no temporário isolado,
obtém do handler nativo a recusa `preparation-unavailable`, restaura o JSON com
hash conferido e retém a entrega da resposta. Status, headers e corpo são os
recebidos do host.

O seletor real do shell muda para B, que prepara sua própria prévia. Quando a
resposta de A é liberada, B conserva projeto, manifesto, URL e preparação. Não
há navegação completa do documento, erro de A introduzido em B, execução em B,
sessão criada ou arquivo gerado em qualquer projeto. Todos os hosts encerram
com exit code zero e todos os temporários são removidos.

## Integração pronta para revisão

O `dev` observado em `ac4f726cc3e2157615347f20d0c49b3b79126645`, o produto R36
`3244dda7` e o antigo HEAD de [#1836](https://github.com/gustavomhss/hugr-orchestra/pull/1836),
`b612c570`, já são ancestrais do candidato. Não há commit faltante de `dev` nem
conflito novo de conteúdo. A branch do draft #1836 foi avançada por fast-forward
para a composição final e recebeu uma descrição atualizada. O PR continua draft.

A [prova de composição](evidence/ux-closeout/integration.json) compara objetos
Git, com histórico completo. Antes do checkpoint documental, há 1.238 caminhos
diferentes de `dev`: 916 em docs e 322 fora de docs. Destes, 246 são idênticos
ao produto R36; 75 caminhos posteriores estão em app-shell e o outro é bun.lock,
com a atualização de cross-spawn herdada de dev. Entre os caminhos alterados
pelo candidato em relação ao dev atual, não há novo delta Atlas backend,
Schema ou Server após R36 que exija repetir a qualificação histórica inteira.

As provas históricas de backend conservam seus próprios SHAs e resultados. A
suíte completa histórica teve 91 jobs verdes e sete falhas; os problemas foram
tratados por gates específicos. Não se declara suíte completa verde no SHA
atual. Esta rodada não repete a coleta de 306 observações nem reabre otimização.

## O que ainda depende do ambiente ou do responsável

| Item | Estado concreto |
| --- | --- |
| Acabamento visual do responsável | **NOT_ACCEPTED** até revisão do responsável. Inspeção de agentes é registrada separadamente. |
| Desktop instalado e dados efetivos | A tentativa atual em `http://localhost:3000` retornou **ERR_CONNECTION_REFUSED**. A instância não foi iniciada, parada, reiniciada ou substituída. |
| Avaliação humana AT2-UX-FIND | **0/5**. Mantém duas tarefas, cinco pessoas, pelo menos quatro sucessos por tarefa em até 240 s, sem orientação e com objeto/evidência corretos. |
| Performance | Engenharia **CLOSED**, resultado **NOT_CERTIFIED**. Mapa p95 3.459,1 ms para 2.000 ms; seleção 402,1 ms para 100 ms; meta e desvios continuam pendentes de aceite. |
| C05 | **CLOSED**. Nenhuma nova busca histórica ou pedido de store. |
| Merge em dev, release e deploy | Dependem da autorização explícita prevista no handoff. Nenhum desses atos foi executado nesta rodada. |

O aceite global continua **NOT_GRANTED**. A pendência é de validação no ambiente,
aceite e autorização de integração; os percursos técnicos delimitados acima têm
fonte, execução e limites próprios.
