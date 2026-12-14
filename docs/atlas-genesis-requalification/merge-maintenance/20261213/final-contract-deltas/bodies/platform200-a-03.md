# Plataforma A — distribuição, releases e gates

Corpo de autoria estática; decisões de revisão ficam no índice/resumo do pacote. Camadas L1–L2. Baseline: `1cde2ff7a71bcf7aecb5d030917b577165135d38`. A análise registra o que os workflows declaram, sem execução, consulta a runs ou inferência de branch protection.

## P028 — .github/workflows/nix-eval.yml

Blob Git: `a2bbeb479158cde6911ec966a4dd0151edd771ae`. **Natureza:** workflow declarativo de avaliação Nix.

Label `epic` ou dispatch admite um job de 15 minutos. Eventos não admitidos usam grupo separado para não cancelar uma execução válida. Após instalar Nix, o script pede metadata e estrutura do flake e avalia `drvPath` de `orchestra` e `devShells.default` nos quatro sistemas Linux/Darwin x64/ARM64. Falha nessas avaliações termina com erro; falha de `desktop`, explicitamente opcional por TODO, produz somente warning.

Avaliar derivação demonstra um contrato de avaliação, não construção nem execução de saída. A frase final “All evaluations passed” pode coexistir com warnings de desktop, portanto não equivale a sucesso obrigatório de todos os produtos. Existência e execução atual dessas saídas não foram comprovadas.

Evidência: L5–28 — admissão e toolchain; L30–63 — avaliações obrigatórias; L65–97 — desktop opcional e devShells.

## P025 — .github/workflows/distribution-bundle.yml

Blob Git: `9ff7ba447f6da199891615d43756498bd9e99eb6`. **Natureza:** workflow reutilizável de qualificação declarada.

Push na branch homônima, dispatch ou chamada reutilizável admitem dois grupos. `static` verifica tipos nos cinco pacotes enumerados e delega verificações de imports/tamanho/diff contra dev. `qualification` enumera dez linhas: regressões CLI nos seis pares OS/CPU, Core Linux/Windows x64 e musl Linux x64/ARM64. `max-parallel: 12`, `fail-fast: false` e timeout de 90 minutos delimitam execução. O programa embutido valida lane, plataforma e CPU contra processo e runner, resolve caminhos reais, exige uma lista não vazia de argumentos textualmente distintos, verifica se cada arquivo é regular e se seu caminho real está sob o pacote, e produz `.distribution-files`; não aceita simplesmente um filtro textual arbitrário.

As lanes CLI adquirem/verificam Deno e todas preparam ripgrep e Omni. Condições adicionais solicitam testes Windows Job, ABI POSIX, produtores tree-sitter, consumidor desktop, ELF Schema e parser. A execução lê a lista exata, aumenta prazo para musl e gera nonce aleatório. Preserva status de Bun e de `tee`, escreve a declaração do nonce somente após Bun terminar e sempre pede `controlVerdict` começando por PASS vinculado. Logs faltantes/controle inválido falham; artifacts são sempre tentados por sete dias com ausência tratada como erro.

Esses são mecanismos declarados, não comprovação de asserções dos testes externos. O comentário de publicação é sustentado localmente pela chamada bloqueante em P036 para CLI; este YAML sozinho não controla todos os canais nem branch protection.

Evidência: L1–37 — admissão e grupo estático; L38–115 — matriz; L129–156 — validação de host/arquivos; L157–220 — dependências e gates delegados; L221–267 — execução, nonce, status e retenção.

## P027 — .github/workflows/nix-distribution.yml

Blob Git: `f46f9c6db20067a495eff609e2c544ceb5efe401`. **Natureza:** workflow declarativo em fases de medição/verificação.

O job `prepare` pede `complete-distribution.py request` antes de instalar Nix e compara o pedido com inputs de dispatch. Só aceita `measure`/`verify`; verificação exige run e attempt positivos. A matriz é derivada dos sistemas publicados no flake e traduzida por `toolchain_metadata.py`. Cada worker usa o runner do sistema e checkout suficiente para preservar parentes necessários aos controles de hashes.

