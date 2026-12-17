# Atlas Ownership · briefing para execução no Codex

**Objetivo** — Dado um arquivo real do Orchestra, um agente autorizado deve conseguir descobrir a unidade responsável, consultar o que precisa preservar e rastrear cada afirmação até a revisão que a sustenta. Uma fonte alterada deve bloquear o uso da informação vencida até o reparo.

| Referência | Valor |
| --- | --- |
| Repositório | `gustavomhss/hugr-orchestra` |
| Branch de trabalho | `atlas-ownership-rollout` |
| Base observada | `dev` em `8816183efa6e3c2fafa908f624fd5fedb9f8d5df` (#2042) |
| Entrega pedida ao próximo executor | Implementação, cobertura medida, testes Linux e PR para `dev` |
| Material de apoio | [Critérios de aceite](ACEITE.md) e [prompt de retomada](PROMPT.md) |

## Comece pela diferença entre acervo e cobertura

O Genesis entrega 190 documentos em cinco escopos. Os 380 vínculos verificam revisões desses documentos. A unidade de cobertura do Own é um caminho de código. Um documento pode servir a várias unidades, e uma unidade pode exigir vários fatos. A contagem de documentos não define o número de skills.

Na base acima, [OWN-COVERAGE.json](../../modules/atlas/.orchestra/skills/own/OWN-COVERAGE.json) enumera uma unidade, `packages/genesis`, relativa a `modules/atlas`. O caminho no monorepo é `modules/atlas/packages/genesis`. O [snapshot](../../modules/atlas/OWN-SNAPSHOT.json) ancora três arquivos. A [skill gerada](../../modules/atlas/.orchestra/skills/own/cGFja2FnZXMvZ2VuZXNpcw/SKILL.md) é um controle de partida. O snapshot do host na raiz e o catálogo de territórios na raiz ou em `modules/atlas` não foram encontrados nessa base. Verifique também a configuração efetiva de cada provedor antes de diagnosticar ausência em execução.

As sete skills manuais de manutenção terminadas em `-ownership` na raiz orientam contribuidores. Preserve-as separadas das geradas. Siga [AGENTS.md](../../AGENTS.md), inclusive a proibição de incluir essas skills em `seat.skills`. O consumo em execução passa pela interface governada.

## Ponto de partida verificado em 15/12/2026

O [recibo do #2042](https://github.com/gustavomhss/hugr-orchestra/blob/d297b63609efed8548e74f1a51779feae916aec9/docs/atlas-genesis-requalification/automation/releases/8816183efa6e3c2fafa908f624fd5fedb9f8d5df/cursor.json) e a [CI Linux](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49630476756) identificam a geração `b96c846bb3c2d8aae7f7e56eb5d72312adf42d466cf55863fa9c3e247dd8a9fa`. O ZIP privado `atlas-genesis-8816183efa6e.zip` tem SHA-256 `3a0b1d11557aaf72645cc2569b4d780de28016a44048db3ce23c34748aa5b154`. Os hashes servem para reproduzir este corte. Consulte o cursor vigente se a base avançar. Registre separadamente a revisão das fontes do produto e a revisão do snapshot Own.

Use o #2042 como caso de regressão entre pacotes. Compare `apps/desktop/src/main/desktop-main.ts`, `apps/desktop/src/main/background-cli.ts`, `apps/cli/src/services/daemon.ts` e o [guia de inicialização](../guides/desktop-startup.md). Peça ao agente que explique quem mantém o ciclo de vida do serviço quando o Desktop instalado no macOS encontra `owner-live`. A resposta deve separar a tentativa inicial com processo próprio da recuperação condicional por meio do serviço da CLI, registrar os limites de custódia e apontar as fontes. Isso testa uma decisão operacional atual. O nome do serviço ou do diretório não determina o seat responsável.

## Ordem de trabalho

### 1. Fixe as entradas e descubra o universo elegível

- Atualize as referências, confirme a branch e compare com `origin/dev`. Preserve alterações de terceiros. Registre o SHA usado, a raiz do projeto, a raiz das fontes e a localização dos artefatos lidos pelo Maestro.
- Inventarie os caminhos versionados em `apps/`, `modules/`, `packages/`, `native/` e demais superfícies executáveis ou operacionais. Use manifests, fronteiras de módulos, responsáveis documentados e dependências reais. Decida a granularidade por responsabilidade coesa. Explique divisões, sobreposições, exceções e arquivos fora das unidades. Diferencie código próprio de dependências vendorizadas, saídas geradas e fixtures.
- Versione um inventário independente dos arquivos já gerados. Para cada unidade registre ID canônico, caminho, escopo, responsável e fonte da atribuição, criticidade e prova, fatos e relações relevantes, situação e motivo de eventual bloqueio. Publique os denominadores de unidades e de arquivos. Mantenha itens sem evidência na fila de pendências.
- Para consultar o Genesis use o último corte íntegro indicado por `docs/atlas-genesis-requalification/automation/current.json` na branch `genesis-requalification`. Confira produto, geração e digest antes de usar o acervo privado. Se o Codex não tiver esse acesso, registre a lacuna e continue com fontes versionadas e testes independentes. Nunca copie ZIP, chave, store privado ou dados locais para Git, logs ou artefatos públicos.

### 2. Prove a integração com uma unidade real

Comece por uma unidade fora de `modules/atlas`, por exemplo `packages/core/src/session`, se o inventário confirmar essa fronteira. Mantenha o bootstrap como controle. Demonstre o percurso de uma afirmação real da fonte até o agente.

1. Confira no código como a geração Genesis se relaciona com o store de fatos lido por `buildOwnSources`. Registre quais fatos entram, com IDs, fonte, revisão, estado e autoridade. Se faltar a ligação, implemente uma conversão rastreável para candidatos ou use a via governada existente. Não promova texto documental a fato por mera coincidência de nomes.
2. Use o [catálogo de territórios](../../modules/atlas/docs/reference/commands/territory.md) com responsáveis e níveis apoiados por decisão válida. Respeite a ratificação exigida. Não simule identidades ou autorizações. Quando necessário, [mine](../../modules/atlas/docs/reference/commands/mine.md) propõe candidatos e [promote](../../modules/atlas/docs/reference/commands/promote.md) exige governança. Não presuma que ambas as etapas são obrigatórias para fatos já válidos.
3. Confira o briefing de [atlas own](../../modules/atlas/docs/reference/commands/own.md). Use [own-export](../../modules/atlas/docs/reference/commands/own-export.md) a partir da raiz correta, com destino temporário fora de `.atlas/`. Revise a exportação completa, incluindo unidades preservadas. O materializador substitui o conjunto inteiro.
4. Materialize com o contrato compilado e confira os blobs no Git. Compare as duas execuções byte a byte. Verifique papel, dono, nível, invariantes, armadilhas, orientação consultiva separada, dependências, consumidores e referências mais finas quando aplicáveis. Exija fatos atuais e úteis. Uma lista vazia de relações precisa de explicação quando o código mostra dependências.
5. Carregue o catálogo e a unidade com `atlas_context` em projeto descartável pelo caminho nativo do Maestro. Registre uma decisão concreta de implementação ou revisão sustentada pela skill e o recibo da chamada. Repita com origem alterada e confirme a recusa. Uma leitura isolada do Genesis pela CLI não prova esse fluxo.

### 3. Resolva a diferença de raízes antes de ampliar

O [materializador](../../modules/atlas/scripts/materialize-own-snapshot.mjs) usa o diretório atual e admite `ATLAS_SOURCE_ROOT=.` para um snapshot do host. O [resolvedor Git](../../modules/atlas/scripts/git-source-root.mjs) distingue a árvore do host da árvore do módulo. O [guard](../../modules/atlas/harness/gates/own-snapshot-guard.mjs) chama o resolvedor sem essa opção na base observada. O [reparo](../../modules/atlas/packages/cli/src/repair-cli.ts) procura o script relativo ao diretório atual. Os workflows atuais prefixam ou executam caminhos de `modules/atlas`.

Teste a combinação real de raiz, implementação compilada, diretório de saída e `sourceDirectory`. Alinhe exportação, materialização, guarda, reparo e leitura. Preserve o uso independente do módulo. Evite ancorar a saída gerada como entrada dela própria. Não relaxe as verificações de ancestralidade, links ou limites de diretório.

### 4. Amplie e mantenha a cobertura

- Depois do piloto, processe o inventário em lotes reproduzíveis. Componha as skills pelo [contrato de snapshot](../../modules/atlas/packages/retrieval/src/own-snapshot.ts) e [renderizador](../../modules/atlas/packages/retrieval/src/own-artifact.ts). Preserve a distinção entre orientação e regra vinculante. Não escreva recibos à mão.
- Confira a [fonte do Maestro](../../modules/maestro/coordination/src/v2/atlas-source.ts) e a [ferramenta](../../modules/maestro/coordination/src/v2/tools/atlas.ts). Teste `catalog`, `unit` com ID exato e `anchor` somente no papel autorizado. Preserve o isolamento entre projetos.
- Estenda [atlas-guard](../../.github/workflows/atlas-guard.yml) e [atlas-worklist](../../.github/workflows/atlas-worklist.yml) para detectar também unidades novas, arquivos ainda sem âncora, remoções, renomeações e dependentes afetados. Compare inventário esperado e cobertura real. A fila vazia atual só informa que as unidades conhecidas não ficaram obsoletas.
- Complete o [reparo](../../modules/atlas/docs/reference/commands/repair.md) em ambiente com acesso legítimo ao store. CI sem store hoje só enumera pendências. Teste a execução segura em Linux, revalide HEAD antes de publicar, evite PRs duplicados e mantenha o último conjunto íntegro em falha. Demonstre como uma alteração que o guard bloqueia é corrigida ainda no PR. O reparo pós-merge cobre o que chegar à dev.
- Consulte D21, D24 e D25 em [DECISIONS.md](../../specs/atlas-ui/build/DECISIONS.md). Se o comportamento divergir da especificação, documente a diferença com evidência executável.

## Limites da entrega

Use o conector GitHub e GitHub Actions Linux. Respeite as instruções de cada pacote, os controles Omni e Guardrail. Não rode testes no computador do usuário. Não use IA paga externa. Não altere a automação Genesis, suas branches de operação ou o PR #2036 de retenção. Não faça push direto na dev, force push ou merge com verificações pendentes.

Conclua o trabalho de produto com as provas de [ACEITE.md](ACEITE.md). Registre no PR o que foi implementado, o que permanece sem cobertura e o procedimento de reversão. Se faltar ratificação, descreva exatamente quais unidades e qual decisão faltam. Continue as demais frentes sem fabricar evidência.
