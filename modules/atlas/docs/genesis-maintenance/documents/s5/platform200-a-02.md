# Plataforma A — artefatos nativos e contratos de integração

Corpo de autoria estática; decisões de revisão ficam no índice/resumo do pacote. Camadas L1–L2. Baseline: `1cde2ff7a71bcf7aecb5d030917b577165135d38`. Os arquivos abaixo são declarações estáticas; testes e builds citados não foram executados. Referências a Omni delimitam relações de empacotamento, sem expandir a análise para sua implementação.

## P022 — .github/workflows/artifact-native.yml

Blob Git: `d18645ea4a9888998d188ea7012542b1bd310818`. **Natureza:** workflow declarativo de prova de ABI por plataforma.

Push em `ci-artifact-*` ou dispatch agenda três famílias x64/ARM64. Darwin monta APFS sem distinção de caixa, descobre SDK e executa a lane de artefatos com bunfig vazio. Musl baixa Bun 1.3.14 com SHA-256 por arquitetura, constrói imagem Alpine fixada por digest e roda a lane sem rede, com fontes e binários montados somente para leitura. A família `mixed-libc` conserva runtime glibc e instala musl como biblioteca estrangeira para exercitar a seleção correta. Todos os jobs usam timeout de 15 minutos e não cancelam irmãos por falha de matriz.

A ligação dos workspaces é delegada a `script/artifact-native-workspace.mjs`; asserções concretas pertencem ao teste CLI referenciado. O comentário delimita que essas lanes não constroem a CLI inteira nem certificam saídas Nix. Digest do Bun e isolamento da fase de execução não provam aprovação da ABI nesta entrega; a aquisição e o build da imagem continuam dependentes de rede.

Evidência: L3–49 — escopo e Darwin; L51–106 — musl, digest e isolamento; L108–137 — cenário glibc com musl instalado.

## P026 — .github/workflows/native.yml

Blob Git: `32f6a5a5e1707b670ed599f5d6ef383685ea4bf6`. **Natureza:** workflow declarativo de integração desktop Linux.

Admite dispatch ou label `epic`; eventos de outros labels têm grupo de concorrência separado para não cancelar o trabalho admitido. O job `helper` só cria a imagem se o Dockerfile existir. Seu runner abre cada suíte em container novo, sem rede, UID 1000, fontes somente leitura e D-Bus/Xvfb configurados para ativação AT-SPI. As etapas cobrem árvore acessível, transporte, sessão, abertura/restauração, teclado e diálogos, incluindo mutações de ações modais. Condições `!cancelled()` preservam tentativas posteriores à falha quando a imagem foi criada.

`workspace` prepara Bun, ripgrep e par Omni, aquece imagem de runtime via cache Buildx e solicita o ciclo real Docker. `app-dock` prepara Electron/Xvfb, permite user namespaces no runner para conservar o sandbox Chromium e declara harnesses security/RPC/tools contra fixtures. Artefatos de falha são retidos sete dias; ausência de arquivos é tolerada. Live/YouTube ficam manuais por exigirem internet/modelo, segundo comentário. As fontes delegadas não foram executadas, e o skip por Dockerfile ausente impede ler sucesso do job como prova incondicional de cobertura nativa.

Evidência: L6–50 — admissão e isolamento; L54–106 — suítes; L108–154 — runtime Docker; L156–216 — Electron, harnesses e retenção.

## P041 — .github/workflows/tree-sitter-artifacts.yml

Blob Git: `6dfab4d4d65d1a74e962614c1d4cee8f9a936b76`. **Natureza:** workflow reutilizável de exportação de dependência nativa.

Recebe JSON de alvos em chamada ou dispatch, mapeia seis pares OS/arquitetura para runners e recusa host cujo `process.platform-process.arch` difira do alvo. Instala Node 22 e Bun 1.3.14, com URL ARM64 específica no Windows, instala dependências frozen sem lifecycle scripts e delega exportação a `tree-sitter-prebuilds-cli.ts`. Publica `tree-sitter-<target>` e falha se faltarem arquivos.

