# Atlas — continuidade de usabilidade U1–U5

Data: **2026-12-04**, America/Sao_Paulo. Incremento no [PR #1879](https://github.com/gustavomhss/hugr-orchestra/pull/1879), sobre `dev` em `96fe21904e381a4b5a15b5bd792ffb08dd0d02ae`, que já contém os PRs #1877 e #1878. A fonte de produto final é `e3b0050a2fa32ab67408840557eb6129f59c5253`.

Antes da integração, `dev` avançou até `437d3efb8c59afb096697fde32c97ffec1814d35` com duas correções na automação de publicação do Omni. A composição preserva seus blobs integralmente, sem sobreposição com os 59 caminhos do Atlas. O [recibo de composição](evidence/ux-usability/integration-composition.json) registra a igualdade das árvores obtidas pelas duas direções, o escopo da revisão e os guards anteriores. A fonte de produto e suas qualificações permanecem as identificadas acima; os guards da composição e o merge efetivo ficam registrados no PR.

Este incremento implementa os cinco refinamentos da [revisão visual anterior](evidence/ux-refinement/final-review/02-nova-revisao-visual-2026-12-04.md). Os critérios de compreensão por uma pessoa nova continuam dependendo de avaliação humana. A implementação, a qualificação automatizada e a inspeção de imagens são registradas separadamente.

## O que mudou

| Observação | Comportamento implementado | Verificação delimitada |
| --- | --- | --- |
| **U1 — controles antes do conteúdo no celular** | A navegação estreita mostra a seção atual e abre os destinos existentes. Memória mostra o agente atual com a ação **Trocar**, mantendo projeto/tarefa visíveis. Atividade recolhe os filtros e informa **Nenhum filtro ativo** ou a contagem ativa. | Enter, Escape, foco, seleção de agente, preservação da URL e contagens de filtros. A primeira ação de Atividade é medida antes da rolagem e da captura. |
| **U2 — próxima ação pouco evidente na preparação** | **Ver próxima ação** leva à área de ação existente e transfere o foco. A recusa restaurada fica junto dessa área. O corpo do painel conserva sua altura delimitada no celular, mantendo cabeçalho e fechamento acessíveis. | Preparação inicial, revisão, prévia reaberta, recusa reaberta, resultado incerto e bloqueado. O atalho não envia preparação ou execução e preserva os controles desabilitados. |
| **U3 — alcance do descarte após confirmação** | A nota junto a **Descartar prévia** explica que arquivos já gravados permanecem, ou que a sessão criada não será excluída nem interrompida. A descrição acessível acompanha o grupo de descarte. | Os dois textos aparecem nos estados correspondentes. O percurso nativo descarta uma prévia confirmada após reinício e compara os três arquivos com o estado que inclui a edição de controle. |
| **U4 — vocabulário técnico nos rótulos principais** | 24 chaves existentes em EN/PT priorizam finalidade: **Responsabilidades**, condições a preservar, arquivos gravados no projeto e **Verificar e continuar operação**. O significado humano precede T0/T1/T2. | Jornadas em português e inglês; revisão de terminologia com fontes identificadas. Códigos de origem, caminhos e campos dos contratos continuam identificáveis. |
| **U5 — breadcrumb truncado** | O breadcrumb mostra seção e nome legível do escopo. Os detalhes mantêm o caminho completo do escopo, separado do alvo do contexto. | Em 390 e 1440 px, o cenário usa escopo e alvo distintos e preserva suas identidades. |

As [decisões de linguagem](evidence/ux-usability/copy-decisions.json) registram os pares anteriores e implementados, as justificativas e as fontes consultadas. A expressão **Verificar e continuar operação** mantém explícita a possibilidade de prosseguir um trabalho pendente; a ação não foi descrita como mera consulta. O estado de zero filtros possui texto próprio, sem alterar a pluralização global do produto.

## Falha encontrada e corrigida durante a qualificação

A [primeira rodada de UI](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47444148457), na fonte `02b894b825caf5f962f161528f79fc1a3831744a`, passou **45 de 46 jornadas**. A única falha ocorreu ao reabrir uma prévia longa em 390 px: o atalho transferia o foco, mas o botão de gravação permanecia fora da área visível.

O novo atalho tentava rolar o corpo do painel, enquanto uma regra móvel existente removia o limite de altura desse corpo. O trace registrou foco aprovado e ausência de deslocamento até a ação. A correção remove **uma única regra de CSS**, permitindo ao corpo respeitar o limite já calculado para a área disponível. A asserção de visibilidade que detectou a falha foi mantida.

O [diagnóstico U2](evidence/ux-usability/U2-CI-DIAGNOSIS.md), o [recibo inicial](evidence/ux-usability/qualification.initial.json) e a captura incompleta preservam esse resultado. A [linhagem das fontes](evidence/ux-usability/source-lineage.json) identifica a exclusão e os snapshots de CI; cada lane de qualificação acrescenta somente seu pedido `.ci-run.json`. O coletor temporário de paletas acrescenta também seu próprio arquivo de coleta, fora da branch de produto.

## Qualificação

A rodada final de UI passou **46 de 46 jornadas**, sem retries. Os resultados abaixo mantêm a fonte e o alcance de cada evidência.

| Verificação | Resultado | Fonte e alcance |
| --- | --- | --- |
| UI | **46 aprovadas, 0 falhas**, sem retries: [run 47445903619](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47445903619) | Snapshot `a513d6712b5e912aeffdb18e7f50bcb91c9e6e95`, derivado de `e3b005…`. Seleção finita de 19 specs Atlas, com 46 jornadas. |
| Paletas | **16 aprovados, 0 falhas**: [run 47445909085](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47445909085) | Fonte `e3b005…`; inclui paridade exata com o gerador e as verificações de contraste existentes. |
| Nativos | **2 aprovados**, sem retries: [run 47444152487](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47444152487) | Fonte `02b894…`, 1440 px. Reutilização delimitada abaixo; não se declara uma nova execução em `e3b005…`. |
| Tipos | **1 teste combinado aprovado**, sete pacotes: [run 47444158052](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47444158052) | Fonte `02b894…`; os arquivos TypeScript e as configurações permanecem iguais. |
| Guards da fonte | **78 regras, 32 caminhos, sem gate, aviso ou erro**: [run 47445847172](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47445847172) | Head `e3b005…`, base `96fe219…`. O PR registra também os guards da documentação final e o resultado da integração. |
| Atlas Own guard | Detecção **NO_OP**: [run 47445847313](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47445847313) | Nenhum caminho ancorado por Own mudou. Build e execução do contrato ficaram **skipped**; não são prova funcional adicional. |

A execução de produto ocorreu em GitHub Actions Linux. O [recibo final](evidence/ux-usability/qualification.json) associa resultados, snapshots, artifacts e limites. Não se declara a suíte inteira do monorepo aprovada.

### Reutilização dos resultados anteriores

Entre `02b894…` e `e3b005…` há apenas a exclusão de CSS dentro da regra de contêiner de até 700 px. TypeScript, handlers nativos, testes e configurações não mudaram. Por isso, o resultado de tipos permanece aplicável aos mesmos arquivos, e os dois percursos nativos de 1440 px preservam seu alcance desktop, fora da regra alterada. A nova qualificação de UI cobre a alteração móvel. Essa reutilização não cria uma execução nativa móvel nem uma validação do Desktop instalado.

O [recibo nativo](evidence/ux-usability/native.json) registra descarte da prévia com o mesmo identificador de operação e preservação de bytes, SHA-256, inode e data de modificação dos três arquivos, inclusive a edição de controle. Não houve nova preparação, execução ou alteração de sessão nessa etapa. O segundo percurso preservou o projeto selecionado diante de uma recusa tardia real do servidor anterior.

### Geração de paletas

A [geração final](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47445915688) verificou os quatro hashes de CSS e retornou **sete arquivos, com zero diferenças** contra os blobs publicados. O [recibo da geração](evidence/ux-usability/palette-generation.json) mantém os hashes de entrada e saída. O coletor é registrado separadamente dos [16 testes de qualificação](evidence/ux-usability/palette-qualification.json).

## Inspeção visual

A [revisão independente](evidence/ux-usability/VISUAL-REVIEW.md) abriu **12 capturas desta rodada** — 11 da UI final e uma do percurso nativo qualificado anteriormente — e **três referências anteriores**. O [manifesto](evidence/ux-usability/images.json) registra origens, hashes, dimensões e a igualdade com os originais. O revisor não participou da implementação e não consultou código, testes, logs ou resultados de CI durante a leitura.

Não foi identificado bloqueio visual demonstrável nessa amostra. As comparações de Memória e Atividade mostram mais conteúdo útil na tela estreita; a captura final da preparação mostra a explicação de efeito e o botão de gravação inteiros, preservando o cabeçalho. Na medição automatizada anterior à rolagem de Atividade, a navegação tem **61 px** e a primeira ação começa em **Y 677,328 px**, com **38 px** de altura, em um viewport de 390 × 900 e `scrollTop = 0`; o [registro da geometria](evidence/ux-usability/activity-viewport.json) preserva os valores completos.

O parecer mantém preocupações de precisão e leitura: título genérico no estado sem correspondências com filtros ativos, placeholder estreito incompleto, terminologia técnica remanescente e caminhos longos densos. Também registra lacunas de enquadramento: listas de arquivos e motivo de recusa não estão abertos nas capturas de ação selecionadas. A imagem de sessão em Atividade não mostra a nota de descarte de sessão; o teste verifica seu texto e sua descrição acessível, enquanto a prova visual de descarte desta amostra se limita à nota de arquivos. Esses limites não foram convertidos em ausência de funcionalidade nem em aceite humano.

## Aceite e continuidade

O aceite visual do responsável permanece **USER_REJECTED / OPEN**, as sessões humanas **0/5** e o aceite global **NOT_GRANTED**. O protocolo permanece: cinco pessoas, duas tarefas, pelo menos quatro sucessos por tarefa, até 240 s, sem orientação e com objeto e evidência corretos. Capturas e testes automatizados não demonstram, por si, que uma pessoa nova prevê o efeito de cada ação.

Memória continua organizada por agente e projeto ou tarefa; o diário de entrega permanece em Atividade. Escopo inspecionado e alvo de preparação, responsabilidade declarada e permissão, arquivos locais, publicação Git e entrega conservam significados distintos.

C05 permanece encerrado. A engenharia de performance mantém **CLOSED / NOT_CERTIFIED**, com a meta de 2 s **PENDING_ACCEPTANCE** e os limites anteriores. Esta rodada não acrescenta certificação de performance, jornada no Desktop instalado, release ou deploy. O [PR #1879](https://github.com/gustavomhss/hugr-orchestra/pull/1879) registra o estado de integração e o SHA efetivamente incorporado a `dev`.
