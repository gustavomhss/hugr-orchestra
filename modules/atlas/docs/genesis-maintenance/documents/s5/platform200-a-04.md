# Plataforma A — contratos de distribuição e derivação Nix

Corpo de autoria estática; decisões de revisão ficam no índice/resumo do pacote. Camadas L1–L2. Baseline único: `1cde2ff7a71bcf7aecb5d030917b577165135d38`. Documentos são intenção ou relato situado no tempo; Nix e shell descrevem implementação observada estaticamente. Nenhuma avaliação, medição, build ou prova nativa foi executada.

## P104 — docs/specs/distribution/CONTRACT.md

Blob Git: `df848cf1fb73e28f8f1ecf4a6f62c6e750f65b18`. **Natureza:** contrato documental de preparação/qualificação.

Define payload completo com manifesto, árvore `bin`, descritor `orchestra-distribution-v1` e checksum que também cobre o descritor. O conjunto de entradas deve ser exato, com paths portáveis e arquivos/diretórios reais; links, membros reservados desconhecidos, companions ausentes e alvo nativo incompatível são recusados. Publicação é imutável em namespace do produtor; reúso exige conjunto e digests iguais, preservando conflito existente. Captura não executa artefatos. O export de binário schema1 de Runtime/Desktop é contrato separado.

POSIX deve validar archive e payload antes de ativar versão completa via symlink atômico, com lock e preservação da versão anterior; npm deve transportar companions e dependências opcionais em versão exata. Qualificação requer CLI real instalada, duas versões, loading de companions e extração das skills em estado isolado; fixture sintética é apenas calibração. Extensões especificam musl nativo, Windows ARM64/fechamento de Job e Deno oficial em seis alvos sem inferir musl. O texto registra retirada de inferência hospedada, dez linhas mais static e qualificação bloqueante na publicação CLI.

É requisito, não prova de implementação integral. O path `packages/cli` no contrato está defasado frente a `apps/cli` nos workflows P025/P036; descrições de fechamento histórico não validam este baseline. Publicação, assinatura e qualificação têm autoridades distintas e continuam exigindo evidência própria.

Evidência: L3–11 — baseline e payload; L13–22 — canais e autoridade de qualificação; L24–33 — extensão, dez lanes e limites.

## P105 — docs/specs/distribution/EVIDENCE.md

Blob Git: `32f4e0dd7a2dc61e4c46e6c3895c555416ebc406`. **Natureza:** relato histórico e mapa documental de evidências.

Organiza snapshots, runs, versões de teste e árvores de landing; diferencia fixtures sintéticas, prova nativa, mutações RED e limitações por sistema. Registra que versões de qualificação não são publicação, que falhas parciais não equivalem a bundle verde e que certos testes de processo não provam um turno público de modelo/tool. A extensão mapeia fontes de aceitação e obrigações de cleanup, ABI, Deno e Job. Depois narra bundle histórico de 14 jobs, falhas de polling/serviço/modelo e retirada da lane provider em 2026-10-27; as fases opt-in anteriores são marcadas superseded.

O documento contém estado misturado: L84–101 chama de “current” uma matriz de 13 linhas incluindo AUR/provider; P025 tem dez linhas, sem esses canais. L133 nomeia `@hugr/cli`, mas P036 publica `@humanguardrail/cli`. L135 ainda descreve Homebrew/AUR e ausência de assinatura, enquanto P036 implementa assinatura opcional e não publica tais canais. Paths legados `packages/cli`/`packages/omni` também devem ser tratados como referências históricas. O relato final de compatibilidade de versões CLI/Desktop é aviso documental situado, sem prova atual de migração de banco nesta fatia.

Nenhum run ou URL histórico foi consultado como nova prova. A leitura cobre o texto completo, inclusive as tabelas, mas não valida as fontes externas citadas. O valor transferível é o alcance e a limitação de cada tipo de prova, junto das divergências de manutenção; os PASS de outros SHAs não são aceite do baseline presente.

Evidência: L3–16 — versões e closure histórica; L18–66 — tabela, mutações e fronteiras; L68–105 — extensão e matriz antiga; L107–129 — qualificação narrada e retirada/supersessão; L131–137 — release e divergências.

## P106 — docs/specs/distribution/STACK.md

Blob Git: `3f926209343ab1671db9483036937c4c656cadd2`. **Natureza:** plano/registro documental de composição.