O contrato consumidor é baixar cada alvo no subdiretório correspondente e fornecer `TREE_SITTER_ARTIFACTS` ao build CLI; essa relação está explicitada no cabeçalho. A validação de cada binding/CPU é responsabilidade do exportador referenciado, não uma asserção implementada no YAML. Alvo desconhecido não encontra runner, e um build cruzado sozinho não substitui a exportação nativa exigida.

Evidência: L3–20 — interface e consumidor; L25–58 — matriz e identidade do host; L60–71 — instalação, exportação e artifact.

## P029 — .github/workflows/omni-artifacts-proof.yml

Blob Git: `2d6a1d943df3537fc76597338b16e812ac7ba89f`. **Natureza:** wrapper declarativo de prova opt-in.

Em PR rotulado, somente o label `omni-artifacts` admite a chamada ao workflow reutilizável, com `pack: true` e SHA exato do head do PR. Separa a escolha do evento da produção de artefatos; o chamado não precisa interpretar o evento original. Permissão é apenas leitura. A configuração não torna a prova obrigatória para todos os PRs nem demonstra que o label foi aplicado.

Evidência: L3–17 — gatilho, condição, ref e packing.

## P030 — .github/workflows/omni-artifacts.yml

Blob Git: `474b13ec132053b9dd0b5d089af315d77d5ee530`. **Natureza:** workflow reutilizável de produção binária.

Chamada/dispatch aceita `ref` opcional e `pack` falso por padrão. Oito linhas de matriz cobrem Linux GNU/musl, Darwin e Windows, x64/ARM64. GNU seleciona Zig, musl Alpine e os demais build nativo; Node 22 é comum. O job solicita controles de artefatos antes e depois do build, este último com mutações reais habilitadas, e publica a dupla em `omni-<id>`, recusando ausência de arquivos.

Com `pack`, gera pacotes e prova instalação limpa nos runtimes declarados: Node/Bun/Deno fora de musl, Node/Bun em Alpine. Deno musl é explicitamente não aplicável. Publica tarballs e JSONs em `npm-<id>`. Os verificadores e builder são dependências delegadas; sua implementação não foi expandida nesta análise. `npx bun@1`, `deno@2`, algumas actions por tag e imagens por tag deixam versões flutuantes além do checkout escolhido. Um artifact presente não equivale por si só a aceite atual do consumidor.

Evidência: L8–60 — interface/matriz; L62–110 — preparação e controles; L112–145 — outputs e provas condicionais por runtime.

## P031 — .github/workflows/omni-cli-smoke.yml

Blob Git: `b7b15805daca8acf8fb3aac68b258e1fe46484e4`. **Natureza:** workflow declarativo com harness de integração embutido.

Dispatch ou PR que altere os caminhos enumerados agenda três OS. Prepara o par binário, converte nomes para layout `OMNI_ARTIFACTS/<id>` e compila uma CLI `--single`. O script `hold.ts` roda pelo executável compilado em modo Bun, exige seleção Omni por padrão e arquivos descobertos ao lado do executável resolvido; inicia árvore de três processos e anuncia o nonce. O driver remove overrides de ambiente, usa symlink em Unix, exige observar três processos por dois mecanismos, mata a CLI e pede ausência da árvore após até oito segundos. Falha deixa diagnóstico e tenta reap; ausência de prontidão tem prazo de 60 segundos.

Uma segunda etapa usa `debug omni` pelo bundle e exige marcadores da seleção e da árvore. O primeiro teste desvia apenas a camada yargs, conforme o cabeçalho; o segundo cobre importação dentro do bundle. As asserções são código estático do harness, não resultado observado. A matriz não inclui todas as oito plataformas de distribuição nem certifica release assinada.

Evidência: L3–36 — escopo/gatilhos; L47–70 — staging/build; L78–96 — loader e árvore; L110–151 — controle positivo, kill e descarte; L153–162 — comando in-bundle.

## P032 — .github/workflows/omni-delivery-campaign.yml