Medição chama `check-distribution.sh measure`; verificação captura metadados do run/tentativa, workflow, repositório, commit, comparação, jobs e artifacts via API, identifica os downloads necessários, valida proveniência e passa o diretório medido ao verificador. Não basta aceitar um nome de artifact. `completion`, sempre agendado após prepare/workers, exige sucesso dos dois grupos, baixa evidência da própria tentativa e delega agregação e mutações negativas. Arquivamento finito e upload de falhas são sempre tentados, com retenção de 14 dias.

A condição de pedido depende do script delegado, detalhado em P115. Medição bem-sucedida permanece captura candidata, não qualificação dos builds consumidores. APIs, downloads e execuções descritos não foram chamados aqui; a declaração não demonstra que um pedido válido ou um conjunto completo de evidências existe atualmente.

Evidência: L3–90 — pedido, fase, identidade e matriz; L91–146 — worker e proveniência; L147–162 — preservação nativa; L163–211 — completion e retenção.

## P036 — .github/workflows/release-cli.yml

Blob Git: `84d12627da5287bea983a759ef4c9553213f2265`. **Natureza:** workflow manual de montagem e publicação CLI.

`publish` e `sign` começam falsos. `plan` exige versão numérica em três partes; publicar exige ref dev e recusa release/npm já encontrados. Consultas malsucedidas estão no ramo de “não encontrado”, sem distinguir erro de serviço de ausência. Um snapshot models.dev validado é compartilhado por todos os alvos. Seis builds em hosts nativos e dois builds musl em imagens Rust fixadas por digest produzem arquivos; a CLI recebe versão solicitada e canal latest. Identidade do host e versão executada são verificações explícitas/delegadas.

Assinatura é opcional inclusive ao publicar. Quando habilitada, o ambiente release fornece credenciais: macOS assina todos os Mach-O encontrados, verifica assinatura e exige notarização aceita; Windows usa OIDC, delega assinatura de `.exe/.dll/.node` e confere Authenticode. A assinatura precede payload, arquivo e checksum, preservando os bytes assinados nos canais. O comentário admite limite da primeira execução offline para binários Mach-O sem ticket stapled. A limpeza de keychain é sempre tentada sob a condição de identidade exportada.

`assemble` extrai os arquivos, delega montagem dos canais, cria tarballs npm antes do transporte que perderia modos e executa smoke de versão dos pacotes Linux GNU/musl. Publicação depende de `assemble` e da chamada `qualify` a P025 no contexto da release. Publica primeiro pacotes de plataforma, depois wrapper npm com proveniência, depois GitHub release no SHA da execução. A sequência não é transacional: um erro posterior pode deixar pacotes já publicados, e não há rollback/reconciliação descritos. A existência do ambiente release não demonstra regras de aprovação configuradas; nenhuma publicação ou assinatura foi observada nesta análise.

Evidência: L3–56 — política e pré-condições; L58–132 — snapshot/build; L133–240 — assinatura, versão e payload; L242–284 — musl; L286–342 — montagem e smoke npm; L344–387 — qualificação e publicação.

## P037 — .github/workflows/release-desktop.yml

Blob Git: `538cefa7dc28af5f16cb5e82f813863988c65d77`. **Natureza:** workflow manual de instaladores e feed desktop.

Concorrência global serializa releases sem cancelar a em curso. Versão/sign/publish governam montagem e publicação; publish exige dev e verifica release/tag existentes. O produtor Linux recebe pares Omni e tree-sitter de hosts apropriados, constrói efetivamente quatro CLIs — Windows x64/ARM64 e Linux x64/ARM64 — apesar do nome da etapa falar em três, e exporta árvores auxiliares com canal prod/versão coerentes. Os builds desktop macOS x64/ARM64, Windows x64/ARM64 e Linux x64 dependem desse produtor; Windows consome `ORCHESTRA_CLI_PREBUILT_DIR`.

Flags distinguem unsigned de signing obrigatório. Build prepara recursos, compila renderer sem sourcemaps conforme comentário e chama electron-builder com publicação desabilitada. A coleta exige exatamente um instalador por extensão esperada, inclui blockmaps opcionais e feeds, e verifica que o app aponta a `desktop-latest`. Se sign, macOS verifica assinatura/Gatekeeper e notariza/staple o DMG; Windows confere assinaturas dos executáveis selecionados. Linux permanece sem assinatura pelo contrato descrito. Keychain é limpo em etapa sempre elegível.

