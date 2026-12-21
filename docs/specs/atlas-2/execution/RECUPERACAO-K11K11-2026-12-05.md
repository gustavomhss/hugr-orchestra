# Recuperação de k11k11 — Atlas 2.0

**5 de dezembro de 2026 · horários de Brasília (UTC−3)**

Este registro reconstrói o contexto e o ponto de continuidade a partir da recuperação da conversa, dos arquivos originais da execução e de consultas diretas ao GitHub. Não é uma transcrição integral. O estado abaixo é o observado na retomada; a integração e a entrega posteriores devem ser acrescentadas ao final.

## Objetivo e decisões aprovadas

Continuar o retrabalho do Mapa do Atlas no `gustavomhss/hugr-orchestra`, orientado pela tarefa do usuário: encontrar um objeto, entender sua finalidade, examinar relações e evidências e retornar sem perder o contexto.

O usuário rejeitou o acabamento e a usabilidade das entregas anteriores, incluindo cortes, navegação difícil e composição inadequada do canvas. Depois da primeira reconstrução espacial, pediu um estudo aprofundado de navegação e experiência e elevou explicitamente a exigência de beleza, refinamento e sofisticação. Às **15h32 de 05/12**, autorizou **“ok do it all”** para executar o estudo aprofundado.

As decisões preservadas são:

- **Direção A — Cartografia com leitor:** mapa para orientação, leitor sólido para compreender e Lista para comparar. As outras duas composições do estudo são alternativas examinadas, não três novos modos a implementar.
- **Leitura consistente:** clique, Enter e Espaço abrem o mesmo leitor em Mapa, Lista e busca; entrar em diretório é uma ação explícita.
- **Continuidade:** conservar escopo, objeto, câmera, consulta, aba, rolagem e acionador conforme o percurso. Fonte, afirmação e resultado mantêm sua identidade histórica.
- **Preparação sem ambiguidade:** objeto lido, próximo alvo e prévia existente são independentes. Ler C não substitui a prévia de A nem redefine silenciosamente o alvo B.
- **Composição e acabamento:** materiais sólidos, hierarquia, tipografia legível, caminhos que distinguem homônimos, foco visível, relações identificáveis e estados difíceis tratados com o mesmo cuidado.
- **Cinco perspectivas de agentes:** primeiro contato, uso experiente, acabamento, decisões/evidência e navegação/continuidade. Não acrescentar recrutamento humano como bloqueio; não inventar medidas T1/T2 ou aceite estético.
- **Contratos anteriores preservados:** Memória começa no agente e distingue projeto/tarefa; diário em Atividade; Genesis, Fatos e Ownership conservam origens e autoridades próprias.