Blob Git: `2135e4899c1795a6d42bfd571b5b66f3a6705e36`. **Natureza:** workflow manual de campanha delimitada.

Três hosts constroem CLI `--single` com os binários do checkout, removendo `OMNI_ARTIFACTS`. Em Unix, há espera limitada por carga do host antes das medições. V9 solicita diagnóstico/mutação de artefatos quebrados; V8 é exclusivo Windows; V7 overhead é exclusivo Unix, com parâmetro de idle adicional no macOS. As etapas posteriores usam `!cancelled()` e sucesso do build, portanto não devem ser lidas como dependência de sucesso de todas as etapas anteriores.

Sempre grava `scope.json` com resultado do build, V7 Windows `unrun`, V8 fora de Windows `not-applicable` e `wp10Complete: false`; sempre tenta preservar logs por sete dias. O contrato conserva células vermelhas e não executadas em vez de sintetizar conclusão geral. Não há evidência nova de desempenho nem de conclusão WP10 nesta fonte. O ramo de argumento condicionado a `pull_request` não é alcançado pelos gatilhos atuais, que são apenas manuais.

Evidência: L3–37 — admissão e build; L38–65 — espera e escopos V7/V8/V9; L66–79 — registro de cobertura e retenção.

## P033 — .github/workflows/omni-desktop-smoke.yml

Blob Git: `15e8dc5aab45b33d0d6f7ae505b5551cd4a78e5f`. **Natureza:** workflow manual de empacotamento desktop sem assinatura.

O produtor Linux depende dos workflows de artefatos Omni e tree-sitter, monta três CLIs do desktop Windows, repõe modos executáveis, iguala canal beta/versão e exporta executáveis, ripgrep, tree-sitter e pares Omni. O artifact `windows-cli` alimenta `ORCHESTRA_CLI_PREBUILT_DIR` no host Windows. Essa separação é motivada pelo limite documentado de compilação cruzada Bun no Windows; não significa que toda plataforma usa o mesmo produtor.

A matriz smoke Linux/Windows/macOS depende desse produtor, registra o SHA do checkout, faz instalação frozen e constrói app real sem assinatura. Depois remove overrides do loader, solicita mutantes/restauração dos processos main/shell/terminal, prova ripgrep distribuído e, em Unix, conservação dos bits executáveis nos distributables. Sempre retém evidência incluindo arquivos ocultos; artifact ausente falha. A fonte exclui publicação e assinatura de seu escopo; afirmações dos scripts delegados continuam não executadas nesta análise.

Evidência: L3–45 — escopo e produtores; L46–105 — layout, versão, permissões e exportação; L107–163 — matriz e build; L165–194 — provas e retenção.

## P034 — .github/workflows/omni-mirror.yml (histórico)

Blob Git: `b224f2ff544394bf914495b7efcfd27a7869af3e`. **Natureza:** workflow declarativo de publicação em espelho.

Push em dev com paths selecionados, tags `omni-v*` e dispatch admitem espelhamento. Concorrência não cancela trabalho em andamento e separa grupos de tags. O job faz checkout completo, exige deploy key presente, fixa host key SSH e habilita verificação estrita. Delega `--push` ou `--tag` a `script/omni-mirror.sh`, removendo prefixo `omni-` do nome da tag.

Replay first-parent, fast-forward exclusivo, recusa de divergência e imutabilidade de tags são contratos descritos no cabeçalho e delegados ao script, não implementados pelo YAML. O workflow não tem `needs` para o gate Omni: o comentário de gate no mesmo push não estabelece encadeamento bloqueante. Há também diferença entre comentário que menciona `packages/omni` e filtro real que enumera `native/omni` e arquivos do espelho. Nenhum segredo ou espelho foi acessado.

Evidência: L3–29 — intenção/gatilhos/concorrência; L46–65 — checkout e SSH; L67–76 — chamada delegada.

## P035 — .github/workflows/omni.yml

Blob Git: `f3bc81db7c1c6230f3b79a0f8acd444aea5633b0`. **Natureza:** workflow declarativo de gate de componente.

