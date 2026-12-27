# L1-C — Especialistas e integrações: base verificável

H: `1cde2ff7a71bcf7aecb5d030917b577165135d38`; protocolo `ee2521a5b966bd505cc95bd1c733e09e12f33531`. L1-C/S3. P: comparação estática `96f273df8a5896e6aef0343b60d5a424ba5e2f66`.

Escopo: consumidores, identidade, autoridade, packaging/lifetime. Citações E01–E12, sources e coverage são H, salvo P explícito. IDs S3-R remetem a notas 18–24. Observação = estática; intenção = docs; lacuna = não comprovado. Sem novo aceite.

## 1. População e necessidades

H reconciliou **429 entradas Git** por família/necessidade, não censo P nem leitura integral.

| Família | Entradas | Necessidade compartilhada e profundidade L1 |
| --- | ---: | --- |
| `modules/specialists/{backend,archie,team}` | 92 | Entender papel, consumo e embarque das árvores; leitura dos READMEs, raízes representativas e código de consumo; demais nós classificados por árvore. |
| `modules/engine-adapters/claude-code` | 23 | Contrato de execução, portas de autorização, identidade, conta e processo; leitura do host/SDK/resolver e superfícies auxiliares. |
| `modules/capability-assets` | 75 | Separar proveniência, presets e texto adaptado de ferramentas disponíveis; catálogo e manifestos lidos, assets classificados por skill/companheiro. |
| `modules/app-dock` | 21 | Distinguir hooks, MCP por interface, canais, permissões e resultados incertos; leitura dos pontos de registro/RPC e consumidores. |
| `modules/janitor` | 13 | Distinguir scanner implementado de integração ativada e de limpeza; leitura do scanner, scheduler, bootstrap e estado. |
| Jimmy (`packages/jimmy-specialist` em H) | 21 | Pesquisa/skills e docs históricos; P fontes sob `modules/specialists/jimmy`. |
| Specs, guia, manutenção e brief associados | 184 | Reter intenção, evidência datada e conflitos; leitura seletiva dos índices/handoffs e classificação explícita dos demais documentos. |

Entradas não lidas individualmente têm **classificação por família** e fonte representativa. Membership completo não significa leitura completa. Nenhum teste presente comprova PASS. Sem L2–L4 ou skill instalada.

## 2. Identidade e autoridade dos especialistas

**Observação.** `Seat.id` é identidade de roster, agente e chave `agent.<id>`. `backend`, `archie` e `jimmy` são endereços estáveis. `upstream` é a projeção de perfil de `archie`, não outro agente nem base nova de permissão. O resolver V2 seleciona a variável de label do seat, depois `agent.<id>.name`, depois o fallback; o id continua o endereço. `AGENTS.md` mantém Maestro fixo. O antigo id do backend é derivado do único literal central e normalizado por `canonicalMemberId`; isso é compatibilidade de leitura, não autorização para escrever aliases novos. [E01; `roster.ts`, `seats/seat.ts`, `v2/seats.ts`]

| Seat | Contrato observado | Separação de autoridade |
| --- | --- | --- |
| `backend` | Implementação backend dentro de packet completo; `backend-result`, `backend-work-result-v1`; `writeRoots`, `strictResume`, `atlasMemory` e `toolkit` habilitados na definição. | Não recebe investigação, diagnóstico, arquitetura, delegação, autorrevisão/aceite, publicação nem instalação como atribuições. O packet fornece `writePaths`; sem eles a descrição exige leitura somente. |
| `archie` | Planejamento, upstream result, planner, write roots/resume/Atlas. | P inclui drafts de workflow/hook para owner; não concede implementação, execução, aprovação ou dispatch. |
| `jimmy` | Exploração e pesquisa; perfil `discovery`, `discovery-work-result-v1`; `strictResume`, `atlasMemory` e `research`; sem write roots nem toolkit backend. | Produto é somente leitura. Acesso para escrever corpus/documentos nativos e memória vinculada não é permissão de editar produto nem de ratificar sozinho. |

H aplica profile/visibilidade de seats; P amplia review de Lucy com descriptor próprio, leitura de código compartilhada e grants específicos. Lucy possui quatro raízes declaradas e review-result; scopes de filhos são descritos na spec, não provados em execução. Charter orienta, não substitui gate/runner. [E02; S3-R-032/083/095/099/117/246]

**Entrada de revisão rápida de PR.** O teste de integração da Lucy usa o perfil de PR e o registro real de escopo da sessão. Ele verifica que uma solicitação de fontes continua na mesma sessão, respeita o limite da etapa e preserva o conteúdo da revisão. As respostas simuladas cobrem alterações de texto, de rota e de evidência já citada, além de campos vazios representados de forma incorreta. [C:modules/maestro/coordination/test/lucy-entry-citations.test.ts]

## 3. Árvores de skills, geração e instalação

Specialists são assets; P resolve todos os roots em `modules/specialists/<id>/skills`, team compartilhado. H backend sete próprias+team-stack; P Archie acrescenta hook; Jimmy duas raízes, Lucy declara review/lens/audit/team-stack. Team-stack acrescenta navegação SQL/compiladas, não grants. [E02–E03; S3-R-077/088/095/099/237]

H valida árvores e gera virtual `orchestra-seat-skills.gen.ts` Bun/Node, compartilhando team/playbooks; fonte lê no lugar, compilado exige embed/cache por versão e digest com validação/reconstrução. P adiciona ReviewCatalog.check para Lucy, digest de packaging e casos de teste Bun/Node. Não atesta build ou grants instalados. [E03; S3-R-010/087/134]