`feed` agrega feeds, exige os três arquivos de plataforma e calcula SHA256SUMS; validação de tamanho/SHA-512 dos payloads é delegada a `finalize-latest-yml.ts`. Publish depende desse feed, cria release versionada sem marcador Latest e atualiza `desktop-latest`: payloads primeiro, feeds depois, exclusão dos assets não mais referidos por último. A ordem reduz referências antecipadas, mas não é transação atômica nem prova atualização instalada. Não há chamada direta ao bundle completo de P025 neste grafo. Proteções do ambiente, execução de instaladores e sucesso do updater não são estabelecidos pelo YAML.

Evidência: L3–57 — contrato/admissão; L59–151 — produtor Windows/WSL; L153–182 — matriz e flags; L188–298 — preparação/assinatura/build; L300–381 — coleta/verificação; L383–426 — feed; L428–493 — publicação ordenada.

**Incremental merge delta — dev `d373b3b5c59b17fafa49c4cc55e25a967c633052` (#1990, #1999, #2006, #2007).** **P025/P036/P037 — atualização do contrato de distribuição.** Os produtores CLI/Desktop agora constroem artefatos originais e recusam publish=true, que pertence a release-promote. O snapshot de modelos é vinculado aos dois produtores; os pares Omni GNU portáveis são verificados no archive CLI e nas duas localizações Desktop DEB, com floor GLIBC_2.17 e supervisor estático. A lane de installed release verifica identidades dos produtores, digests, instalação e assinaturas/update quando aplicáveis; Windows funcional unsigned não implica assinatura. O run 49123118792 permaneceu red nos dois produtores Windows, com consumidores Windows skipped; sete células instaladas Linux/macOS passaram. O relato é do run original, não autorização de release. Os novos locadores release-installed e guia de release são evidência adicional, não membros históricos do Platform200.

Pinned sources: [.github/workflows/distribution-bundle.yml](https://github.com/gustavomhss/hugr-orchestra/blob/d373b3b5c59b17fafa49c4cc55e25a967c633052/.github/workflows/distribution-bundle.yml); [.github/workflows/release-cli.yml](https://github.com/gustavomhss/hugr-orchestra/blob/d373b3b5c59b17fafa49c4cc55e25a967c633052/.github/workflows/release-cli.yml); [.github/workflows/release-desktop.yml](https://github.com/gustavomhss/hugr-orchestra/blob/d373b3b5c59b17fafa49c4cc55e25a967c633052/.github/workflows/release-desktop.yml); [.github/workflows/release-installed.yml](https://github.com/gustavomhss/hugr-orchestra/blob/d373b3b5c59b17fafa49c4cc55e25a967c633052/.github/workflows/release-installed.yml); [docs/guides/releases.md](https://github.com/gustavomhss/hugr-orchestra/blob/d373b3b5c59b17fafa49c4cc55e25a967c633052/docs/guides/releases.md). Original historical evidence and scope are preserved; no new approval or native publication.

**Post-pin correction — dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410` (#2008).** A lane Linux de release-installed delega a instalação e o driver à action installed-linux-journey. Por padrão usa três turns scripted-loopback, sem relay; exige recibo de entrega com source/tree exatos, mesmo backend, saída normal, uma chamada MCP issue_receipt, hash de delivery.txt, histórico igual após reload e screenshot. O rehearsal Linux unsigned é separado; live opt-in exige autorização e identidade exata, limita a três requisições sintéticas de preço zero e não substitui assinatura, promoção ou prova do provider direto. O resultado funcional posterior de #2008 permanece no SHA original; não converte o RED anterior em PASS retroativo.

Pinned sources: [.github/workflows/release-installed.yml](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/.github/workflows/release-installed.yml); [.github/actions/installed-linux-journey/action.yml](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/.github/actions/installed-linux-journey/action.yml); [docs/guides/releases.md](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/docs/guides/releases.md). Author-side correction; no independent verdict or native publication.

**Post-merge evidence delta — #2008, exact dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410`.** **P025/P037/P039 — recibos pós-merge, não mudança do inventário.** A execução 49171460478 em 7a32f2582a comprova 9/9 jornadas Beta: quatro macOS assinadas/notarizadas, duas NSIS Windows unsigned, três Linux sem requisito de trust. O agregado registra signing-policy PASS, platform trust incomplete-or-limited, independentQualification pending e published=false; a revisão de agente aparece separadamente no PR. O full test 49171500636 no mesmo SHA ficou FAILURE, 120/122; diagnósticos Windows posteriores não reproduziram nem fecharam as causas. Preservar os resultados unsigned anteriores e separar produção, trust, testes e promoção. Evidence: [native matrix 49171460478](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49171460478), [full test 49171500636](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49171500636), [PR #2008](https://github.com/gustavomhss/hugr-orchestra/pull/2008), exact artifact custody in this ledger. No new product execution, semantic vote or publication.

## P039 — .github/workflows/test.yml

**Final bounded merge supplement — #2008.** A escrita de cache compartilhado de dev exige o workflow_ref exato do cache-warm e evento autorizado; ref dev isolada não concede publicação. A árvore Windows de testes de release usa chave test-only e workflow_ref correspondente à release, não dependências de assinatura/publicação. O resolver de aprovação aceita os dois refs feature explicitados com decisão vazia, sem transformar o ramo em merge aprovado; demais refs fora da lista recusam. Os recibos originais permanecem separados do resultado full test 120/122 FAILURE. Não alterar população histórica Platform200. Evidence: exact target source pins in this ledger and [PR #2008](https://github.com/gustavomhss/hugr-orchestra/pull/2008). No new semantic vote or runtime admission.


Blob Git: `93862b55ca3408729bb07c0d7cac51946217e444`. **Natureza:** workflow declarativo de testes com seleção e reúso.

Label `epic` ou dispatch admite a execução; labels alheios não cancelam o grupo válido. Inputs controlam e2e Windows, modo cold e pacotes de uma lane. Atlas tem detecção própria de escopo por paths ou lista manual, instalação npm separada, baseline e verificações delegadas; a suíte de produto em PR depende de alteração de código enumerada. O job Omni produz binários da mesma execução para os consumidores Linux/Windows.

`unit-rest` divide Linux entre Core, app/servidor/clientes, CLI, complemento de bibliotecas e gates HttpApi/Relay; Windows divide Core em oito shards e mantém complemento separado. Shards Linux `packages-*` recusam seleção sem tarefa. Uma lista manual é intersectada com pacotes da lane e pode causar skip legítimo; Core Windows distribui a lista ordenada de testes por módulo e exige ao menos um arquivo. Turbo executa pacotes serialmente, continua dependentes de tarefas bem-sucedidas e grava cache mesmo após falha do job. `cold` desabilita restauração e consulta de PASS anterior; não muda as asserções de produto.

Gates de geração/HttpApi/Relay e rollback legado têm condições próprias; benchmark Relay fica excluído. O e2e usa três shards com backend mockado por página, Windows opcional e cache `previous-pass` que pode dispensar o teste. A lista vazia de specs falha; artifacts preservam diagnóstico, e apenas a sequência bem-sucedida chega ao registro de PASS com chave não vazia. Os seletores Atlas/e2e usam comparações textuais que não aplicam a mesma normalização da interseção de unit tests; consumidores devem fornecer nomes exatos, sem presumir uniformidade de parsing. A tentativa de fixar Node 24.15 no e2e precede setup-bun, que seleciona Node 24 em P019: a intenção do comentário não estabelece preservação daquele patch específico. Tempos históricos nos comentários e caches são relatos/reúso, não execução atual; a topologia não comprova proteção de merge.

Evidência: L5–35 — inputs/admissão; L45–165 — escopo Atlas; L167–230 — produtor/matriz; L237–336 — preparação/cache e chamadas de controles; L338–389 — seleção, shards, execução e persistência; L391–435 — gates/rollback; L437–557 — e2e, Node, cache e PASS.