Push dev nos paths nativos, PRs abertos/sincronizados/reabertos/rotulados e dispatch definem a admissão. Label diferente de `epic` pula o job e usa grupo próprio de concorrência. Os três OS recebem Node 22, toolchain Rust do checkout, cache que só grava em dev e `TEST_FILTER` opcional; Linux permite user namespaces para o caso de reutilização de PID. O comando final delega o gate a `scripts/ci.mjs` no diretório do componente.

Ref e filtro manuais permitem execução delimitada; a presença de filtro impede assumir que toda chamada cobre a suíte inteira. O workflow não revela seu resultado nem impõe uma dependência aos workflows de espelho/release. A implementação nativa continua fora do escopo desta seção.

Evidência: L6–31 — gatilhos, inputs e concorrência; L36–80 — matriz, preparação e delegação.

## P038 — .github/workflows/runtime-products.yml

Blob Git: `564d04d8ace6251cf4525568f04ea7fcd69fafdd`. **Natureza:** workflow declarativo de prova de produto CLI.

Um job adquire snapshot único models.dev, exige resposta HTTP válida e objeto JSON não vazio, e o compartilha com builds. Cinco lanes nativas usam Bun 1.3.14, instalação frozen sem scripts e pares Omni; Windows x64 ainda verifica digest, presença e versão do compilador baseline. `runtime-proof --host` valida o host por função delegada. Cada build usa versão do pacote, repõe execução do supervisor e solicita relatório, validação do relatório e prova de ripgrep com mutação.

A rota Windows ARM64 separa produção em Linux de execução no host ARM64, recebe tree-sitter do host alvo e valida relatório/digest do produtor antes de provar ripgrep. Essa rota não solicita par Omni; o cabeçalho a descreve como Omni off, sem demonstrar a seleção interna aqui. `windows_x64_only` limita a requalificação e desabilita a rota ARM64, mas o workflow reutilizável Omni ainda é chamado. A fonte exclui expressamente canais Desktop, empacotamento e WSL. O snapshot comum melhora coerência de inputs entre lanes; não torna models.dev uma dependência fixada por este commit.

Evidência: L3–58 — escopo, snapshot e matriz; L73–140 — compilador e provas nativas; L142–189 — produtor ARM64; L191–233 — consumo e verificação ARM64.

## P040 — .github/workflows/toolkit-arm.yml

Blob Git: `4d77478cdf64a738d302ff53fc77d3223dcad1b5`. **Natureza:** workflow manual com duas famílias de verificação.

`scope=toolkit` distribui testes/prefetch entre Linux e Darwin ARM64. O prefetch percorre cada engine, distingue `unsupported` de falha e executa cinco formas de versão/help, selecionando um retorno zero para o resumo; não há curto-circuito, pois `map` cria todas as tentativas antes de `find`. Estados diferentes de ready/unsupported e ausência de probe bem-sucedida aumentam `broken` e causam erro. O alcance é aquisição e execução mínima, não qualidade funcional da engine.

`scope=tree-sitter` usa Linux ARM64 e instalação sem scripts. Exige que bindings publicados e core falhem antes do reparo, delega rebuild, pede parsing de quatro gramáticas em Node e extração completa em Bun, exige nova chamada sem rebuild e testa a CLI compilada com bindings distribuídos. Se o defeito upstream desaparecer, o controle pré-reparo falha explicitamente. O comentário de cache compartilhado entre arquiteturas em L113 está desatualizado em relação às chaves com `runner.arch` de P019; as flags ainda desativam o cache da árvore. Não se infere execução desta lane nem suporte de toda a distribuição a partir do YAML.

Evidência: L3–61 — escopo/preparação/testes; L63–99 — estados e probes; L101–143 — controles antes do reparo; L145–173 — parsing, extração, idempotência e CLI.

## Atualização pelo merge #2018 (`a312e9b420305f52d4d2b3a55aec734091214a78`)

