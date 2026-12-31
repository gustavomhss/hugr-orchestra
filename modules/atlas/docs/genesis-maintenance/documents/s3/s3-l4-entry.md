# S3 L4 — entrada mínima para Maestro, Relay, especialistas e integrações

H: **Estado no momento da produção (2026-11-28T06:38:33Z):** `CANDIDATE_UNRELEASED` / `REVIEW_REQUIRED`. Fonte fixa: `gustavomhss/hugr-orchestra@1cde2ff7a71bcf7aecb5d030917b577165135d38`. Este mapa serve para encontrar a menor leitura útil; não concede autoridade, não substitui os gates e não declara runtime. P: comparação estática `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Este é um sucessor candidato, não admitido; afirmações/citações H salvo P explícito; IDs S3-R remetem às notas 18–24.

H: **Proveniência no momento da produção (2026-11-28T06:38:33Z):** nova adoção/correção por `/root/s3_l4_producer`, execução `15cc9853-0e71-4950-8813-0bfb66f82c8a`, protocolo `ee2521a5b966bd505cc95bd1c733e09e12f33531`. O input é o alternativo `s3-provenance/files/bodies/l4-entry.md` (hash e bytes em `response.json`); os originais superiores, seus prompts e aceites históricos não foram recuperados. L1/L2 e L3-adoption-v1 estão liberados conforme atestado da principal nesta execução; o corpo L3 selecionado tem SHA-256 `17c3d7fdd7f693d66eefc29df3928d5bda449387db77a016a9b7b1f3cc3f0b99`. Estados antigos nos predecessores descrevem seu momento de produção; os recibos externos posteriores determinam sua liberação. Isso permite produzir L4, sem conceder aceite a este corpo. Recibos externos sobre seus bytes exatos determinarão sua liberação futura; o produtor não concede aceite. Runtime/CI/live nesta adoção: `NOT_RUN`. P: predecessores diretos candidatos (não aceitos): `s3-l3-flows` SHA-256 `f5806cefc6656a183fcb00e5ab7f4344ca11b184bf0190797e735f36794e75e7`; `s3-l1-maestro` SHA-256 `652118440362cc53e6878538a4492dcb7c45cd5678d33d41c3e0ee23b7bc29f3`; `s3-l1-relay` SHA-256 `7a3a4be0ae01b0880a41326a97a9d6b1d45bd47657b00ffd1336541cb47285e0`; `s3-l1-integrations` SHA-256 `eb20b061db0aabce13ac5e08ad3229524bf5efe6c6ba7d9b210710151e16be39`. O L4 só pode ser submetido após a admissão dos predecessores. Não transferir pareceres H para bytes P.

## 1. Escolha primeiro a classe do pedido

| Pedido ou sintoma | Comece por | Aprofunde somente se necessário |
| --- | --- | --- |
| trocar nome exibido de um seat | §2 deste arquivo + `l4-ownership.md` | L1 Maestro §2 e fonte `v2/seats.ts` |
| approval, child Session ou tool governada recusada | `l4-operational.md` §2 | `l2-maestro.md`, `l2-integrations.md`, L3 F2 |
| adicionar/alterar skill de especialista | `l4-maintenance.md` §2 | `l2-maestro.md`, L3 F1 |
| stdout Relay vazio, audit/verify 0 ou WP incerta | `l4-operational.md` §§3–4 | `l1-relay.md`, `l2-relay.md`, L3 F3 |
| Dock sem canal/token ou ação incerta | `l4-operational.md` §5 | `l1-integrations.md`, `l2-integrations.md`, L3 F4 |
| Janitor falhou ou sugeriram “limpar” processos | `l4-operational.md` §6 | L1/L2 integrações |
| capability asset “já está live” | `l4-ownership.md` §5 | L1 integrações e oracle S3-C6 |
| conflito Atlas Memory backend-only versus quatro seats | `l4-ownership.md` §6 | L1 Maestro e oracle S3-C7 |
| mudança atravessa vários componentes | `l4-ownership.md` §§2–4 | L3 e apenas as evidências L1/L2 específicas |

Leia `index` e um único artefato de entrada/ownership primeiro. Só abra maintenance/operational e as fontes necessárias para o caso. Volume de fixture, nome de diretório e proximidade textual não são sinais de ownership. P: novos temas de review estruturado (Lucy), hook draft (Archie), freshness governada e model eligibility seguem as rotas ownership/maintenance/operational e L3 F1/F2. Rascunho, descriptor, catálogo e readiness não equivalem a publicação, grant, teste ou execução. [S3-R-075, S3-R-088, S3-R-095, S3-R-111, S3-R-050]

**Delta de dependência — dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410` (#2008).** Para dispatch de Patty/Rosie/Billy/Frankie, use ownership §2–3 e L1 Maestro (staffing mudou; autoridade não se deduz do label). Para workflow human aguardando decisão ou resume, use operational §4, L2 Relay e L3 F2/F3; não use o diagnóstico de tool approval Claude como substituto da decisão do dono naquele passo. Evidência reutilizada: ledger das rodadas 05/06 e fontes pinadas no registro deste delta. Não constitui nova aprovação ou execução.

## 2. Regra de identidade e nome exibido

O ID canônico é a identidade de roteamento e proveniência. Para seats nativos diferentes de Maestro, a resolução observada do label é:

1. variável indicada por `labelEnv`, quando definida;
2. caso contrário, config `agent.<id>.name`;
3. caso contrário, default do roster.

O valor é `trim`ado e validado contra vazio, mais de 40 caracteres, controles/quebras, IDs reservados e colisão com outro ID/label. Se o valor selecionado for inválido, o runtime usa o default do roster e emite warning; ele **não** tenta silenciosamente a próxima fonte. `maestro` conserva nome fixo. O ID `backend` e escritas canônicas permanecem, mesmo quando um alias legado é lido/canonicalizado.

Portanto: mudar apresentação pode ser permitido; renomear a autoridade, hardcodear o novo label em routing ou replicar o default por vários arquivos não é.

## 3. Rotas diretas para a evidência L1

As rotas abaixo são referências de navegação e consulta. O catálogo H2 foi copiado dos corpos `s3-l1-relay` e `s3-l1-integrations`; por isso, esses dois predecessores são dependências diretas de build e invalidam este entry mesmo quando `s3-l3-flows` não muda. O vínculo de build também declara `s3-l3-flows` e `s3-l1-maestro` como dependências diretas. Alterações em qualquer dos quatro predecessores exigem nova preparação. Esses vínculos controlam os inputs da construção, não concedem ownership, autoridade nem aceite semântico transitivo. A existência de uma rota de navegação não prova leitura, publicação ou execução. P: os quatro vínculos permanecem build, agora sobre os candidatos identificados no intake 28; os 18 H2 foram comparados com os candidatos L1 Relay e integrações e não mudaram. Os demais links continuam navegação; `bodies/` e receipts são locators do pacote H/forma lógica do candidato, não confirmação de que ele foi publicado.

- Maestro: `bodies/l1-maestro.md`
- Relay: `bodies/l1-relay.md`
- especialistas/adapters/Dock/Janitor/assets: `bodies/l1-integrations.md`
- aceite semântico L1 persistido: `evidence/L1-acceptance.json`
- fontes e cobertura Maestro: `receipts/L1-A/sources.json`, `receipts/L1-A/coverage.json`
- fontes e cobertura Relay: `receipts/L1-B/sources.json`, `receipts/L1-B/coverage.json`
- fontes e cobertura integrações: `receipts/L1-C/sources.json`, `receipts/L1-C/coverage.json`
- decisões J1/J2 L1: `judgments/J1-L1-A-v1-final.md`; `judgments/J2-L1-A-v1-final.md`; `judgments/J1-L1-B-v2.json`; `judgments/J2-L1-B-v2.json`; `judgments/J1-L1-C-v3.json`; `judgments/J2-L1-C-v3.json`

### Catálogo H2 dos intermediários L1

`index(scope, need)` lista apenas headings da root daquele need e não aceita `key`. No need `evidence`, a root é `s3-l1-maestro`; os dois corpos abaixo são intermediários. Para `Read(key, section, maxBytes)`, use a chave correspondente e, em `section`, exatamente um dos textos H2 abaixo (o texto após `## `), preservando número, acentos e pontuação. Isso permite ler a seção do intermediário sem adquirir o corpo inteiro. `maxBytes` é limite de recusa, sem truncamento. P: manter o mesmo contrato de leitura como referência H até nova qualificação nativa; a existência do candidato e a coincidência dos H2 não provam index/read em execução.

**`s3-l1-relay` — textos exatos de `section`:**

- `1. O que existe e quem decide`
- `2. Mapa contratual das famílias`
- `3. Entradas e semântica dos controles`
- `4. Drivers, execução e estado`
- `5. Auditoria, persistência e recuperação`
- `6. Authoring, hooks e material gerado`
- `7. Integrações externas e evidência preservada`

**`s3-l1-integrations` — textos exatos de `section`:**

- `1. População e necessidades`
- `2. Identidade e autoridade dos especialistas`
- `3. Árvores de skills, geração e instalação`
- `4. Discovery: pacote documental versus host efetivo`
- `5. Claude: integração, execução e recusas`
- `6. Claude: identidade, lifetime, conta e distribuição`
- `7. Capability assets: proveniência não é runtime`
- `8. Dock: duas superfícies e um receptor desktop`
- `9. Janitor: observação e notificação, sem limpeza automática`
- `10. Intenção, histórico e evidência de testes`
- `11. Alcance e gaps que acompanham o resultado`

Abra a menor rota que sustente a decisão. O reader deve citar a autoridade/gap do próprio artefato; a existência dessas rotas não promove L2–L4 nem prova publicação Atlas.

## 4. Profundidade por objetivo

### Alteração permitida

Leia entry + ownership. Identifique fonte autoral, owner e contratos compatíveis. Confirme os negativos: identidade não muda, gates não alargam, gerado não é editado e navegação não vira build dependency.

### Falha operacional

Leia entry + operational. Comece por identidade, estado, receipts e pré-condições reais. Classifique `failure`, `unknown`, `stale-not-dispatched`, `unavailable` ou `corrupt`; não transforme ausência de output em sucesso.

### Manutenção estrutural

Leia entry + maintenance. A receita precisa nomear fonte de verdade, gerados/cache, validação e checks negativos. Só depois abra L2/L3 e source receipts.

### Pergunta fora do escopo

Abstenha-se de afirmar conexão live, credencial, produção, custo, billing, CI ou economia sem evidência observada. Direcione a lacuna; não invente estimativa.

## 5. Autoridade e frescor

Todos os corpos desta S3 estão pinados ao baseline acima. O repositório pode ter avançado depois dele; use este conhecimento para entender o pin, não para declarar o estado atual de outra revisão. Specs e charters preservam intenção/histórico; código e composição observados no pin têm precedência para comportamento instalado, mas ainda não provam execução. P: a comparação estática está limitada ao pin de produto indicado no cabeçalho, e os deltas vêm das notas 18–27. Leitura de contexto Atlas por Lucy não demonstra mutation/ownership; mudanças posteriores ao pin não estão certificadas. [S3-R-103]

## 6. Regra de parada

Uma resposta é suficiente quando identifica: componente e owner, identidade/porta, fonte autoral, efeito permitido, negativos obrigatórios, evidência usada e desconhecidos. Não carregue o corpus inteiro para uma troca de label; não responda a uma falha multiporta usando apenas um catálogo.

## Evidência local de testes na revisão de PR

Para diagnosticar um resultado de teste ausente na revisão nativa, comece pelos comprovantes de execução do Maestro e da tarefa de backend. O ponto de ligação é review-session-tests.ts. [C:modules/maestro/coordination/src/v2/workflow/review-session-tests.ts, C:modules/maestro/coordination/test/lucy-session-tests.test.ts]

## Native Board — scoped source maintenance (aggregate)

User enters existing selected project; empty intent capture, canonical scopes and explicit owner/campaign policy determine eligible work. Feature flags preserve legacy; no default execution, ungranted authority or live model activation. Native Task/General preparation and scope changes remain independently constrained.

Consolidated native Board code slice, feature-gated; controlled host and local test evidence is distinct from real sandbox/provider, production rollout and native Genesis qualification. Source code tree `0322eedcb40dbbb9958bd20f6d6f8cf9977ab301`. Direct source anchors: `modules/maestro/coordination/src/v2/board-native-admission.ts`; `modules/maestro/coordination/src/v2/board-native-evidence.ts`; `modules/maestro/coordination/src/v2/board-native-insights.ts`; `modules/maestro/coordination/src/v2/board-native-integration.ts`; `modules/maestro/coordination/src/v2/board-native-mandate.ts`; `modules/maestro/coordination/src/v2/board-native-package.ts`. The exact mode/blob stamps for all affected paths and direct keys are in [updates.json](../../updates.json). Prior historical claims, holds and generation receipts above retain their original scope.

### Scoped native plan-repair continuation (2026-12-31)

The existing selected-project native planning start endpoint reuses the original admission and recorded repair checkpoint. No second staging request or new planning session; scope/revision/model checks precede the explicit model-bearing turn.

### Scoped actionable hold evidence (2026-12-31)

The existing native planning GET provides additive exact CLARIFY details; the same start route can return the exact recorded CLARIFY without further provider transport or planning promotion.

### Native admission clarification generation (2026-12-31)

Workroom exposes only the current exact recorded clarification and a bounded owner text field. Registering clarification has no model call; the separate prepare action queues the fresh generation and Start planning is explicit. Refresh after uncertain ACK observes the new generation rather than repeating the POST.

### Native Task FIX_FIRST repair — 2026-12-31

The native repair preparation entry is enabled only by existing Task start and grade opt-ins and exact current reviewed scope. It queues without model transport; the current Task start endpoint consumes the new exact queue, not the older review or an arbitrary prompt.
