# HANDOFF — estado atual do hugr-omni (2026-12-03)

## Qualificação do candidato standalone

Esta seção é o ponto de retomada atual; os relatos abaixo são históricos. A fonte canônica é
`gustavomhss/hugr-orchestra`, branch `dev`, diretório `native/omni`. `gustavomhss/hugr-omni` é o mirror read-only,
atualizado exclusivamente pelo workflow canônico existente.

### Checkpoint atual

Candidato `0.1.0` no checkout `e281b41242a3ee2fa2d6617b0534ae4795e21e8a`. Os seis jobs Linux
passaram no SHA exato, incluindo K4 original, QA completo e dez órfãos no controle negativo.
Os dois Macs e os dois Windows têm prova de QA aprovada. O PR #1843 foi integrado em `dev`
no commit `ba79d1dd7c6e0c1679305a336c81eeb6a0f4803a`.
O espelho canônico está no commit `233f0622089b87a4aeb744db6b96a9bb9dfdd9f4`, com a mesma
árvore `272d85fd77225bb2c231a1bbf944a0dc906afbc6` e o trailer do merge.
[PR #1843](https://github.com/gustavomhss/hugr-orchestra/pull/1843) ·
[Linux integrado](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47391829931) ·
[Windows integrado](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47392221602) ·
[Espelho](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47401433333)

- **Bloqueios da matriz em `721b8df`** · macOS ARM64 ficou sem runner nas duas imagens hospedadas.
  No Mac Intel, o controle negativo esgotou a janela do K6 Node após o QA completo passar.
  No Windows ARM64, o K4 original passou. O QA completo registrou duas observações K1 incompletas
  no K6 Node e o negativo falhou no retorno do prompt do Node REPL após Ctrl-C no Rust.
  O QA completo e o negativo do Windows x64 passaram.
  [Matriz e recibos do candidato](docs/evidence/qualification-2026-12-03/runs/721b8df/README.md)

- **Recuperação nativa** · A imagem hospedada `xcode-27` executou o primeiro K4 do Mac ARM64, com
  RTT aprovado em Rust e Node. O Mac Intel passou a fase negativa com o K6 Node mais cedo e o
  mesmo prazo. A captura do Windows ARM64 confirmou a associação de um PPID impossível. Após
  corrigir o oráculo, o K6 Node registrou zero incompletos e o Node REPL Rust passou no negativo.
  Os recibos anteriores conservam seus resultados originais e as exceções de PID aprovadas.
  [Recuperação e recibos](docs/evidence/qualification-2026-12-03/runs/721b8df/qa-recovery.md)

Os recibos abaixo em `4d5b8b0` preservam a identidade do candidato anterior.

- **Linux** · 6/6 jobs passaram no checkout `4d5b8b0`, incluindo K4 original, SDK instalado, QA completo e
  controle negativo com dez órfãos deliberados. [Run 47246081541](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47246081541) · [Recibos](docs/evidence/qualification-2026-12-03/runs/4d5b8b/README.md)
- **Windows** · O K4 original passou em x64 e ARM64 no checkout `4d5b8b0`. Os dois ZIPs de K4 foram carregados
  como artefatos do run antes de um segundo upload com o mesmo nome retornar HTTP 409.
  [Run 47245750688](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47245750688) · [Recibos](docs/evidence/qualification-2026-12-03/runs/4d5b8b/README.md#original-k4)
- **macOS** · O K9 de `4d5b8b0` passou em x64 e ARM64 com Node, Bun e Deno. O K4 original da rodada
  `d2ba7be` conserva os vermelhos de PID em ambos os Macs. [K9 47248349174](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47248349174) · [K4 histórico](docs/evidence/qualification-2026-12-03/runs/d2ba7be/README.md#original-k4)
- **PowerShell legado, Windows ARM64** · O controle A/B mediu `8fad11d` e falhou nas quatro combinações de
  backend e linguagem. O PSReadLine devolveu a entrada intacta. O marcador `QA42` e o prompt seguinte
  não apareceram. Uma correção dentro do prazo existente segue em aberto. [Run 47247955116](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47247955116) · [Recibo](docs/evidence/qualification-2026-12-03/runs/8fad11d/README.md)
- **Contratos, hardening e K9** · Quatro jobs nativos de contratos e hardening passaram no fonte exato.
  São nove tarballs `0.1.0` com K9 aprovado nas 22 combinações aplicáveis. [Fonte nativo 47247619668](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47247619668) · [Matriz auditada](docs/evidence/qualification-2026-12-03/runs/4d5b8b/package-matrix.md)
- **QA Windows x64** · O QA completo reprovou em dois handshakes TypeScript do console. O harness recompilou a
  fixture com o grafo completo depois do hash inicial e o controle negativo ficou sem execução. A preparação da
  fixture foi corrigida no workflow manual. A correção isolada do relógio nativo passou 8/8 handshakes e dois
  testes de regressão. Em `2594e892`, o QA completo passou com 498 tarefas Omni sem defeitos. O negativo
  reprovou com sete dos dez órfãos injetados, cinco em Rust e dois em TypeScript.
  [Recibo da rodada original](docs/evidence/qualification-2026-12-03/runs/4d5b8b/windows-x64-qa.md) · [Validação completa](docs/evidence/qualification-2026-12-03/runs/2594e89/windows-x64-qa.md)

### Controles em paralelo

- **Windows x64** · O controle de relógio rejeitou 16/16 fixtures válidas pela janela original do Node. A
  criação nativa ficou 10,324–13,064 ms acima do limite superior. A correção de QA `57f94b8` usa o relógio
  nativo só para o órfão injetado do teste TypeScript. O QA original passou o positivo e o negativo com
  dez de dez órfãos observados e nenhum restante. [Controle e correção](docs/evidence/qualification-2026-12-03/runs/57f94b8/windows-x64-orphan-clock.md) · [QA original](docs/evidence/qualification-2026-12-03/runs/57f94b8/windows-x64-qa.md)
- **Windows ARM64** · O Grok propôs observar lookup e despacho dentro do PowerShell. O controle instrumentado
  capturou `QA42` e completou o cenário em Rust e TypeScript com as mesmas entradas e prazos. O resultado é
  diagnóstico e preserva o A/B anterior. Instalar a mesma instrumentação antes da leitura excedeu o prazo
  do prompt nas duas linguagens, antes do envio de QA42. O lookup isolado recebeu o comando, mas o
  marcador faltou. O breakpoint isolado começou a configuração sem completá-la no prazo.
  O ConPTY nativo independente observou QA42 e um novo prompt. No mesmo runner, Omni stock e o controle
  direto passaram, e o Omni stock também passou com o oráculo K1 ativo nas duas ordens. São provas do
  diálogo inicial. O pacote assinado de `57f94b8` passou K9 com Node, Bun e Deno. O QA completo e o
  negativo reprovaram em QA-C. O PowerShell ecoou o comando sem `QA42` em Rust e TypeScript. O K6
  completou 1.000 tarefas por linguagem e fase com os handles no nível inicial. No mesmo runner e
  com o mesmo pacote assinado, o driver original passou duas vezes no passo nativo PowerShell e
  reproduziu a falha duas vezes no passo Git Bash. O QA original com PowerShell nativo passou.
  Foram 498 tarefas Omni sem falhas, dez órfãos esperados detectados no negativo, nenhum processo
  restante e K6 com zero crescimento de handles. O K4 mantém o recibo separado de `4d5b8b0`.
  [Win32 direto](docs/evidence/qualification-2026-12-03/runs/4d5b8b/arm64-direct-conpty.md) ·
  [Comparação de transportes](docs/evidence/qualification-2026-12-03/runs/4d5b8b/arm64-direct-vs-omni.md) ·
  [Controle K1](docs/evidence/qualification-2026-12-03/runs/4d5b8b/arm64-k1-observer-control.md) ·
  [Pacote e QA ARM64](docs/evidence/qualification-2026-12-03/runs/57f94b8/windows-arm64-qa.md) ·
  [Revalidação ARM64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47279528510) ·
  [Isolamento dos hooks](docs/evidence/qualification-2026-12-03/runs/8fad11d/arm64-hook-isolation.md) · [Controle de comando](docs/evidence/qualification-2026-12-03/runs/8fad11d/arm64-command-boundary.md) · [Controle de inicialização](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47263282579)
- **macOS** · O controle Darwin mediu 864 chamadas e dez verificações por arquitetura. Nenhuma ação
  isolada gerou redução suficiente para o K4. As remoções de flags alteraram o comportamento do processo.
  A fila de resposta de PID custa cerca de 1–2 µs, e a limpeza ativa de descendentes continua obrigatória.
  Os K4 históricos verde e vermelho usaram o mesmo supervisor e a mesma fixture em cada arquitetura.
  As duas medianas Rust subiram entre rodadas, com preparação e hosts de QA diferentes.
  O diagnóstico seguinte confirmou que as varreduras que bloquearam o despacho Rust consumiram
  99,6% do intervalo em CPU do supervisor nas duas arquiteturas. O controle que evitou 255 consultas
  por varredura economizou 12,104 µs no ARM64 e 3,979 µs no Intel, na mediana dos pares. Não sustentou
  uma alteração de produto. O K4 original permanece aberto, incluindo o Node ARM64.
  [Caminho crítico](docs/evidence/qualification-2026-12-03/runs/4d5b8b/macos-k4-critical-path.md) · [Atribuição Darwin](docs/evidence/qualification-2026-12-03/runs/4d5b8b/macos-darwin-actions.md)

- **macOS K4** · A comparação do candidato Rust `4985846b` reduziu em 83,330 µs a diferença mediana
  para a stdlib no Intel. O candidato ainda ficou 44,660 µs acima do limite aplicado à amostra curta.
  No ARM64, a diferença mediana para a stdlib cresceu 1,750 µs e a mediana das diferenças por par
  caiu 3,625 µs. A troca preservou as duas varreduras completas e o Stop imediato. Os resultados
  mantêm a integração bloqueada. O candidato Node ARM64 `102267a6` passou nos controles do ambiente,
  inclusive em Workers. A diferença mediana para a stdlib aumentou 73,250 µs. O K4 original segue
  reservado nos dois Macs. [Comparação Rust](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47359253196) ·
  [Comparação Node ARM64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47362041026) ·
  [Recibo auditado](docs/evidence/qualification-2026-12-03/runs/4d5b8b/macos-k4-critical-path.md#paired-product-comparisons--2026-12-04)

- **macOS K4** · O protótipo `904bbb0a` dividiu a inspeção da lista de PIDs com um worker somente leitura.
  A comparação ficou acima do limite de PID do Rust nos dois blocos de cada Mac. O Node ARM64 mediu
  185,708 µs na leitura e preparação do ambiente JS. Retirar hipoteticamente toda a conversão de ambiente
  N-API e a cópia Rust recuperaria 82,500 µs ante o déficit histórico de 148,292 µs. As duas medições
  foram diagnósticas. Os dois K4 oficiais seguem reservados e o PR permanece em draft.
  [A/B do supervisor](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47366384195) ·
  [Fases Node ARM64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47366289627) ·
  [Recibos](docs/evidence/qualification-2026-12-03/runs/4d5b8b/macos-k4-critical-path.md#parallel-inventory-and-node-arm64-phase-measurements)

- **Encerramento da rodada macOS, 2026-12-04** · O owner encerrou a rodada de otimização após revisar
  os três desvios de 0,11–0,16 ms acima do limite na mediana até o PID. A ida e volta e o QA funcional
  passaram nos dois Macs na mesma qualificação. O owner autorizou uma exceção de merge só para o
  K4 até o PID no macOS ARM64 e Intel e só para o PR #1843. Os resultados originais da métrica
  ficam registrados. O RTT original e os demais gates seguem obrigatórios no candidato integrado.
  O PR permanece em draft até a qualificação e a publicação segue fora do escopo.
  [Medições de referência](docs/evidence/qualification-2026-12-03/runs/d2ba7be/README.md#original-k4)

- **Windows x64, 2026-12-04** · O K4 original de `721b8df` registrou 955,5 µs no Rust até o PID
  diante do limite de 903,6 µs. O RTT Rust e as duas métricas Node passaram. O owner autorizou a
  exceção só para o PID Rust nesse Windows no PR #1843. O recibo conserva a reprovação de 51,9 µs
  e vale a exigência de aprovação dos demais gates.
  [K4 original](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47371946118/artifacts/15858699054)

### Rodadas anteriores

- O K4 nativo original no checkout `2343d319` passou nas quatro métricas nos dois macOS.
  No Windows, só Rust até PID falhou em cada arquitetura. x64 registrou 1.161,900 µs ante 980,700 µs.
  ARM64 registrou 1.870,900 µs ante 1.859,125 µs. O mesmo checkout encerrou o gate Linux com quatro
  jobs verdes e duas falhas de rustfmt. K4 Linux, full QA e negativo ficaram NOT_RUN.
  [Recibos e hashes das duas execuções](docs/evidence/qualification-2026-12-03/runs/2343d319/README.md)
- O owner aprovou o adendo C-ENV-01 limitado à entrada opcional `PROCESSOR_ARCHITECTURE=ARM64`
  fornecida pelo SO no Windows ARM64 nativo e o uso do ConPTY Microsoft assinado `1.25.261109001`
  no candidato de distribuição Windows x64 e ARM64. O registro separa essas duas decisões das fontes
  medidas e da autorização necessária para publicar.
- O baseline Linux `ef927b0` conserva seus seis jobs verdes, incluindo K4 original, QA completo e negativo.
  Na rodada daquele SHA, as quatro lanes nativas passaram K9 com o mesmo main POSIX e falharam em etapas
  posteriores da qualificação. [Baseline e recibos](docs/evidence/qualification-2026-12-03/runs/ef927b0/README.md)
- Os [controles nativos de recuperação](docs/evidence/qualification-2026-12-03/runs/ef927b0/native-recovery.md)
  vinculam cada diagnóstico e cada resultado do pacote de teste à própria fonte. A qualificação integrada segue aberta.
- O owner autorizou os quatro runners macOS/Windows em 2026-12-03. A matriz inicial de pacote e K9
  [47206154107](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47206154107) usa o SHA r23.
  Contrato, QA e K4 nativos precisam de resultados próprios no candidato.
  A [correção de alocações](PLAN.md#qualify--contratos-linux-e-carga-completa-do-candidato) registra o escopo
  e a preservação do K4 original.
- **Falha histórica do K4 de r23.** O head daquela tentativa `27685c8ac3e9cc22296782bc61f603cfb3f410e3` incorporou
  `dev` em `d0ba856b5`. No [run 47202778615](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47202778615), Rust PID mediu 492,515 µs contra o limite
  original de 467,452 µs. Rust RTT e as duas métricas Node passaram. As sete etapas posteriores a K4,
  incluindo pack/SDK/docs x64 glibc, ficaram NOT_RUN. O PR #1843 permanece draft e o mirror ainda aponta
  para a integração #1840. Os binários e entradas medidos são idênticos aos de r22.
- **r22 PASS no candidato Linux:** fonte `eaef44988c90092278da85c0a33ea86c9eb4946c`,
  [run 47162167799](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47162167799), seis jobs verdes e seis ZIPs conferidos.
  O [relatório da rodada](docs/evidence/qualification-2026-12-03/README.md) conserva os recibos originais,
  resultados históricos, hashes, revisão independente e limites de cada prova.
- x64 glibc completou as 51 etapas, os cinco controles de frame e os controles de sinais GNU/musl.
  As outras três variantes completaram 38 suítes e 491 cenários. O SDK instalado passou em dez consumidores,
  com 50 casos comuns, oito controles Worker Node e oito exemplos Node. Node 22 é a prova instalada.
  Node 24 é prova de fonte e Deno é N/A em musl.
- QA-A..E/K6 x64 glibc completou 20 invocações, 1.302 tarefas Omni, 1.292 stdlib e dois soaks de 1.000.
  Zero defeitos Omni. O negativo confirmou exatamente dez órfãos deliberados e nenhuma falha independente.
  K4 original passou nas quatro métricas, com 1.000 amostras e 30 warmups por braço, sem retry.
- r19 PASS (`30b009ca`, run `47144708713`), r20 Rust PID K4 FAIL (`d9df4447`, run `47150206972`,
  505,642 µs contra 470,969 µs) e r21 rustfmt FAIL com K4 NOT_RUN (`ebf67632`, run `47155910657`)
  conservam suas identidades e resultados.
- Baseline SERVICE/SESSION histórica: PR #1837, merge `0802dd57fc8fa8d1cb087591f833c24be07bc5e9`.
  Mirror `8f293f65514986a10926f45234915ea8ccc527fc`, tree `7a49b6db1cab1a2f993dc965dacf80652055d72f`,
  run `47032416291`. Esses identificadores não são a comparação pós-merge da rodada atual.
- Sessões históricas na fonte `1a0139b2e87d38dec9f808deb6aa1ea4f3f38510`: 14 cenários instalados, agente
  mini-swe-agent 2.4.6 sem adaptação, 55 testes CLI e 22 testes Rust do serviço;
  [recibos exatos](docs/evidence/session-2026-12-02/README.md). O gate SDK/release atual não reexecuta os 14
  cenários. Root é Bash; observer restart não mata workloads. A prova não cobre máquina inteira, todo agente
  filho ou outro OS.
- RELEASE anterior: `dae640394db3a2b23fecaa3878b0d30c79687e2f`, PR #1840, runs `47049325812` e `47049325700`.
  O [relatório anterior](docs/evidence/release-2026-12-03/README.md) e os
  [24 recibos SDK originais](docs/evidence/release-2026-12-03/qualified/dae64039/sdk/manifest.json)
  conservam suas fontes, artefatos e cobertura.
- Execução em GitHub Actions nos runners Linux e nos quatro alvos nativos autorizados. A autorização de
  qualificação não inclui execução local, ativação no host, upload de registry ou tags. Os recibos r22 pertencem a `eaef4498`; o head documental
  exige seus próprios checks Linux aplicáveis. Integração canônica e comparação exata do mirror são registradas
  no [PR #1843](https://github.com/gustavomhss/hugr-orchestra/pull/1843). Um preview não é prova pós-merge.
- H2 está corrigido no fonte, mas Linux não qualifica Windows H2/H5/H8 nem os demais requisitos nativos de WP-H.
  W14/W21 continuam parciais pela matriz não Linux, requisitos fora deste escopo e publicação. Publisher npm
  permanece `NOT_VERIFIED`; observação pública não comprova autoridade.
- Publicação exige candidato concreto, nove tarballs qualificados e autorização do owner para a versão exata.
  O [runbook](RELEASING.md) não autoriza reduzir a matriz ou publicar só o pacote principal. A prova Linux
  não fecha automaticamente OMN-06 nem promove Relay.

## Histórico de retomada (2026-10-02 em diante)


## Pós-landing — 2026-10-11

Esta seção substitui o estado de retomada abaixo. WP9a está na `dev` (PR #73, merge `7368278b`); Omni é o default.

- Espelho: `script/omni-mirror.sh` + `.github/workflows/omni-mirror.yml` reproduzem cada commit first-parent da
  `dev` que toca `packages/omni` como um commit determinístico no `hugr-omni` (trailer `Orchestra-Commit:`), sobre
  a v0.1 `415038b`, só fast-forward. `git subtree` foi abandonado (recursão do dash, mais de 1 h). A main do
  espelho é read-only (ruleset `mirror-main-read-only`, deploy key `OMNI_MIRROR_DEPLOY_KEY`).
- Limite de 400 linhas por arquivo de código (regra do owner): `scripts/file-size-guard.py` falha acima de 400.
  Campanha de split no PR #277 (`f926b11a74`).
- `native.yml` provisiona os binários do Omni no job workspace (PR #280).
- Paridade das CLIs (PR #282, `8926c90b93`): `packages/cli` e `packages/orchestra` usam
  `packages/script/src/omni.ts`. `OMNI_ARTIFACTS=<dir>/<id>/{hugr_omni.node,hugr-omni-supervisor[.exe]}` é
  obrigatório exceto com `--single`; o par vai ao lado do binário; preflight em `packages/cli/src/omni-entry.ts`. O
  loader também procura em `<binário>/../omni` (CLI do desktop em `Resources/cli`). O Nix (`fork/nix-omni`) passa
  um symlink por id.
- V7 no macOS Intel hospedado é ruidoso: falhou uma vez por 0,25 ms no #282 e passou na repetição.
- Pendências do owner: release do Orchestra (pré-requisito do WP9b), npm, notarização, campanha separada para os
  god files do Orchestra anteriores ao Omni.

## Landing WP9a no Orchestra — 2026-10-10

Esta seção substitui o estado de retomada anterior. Worktree `omni-native`; candidato final verificado
`c97e1a7283610c582e3e482a101e9f453ea1bab5`, reconciliado com `dev` até `d6a58a0296`. Owner autorizou reconciliação/merge do PR #73: **"ok manda bala.
paraleliza o que puder, vamos resolver isso logo"**, depois **"siga"**.

- Epic final `38071818809`, typecheck `38071010416`, Electron real `38071013779`, CLI `38071010746` e native
  `38071010790` verdes em `c97e1a7283`. Cache hits não são execução nova; todos artifacts/lanes continuam obrigatórios.
- Delivery `38071010760` passou na tentativa 3: V9 Windows perdeu o limite de 2 s na primeira; macOS recusou carga
  nas tentativas 1/2, sem KPI completo. Retentativas mantêm fonte, assertions, deadlines e KPI.
- União do BackgroundJob revisada: extensão não começa após falha. Fixture agora segura cleanup de tentativa
  iniciada durante reutilização do ID; isso não prova o guard de token de settlement antigo. Mutação da ordem
  rejeitada em `38069015137`, restauração `38069253793`; adoção real e controles portáveis em `38067064470`/`38067064731`.
- Checkpoints/evento público novos da `dev` reconciliados. Gerador SDK particiona seis aliases, preservando tipos
  públicos e teto existente: 16575 LOC, máximo 16592. Revisão fria e compiler probe: vermelho `38071401680`, verde
  `38071613961`. Client e SDK regenerados pelos comandos oficiais; nenhuma edição manual de generated.
- Builder publica `.complete` só após saída executável válida. Shell adota após exit zero/finalização; job mantém
  broker/scratch até parada. Broker Node via AppProcess, sem exceção nova no spawn ledger. Revisões/probes medidos.
- Quit desktop usa ID causal autenticado/atômico, não ordem entre relógios de processos. ID estrangeiro rejeitado
  nos três SOs (`38057262233`); logger/capture seguem caminho real do onboarding, tracing padrão desligado.
- Relatório final: `docs/ux/WP9a-default-on.md`. Restam landing/post-merge do PR; WP9b espera release limpa.
  npm/Developer ID/notarização seguem os adiamentos explícitos. Não relabelar PTY 500 anterior como corrigido.

## Retomada no Orchestra — 2026-10-09

Esta seção substitui os pontos de retomada históricos abaixo. A fonte da integração é `packages/omni` no
`gustavomhss/hugr-orchestra`; o repositório separado é o espelho. Worktree ativa:
`~/Documents/HuGR/_worktrees/omni-native`; produto verificado `f036dca9a4`, reparos CI `fc41e41a68`. Branch de integração do PR #73
(draft): `omni-native`. O relatório lista as revisões verificadas e os gates ainda pendentes.

- O rename da `dev` foi reconciliado: pacote `packages/orchestra`, imports `@orchestra/*`, flag
  `ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER`. Publicação npm continua adiada. Candidato seleciona Omni por default;
  `=0` mantém rollback legado. Alvos compilados sem suporte nativo continuam no legado.
- Código revisado e integrado: instalações via AppProcess, settlement de falhas de startup, cancelamento e staging;
  reinício LSP com fence de descarte; join de shutdown; preflight de arquivos nativos antes da árvore da CLI;
  inventário Windows por identidade/owner e deadline completo de ConPTY.
- Otimização Linux: `getsid` rejeita processos alheios antes da leitura de stat; stat continua a autoridade para os
  membros. ABI, unidade de sessão e garantias permanecem iguais. V7 de 1000 pares passou; baseline restaurado como
  mutação deixou o KPI vermelho.
- Campanha reproduzível em `campaign/`, instruções em `campaign/README.md`, relatório parcial em
  `docs/ux/WP10-orchestra-integration.md`. Typecheck completo: de `packages/core`,
  `bun typecheck --project ../omni/campaign/tsconfig.json`.
- `fork/dev` (`ad40b080e9`) foi integrado por merge, incluindo capability/seat framework. O conflito semântico no
  builder de saída natural foi corrigido: usa `seatSkillsFiles`, `ORCHESTRA_COMPILED=true` e hashes do módulo gerado.
  Core, Orchestra e campanha passaram typecheck; revisão fria aprovou os pontos de união.
- Provas anteriores, produto `50df6ac76a`: CLI compilada (`37886935451`) e Electron real (`37886938068`) nos três SOs.
  Electron prova crash de main/utility e app.quit natural; packaging é unsigned --dir, sem prova de notarização.
- Saída natural Bun/Node + controles de seats: `37886081319`, 26 testes por SO. Windows V1/V2/V10 restaurado:
  `37887074886`, incluindo dois Esc reais e Ctrl+C. Remover SIGINT/SIGBREAK deixou `37866045782` vermelho.
- V3–V6 verdes nos três SOs (`37866046448`); oito alvos nativos provados (`37799127882`). Raw POSIX é
  receiver-ACK; raw ConPTY permanece unsupported, com cooked/render testado. Não confundir isso com burst raw lossless.
- V7 macOS Intel/x64 fechado (`37832187161`): legado 9,89377 ms; Omni 11,30649 ms; limite 11,89377 ms. Slowdown
  real de 5 ms foi rejeitado. Recusas/execuções ARM incompletas permanecem unrun; KPI inalterado.
- Owner autorizou adiar Developer ID/notarização para uso local sem Apple Developer: **"go on"**. Waiver com alcance
  e remediação no relatório WP10. Não autoriza distribuição notarizada nem publicação npm.
- Owner aceitou o relatório para o escopo local em 2026-10-09: **"eai, pode seguir"**, respondendo à pergunta de
  assinatura. WP9a autorizado; npm/distribuição pública continuam fora desse aceite.
- WP9a provisiona artifacts nativos em cada shard, preserva/hash inputs Rust e helpers de campanha, valida arquivos
  também em cache hits e mantém lane Windows `=0`. Turbo strict preserva/hash `PSModuleAnalysisCachePath`: remover
  entrada deixou recorder vermelho; alteração/restauração de helper agora muda/recupera hash Core.
- Produto `f036dca9a4`: CLI (`38005242768`) e Electron unsigned (`38004541043`) nos três SOs; delivery
  (`38005245577`, tentativa 2), V9 três SOs/V8 Server 2022/V7 Linux e Intel. Recusa por carga na tentativa 1 preservada.
  Full typecheck `38004544234`. Reparos posteriores só CI/harness; não são novos binários medidos.
- Boundary Mac do owner executado: V2 CLI `d4a32678c6`, V7 Bun `feeb526787`; hashes e KPIs em
  `docs/ux/WP9a-default-on.md`. Não atribuir essas medições a binário novo `f036dca9a4`.
- Epic completa verde em `fc41e41a68` (`38014329741`): producers/consumers, unit Linux/Windows, e2e Linux,
  Atlas, godfile, HttpApi, Relay e Windows `=0`. Core Windows executou sem cache: 1524 pass/29 skips existentes.
  Relatório WP9a revisado; candidato integrado por fast-forward no `omni-native` e PR #73 (draft).
  WP9b continua depois de uma release limpa. Artefatos dos oito alvos não habilitam sozinhos as rows CLI desativadas.
- Provas brutas locais anteriores foram preservadas nas worktrees `omni-campaign`, `omni-protocol-qa` e
  `omni-delivery-qa` (`campaign/logs`, ignorado). Não apagar esses logs antes de arquivar as evidências.
- O binário desktop de nome legado ficou sem ignore após o rename; foi preservado fora do snapshot como
  `omni-legacy-desktop-cli-c8a77c4c93`, no diretório temporário autorizado pelo harness. Não subir esse binário de
  159 MB pelo test:ci.


Arquivo para retomar o trabalho depois de uma compactação de contexto ou de uma sessão que caiu. A fonte da verdade é
o `PLAN.md` (status na seção 8, decisões no Apêndice E). Aqui está só o "onde parei".

## Papéis

- **Usuário = stakeholder.** O lead (sessão principal do Claude) aprova as decisões técnicas e cuida de merge, push,
  PRs, manutenção e higiene do repo. Ao usuário, perguntar só sobre:
  - publicar pacotes;
  - mensagens em nome dele;
  - waivers de rigor;
  - metas de KPI.
- **Quem faz o quê:**
  - execução: sub-agentes Claude Opus, um por worktree (`.claude/worktrees/agent-*`, ignorado pelo git), branch
    `wp/<id>`;
  - revisão: um agente Claude separado (contexto novo, só leitura) contra o card do WP (o Codex acabou em 2026-10-05);
  - brief e prompt da revisão: `scripts/brief.py` e `scripts/review-prompt.py`, gerados do card vivo no PLAN.
- **Repo e CI (desde 2026-10-06):** GitHub `gustavomhss/hugr-omni` (público, remote `github`, https; `gh` ativo como
  `gustavomhss`). CI: GitHub Actions (`.github/workflows/ci.yml`, Ubuntu, macOS 14 arm64, Windows 2022), um script só
  (`node scripts/ci.mjs`, `--release` soma o pesado). O GitLab (`origin`, `gmhelmold/hugr-omni`) ficou só leitura; o
  runner self-hosted de lá (container `hugr-omni-runner`) deve ser removido quando o Docker voltar.
  - Nunca trocar contas nem mexer em config global.

## Repo (histórico do GitHub)

- **`main` = `ee40167`:** B0 + B1a (PR #2), com o contrato congelado, o ADR-0005 e o scaffold W00 completo:
  - workspace de 4 crates;
  - seams congelados;
  - protocolo v1 com o codec testado;
  - SPEC e FIXTURE;
  - GUARANTEES, AGENTS.md;
  - CI `core.yml` (verde nos 3 OS + musl estático) e `windows.yml` sob demanda.
- **`bundle/B2`:** a partir da `main`, já tem o `.gitignore` do `.claude/`, o seam `binding` (W03) e o contrato
  recusando caminhos do Windows relativos ao drive. É aqui que a primeira onda é integrada.
- **Spikes:** os branches `spike/*` ficam só no GitHub (as evidências dos ADRs apontam para eles); as worktrees locais
  foram removidas.

## Estado

- **`main` = `70d1828`:** primeira onda completa (W00, W01, W03–W06), merged pelo PR #4 com CI verde (3 OS, supervisor
  no musl, K4 em release no Linux). Linha do contrato: `0 passed, 36 pending, 0 failed`.
- **`bundle/B3`** (a partir da `main`): seam interno do `io` congelado (`Pumps`, `Source`, `Collected`, `Stdin`),
  `scripts/brief.py` (gera o brief a partir do card) e `scripts/review-prompt.py` (o prompt do revisor).
- **Segunda onda em execução,** baseline `a62ddf8`, briefs em `~/Documents/HuGR/hugr-omni-reviews/briefs/`:
  - W10, io (Opus);
  - W07, Child (Opus);
  - W02, runner TS (Sonnet);
  - W12w, ConPTY (Opus).
- **Depois:**
  - W09 (timeout/cancel/run), depois do W07;
  - W12 (PTY Unix + lado host), depois do W10, com o seam do `pty` congelado no V1;
  - W13 (binding Node), depois do B2/B3.
  Os itens saem do `conformance/pending.txt` (só o lead edita) quando ficam verdes.
- **Provas pendentes do lead:** matar o supervisor real durante um flood (DoD do W04), quando o W07 entrar; e, no W07,
  o probe "tirar a etapa forçada do stop".
- **Fluxo de cada entrega:**
  1. L0;
  2. o lead lê o código;
  3. o probe;
  4. o revisor Claude até aprovar;
  5. gates a frio, incluindo macOS sob carga e Linux privilegiado;
  6. squash no bundle.

## Avisos

- Docker Desktop: subir com `open -a Docker` se cair; cada agente usa o próprio volume `omni-target-<WP>`.
- O material para investidores está fora do repo: `~/Documents/HuGR/omni-investidores.html`.

## Estado em 2026-10-06

- De volta ao GitHub (`gustavomhss/hugr-omni`). `main` = `bundle/B4` (8f01860): v0.1 completo, CI verde em Ubuntu
  24.04, macOS 14 arm64 e Windows 2022 (~3 min por SO).
- O primeiro CI no macOS 14 achou um bug real: EMSGSIZE do XNU num `sendmsg` com descritores matava o canal sob
  carga (host e supervisor). Corrigido nos dois lados (8f01860^^).
- Q2 assinado. Demo nativa no Mac do Owner: `~/Documents/HuGR/omni-demo` (pacote npm local instalado,
  `demo.mjs`, `arvore.mjs`, `host-morre.mjs`, guia `omni-guia.html`).
- Validação do Owner feita (demo nativa no Mac: árvore, `kill -9` no host, timeout, PTY, sem shell). Versão 0.1.0.
  `release.yml` (à mão) gerou e provou os 5 pacotes, cada um no seu SO e CPU (run 37509139962); tarballs em
  `~/Documents/HuGR/hugr-omni-release/` (use o `hugr-omni-0.1.0.tgz` de um job POSIX). Publicar no npm: adiado pelo
  Owner (2026-10-06, "deixa sem npm por hora"); quando voltar: `npm login`, os 5 de plataforma, depois `hugr-omni`, e
  tirar `PRE_RELEASE_INSTALL` e o aviso de pre-release do README. K4 do Rust no macOS ainda aberto.
- Limpeza pendente: o runner do GitLab (container `hugr-omni-runner`, volume `hugr-omni-runner-config`, imagem
  `omni-ci-linux:1`, volumes `omni-ci-target`/`omni-npm`) quando o Docker voltar.

## Estado em 2026-10-05 (tarde)

- `bundle/B4` (não mergeada): W06b, W13, W14, Q1, W18, W18b, Q2. Gates locais verdes (macOS; Linux no Docker).
- Revisão: o Codex acabou; revisor = agente Claude separado, só leitura (PLAN Apêndice E).
- Para fechar o v0.1:
  1. Merge da `bundle/B4` na `main` quando o CI Linux self-hosted e o gate do macOS estiverem verdes. Decisão do
     usuário (2026-10-04): sem runner Windows por enquanto; `darwin-arm64` publicado sem teste num Mac ARM (build
     cruzado no Mac Intel: `rustup target add aarch64-apple-darwin`, depois `pack.mjs dist darwin-arm64`).
     No W21, o pacote `win32-x64-msvc` precisa de uma decisão: sem máquina Windows, ou sai sem prova do W13/W14 no
     Windows, ou fica de fora do v0.1.
  2. K4 do Rust no macOS (tempo até o pid ~+0,7 ms): medir no CI quieto; se ficar fora, decisão do usuário.
  3. Q2 assinado pelo Owner em 2026-10-06.
  4. W21 release: o Owner decidiu (2026-10-06) publicar no npm só depois de validar o pacote; publicar exige o "sim" do usuário (e uma conta npm); ordem: os 5 pacotes de plataforma,
     depois `hugr-omni`; tirar `PRE_RELEASE_INSTALL` do readme-check.

## Estado em 2026-10-05

- `bundle/B4` (não mergeada): W06b, W13 (binding Node/Bun/Deno), W14 (npm), Q1 (harness de QA). Gates locais verdes
  (macOS nativo; Linux no Docker com TS em Node/Bun/Deno; K9 linux-x64 em container limpo). Falta Windows e
  macOS arm64: precisam do AppVeyor, que espera o usuário autorizar o GitLab no AppVeyor.
- Em execução: W18 (docs + checks), brief em `~/Documents/HuGR/hugr-omni-reviews/briefs/W18.brief.txt`.
- Depois: Q2 (usuários frios só com o README), W21 (release: publicar exige aprovação do usuário; ordem: os 5
  pacotes de plataforma antes do `hugr-omni`).
- Ponto aberto para o release: K4 do Rust (tempo até o pid) no macOS fica ~+0,7 ms acima do stdlib em máquina
  local; medir no CI quieto (macOS do AppVeyor) e decidir com o usuário se ficar fora.

## Estado em 2026-10-04

- Repo no GitLab (`gitlab.com/gmhelmold/hugr-omni`), CI nos runners do GitLab (minutos grátis; AppVeyor depois).
- `main` = `c2e745b`: segunda onda inteira, contrato 36/36 (macOS local, Linux CI, Windows 2022 CI menos o W06b).
- Próximo bundle: `bundle/B4` (a partir da `main`).
- Aberto: **W06b** — no runner Windows do GitLab, o teste do W06 `stopped_arrives_only_once..._between_polls` falha
  (CTRL_BREAK não chega; stop de graça 2000 levou 5230 ms). Investigar com pipelines manuais (`TEST_FILTER`).
- Depois: W13 (binding Node/Bun/Deno), W14 (empacotamento), QA, W18, W21.

## Estado em 2026-10-03

- `bundle/B3` tem a segunda onda inteira: W12w, W02, W10, W07 (frios verdes no macOS e no Linux em `3876315`;
  Windows CI verde para o W12w). Ledger: saíram C-IO-02, C-IO-03, C-KILL-01, C-KILL-02, C-KILL-03, C-PROC-01.
- Seam `deadline::{refuse_if_cancelled, arm}` congelado (`2899b13`) e já chamado por `spawn_pipe`/`spawn_pty`.
- Em execução (baseline `409cdac`, só commit local): W09 (deadline.rs, run.rs; C-TMO-01/02, C-HOST-01, C-RS-01/02) e
  W12 (pty_unix, pty, `spawn_pty`/`PtyChild::resize`; PTYSYS-U, C-PTY-01..04). Briefs em
  `~/Documents/HuGR/hugr-omni-reviews/briefs/W09.brief.txt` e `W12.brief.txt`.
- Fluxo por entrega: push da `wp/<id>` pelo lead → L0 → leitura → revisor Claude (`scripts/review-prompt.py`) → probe do lead →
  frios (macOS; Linux no Docker `--privileged`; Windows CI se tocar Windows) → squash na `bundle/B3` → ledger.
- Depois do W09 e do W12: PR da `bundle/B3` para a `main`, CI completo, merge. Então W13 (binding Node).