Para P030, a matriz de oito alvos descrita na baseline continua sendo o padrão. O [workflow reutilizável](https://github.com/gustavomhss/hugr-orchestra/blob/a312e9b420305f52d4d2b3a55aec734091214a78/.github/workflows/omni-artifacts.yml#L89-L111) agora seleciona a matriz pela seguinte ordem de prioridade.

1. A qualificação nativa manual exige `pack` e o SHA completo. Usa Darwin e Windows em x64 e ARM64.
2. Com `desktop_guests` habilitado e `pack` desligado, produz apenas os quatro pares de Windows MSVC e Linux GNU em x64 e ARM64. O Desktop usa GNU para WSL.
3. As demais chamadas usam os oito alvos, incluindo Linux musl. Os dois gatilhos deixam `desktop_guests` desligado por padrão.

A seleção de alvos define o trabalho solicitado. O diff não comprova a execução de builds nativos nem amplia a cobertura de distribuição.

## CI do Omni após a publicação da 0.1.0

Em P030, [a qualificação nativa](https://github.com/gustavomhss/hugr-orchestra/blob/b4fd674131850905f70e30ece1435c198d414f02/.github/workflows/omni-artifacts.yml#L297-L305) executa o QA e o controle de órfãos do Windows ARM64 em PowerShell. A seleção de alvos, o comando, as condições de execução após o K4 e os artefatos consumidos pelo Desktop permanecem iguais.

Em P034, [o último destino SSH](https://github.com/gustavomhss/hugr-orchestra/blob/b4fd674131850905f70e30ece1435c198d414f02/.github/workflows/omni-mirror.yml#L34-L35) já usava o nome `gustavomhss/hugr-fabric`. A exportação terminou em `0e6fa104` no Fabric. As tags e os commits exportados conservam sua identidade.

## Fabric como origem da cópia do Orchestra

O [Fabric](https://github.com/gustavomhss/hugr-fabric/commit/a7eeae8fd6d251b0ff9c56b9aaaf165f3675da7b) mantém o código, a CI e as releases. O Orchestra consumiu a revisão `a7eeae8fd6d251b0ff9c56b9aaaf165f3675da7b` na transição. O [registro da origem](https://github.com/gustavomhss/hugr-orchestra/blob/8b7a3301a7ad6efd1d2d4e36c997f1df4c1e3481/native/omni-source.json) fixa a árvore `2ea84948dca21591b959d795a1f2370e40f1058e` para `native/omni`.

O [workflow do consumidor](https://github.com/gustavomhss/hugr-orchestra/blob/8b7a3301a7ad6efd1d2d4e36c997f1df4c1e3481/.github/workflows/fabric-sync.yml) substitui o publicador P034. O [script de sincronização](https://github.com/gustavomhss/hugr-orchestra/blob/8b7a3301a7ad6efd1d2d4e36c997f1df4c1e3481/script/fabric-sync.sh) verifica a origem na `main` do Fabric e compara a árvore completa com a cópia do Orchestra. A rotina diária pode preparar uma branch de atualização no Orchestra para revisão. A integração depende da revisão dessa mudança no consumidor. O pacote npm permanece `hugr-omni`.

## Revisão explícita do transporte S5

A captura operadora anterior conserva os registros históricos P034, P148 e P192; a remoção de um arquivo na árvore atual não é autorização para apagá-lo de um transporte. O registro [s5-omni-retirement.json](../../transport-reviews/s5-omni-retirement.json) enumera somente os seis pares antigos fonte/input realmente vinculados no candidato operador S5, com identidade do arquivo histórico, último pai regular e commit de aposentadoria. O publicador P034 não retorna. A evidência atual do consumidor Fabric (workflow, script e pin) é contexto sucessor, não a mesma exportação, replay ou qualificação histórica. Os outros três workflows aposentados não estavam vinculados e permanecem tombstones documentais. A preparação verifica as transições exatas e emite somente requests neutros para revisão; não publica, instala ou ativa uma geração.


## Dependências isoladas de uma execução de teste Windows — 2026-12-27

Current-run Windows dependency cache qualification is limited to exact epic-label PR workflow and explicitly opted-in ci-run-windows-seeded snapshot workflow, with verified exact source commit, frozen installs, matching pinned Node, scope, run and attempt, and actual tracked toolchain/install hash. Only the same-run producer may save that test-only dependency tree. Consumers require an exact restore hit and still validate frozen lock/manifests; a missing same-run cache or consumer-only rerun without same-attempt producer fails closed. No shared dev/release/signing cache is repurposed; ordinary release and diagnostic paths, permissions, native binary source proof, actual test runner, old case deadlines and official 8-minute step/10-minute unit job remain. The new seeded diagnostic producer has its own bounded 30-minute setup job, followed by the existing 45-minute focused test-ci consumer; no prior test-result replay is used to claim success. Actual local script static isolation/release/install/planner tests 34/515; no hosted producer/restore timing or Windows success on the new source claimed. A árvore instalada de teste não certifica nem substitui o binário Omni de fonte exata, ABI, assinatura ou release. O escopo sucessor preserva os registros históricos de transporte acima.


**Fabric integration source delta — private product candidate `6d77ae3b6c0d3217d7b5e7fb38250f74543ee771` on dev `6f47b6939a76798f6715cdc6d4bbbfb04f7ea74a`.** Prior source/evidence paragraphs, including the Board update, remain historical and unchanged.

The downstream source owner remains Fabric. The existing sync script verifies the immutable full upstream commit/tree, now b291ba1e6c5699399e4d52d54554a59ec3e53ede / 63878419eea06fe6180ffe14a60ccc30b0321b9a, and the exact native/omni subtree equals that tree. The complete upstream import includes renamed crate, binding, skill and SDK/runtime sources; the copied native workflows remain upstream reference files, not new Orchestra workflows. The earlier a7eeae8f pin and S5 reviewed six-source transport retirement stay historical. Do not infer that the new deleted paths are already transport-retired or authorized for native binding. No activation, publication, or runtime/SDK adoption by Orchestra is implied by the copied tree.

Consumer action/workflow and root script now compile `hugr-fabric-node`/`fabric-supervisor`, stage `hugr_fabric.node` with `hugr-fabric-supervisor[.exe]`, and select the canonical build files and `fabric-qa*` QA glob while retaining target/artifact IDs, workflow names, cache custody and existing feature macros. Source identity/ABI and exact-pair checks remain; old env aliases are supplied only to frozen consumers with identical canonical values. Static selector control rejects the old QA glob; local locked Linux build and producer tests passed on ade670c621abcc28a55b319a09c732869a0caca2. No hosted CI/Windows/macOS/ARM execution or release acceptance is asserted. The final composition preserves the Board and seeded Windows test workflow changes from 6f47b6939a76798f6715cdc6d4bbbfb04f7ea74a; the sole replay overlap in test.yml is the explicit canonical env artifact source selector, not scheduling/cache policy.

Source custody and exact observed Git stamps: [updates.json](../../updates.json). Documentary reconciliation only; no native Genesis activation, hosted release qualification, or merge decision.


**Technical schema successor and bounded local evidence.** Authorized schema-only successor `5672bfd6e30906fd91580a7324235c55a853b6ae` (tree `f2eaa1f2d3de4aa279edad90fb0bd8fcae3fc2c1`; tested predecessor `6d77ae3b6c0d3217d7b5e7fb38250f74543ee771`). The two isolated one-line deletions remove invalid top-level `cache-mode: read` from `.github/workflows/omni.yml` (prior line 42) and `.github/workflows/omni-artifacts.yml` (prior line 43). The pinned actionlint 1.7.12 Linux archive SHA-256 `8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8` reproduced the unexpected workflow-root key on base 6f47 and the replayed files; after both exact corrections all fourteen compared final workflows returned RC0. No actual action input, cache mode/policy, key, matrix, workflow or artifact ID, signing, permission, native source, Board implementation, or execution changed relative to the tested predecessor. This is local schema validation, not hosted workflow execution or release qualification.