O [plano R1](https://github.com/gustavomhss/hugr-orchestra/blob/95bfa44dd23ae88c73e32f0d4668734ddde99b1a/docs/specs/atlas-2/execution/UX-NAVIGATION-PLAN.md) organiza seis frentes: A destinos/identidade; B leitura; C câmera/composição; D busca/evidência; E responsabilidades/consultas/comparação; F acabamento/revisão. O [estudo R2](https://github.com/gustavomhss/hugr-orchestra/blob/717b537548ea649adf46ceb5ae54084eaf2541c0/docs/specs/atlas-2/execution/UX-DESIGN-DEPTH.md) e a [especificação visual](https://github.com/gustavomhss/hugr-orchestra/blob/717b537548ea649adf46ceb5ae54084eaf2541c0/docs/specs/atlas-2/execution/UX-VISUAL-SPEC.md) detalham essa direção.

## Cadeia de entregas verificada no GitHub

Todas as situações e os merges desta tabela foram consultados individualmente pela API. A cadeia é da frente Atlas; ela não afirma ausência de trabalho concorrente em `dev` entre as entregas.

| PR | Entrega | Estado e horário em 05/12 | Merge em `dev` |
| --- | --- | --- | --- |
| [#1881](https://github.com/gustavomhss/hugr-orchestra/pull/1881) | Correções da revisão de cinco perfis; baseline anterior ao novo pedido do Mapa | Integrado às 00h23 | `b1f2cac94eaba1b99db531561a30b359f8289fe9` |
| [#1883](https://github.com/gustavomhss/hugr-orchestra/pull/1883) | Primeiro retrabalho de navegação e hierarquia do Mapa | Integrado às 04h27; resultado posteriormente rejeitado pelo usuário | `6c50bb832c6b236abc308414f22c1c4660895677` |
| [#1884](https://github.com/gustavomhss/hugr-orchestra/pull/1884) | Substituição da grade por canvas espacial com pan, zoom e inspeção | Integrado às 13h52 | `4f7a4c07d5d1f70f40fd925efd6bda706ee41b29` |
| [#1885](https://github.com/gustavomhss/hugr-orchestra/pull/1885) | Estudo R1 de navegação e plano A–F | Integrado às 14h37; documentação/evidência | `95bfa44dd23ae88c73e32f0d4668734ddde99b1a` |
| [#1886](https://github.com/gustavomhss/hugr-orchestra/pull/1886) | Aprofundamento R2 e direção Cartografia com leitor | Integrado às 15h15; documentação/evidência | `3680d1d84d219ec6319655d670775c9b22a1e87c` |
| [#1887](https://github.com/gustavomhss/hugr-orchestra/pull/1887) | Implementação da leitura, navegação, câmera e acabamento aprovados | Aberto em draft na retomada; sem merge confirmado | Pendente neste checkpoint |

O estudo não deve ser confundido com a implementação. Os PRs #1885 e #1886 não modificaram o produto; a execução após “ok do it all” está no #1887.

## Estado real ao assumir

- Repositório: [gustavomhss/hugr-orchestra](https://github.com/gustavomhss/hugr-orchestra).
- Branch ativa: `atlas-experience-craft`.
- HEAD remoto e snapshot local: **`255fbe129b7bb2d42b3861f805210ea00866fde0`**.
- Última alteração de produto: **`fbda53ccbaa9fcb027e3f896c766ff9e426f5b82`**, denominada fonte 9 nos recibos.
- Base `dev`: **`3680d1d84d219ec6319655d670775c9b22a1e87c`**.
- PR #1887: aberto, draft, `mergeable=true`, `mergeable_state=clean`.
- A fonte 10 (`255fbe…`) modifica apenas a conferência do manifesto de capturas. Os 55 hashes de `committed-state-10.json` correspondem aos arquivos recuperados; nenhuma divergência foi encontrada.

O diretório original foi recuperado em `/workspace/scratch/79696ea3bf92/atlas-implementation/`. Contém `repo/` como snapshot sem `.git`, `base/`, `evidence/`, cinco pastas de revisão, os estados de commit e os scripts `assemble_qualification.py`, `assemble_evidence_archive.py` e `build_delivery.py`. Esse diretório é apoio operacional recuperado, não substitui a publicação das evidências finais no GitHub.

`notes/final-delivery.md` e `notes/qualification-draft.json` estavam em fechamento. Quatro perfis tinham parecer final; navegação mantinha a conclusão formal aberta enquanto aguardava o último teste. O corpo do PR ainda citava a primeira execução, 24/42, e os documentos de estado ainda anunciavam a implementação como proposta.

## Último bloqueio e resolução observada

O [run de captura da fonte 9](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47566197129) terminou com **11 testes aprovados e 1 reprovado**. A falha em `atlas-v2-capture.spec.ts:417` era precisa: `expect(captures).toHaveLength(12)` recebeu **16**. Quatro novas imagens de leitura retomada haviam sido acrescentadas, sem atualizar a conferência final.

As quatro variantes nativas haviam percorrido as verificações de foco/rolagem antes dessa asserção. Isso não bastava para declarar o teste inteiro aprovado: os totais, as verificações finais e o manifesto concluído ainda dependiam da repetição.

O commit [255fbe…](https://github.com/gustavomhss/hugr-orchestra/commit/255fbe129b7bb2d42b3861f805210ea00866fde0) passou a conferir os **16 nomes exatos**, correspondentes a quatro superfícies — exploração, responsabilidades, foco da leitura retomada e consulta — em duas larguras e dois temas. Conservou a exigência de quatro layouts, 40 interações e os demais contratos.

Na retomada, a repetição já estava em execução. O [run 47567075838](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47567075838) concluiu **12/12, sem retries**, às **17h49**. Não houve necessidade de novo disparo.

## CI e proveniência conferidos

| Verificação | Resultado nos logs | Fonte efetivamente executada | Run |
| --- | --- | --- | --- |
| Mapa | **23/23**, retries 0 | Fonte 9, produto `fbda53…` | [47566190237](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47566190237) |
| Fluxos | **21/21**, retries 0 | Fonte 9, produto `fbda53…` | [47566193416](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47566193416) |
| Capturas, inglês e coerência | **12/12**, retries 0 | Fonte 10, `255fbe…`, mesmo código de produto | [47567075838](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47567075838) |
| Tipos combinados e E2E | Aprovados | Fonte 9 | [47566186728](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47566186728) |
| Tipos E2E após correção do manifesto | Aprovados | Fonte 10 | [47567080828](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47567080828) |
| Unidades e paletas | **100 aprovados**, coletor separado **1 aprovado** | Fonte 7; reutilização delimitada, sem nova execução atribuída às fontes 9/10 | [47564639970](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47564639970) |
| Guards | Aprovado | HEAD `255fbe…` | [47567077682](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47567077682) |
| Own guard | Aprovado | HEAD `255fbe…` | [47567077604](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47567077604) |

**Cobertura composta: 56/56 cenários únicos de UI.** Não são 56 testes reexecutados no mesmo SHA: mapa/fluxos são da fonte 9 e captura/coerência da fonte 10. Os resultados negativos anteriores permanecem no histórico.

Os snapshots de CI foram conferidos: cada um tem como pai a fonte indicada e altera somente `.ci-run.json`.

| Lote | Snapshot de CI | Pai |
| --- | --- | --- |
| Mapa 9 | `d8a954ea042422a42b05a0868ef391bdfa1ed2c7` | `fbda53ccbaa9fcb027e3f896c766ff9e426f5b82` |
| Fluxos 9 | `bf02d083aaa3d96c7fd88f8c2a4bce2ee4671667` | `fbda53ccbaa9fcb027e3f896c766ff9e426f5b82` |
| Captura 10 | `fd492a9cbe0f0e19be0f4fe1f1b0bd4d4aff35cc` | `255fbe129b7bb2d42b3861f805210ea00866fde0` |

O [artefato final de captura](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47567075838/artifacts/15953235506), ID `15953235506`, tem 172.989.135 bytes e SHA-256 `be9f630a00dd164afcc05afa98fe6a0c8e675aca767f6fb2ef81db1e26ea010e`.

## Fechamento que esta continuação deve executar

1. Conferir o atendimento do plano A–F na implementação recuperada e resolver eventual lacuna concreta, preservando os resultados já válidos.
2. Fechar o parecer de navegação com o teste nativo final e as imagens pertinentes. Preservar a fonte efetivamente examinada por cada um dos cinco perfis.
3. Consolidar qualificação, histórico de falhas, reutilizações, manifesto de imagens e entrega visual. Capturas com `landing-viewport-preserved` sustentam posição de chegada; imagens reenquadradas para leitura documental não sustentam essa afirmação.
4. Acrescentar o estado implementado e as evidências finais aos documentos do repositório; atualizar o PR. Não apagar os estudos ou reclassificar retroativamente suas propostas como produto observado.
5. Conferir os guards do HEAD documental final, concluir a revisão e integrar em `dev` conforme a autorização recuperada. Registrar o merge apenas depois da confirmação do GitHub.
6. Entregar ao usuário a galeria e um relato claro do que mudou, dos resultados e dos limites.

O ruleset ativo [dev-safety](https://github.com/gustavomhss/hugr-orchestra/rules/25919324) proíbe force-push e exclusão. Não foram encontrados checks ou reviews obrigatórios adicionais na proteção remota consultada. Isso não substitui os gates de qualidade acordados para esta entrega.

## Limites preservados

Testes, builds, typechecks e geração de produto seguem **GitHub Actions Linux**. Preservar o Desktop instalado e o trabalho concorrente; não usar Desktop Commander, force-push ou reinício da aplicação.

A documentação de execução recuperada delimita o término autorizado na **integração em `dev`**. Release, deploy e ativação de produção não pertencem a este fechamento.

Os cinco revisores são agentes. Não houve participante humano nem medição humana cronometrada nesta rodada. Aceite estético do usuário e metas T1/T2 não decorrem do CI verde. As capturas usam bundle de produção com corpus nativo derivado/isolado e fixtures sintéticas identificadas; não certificam o Desktop instalado nem uma nova latência de produção.

C05 continua encerrado. A campanha anterior de performance continua encerrada com seus limites e `NOT_CERTIFIED`; metas pendentes não são reabertas ou declaradas cumpridas por este retrabalho.

## Registro posterior da continuação

A auditoria do plano A–F não encontrou nova lacuna funcional. O quinto parecer foi concluído como **PASS_IN_REVIEWED_SCOPE**: o revisor examinou 16 PNGs originais, verificou os logs e o manifesto nativo final e encerrou `RETURN-NATIVE-1024`. Os quatro pareceres anteriores conservam as fontes e os recortes que realmente examinaram.

O [registro final de implementação](UX-EXPERIENCE-IMPLEMENTATION.md) e a [qualificação agregada](evidence/ux-implementation-2026-12-05/qualification.json) substituem as marcações desatualizadas de implementação proposta como ponto de entrada. A galeria reúne 20 capturas originais e os cinco pareceres; o pacote complementar preserva estudos, histórico, recibos e imagens por hash.

O fechamento documental preserva todos os arquivos de produto da fonte 10. O resultado definitivo da integração e seu SHA ficam no [registro da PR #1887](https://github.com/gustavomhss/hugr-orchestra/pull/1887), que é a fonte de verdade para o merge em `dev`. O recibo pós-merge acompanha a entrega visual quando a integração for confirmada. Não há release ou deploy nesta frente.