As 22 linhas da preparação original e cinco da closure Windows/AUR atribuem escopos de revisão a branches históricas. O procedimento exige deltas independentes, PR sucessor sobre predecessor, landing de baixo para cima preservando ancestry, retarget antes de apagar pai e nova qualificação se a história for reescrita. A seção histórica registra igualdade de árvores; isso é relato, não comparação realizada aqui. O próprio texto declara que Homebrew/AUR foram retirados posteriormente.

O panorama de extensão ainda diz “composition forthcoming”, inclui provider/AUR e 13 linhas pendentes. Esse trecho não representa a matriz de dez linhas nem a retirada de provider expressas em P104/P025. A necessidade documental é datar e reconciliar o panorama, preservando a história em vez de confundi-la com plano corrente. Nomes de branches servem navegação histórica, não dependências atuais de build ou autorização de publicação.

Evidência: L3–38 — stack original e procedimento; L40–52 — closure histórica; L54–58 — panorama divergente.

**Incremental merge delta — dev `d373b3b5c59b17fafa49c4cc55e25a967c633052` (#1990, #1999, #2006, #2007).** **P104/P105/P106 — leitura atual delimitada.** O contrato de distribuição deve distinguir build/qualificação dos produtores, prova de instalação e promoção dos artefatos originais. A lane GNU CLI produz addon portável e supervisor estático, compara os bytes arquivados e verifica o floor GLIBC_2.17; a prova de CLI instalada usa Ubuntu 22.04. A promoção não recompila nem edita artefatos aprovados, exige os recibos e digests da versão. Isto resolve apenas a descrição antiga de publicação direta e de compatibilidade GNU, não requalifica derivações Nix ou os demais caminhos históricos.

Pinned sources: [.github/workflows/distribution-bundle.yml](https://github.com/gustavomhss/hugr-orchestra/blob/d373b3b5c59b17fafa49c4cc55e25a967c633052/.github/workflows/distribution-bundle.yml); [.github/workflows/release-cli.yml](https://github.com/gustavomhss/hugr-orchestra/blob/d373b3b5c59b17fafa49c4cc55e25a967c633052/.github/workflows/release-cli.yml); [docs/guides/releases.md](https://github.com/gustavomhss/hugr-orchestra/blob/d373b3b5c59b17fafa49c4cc55e25a967c633052/docs/guides/releases.md). Original historical evidence and scope are preserved; no new approval or native publication.

**Post-pin correction — dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410` (#2008).** O guia acrescenta rehearsal Linux unsigned do DEB, entrega Maestro/MCP em loopback e modo live explicitamente autorizado de até três decisões sintéticas de preço zero. Exige identidade exata do candidato e recibo. O cenário não qualifica o prompt completo do Maestro, integração direta do provider, assinatura ou instalação nas demais plataformas. A derivação Nix e a validação de release continuam separadas.

Pinned sources: [docs/guides/releases.md](https://github.com/gustavomhss/hugr-orchestra/blob/7a32f2582a509f6507bf48c402d1bfb9f09e4410/docs/guides/releases.md). Author-side correction; no independent verdict or native publication.

**Post-merge evidence delta — #2008, exact dev `7a32f2582a509f6507bf48c402d1bfb9f09e4410`.** **P104/P105/P106 — evidência posterior delimitada.** O run 49171460478, fixado no dev 7a32f2582a, fornece 9/9 instalações Beta com quatro checks macOS de assinatura/notarização válidos, Windows unsigned e Linux trust N/A. Não é evidência de download público, reputação, upgrade assinado, rollback ou promoção. O full test 49171500636 continua FAILURE (120/122); os diagnósticos focalizados não estabelecem as causas. Os artefatos públicos 0.3.13 apontam à revisão anterior 5dc5cba213 conforme PR #2008. Não converter este recibo de distribuição em execução Nix ou alterar o manifesto histórico. Evidence: [native matrix 49171460478](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49171460478), [full test 49171500636](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49171500636), [PR #2008](https://github.com/gustavomhss/hugr-orchestra/pull/2008), exact artifact custody in this ledger. No new product execution, semantic vote or publication.

## P108 — nix/W5-readiness.md

Blob Git: `a71142ffbbb2a7e84d776629dfbb935e0c2b2adc`. **Natureza:** readiness documental com inspeção histórica e proposta não executada.

O cabeçalho conserva bloqueios antigos, informa wiring consumidor não validado e hashes pendentes, e distingue o produtor posteriormente existente. A verificação relatada é ausência de Nix no host de então; nenhuma execução Nix é afirmada. Tabelas descrevem a closure daquele snapshot, limites de `--single`, identidade/schema/ABI, responsabilidade por hashes e inputs finais que o produtor deve fornecer. O procedimento proposto só aceita `got:` do mismatch esperado depois de instalação e normalizações concluídas, pede builds nativos por sistema, outputs/referências e comparação de schema com autoridade aprovada.

O diff ao final propõe tornar `orchestra-desktop` obrigatório e acrescenta controles negativos, explicitamente ainda não executados. P028 conserva `desktop` opcional, de modo que a proposta não pode ser descrita como aplicada. Já os bloqueios antigos de staging/default de dependência não devem ser transferidos automaticamente: P110 usa `orchestra.cliArtifacts` e P112 referencia `node_modules.nix`. O documento fornece orientação e fronteiras de ownership, não certificação atual de Electron, schema ou hashes; a distinção histórica é parte essencial da sua leitura.

Evidência: L1–35 — autoridade e ausência de execução; L37–108 — contrato histórico/bloqueios; L110–138 — inputs/ownership; L140–198 — procedimento de hash/build; L200–249 — proposta e negativos pendentes.

## P109 — nix/check-distribution.sh

Blob Git: `6256c3936ff1fe82957148185fa7fc3126b7b18c`. **Natureza:** implementação shell de captura/verificação, analisada sem execução.

Admite modo/sistema/revisão/diretório fresco; verify exige `GITHUB_ACTIONS=true`, um diretório de proveniência existente e IDs de run/tentativa inteiros positivos; essas condições de ambiente não autenticam por si a execução em Actions. A validação de proveniência é delegada separadamente a `complete-distribution.py provenance` (L82–83). Recusa HEAD divergente, árvore suja, evidência dentro do checkout e host Nix incompatível. `run` registra comando escapado, stdout/stderr, exit e duração; o trap final registra `git status --porcelain --untracked-files=all` e falha se esse registro não estiver vazio, sem detectar todas as mutações intermediárias/revertidas nem revalidar HEAD/tree no encerramento. Avaliação dos consumidores verifica membership de sistemas, manifests de workspaces e fontes necessárias, além de testar explicitamente o default de dependência que chamadas pelo flake poderiam mascarar.

Measure espera build falhar no updater e delega captura rigorosa do hash, terminando com `MEASUREMENT_CAPTURED_NOT_APPLIED`. Verify primeiro valida proveniência, path do worker, igualdade de inputs, controles negativos da captura e aplicação do hash ao sistema correto; depois chama gate de toolchain, constrói CLI/Desktop com sandbox e coleta outputs. Executa verificadores com Bun sem instalação automática, tsconfig gerado e HOME/XDG isolados. Após positivos/negativos, captura referências/closure e identidade Darwin e só então escreve marcador final.

O script mantém evidência causal entre identidade, medição e consumo, mas não é autoexecutável pela mera presença no repo. A correção dos validadores chamados pertence às seções P115/P117/P121/P122/P126/P127; ausência de execução preserva todos os resultados como desconhecidos. O diretório `modules` lido é input dos probes, não uma autorização para instalação de dependências.

Evidência: L4–41 — admissão/captura; L42–68 — consumidores/default; L69–96 — fases e hash; L97–129 — builds e validadores; L130–143 — closure e identidade final.

## P110 — nix/desktop.nix

Blob Git: `371416b8276a4c62fdbb46ef0dac252fc0f73a24`. **Natureza:** derivação Nix declarativa.

Exige build e host iguais; herda versão, fonte e dependências da CLI e consome seu `cliArtifacts` em `ORCHESTRA_CLI_PREBUILT_DIR`. Copia Electron e par Omni para áreas graváveis, copia dependências e corrige shebangs. Linux poda opcionais incompatíveis; ambos os sistemas removem prebuilds estrangeiros e reparam host bindings usando Node/headers locais. O build usa limite de heap, electron-builder local, `--dir`, sem publicação, notarização ou rebuilds automáticos do builder, fornecendo explicitamente versão/distribuição Electron.

Darwin instala `.app` e wrapper; Linux instala a árvore empacotada, ícones/metainfo e wrapper para seu próprio Electron, preservando `resourcesPath`. Auto-patchelf é restrito a addons desembrulhados; stripping e reescrita ELF globais ficam desligados para não invalidar bytes admitidos da CLI. Install check delega `verifyPackagedCli`; para Omni compara bytes no Linux, mas só presença/executabilidade no Darwin, pois re-assinatura ad hoc altera bytes. Isso não equivale a prova de loading/ABI Electron. O passthru mantém `UNVALIDATED` explicitamente.

Evidência: L23–90 — contrato nativo, recursos/ambiente; L92–145 — staging, podas, reparo e build; L150–195 — instalação/fixup; L197–225 — checks, limite Darwin e status.

## P111 — nix/hashes.json

Blob Git: `607d5185634b1cc095ba3aff98ed53df8c2c348b`. **Natureza:** dados declarativos de hashes fixos.

O objeto `nodeModules` associa quatro sistemas Linux/Darwin x64/ARM64 a SRI SHA-256. Não contém commit medido, recibo, estado de validade ou hash dos produtos CLI/Desktop. Portanto formato plausível e valor presente não demonstram medição atual. P108 declara pendência histórica, e P109/P117 exigem vínculo com captura do sistema e inputs antes de qualificar consumo. Alterar uma entrada é mudança do output esperado da dependência correspondente; copiar hash entre sistemas não satisfaz esse contrato.

Evidência: L1–8 — mapa completo.

## P112 — nix/orchestra.nix

Blob Git: `bbf2776ab8e0a4c163b4ed9b6baf41fb6482b0a0`. **Natureza:** derivação Nix declarativa da CLI e export consumidor.

Deriva alvo de `bun.compileTarget`, mapeia quatro alvos para IDs Omni e exige host nativo. O default correto é `node_modules.nix`; fonte/versão vêm dessa dependência. Copia dependências, corrige shebangs e repara prebuilds. O ambiente fixa versão/prod e snapshot models.dev, desabilita fetch de modelos e bundle ripgrep, que vem do PATH Nix. Linux prepara template Bun para preservar loader; Darwin usa Bun local/SDK. O build faz staging do par Omni, compila CLI e gera schema.

Em Linux, compara interpreter, RPATH e DT_NEEDED entre compilador/CLI e linker Nix, recusando falhas de consulta explicitamente para não aceitar dois vazios falsos. Darwin assina ad hoc antes da exportação. A instalação delega export imutável, coloca addon/supervisor e duas árvores tree-sitter ao lado do binário real, instala schema e wrapper com ferramentas Nix. Desativa stripping e patching ELF dos executáveis publicados, gera completions quando executável e habilita check de versão, regeneração/cmp do schema, igualdade dos companions e admissão de artifact/tree-sitter.

O cmp do schema demonstra correspondência ao gerador chamado, não autoridade independente de sua semântica. `cliArtifacts` é a fronteira usada por P110 e `validationStatus` continua não validado. O controle estático expressa intenção de closure offline; não prova que todos os hooks respeitaram a rede nem que o produto iniciou.

Evidência: L20–68 — default/alvo/plataforma e preparação; L71–107 — ambiente/build; L108–145 — loader e assinatura; L148–180 — export/wrapper/completions; L182–218 — checks e passthru.


**Fabric integration source delta — private product candidate `6d77ae3b6c0d3217d7b5e7fb38250f74543ee771` on dev `6f47b6939a76798f6715cdc6d4bbbfb04f7ea74a`.** Prior source/evidence paragraphs, including the Board update, remain historical and unchanged.

New CLI payload/producer/preflight and native companions use canonical `hugr_fabric.node` and `hugr-fabric-supervisor[.exe]`, existing `bin`/`omni` placement, target IDs and feature macros. The installer verifies descriptor/checksum/executable inventory and accepts the exact complete earlier Omni pair only for immutable historical distributions; mixed generations, extras and missing components fail. This does not establish old-version binary startup, DB upgrade/rollback, complete CLI builds, installers or promotion. Existing prior distribution receipts remain pinned. Full build was blocked before compilation by Node-gyp official Node24 header DNS EAI_AGAIN (no retry on this candidate); do not reinterpret as product failure or successful installation.

The Nix recipe selects `hugr-fabric-node` and `fabric-supervisor`, includes the Runtime workspace closure in filtered Cargo source, stages/validates canonical filenames and checks the addon exposes `spawnWithOutput`; Desktop/CLI derivations and distribution probe/verify scripts use the exact matching names and executable checks. Existing host target selection, signing, ABI boundaries, package ownership and artifact IDs remain. This is source-contract reconciliation only: no actual Nix build, fixed-output hash refresh, hosted distribution, curl/npm, installer or platform matrix qualification.

Source custody and exact observed Git stamps: [updates.json](../../updates.json). Documentary reconciliation only; no native Genesis activation, hosted release qualification, or merge decision.