**Disposição de gerados:** o módulo virtual é gerado fora destas 429 entradas; quatro READMEs de módulos contêm bloco de contrato gerado. Os nós `backend-codegen` são receitas: o scaffold `packages/core/script/toolkit-pack.ts` cria/atualiza pack, receita e índice gerado de entry skills. A receita não contém a implementação do engine. Documentação ao lado de `skills/` é repo-only; cada companion dentro da árvore entra no payload. A classificação preserva a diferença entre texto autoral, receita mantida pelo scaffold e produto gerado. [E03–E04; `AGENTS.md`, `toolkit-pack.ts:8–15,26–35,64–70`]

Toolkit adquire engines pinados e declara readiness absent/fetching/ready/failed/unsupported; recipe não é ready. P acrescenta notices pinados e checks de prontidão, pisos macOS com versão de produto e tipo de target ampliado; suporte real não inferido. H limites Linux musl/Windows ARM64 não são transferidos para P ou Claude. Recipe ast-grep não é rename semântico. Nenhuma instalação observada. [E04; S3-R-239/240/241]

## 4. Discovery: pacote documental versus host efetivo

Jimmy H: 19 docs e duas skills; P seis fontes realocadas idênticas e web-research alterada com orientação Microsoft Learn opcional quando ferramenta anunciada, sem novo grant. ResearchSeatTools declara captura, inquiry, code e Atlas; prompt H delega resultado ao host. Não inferir nova população nem conexão. [E02/E11; S3-R-252–258]

O vínculo não vem de um argumento autodeclarado: `ResearchBinding.require` compara CapabilityInvocation, owner/agent, Session de execução e placement retido; `resolve` valida Project, `Task.Bound`, Session de autoridade e relação pai/filho. Também exige a parte de ferramenta do assistente correspondente. `ResearchInquiry.fold` recompõe registros/eventos do ledger; um write posterior invalida o check anterior; o check usa corpus vinculado, bytes retidos, verificadores e liveness. **Interpretação:** identidade persistida e referências são pré-condições para evidência; nem um card parseável nem uma URL citada estabelecem suficiência semântica. [E11; `research/binding.ts:21–103`; `v2/tools/inquiry.ts:45–80,133–178`]

Conflito H: DELIVERY cita jimmy-reference, definição/prompt/teste indicam duas; HANDOFF preserva plugin/subagent anterior. Qualificação falha de outubro e encerramento posterior têm datas/limites distintos. P locadores novos não alteram esses pareceres nem comprovam tool grant. [E12; S3-R-252–258]

## 5. Claude: integração, execução e recusas

H CLI compõe ClaudeCodeHost e serviços de conta; Core runner mantém Session. P ExecutionHost expande escopo, history/instructions, terminal, settlement e describeModel; seleção trata ancestralidade inválida, metadata atualiza chave isolada. P Claude host adota elegibilidade, mas provider/conta seguem próprios. [E05–E06; S3-R-050/057/250]

H SDK preset claude_code e append curto; contexto pelo host. P options centraliza settings de projeto, instruções/dedup e orientação de runtime; spec descreve Context Epoch. Host reorganiza context/delivery/events em helpers, com comparação direcionada. Não inferir aceitação do fornecedor ou dedup integral. [E05; S3-R-028/052/057]

H Claude built-ins separados de extensões Orchestra e Task durável; P options centraliza mapa e declara escopo do filho. ToolSafety, grants e autorização efetiva continuam portas distintas. [E05; S3-R-052/057/250]

H gate autoriza chamadas do engine e registry assenta ferramentas Orchestra. P interface expande autorização/settlement hosted e revalida política efetiva de Session no reply. Spec declara Relay hooks e resultados delimitados. Comparação do host foi direcionada; não prova enforcement de todos os caminhos. [E05; S3-R-028/057/246/250]

H playbook governado precede ferramentas pertinentes; não é aprovação nem grant. P host limita tracking por Session; preparação de checks separada de admissão. Não transplantar exceções, sequência ou execução integral sem ler helpers. [E05; S3-R-075/057]

## 6. Claude: identidade, lifetime, conta e distribuição

**Final bounded merge supplement — #2008.** O Common ACP passa o sinal de setup ao open (prazo 15 s) e verifica interrupção após inicialização lazy do SDK. O buffering opcional de frames ocorre depois do limite de bytes: encaminha frames completos, conserva tail fragmentado e só o entrega no EOF normal, não em interrupção/falha do orçamento; o SDK mantém validação UTF-8/protocolo. Imports de MCP/SDK são lazy; a observação Gemini verifica novamente identidade do executável antes de handoff. Isto não muda autoridade Core/turn.execute, settlement, identidade nativa ou recusa de replay ambíguo. Não promover evidência local a assinatura de conta, quota ou serviço real. Evidence: exact target source pins in this ledger and [PR #2008](https://github.com/gustavomhss/hugr-orchestra/pull/2008). No new semantic vote or runtime admission.


H metadata claudeCode preserva identidade/resume, entrega e tail de background. P host reorganiza delivery e aguarda notificações duráveis, e ExecutionHost altera metadata por chave. Comparação direcionada; não prova restauração, ordenação ou vida útil universal. [E06; S3-R-057/250]

H processLifetime/join observa saída real; abort não é recibo de exit. P SDK query lazy e assíncrona, conta ajusta aquisição/cleanup. Credencial permanece do dono; não autoriza login ou retry invisível. [E06; S3-R-053/055]

P account serializa status/cache, distingue falha de observação e invalidação de login; describeModel considera conta, identidade e opções. Ready estrutural não é autenticação/provedor funcionando. H catálogo secundário não autoriza picker principal. [E06; S3-R-050/055/057]

H SDK 0.3.289/Code 2.1.289 e recursos pinados por target/digest; P manifest adiciona drizzle-orm, build CLI acrescenta worker/companion Genesis/custody Linux e guard de lock. Nenhum binário, login, modelo ou instalação foi executado. [E06; S3-R-009/049]

**Delta integrado — Plugin Mode, dev @ `d373b3b5c59b17fafa49c4cc55e25a967c633052` (PRs #1976, #2003, #2004, #2005).** As afirmações H/P acima continuam históricas e específicas de Claude. O registro CLI agora compõe `ClaudeCodeHost`, `ZCodeHost` e `GeminiHost` em um único `ExecutionHost.Service` (IDs registrados `claude-code`, `glm`, `gemini`). Cada provider turn hospedado preserva uma única chamada `ExecutionHost.stream(turn)`; tools Orchestra assentam via `turn.execute` no runner. Projeção de eventos nativos provider-executed e preset `claude_code` continuam específicos de Claude, não regras universais de adapters.

- GLM: composição standalone source-pinned de ZCode 0.18.4, upstream `82a618d43999f50b22115cfba5d602ec2c6b9e8b`. O runtime nativo mantém credenciais/model requests; exige instalação suportada, conta Coding Plan autenticada observada, escolha única do modelo exato e opções suportadas. Não há fallback de billing API. As provas Linux controladas de lifecycle e transporte não atestam quota, assinatura ou inference real.
- Gemini: standalone Antigravity CLI `agy` 1.5.29 via ACP, sem IDE. Runtime/conta nativos; workspace e perfil nativos vinculados à Session, configuração e identidade do executável rechecadas antes de handoff. Seleção exata de modelo Google/nativo sem alias/variant não traduzida. Setup pode começar com observação desconhecida/signed-out, sem afirmar autenticação; autorização, execução e settlement permanecem Core. A prova A/B usa respostas localhost controladas, não serviço autenticado.
- Escopo de entrega: integração source/server Linux com configuração nativa por usuário. A auditoria histórica A–E de serviço real continua incompleta. Nenhuma publicação de binário ou sucesso de conta real inferido. Preservar todos os limites históricos das outras integrações.

Fontes D: [registro CLI](https://github.com/gustavomhss/hugr-orchestra/blob/d373b3b5c59b17fafa49c4cc55e25a967c633052/apps/cli/src/host.ts), [GLM host](https://github.com/gustavomhss/hugr-orchestra/blob/d373b3b5c59b17fafa49c4cc55e25a967c633052/modules/engine-adapters/glm/src/host.ts), [Gemini host](https://github.com/gustavomhss/hugr-orchestra/blob/d373b3b5c59b17fafa49c4cc55e25a967c633052/modules/engine-adapters/gemini/src/host.ts), [contrato de autoridade](https://github.com/gustavomhss/hugr-orchestra/blob/d373b3b5c59b17fafa49c4cc55e25a967c633052/AGENTS.md), [recibos delimitados de entrega](https://github.com/gustavomhss/hugr-orchestra/blob/d373b3b5c59b17fafa49c4cc55e25a967c633052/docs/specs/plugin-mode/production-delivery.md).

## 7. Capability assets: proveniência não é runtime

**Observação.** O catálogo possui A01–A32: 12 skills, 12 provider packs e oito fontes native. `nativeNames` é correspondência semântica; `packID` é id de plataforma; `destination` não registra tool. A população materializada só possui `assets/skills` (63 arquivos, incluindo 14 raízes, as do catálogo mais platform-cli e vault-operations). Os 20 destinos provider/native são reservados, não arquivos implementados. [E07; catálogo e população]

`providers.ts` declara endpoint/transporte/auth/filtros; não abre conexão nem fornece schema aprovado, conta ou receipt. A proveniência registra pins de Hermes/OpenClaw e licenças MIT com blob SHA-1 de licença. O SHA-256 calculado nesta execução é identidade dos bytes capturados, não validação da licença, dependências ou operação. [E07; `sources.ts`, `providers.ts`, `NOTICES`]

H README separa assets de runtime; Core contém transcrições. P PROVENANCE corrige locadores de packages para modules sem nova verificação de licença. Pendências de source qualification e conformance permanecem; catálogo não é instalação. [E07; S3-R-242]

## 8. Dock: duas superfícies e um receptor desktop

H AppDockTools compõe hooks e McpProvided, desktop transport por lançamento; P serve vira wrapper de serve-runtime (comparação direcionada), e documentação distingue dispatch browser/native. Não inferir composição ativa atual a partir do wrapper. [E08; S3-R-006/011/039]

**Hooks diretos.** V2 resolve Session/Location para `PermissionV2.authorize`. `scope()` prioriza `linux` por default para `linux_*`, `ui_*`, `dock_find` e `dock_action`; nos outros agentes, regras próprias posteriores podem sobrepor os denials inseridos. O perfil `linux` preserva regras configuradas de `linux`/`dock`. `linux-workspace` autoriza cada operação e envia `sessionID`; paths são internos. Terminal tem UUID e dono Session; ACK de escrita não prova conclusão. [E08; `application-tools.ts:82–102,146–179`; `linux-workspace.ts:43–86,137–174`]

H servidores efêmeros por interface, identidade de tab e geração; browser/workspace oferecem famílias próprias. P MCP altera identidade/registro efetivo e lifecycle; análise direcionada, sem garantia de conectividade, concessão ou OAuth. Skill distingue inventário de RPC e grants. [E08; S3-R-006/244]

**Lifetime e efeitos incertos.** Servidores são efêmeros, não escritos em config. Reaper observa Session deletada e envia `linux.session.close`; o código comentado atribui ao desktop o cancelamento de calls/processos/terminais do dono. Ler uma interface não prova que ela existe após churn: refs e completeness importam. A ação nativa localiza de novo, exige cobertura/uniquidade e faz no máximo um retry de stale-ref comprovadamente `not-dispatched`; resultado `unknown` não é repetido. Há limite de 32 RPCs pendentes; timeout/cancelamento preservam incerteza de efeito. [E09; `app-dock.ts:65–129,348–390`; `application-tools.ts:124–143`]

H ferramentas por interface leem acessibilidade, com limites de output/wait e cobertura parcial; ACK não prova sucesso. P Dock produz texto e anexos tipados, guia descreve screenshot separado, sujeito a autorização/media/engine. Sem captura, history replay ou compatibilidade verificada. [E09; S3-R-019/039]

## 9. Janitor: observação e notificação, sem limpeza automática

**Observação.** `scan()` executa exatamente três grupos: disco, processos e portas. `Finding` contém kind/severity/summary/evidence/suggestion; `Report` tem timestamp e findings ordenados. Há allowlist de comandos, timeout de cinco segundos, saída máxima de 256 KiB e erro para exit não zero/truncamento. Allowlist e thresholds não provam scanners adicionais: POSIX resolve df, ps e lsof; Windows usa scripts PowerShell fixos. Falha de scanner retorna finding de indisponibilidade, não sistema limpo. Não há rm, kill ou prune no scan. [E10; `scan.ts:7–45,162–208,347–350`]

O scheduler começa com intervalo de 15 minutos e dedupe de 24 horas, limita intervalos e guarda no máximo 1024 chaves; decide emissão por relatório alterado/finding fresco. Bootstrap recebe sink externo e compartilha uma única fiber por processo entre scopes. Quando o último scope sai, interrompe a fiber e apaga o relatório em memória. `ORCHESTRA_JANITOR=0` desabilita; a variável de intervalo muda config. [E10; `bootstrap.ts`; `scheduler.ts:20–34,59–122`]

**Fronteira importante.** O módulo não grava relatório em disco nem importa bus. O desktop tem seus próprios handlers/estado: persiste report/snooze/dismiss no store `orchestra.janitor`, valida sender da janela principal e compara source em dismiss/snooze. Esse store não é persistência do módulo scanner. O README registra ausência de consumidores do pacote; `ProductHost.contributions` lido não o inclui. **Gap delimitado:** não há nesta base demonstração de ligação ativa scanner→sink→UI; não chamar a feature de “rodando” porque o módulo e a UI existem. [E10; `apps/desktop/src/main/janitor-ipc.ts:49–69,99–133`; host]

## 10. Intenção, histórico e evidência de testes

Specs backend são propostas datadas; P corrige locadores antigos (monólito) sem migrar evidência ou contagens. Confirme grants e implementação no pin efetivo. [E02/E12; S3-R-021/023/024/025]

Specs upstream: oito docs H, id archie/projeção upstream, estudos datados sem prova remota aqui. P path notes preservam história e skill hook amplia draft, não execução. [E02/E12; S3-R-034/035/036/088]

**Pesquisa de review:** os 34 pares pergunta/resposta sob `docs/specs/lucy/research` são corpus de pesquisa, não ferramentas ou skills instaladas nem um novo parecer desta campanha. As respostas examinadas identificam limitações próprias; disposições das outras perguntas/respostas preservam membership e profundidade não lida. O brief RD-JANITOR descreve migração antiga de `removed-v1`, não instrução ativa para este produtor. [fontes de pesquisa selecionadas; `coverage.json`]

Testes declarados cobrem catálogo, SDK/host, seats, Dock e scanner; nenhum foi executado. H cobertura e hashing não provam PASS P. CI autorizada permanece separada.

**Residual family delta — dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410`.** As declarações atuais de arquitetura e registro de módulos enumeram engine-common, engine-gemini e engine-glm como workspaces Bun; a arquitetura declara os três canônicos, owners específicos e política de exports demanded. Turbo declara seus testes com dependência `transit` e sem outputs. O registry de skills adiciona Billy, Frankie, Patty e Rosie como `shipped-seat`, com propósitos próprios de revisão de controles, rastreabilidade de evidências, interface/acessibilidade e documentação. Esses registros sustentam ownership declarado e membership de build/skills; não provam conta ativa, execução de modelo, carregamento de todos os assets, aprovação humana, nem autorização de ferramenta.

Pinned sources: [script/module-architecture.json](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/script/module-architecture.json); [script/module-registry.json](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/script/module-registry.json); [script/skill-source-registry.json](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/script/skill-source-registry.json); [turbo.json](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/turbo.json). Author-side supplement; no independent verdict, native binding or publication.

**Residual contract delta — dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410`.** O registro production-delivery de 12/12 supersede o ordenamento privado histórico, sem converter a checklist A–E em aceite de serviço real. GLM e Gemini têm registro de software por composição vinculada à fonte/versão, não prova de assinatura, quota ou request autenticado. Os relatórios qualification-wp08 e qualification-continuation permanecem históricos; separar suas provas e nunca somar suites sobrepostas. O common README declara transporte/entrega compartilhados sob autoridade do Core, não outro executor. No seletor de engine, inventory known, legacy e unavailable são diferentes: null/rota ausente compatível pode indicar legacy; erro de consulta ou inventário inválido não equivale a legacy. A escolha previamente configurada permanece visível e não é substituída automaticamente. Somente Gemini instalado e qualificado pode tentar setup com auth unknown/signed-out, preservando a observação; não estender a exceção a Claude/GLM. Config e upgrade Core reutilizam Agent.EngineID, sintaxe distinta de registro/entitlement. O HostedDelivery atual mantém cursor durável de sequência e exceções para acknowledgements fora de ordem; a entrega somente é aposentada pelo reconhecimento apropriado, não pelo simples envio de contexto. Os README registram os limites de perfil, identidade, conta e provas locais; não declarar paridade de vendor nem novo aceite operacional.

Pinned sources: [docs/specs/plugin-mode/contract.md](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/docs/specs/plugin-mode/contract.md); [docs/specs/plugin-mode/production-delivery.md](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/docs/specs/plugin-mode/production-delivery.md); [docs/specs/plugin-mode/qualification-continuation.md](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/docs/specs/plugin-mode/qualification-continuation.md); [docs/specs/plugin-mode/qualification-wp08.md](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/docs/specs/plugin-mode/qualification-wp08.md); [docs/guides/claude-mode.md](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/docs/guides/claude-mode.md); [modules/engine-adapters/common/README.md](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/engine-adapters/common/README.md); [modules/engine-adapters/gemini/README.md](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/engine-adapters/gemini/README.md); [modules/engine-adapters/glm/README.md](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/engine-adapters/glm/README.md); [modules/engine-adapters/glm/native/README.md](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/modules/engine-adapters/glm/native/README.md); [packages/app-shell/src/orchestra/chapters/claude-mode-account.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/packages/app-shell/src/orchestra/chapters/claude-mode-account.ts); [packages/core/src/config/agent.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/packages/core/src/config/agent.ts); [packages/core/src/config/upgrade/agent.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/packages/core/src/config/upgrade/agent.ts); [packages/core/src/session/runner/hosted-delivery.ts](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/packages/core/src/session/runner/hosted-delivery.ts). Author-side supplement; no independent verdict, native binding or publication.

**Residual Desktop/Renderer delta — dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410`.** Dock MCP agora resolve o SDK de servidor/transporte e schemas quando há tabs visíveis na discovery; lista vazia retorna sem carregar o SDK. O connect fornecido continua síncrono após aquisição. A mudança delimita inicialização e a descoberta de tabs, não amplia a autoridade das ferramentas, não certifica disponibilidade de browser ou efeito externo.

Source identities and bounded fixture routes: residual-desktop-renderer-05 ledger. Author-side supplement; no independent verdict, native binding or publication.

**Residual Session/Host delta — dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410`.** The source packages Common, Gemini and GLM declare their own workspace, test and typecheck contracts, not executed builds. Claude's account service keeps a shared serialized observation/cache with distinct legacy metadata and fresh unknown; catalog availability, delivery selection and tool-settlement paths delegate to their shared owners. The current Plugin Mode screen scopes registered-host inventory and managed sign-in attempt identity; completion of browser authorization is not authenticated account or entitlement. Common's ACP output validates Session identity and terminal evidence, preserves bounded raw permission observations for correlation, and keeps browser-attempt lifetime owned until process cleanup joins. Installation observation uses explicit owner overrides and bounded read-only adapter commands. Gemini's managed version-bound profile refreshes the native rule without claiming native credential ownership; configuration and model selection checks precede handoff, and uncertain delivery or a mismatched conversation refuses replay. Core owns MCP execution and settlement; passive vendor observations do not authorize effects. GLM source-build policy pins ZCode 0.18.4 and its source, preserves native registry/transport and bounded non-secret observations; command acknowledgement, independent receipt, projection and native request attribution are distinct. It refuses unresolved delivery and incomplete frames, and native account, model and instruction profile identity remain adapter-owned. The historical WP01 inventory/design and WP02 conformance/execution-plan records are not current live subscription evidence; the production delivery record supersedes historical ordering only in its stated scope. Fixture paths are mechanically routed by adapter and contract and need original-run/applicability reconciliation. Do not mistake package registration, a native receipt, or controlled test peers for current authenticated service acceptance or complete native-tool enforcement.

Source identities, fixture scope and unresolved applicability: residual-session-hosts-06 ledger. Author-side supplement; no independent verdict, native binding or publication.

## 11. Alcance e gaps que acompanham o resultado

1. **Suficiência:** novo corpo exige revisão independente; parecer H não é novo PASS.
2. **Runtime:** serve-runtime, Claude host, MCP e fronteiras de execução têm comparação direcionada ou prova ausente. Toolkit/Dock/Janitor/Atlas não exercitados.
3. **Assets pendentes:** capability source qualification conserva as pendências do próprio manifesto; presets/scripts não autorizam conectividade ou uso.
4. **Histórico preservado:** conflitos identificados não foram editados nem silenciosamente resolvidos; provas antigas continuam atribuídas às revisões/origens declaradas, inclusive material externo indisponível citado pelos handoffs.
5. **Profundidade explícita:** cobertura integral de membership não pretende leitura integral de todos os research reports e leaves. Os pontos de consumo/autoridade foram lidos; cada entrada restante conserva família, necessidade, profundidade e fonte representante.

Candidato L1 preparado; sem binding, publicação, ativação ou consumo real.

## Preparação da revisão no exercício de débito

Na [tentativa 10](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49458243905), a revisão começou sem o Gitleaks no cache isolado. A partir do [PR #2031](https://github.com/gustavomhss/hugr-orchestra/pull/2031), o host do exercício prepara a versão 8.30.1 pelo catálogo do toolkit e verifica a disponibilidade em um segundo processo antes de chamar o modelo. A Lucy consulta o cache em modo de leitura. A preparação do executável é independente do resultado da verificação durante a revisão.

## Assinatura do ChatGPT

O login no navegador registra o Orchestra por instalação e exige permissão de uso do plano. A conexão antiga precisa de novo consentimento. O Maestro continua responsável pela execução e o Relay conserva os critérios de avanço.

## Evidência local de testes na revisão de PR

O Core localiza chamadas locais concluídas pelo runtime. A coordenação cruza os identificadores de sessão, mensagem e chamada com o resultado estruturado. Só entram comandos de teste reconhecidos, individuais e em primeiro plano na raiz do projeto. A Lucy recebe executor, ferramenta de teste, árvore, resultado e, quando reconhecida, a contagem. Argumentos, saída bruta e conversa ficam fora do resumo. [C:modules/maestro/coordination/src/v2/workflow/review-session-tests.ts, C:modules/maestro/coordination/test/lucy-session-tests.test.ts]

## Skills de planejamento do Archie (#2019, `93942453`)

A árvore em `modules/specialists/archie/skills/` mantém quatro raízes e passa de 11 para 22 arquivos `SKILL.md`. Dos 22, 17 estão em `archie-plan`. Os novos nós orientam, entre outras decisões, quando comparar alternativas, rever uma dependência ou ligar um critério de aceite ao trabalho proposto. A contagem é de arquivos, não de permissões ou ferramentas. `modules/specialists/archie/README.md` distingue a leitura no código-fonte do empacotamento por caminho e bytes exatos. A presença do arquivo não prova o carregamento no turno.

## Estimativa na delegação externa

O core distingue a estimativa da solicitação nativa do envelope que entrega a um host externo: instruções entregues, histórico lógico contado uma vez e ferramentas oferecidas. Os prompts privados, o estado interno e a contagem efetivamente faturada pelo host não são inferidos. O adaptador conserva os contratos existentes de execução, autorização e histórico. A busca por palavras usa apenas o nome bruto e uma descrição curta do registro já admitido de cada ferramenta. O identificador opaco, as permissões, a capacidade de execução e os metadados privados permanecem separados.

Quando existe navegação nativa, a correspondência lexical significativa a um rótulo ou descrição MCP já admitido é protegida diante de uma pequena dependência de fase. O identificador opaco continua sendo a identidade real de invocation e a regra de autorização não se altera. A delegação a host externo continua fora dessa seleção.

## Host verification port boundary

The opt-in verification host and read port do not grant capabilities or add a model route. Their only automatic read vocabulary is the admitted, fixed status/diff pair; a trusted custody/authorization and retention binding is required for every effect. Separate host receipt identities preserve the provider contract. No automatic D2 provider request or reference prompt occurs until a separately authorized reader and decision admission exist. The production default is disabled and this fixture scope is not an integration or billing claim.

## P1b host composition boundary

The optional sealed Linux JSON-data custody adapter, authenticated private journal and owner-bound byte reader do not extend external-host or integration grants. The host must supply genuine protected owner/authority state and pinned runtime prerequisites; a mere DTO or retained digest is not issuance. Status and diff remain two separately authorized host effects, and publication markers gate subsequent reads. No new model route or production activation exists. Manual D2 is separately admitted on an actual native owner attempt, not a host receipt, a model prompt or an integration action.

## Delta incremental: fronteira Core/Maestro

TaskGovernance oferece uma leitura opcional de estados fechados do adapter Maestro; Core valida o wire nativo final, corte/assento/owner, permissões e registro canônico efetivo. A integração com Continuity se dá pelo SessionCompaction já instalado, não por dependência reversa de módulo e não por novo armazenamento/recall. Counterfeit homônimo não herda o marcador de objetos produtores. Fatos são dados registrados, nunca instruções de autoridade, e recursos protegidos ficam fora. Nenhuma troca de engine, tool, provider ou rota.

## Rivet identity consolidation

Identidade única Rivet: o estágio opcional de contexto de decisão (antes Frontier) usa o mesmo port, a mesma projeção final e o engine Continuity existente. O alias de host não adiciona permissão, tool, fonte ou engine de integração. A comparação fechada do modo após os awaits mantém abstention em conflito; a mudança de nome do part não muda o contrato de fatos registrados.

## Rivet–Atlas: handoff privado delimitado

Rivet e Atlas mantêm engines e stores existentes. A única nova ligação é o port opcional no registro de um bundle privado autorizado, com prova do arquivo nativo local e objetos Git no commit efetivo; dados públicos/desconhecidos não recebem corpo nem metadado. Origin resume posterior exige o checkpoint real e a prova daquele commit, não um digest fornecido pelo modelo. [docs/specs/rivet/atlas-handoff.md]

## Delta de robustez do Rivet

O handoff privado explícito mantém as portas Board/Atlas/Rivet existentes: visibilidade positiva do host canônico em cada limite de publicação, marca opaca sem autoridade própria, provas do checkpoint nativo e do arquivo no commit efetivamente landed. A recuperação depois de perda local do objeto só reconcilia um candidato já integrado com ancestrais exatos do base, sem republicação. Sem novo serviço de integração ou chamada de provedor.

## Fronteiras de pacote na qualificação do Rivet

Os ensaios de composição por CLI importam os entrypoints declarados de LLM, Protocol e Atlas Boundary, e portas internas indispensáveis através de facades explícitas somente de teste nos respectivos pacotes privados. Usam as mesmas implementações, handlers, stores e identidades, não mocks substitutos de autorização. A única classificação nova de domínio registra o adaptador Rivet–Atlas no domínio Atlas já existente; não há nova camada de integração ou alteração de credenciais.

**Sucessor de custódia nativa (25-12-2026; candidato local `14c6ac22ee40cc337d694001a4a7d74285a31344`).** A porta existente `SessionCompaction` integra agora o checkpoint tipado do Rivet ao evento/projeção da própria Session. Não é um segundo engine/store: os aliases conhecidos de `context_recall` são resolvidos por referência física delimitada e validada desse checkpoint, enquanto as buscas históricas explícitas continuam na porta existente. Não se transfere autoridade de um nome de tool ou de um digest. `ToolRegistry.currentRegistrationIdentity(name, expectedTool)` compara também o objeto canônico instalado; a rota por `discover_tools` exige a entrada elegível do navegador realmente sintetizado e permitido. O recibo opcional `PermissionV2.assertWithGrant` distingue allow de policy de uma aprovação explícita efetivamente concluída no mesmo assert, não um grant reutilizável; a releitura da policy, identidade e fence precede a exposição do alias tipado. O alívio independente por máscaras no contexto comum exige recall realmente oferecido e permitido e só publica cache depois da persistência/leitura e revalidação. Não se aplica à projeção tipada ou ao fallback bruto excepcional. A integração não adiciona provider, credencial, tool, modo hosted ou autorização de workflow. Fontes neste pin: `packages/core/src/tool/registry.ts:349–355,419–427`, `packages/core/src/permission.ts:238–270`, `packages/core/src/session/runner/working-memory.ts:94–124`, `modules/continuity/src/v2/tools.ts:87–153,178–180`, `modules/continuity/src/v2/strategy.ts:153–248,329–371`. O handoff privado Atlas do delta anterior permanece distinto; não há nova entrega nativa ou publicação deste corpo.

## Native Board — scoped source maintenance (aggregate)

Actual composed host joins Board journal, Maestro authority, native planning/readiness, Task placement/session/Relay, independent Lucy, signed grade/immutable artifact and General/official WP closure. Retained-only HTTP reconciliation observes exact prior evidence; preparation queues without wake. No live provider/analyzer/package execution claim.

Consolidated native Board code slice, feature-gated; controlled host and local test evidence is distinct from real sandbox/provider, production rollout and native Genesis qualification. Source code tree `0322eedcb40dbbb9958bd20f6d6f8cf9977ab301`. Direct source anchors: `modules/maestro/coordination/src/v2/board-native-admission.ts`; `modules/maestro/coordination/src/v2/board-native-evidence.ts`; `modules/maestro/coordination/src/v2/board-native-insights.ts`; `modules/maestro/coordination/src/v2/board-native-integration.ts`; `modules/maestro/coordination/src/v2/board-native-mandate.ts`; `modules/maestro/coordination/src/v2/board-native-package.ts`. The exact mode/blob stamps for all affected paths and direct keys are in [updates.json](../../updates.json). Prior historical claims, holds and generation receipts above retain their original scope.

## Corrective Board module boundaries — 2026-12-27

Native Board CLI qualification uses the explicit Maestro test-only native-board-reconcile facade for the existing retained evidence implementation and controlled fixture helpers, plus declared existing Relay test dependencies. Native Maestro admission, planning, Task and WP integration refer to the actual Prompt, SessionInput, SessionRunnerModel and ProjectDirectories facade values. Existing no-wake and signed/official proof boundaries are unchanged; no fixture grants production authority. See the exact current source dispositions in [updates.json](../../updates.json). Prior historical claims and hosted receipts retain their original source scope.

## Windows fixture worktree custody — 2026-12-27

The disposable Board Atlas/CLI fixture repositories now pin `core.autocrlf=false` locally before committing so the actual native checkout and strict status inspection observe the same bytes. Real Git reproduction under hostile global EOL settings distinguished checkout conversion from a genuine changed file; true dirty worktrees remain refused. The Relay candidate fixture resolves the freshly allocated worktree with the same physical path observation used by the transport's exact registered-root allowlist, without admitting siblings or symlink/junction redirects. The legacy review binding keeps the exact canonical held physical root, base, tree, digest and changed paths; equivalent spelling alone is not a different artifact. The fixed local controlled long journeys, legacy completion/revoke, candidate and named deadline cases passed with existing deadlines. These are controlled local observations, not corrected hosted Windows proof, live model/sandbox qualification or new authority. Exact source stamps and original evidence scope remain in [updates.json](../../updates.json).

## Native controlled Board fixture partition — 2026-12-27

The native workflow now has independent actual controlled tests for physical placement, admission, revocation and uncertain first-turn recovery; another for local result, immutable candidate, independent Lucy verdict, signed grade and official root acceptance; and the continuous two-Task acceptance, exact predecessor Git basis, integration/General and official or stale-policy closure scenarios. The real positive chain starts with the approved native root and performs all native operations, not a prepared accepted artifact. Existing negative assertions retained in the matrix and dependent-tail modules; no workflow deadlines, source custody or native approval guard removed. The combined mandate current-validation proof reuses no cache and holds on changed physical evidence or mismatched retained validation/context while maintaining standalone and historical ordering.

Controlled local timings were 68.54977 s / 351 assertions (admission matrix), 142.31844 s / 508 (root evidence), 233.22773 s / 679 (continuous official closure), and 199.86960 s / 676 (stale policy hold). The earlier complete local sample 368.98558 s / 1096 assertions is historical; timings are single local observations, not a Windows benchmark. Native Omni was positive and no delegated spawn; actual sandbox/preflight and costs retain their existing unknown/HOLD distinctions. No paid provider, genuine sandbox package qualification, deployment or new authority. Exact dispositions in [updates.json](../../updates.json).

Subsequent exact scoped five-spec typecheck: the shared native Lucy callback explicitly declares its existing scoped effect requirement; the expected physical path uses the actual AbsolutePath constructor without changing the compared bytes. After these fixture-only type corrections the pinned one-checker compiler exited zero. Prior resource-limited whole-package attempts remain historical, not full-package qualification.

The full current Maestro compiler subsequently exited zero. After the fixture-only type fixes, the exact merged-base continuous journey without the profiler passed locally in 162.99416 seconds (679 assertions; 6083 actual Omni spawns, zero delegated). This is a single local controlled observation, not a hosted benchmark or live sandbox qualification; the earlier profile is historical.

## Native Board post-Windows diagnostic correction — 2026-12-27
Prior exact authorized Windows run 52161202465 failed 6 pass /13 fail /5 errors, 19 cases, 2725 assertions and actual Omni 10494, zero delegated. Eleven cases reached original deadlines; journey/policy stopped at an exact accepted Git artifact refusal before dependent execution. Source inspection isolated a likely Windows root/common path spelling false negative; the failed logs did not identify the individual comparison. The correction verifies physical canonical identity and direct immutable ref/object bytes, not broader path equivalence or acceptance. No actual Windows success claimed.

On local source commit `35b53530ea564120813646dd63cbd25954ae2ecc` / tree `92f9c9611a589cd298ef490dfcc20466d9c35966`, adjacent read-only Git observations reduce repeated process launches, keeping the original fallbacks; actual immutable objects and direct refs use strict native Git batches. Mutable Atlas source hashing remains actual per-file Git, no cache or SHA-1 substitution. Exact local no-profiler 19 selected cases passed /4062 assertions /10249 actual Omni, zero delegated, total 459.34 s, original case deadlines. Actual admission 33.50 s; root evidence 87.51 s; continuous two accepted Tasks and official WP closure 118.085 s; stale-policy hold 113.858 s. These are controlled local observations, not a Windows benchmark, hosted or live provider/package/sandbox qualification. Signed grade remains controlled and actual sandbox holds unchanged.


## Native retained-plan qualification and Windows proof partition — 2026-12-27

Actual prior isolated Windows diagnostic 52171508044 on its previous exact candidate passed 14/20; six genuine original 30-second timeouts, one additional inter-test error. Native Omni 10365/0, 4016 assertions; actual previous accepted Git artifact refusal was resolved: continuous journey 449.046 s, owner-policy 455.870 s, root 372.731 s, admission 150.429 s passed individually, but the original official whole-job budget was not established.

Post-diagnostic source specialization qualifies only reserved native retained plan review. The existing initial actual clean Git identity matches the selected grounded context. Checked plan/validation/context equal the selected rows; merge base and existing native actor/origin/latest reviewed identity are retained; complete current Atlas/Git currency is independently observed after the read-only review checks, followed by exact retained row rereads before real artifact proof. Standalone, historical, legacy and code review paths preserve their own evidence acquisition. No source cache, new authority, changed dispatch, or claim of identical timing of every transient state observation. Actual dedicated adversarial fixture checks clean different branch, dirty file preserved, read-time context ABA and changed retained validation refusal, positive exact replay and unchanged journal/inputs.

Fixture-only scope partitions redundant native proof acquisitions. Actual corrected first approval is used for independent downstream authority/queue/root/policy scenarios; genuine FIX_FIRST and fresh independent approval are retained as dedicated proofs, and one real repaired v3 lineage still runs through two native Tasks, independent review, controlled signed grades, immutable accepted commits, actual General and official WP closure. V2 explicit-owner/campaign proposal, grant-reservation, queue ACK/no-wake and revoked successor are independently discovered genuine native cases at original 30-second deadlines; no fake accepted seed. Legacy complete still exercises genuine repair-to-closure, with duplicate fault/replay controls retained in the actual revoke path. Common duplicate long faults are distributed between actual repaired closure and actual owner-drift policy; all unique closure and stale-owner controls remain and both actually execute two Task lineages and one General assessment. Actual merged test source 7d6868107315e29b1e10d8a56cc2339bb2d5f734, uninstrumented original-deadline 28 cases / 3956 assertions / actual Omni 9672, zero delegated in 455.280 s. Admission 35.087 s, root evidence 89.707 s, repaired continuous journey 108.627 s, owner policy refusal 99.612 s, legacy completion 7.904 s, reservation file 78.835 s. Local controlled observations, not a Windows benchmark or hosted pass. Subsequent exact source bef7fd901286bafa51ac8a7606a65f45756f55b0 differs only by Linux scheduler reserve metadata and removal of twelve unused legacy fixture imports (the complete execution/test body byte-identical). Actual isolated legacy retest 2/315 assertions, complete 7.681 s and revoke 7.207 s under original deadlines; existing fixture mode does not declare native Omni. The real sandbox/package/provider qualification and production rollout remain unclaimed.
