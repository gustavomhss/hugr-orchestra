# Genesis — estado atual da campanha

## Retomada de g1 — 13 de dezembro de 2026

**Core, LocalContracts, IntegratedImpact (L3), Maintenance (L4), LLM Turns, LLM Providers e LLM Contracts L2 receberam as duas aprovações documentais desta retomada. O novo candidato com cobertura completa dos inputs foi admitido nativamente no runtime qualificado R2: o CI 49072942680 terminou com sucesso e as 20 observações dos controles prospectivos atenderam às expectativas. O target de manutenção recebeu as duas decisões independentes (80 células PASS), foi admitido no CI 49075795746 e forneceu duas leituras READY em processos distintos, com o mesmo store preservado e 87.338 bytes cumulativos cobrados. M0–M7 e AC07/AC09 desta unidade receberam ambos os PASS mecânicos. A admissão e as falhas do candidato anterior continuam preservadas.**

O candidato da execução anterior é `34c4fad02cbe1ef7204581499572709c08979a81999cd71f58e54a659d0242a1`, generation `8dfb79557367ed1483742c1978156b989e8f463bf79f550212ef195173a885a5`, manifest `57417a6e2365cad187659c5eb5bb3611288db871d832b7a2db771ae7fe0ca4a0`. Fonte C `96f273df8a5896e6aef0343b60d5a424ba5e2f66` e runtime R `34da8aa2aa2685324894aa3f8c52cfcf6d525b12` continuam identificados separadamente do commit do transporte e dos controles.

### Target real admitido e lido em dois processos

A mesma dupla avaliou o target `e840992d0f6262721a20c49c26fed91414670422feb9c292f019fd837ea92912`, plano `ec3b9ed6c2452f653a5fed37ab028d8745ff4360645eab1e9e7a52bd31cfbe68`, geração `0e26bac9173d59ae55c4ff7a1ad922bffe1ba91640853210f7f514e0d0783427`: 40 células por juiz, sem achados obrigatórios. [Respostas e binding exatos](parallel-maintenance-s1/target-admission/evaluation-admission-target-01/); [recibo da dupla](parallel-maintenance-s1/target-admission/actual-paired-review-receipt.json).

O [run 49075795746](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49075795746), job `150959404942`, commit `9e9c702d2fc9569e263bda6dee3e3bda33343d50`, concluiu a admissão com shape/truth/authz/ratify PASS e emissão real. Manifesto admitido: `d60366d94d1bc6c3702abc2215b2127d4b3ad61fd4320872879f3e7bcba28774`. O processo de admissão (PID 2304) encerrou antes dos leitores 3593 e 3632. Ambos devolveram o corpo Domains exato de 43.669 bytes, READY e não histórico; o ledger passou de 1 read/43.669 para 2 reads/87.338 bytes, com zero index. Descriptor, policy e identidade do runtime permaneceram iguais. Os 2.020 arquivos de materialização fora de .atlas foram preservados, acrescidos somente dos cinco arquivos de revisão. Nenhum reset/replay ou restauração de baseline/source operacionais. [Qualificação e recibos](parallel-maintenance-s1/resume-1324/target-ci-49075795746/qualification.json); [metadados públicos originais](parallel-maintenance-s1/resume-1324/target-ci-49075795746/public.zip). A prova cobre reabertura de processos no mesmo host; não é migração de host, leitura concorrente nem o consumidor D10.

LLM Contracts L2 R1 recebeu PASS documental da mesma dupla, por mensagens, para o corpo de 10.335 bytes / `c83b2e2284538408374be422af5adac6fab61945d3d6d77b02ae3d3a57364ee6`. O único patch novo reconcilia a autoridade documental dos três predecessores. Os 16 holds, 12 gaps, limites targeted e CC-2 superior permanecem. A sugestão editorial opcional de J2 não foi aplicada nem virou gate. [Release e pareceres completos](parallel-maintenance-s1/resume-1324/reviews/llm-l2-release.json); [pacote público congelado](parallel-maintenance-s1/resume-1324/s1-llm-l2-r1-public.zip).

### Conciliação mecânica e próximo consumidor

Foram recuperadas provas históricas específicas para interrupção/retomada, leitura concorrente, referência de índice incompatível e versão de dependência incompatível. O run 43077167418 / job 130719912965 registrou 220 testes PASS e falhou depois nos guards; a falha permanece explícita. O mecanismo sidecar-commit é byte-idêntico no R2 e os demais deltas têm ponte estática documentada. Os recibos atuais sustentam o delta V2 e a reabertura do target. A mesma dupla concluiu PASS para M0–M7 e as 14 subcláusulas de AC07/AC09 na unidade API+Domains em R2. A pendência mecânica corrente está encerrada; M0/M1 antigos e CURRENT-M5 original permanecem inalterados. [Pareceres completos e liberação delimitada](parallel-maintenance-s1/resume-1324/reviews/maintenance-release.json); [evidência pública congelada](parallel-maintenance-s1/resume-1324/maintenance-applicability-public.zip). Não há aceite de consumidores ou global.

A configuração legível de dev mostra ruleset dev-safety ativo contra exclusão/non-fast-forward, sem required-status-check nesse ruleset. O endpoint legado de proteção respondeu 403 à integração; portanto enforcement obrigatório de checks não é atestado pelos testes nem pela consulta administrativa parcial. Nenhuma configuração foi alterada.

D10 começou com um consumidor de contexto novo e sem fonte/corpo/oracle. Sua escolha inicial foi somente ownership.index(scope=orchestra.s1,need=component), ainda não executada. A [decisão de continuidade](parallel-maintenance-s1/resume-1324/d10-continuation-planning-public.zip) preserva adaptação no mesmo host/store: baseline CAS-only ea2bae, nova geração exclusiva, mesmas cotas de 2 index, 3 reads e 100.000 bytes e suplemento limitado de ISOLATED-PLAN à mesma dupla. O target já encerrado não é reaberto por migração nem é apresentado como D10 consumido.

### O que foi concluído nesta retomada

- **Admissão isolada:** [run 49061440384](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49061440384), commit `3bc24bbfa8b604abc5378c9714a6825ecf5c0266`. Shape, truth, authz e ratify passaram; houve emissão real. A ratificação nominal de `/root` ficou restrita a essa operação e vinculada às duas decisões originais de `/root/genesis_parallel_j1` e `/root/genesis_parallel_j2`. Não se atribui autoria dessas decisões à dupla nova.
- **Core documental:** `s1.core.session-admission`, `s1.core.session-execution` e `s1.core.persistence` passaram com `/root/resume_j1` e `/root/resume_j2`, nos corpos exatos recuperados.
- **LocalContracts documental:** `s1.subslice04.local-contracts`, 10.476 bytes, SHA-256 `2a22bc098b7c35d32e65ac4201af06877be273c2a092e71635e1526fe489a618`, passou com a mesma dupla. A liberação foi usada para construir o L3, agora aceito documentalmente. Nenhum PASS documental é apresentado como binding ou consumidor real.
- **Preservação:** nenhum dos 4.111 arquivos da entrada original foi alterado ou removido. O estado emitido, todos os ledgers e os resultados desta execução foram arquivados por identidade; os 61 acessos históricos/corretivos anteriores não foram repetidos.

O [release dos quatro corpos](parallel-maintenance-s1/resume-1324/reviews/release.json) vincula os [quatro pareceres completos](parallel-maintenance-s1/resume-1324/reviews/) e a autorização explícita do usuário para leitura direta dos pacotes públicos. Os documentos continuam históricos com deltas atuais delimitados. CC-2, consumo real, bindings próprios, camadas superiores e aceite global não foram encerrados por esses PASS.

### Avanço seguinte preservado

- **IntegratedImpact (L3):** corpo de 20.908 bytes, SHA-256 `a2b26dedb72045d63640535da24ad71438b44fd475079e902c6ddb1a7ca7756d`, aceito pelos dois revisores. O pedido original de J2 sobre `check:generated` permanece arquivado, seguido do suporte estático exato e dos dois complementos finais. Nenhuma execução de geração foi inferida. [Release de L3](parallel-maintenance-s1/resume-1324/reviews/l3-release.json).
- **Maintenance (L4 documental):** corpo de 15.964 bytes, SHA-256 `05ea1ceb9843d7892c76255cb268728d5e042a18f5209b75a3796a9e01226537`, aceito pelos dois revisores após o mesmo suplemento público. Os pedidos originais de J2 sobre a API de consulta e os limites dos 22 casos permanecem preservados, seguidos do suporte e dos dois pareceres finais. São 20 critérios com PASS local e CC-2 com HOLD superior. [Release de L4](parallel-maintenance-s1/resume-1324/reviews/l4-release.json).
- **Runtime sucessor:** commit `6bbb5dfb61d003b88ae5414a37605b442e95ece9`, [run 49065186221](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49065186221), build e tipos passaram; 96 testes passaram, zero falhas/skips. Identidade do runtime igual antes/depois dos testes. Guard do mesmo checkout exato também passou no run49065906357: 78 regras, 1.488 paths, zero gates, oito avisos, zero erros e nenhum waiver. Qualificação limitada aos arquivos, regressões e guard: não é prova de manutenção do candidato real.
- **Correções do runtime:** diagnóstico precoce de membership sem bindings completos e leitura V2 da closure requerida, preservando admissão integral e validações compartilhadas globais. Não houve afrouxamento do rebuild ou alteração de critérios.
- **Novo transporte prospectivo:** `a675681135ea2a4e399fa1486a4da013927215af84509f77a9fcc36b31605ef9`, 1.490.891 bytes. Acrescenta 1.595 bindings por entry, com os dez corpos e resultados preservados. A seleção Git exata de C confirmou 631 arquivos em 22 diretórios. Novo caso README prevê três receitas e nenhuma receita adicional de Domains se o resultado completo for igual. O caso anterior continua falho.
- **Tentativas do runtime preservadas:** primeiro workflow não iniciou jobs; segunda tentativa teve 94 PASS e dois timeouts de cinco segundos. A terceira usou timeout explícito de harness, sem alterar asserts, produto, deadlines de consumidores ou budgets, e completou os 96 testes.

### LLM L1 documental liberado

Turns (4.071 bytes, SHA-256 `6efa37405e10f8d232b60a34e8272fb70d7046e95609c2bddf0a028bd908a8cf`) e Providers (5.100 bytes, SHA-256 `91863411fe45db63875ee1986f2250898017a92af9a025afb8c521f1b3a88010`) receberam PASS dos dois revisores. Cada corpo tem 20 critérios locais atendidos; CC-2 completo permanece HOLD. Os oito holds e cinco gaps continuam literais. Os pareceres foram recebidos por mensagem; os juízes não reivindicaram cálculo próprio dos hashes do transporte. [Release e originais](parallel-maintenance-s1/resume-1324/reviews/llm-l1-release.json). A curadoria dos contratos L2 pode usar os três predecessores documentais exatos, incluindo Core execution, conforme o [recibo de pré-requisitos de ROOT](parallel-maintenance-s1/resume-1324/reviews/llm-l1-prerequisites.json).

### Preparação nativa do candidato sucessor

O [run 49067655665](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49067655665), no commit `75e7876de4a200244b5fdacf51a207aadac7fb32`, completou V1 e V2 no runtime R2 `6bbb5dfb61d003b88ae5414a37605b442e95ece9`:

| Objeto efetivamente produzido | Identidade |
| --- | --- |
| Candidato V1 | `9a2c302fb87b6c36ee19de242be74dd1ba4174ce80a345e6487590599e1e5cb3` |
| Contrato V1 | `3503d5acc84be88be7ec60ed768745bb7d75c9121c62597d9c51788df0af6bc3` |
| Candidato V2 | `ea2bae7b52381668c42d1db0120418ba803891d711c51c44e11e088d077a2c44` |
| Plano de avaliação | `3d4067f58d7f995937d7f2f351012c054f79acbfd4360544ac3319de36448a7a` |
| Conjunto de obrigações | `67a61fcb3816b1d8e75ba5c07def05b4db58ce2d90924ce66ddbb6f9520b0c4c` |

As 51 obrigações, os dez corpos e resultados e os limites anteriores foram preservados. O plano vincula os casos prospectivos M0–M7, incluindo validação de escopo independente e recusa de autoridade compartilhada inválida. `MAINT-SHARED` e `MAINT-MANIFEST` são dois consumidores prospectivos explícitos; não redefinem os limites dos anteriores. Os dois comandos nativos de preparação não emitiram manifesto, política, descriptor, geração ou ledger. Naquela preparação, as raízes source e baseline continham apenas CAS e o target ainda não existia. A identidade do runtime permaneceu igual antes/depois. [Recibo e identidades dos arquivos](parallel-maintenance-s1/resume-1324/membership-preparation/qualification.json).

O preparado arquivado de 49067655665 manteve seu estado original; a execução posterior 49072942680 realizou a admissão nativa efetiva. A dupla `/root/resume_j1` e `/root/resume_j2` concluiu 40/40 células PASS por revisor após o suplemento público de isolamento, sem achado obrigatório aberto. O pedido de evidência original J2-MV2-E1 está preservado, seguido de sua resolução explícita. [Pareceres completos e recibo](parallel-maintenance-s1/membership-admission/final-review-receipt.json). O binding SHA-256 `5a686cf857120a47d65873295b868c15ee3418f90a58e0767871d2e8e8958701` foi montado das decisões efetivas; a [ratificação nominal](parallel-maintenance-s1/membership-admission/principal-ratification.json) limita-se à primeira admissão e aos controles congelados. O [config final](parallel-maintenance-s1/membership-admission/config.json) não contém campos pendentes. Nenhum resultado operacional do candidato anterior foi reclassificado por esses atos documentais.

### Admissão e controles sucessores observados

[Run 49072942680](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49072942680), job `150950444556`, commit `d6cabe8dec784dc81e4c56faee0cd2e81585840c`: **success**. Shape, truth, authz e ratify passaram, e houve emissão real do manifesto `fb5005f36f9bebb99d033a2d2a42260ae999e963cc03ee3d8c6cdec0e312542e`, geração `2549b45313c89cb916a7dd64eb4888fe040e58ede4de877f6741ae253b529f3b`. O config, o executor e a ratificação usados conferem com os arquivos congelados. Os dois registros anteriores de workflow inválido tiveram zero jobs e zero artifacts; a correção só moveu a variável de ambiente para os steps permitidos.

| Controle prospectivo | Resultado real delimitado |
| --- | --- |
| M0 | Leitura de Domains e reúso sem alteração passaram; zero receitas |
| M1 | Alteração exata de um LF no README do SDK; três receitas de Boundaries, SDK e Surface; Domains afetado sem receita adicional; dez resultados completos preservados |
| M2–M4 | Dependência omitida, input omitido e fonte indisponível por symlink recusados antes das receitas |
| M5 | No mesmo candidato, SDK e Domains desatualizados ficaram HOLD; Session independente continuou READY e indexável; histórico incompatível ficou HOLD |
| M6 | Target preparado com CAS somente, sem serving state ou admissão |
| M7 | Falhas seletivas e compartilhadas recusadas com o alcance esperado; checkpoint restaurado ficou legível |
| Preservação | Conteúdo baseline e identidade de runtime preservados, com políticas e contadores acumulados registrados separadamente |

São **20 observações atendidas, 17 tentativas de leitura, 16 débitos, um índice, cinco preparações e 121.968 bytes debitados**. Não houve chamada de modelo nem novo julgamento semântico durante o invocador. Todos os limites declarados foram respeitados, sem reset ou replay dos 61 acessos históricos/corretivos. Estes são resultados observados; aceite global, concorrência e prova de retomada do target não foram inferidos. [Reconciliação e identidades](parallel-maintenance-s1/resume-1324/admission-ci-49072942680/qualification.json).

O target real é `e840992d0f6262721a20c49c26fed91414670422feb9c292f019fd837ea92912`, plano `ec3b9ed6c2452f653a5fed37ab028d8745ff4360645eab1e9e7a52bd31cfbe68`, geração alocada `0e26bac9173d59ae55c4ff7a1ad922bffe1ba91640853210f7f514e0d0783427`. Essa etapa foi concluída no run 49075795746 com decisões/policies/ratificação próprias, `init-store`, `admit-target` e duas leituras reais em processos sucessivos no mesmo host. A API de finalização privada não é pré-condição de `admit-target`; não criar uma etapa extra nem confundir seus manifests. [Mapa estático que delimitou a etapa](parallel-maintenance-s1/resume-1324/target-stage-planning/MAPA.md).

### Resultado real da manutenção anterior

| Controle | Resultado observado | Limite |
| --- | --- | --- |
| M0 | Leitura baseline passou; preparação de reúso recusada | `ownership-input-changed`, `membership-version-did-not-change` para `EXP-CORE.md` |
| M1 | Preparação da alteração isolada recusada antes das receitas | Mesma incompatibilidade entre inputs seletivos e cobertura exigida pelo rebuild; zero chamadas de receita |
| M2 | Omissão real de dependência recusada | `ownership-dependency-changed`, zero receitas |
| M3 | Input do pedido do produtor omitido e recusado | `ownership-input-unavailable` / `undeclared-input`, zero receitas |
| M4 | Fonte tornada indisponível por link simbólico e recusada | `ownership-input-unavailable`, zero receitas |
| M5 | Expectativa original não atendida | O runtime valida o candidato inteiro antes da seleção; staging separado e histórico novamente compatível não substituem a prova de isolamento por escopo |
| M6 | Ausência de serving state no target confirmada | Apenas CAS foi criado. Não houve preparação bem-sucedida, finalização, admissão ou retomada durável do target |
| M7 | Escopo incorreto, CAS ausente, política de geração incompatível e projeções corrompidas foram recusados; checkpoint restaurado foi legível | O caso de política não é apresentado como manifesto inválido fabricado; não há experimento concorrente |

O [resumo bruto](parallel-maintenance-s1/resume-1324/maintenance-summary.json) conserva os 17 resultados e as falhas. A [reconciliação](parallel-maintenance-s1/resume-1324/current-run-reconciliation.json) registra **13 tentativas de leitura, 12 chamadas debitadas, 105.492 bytes de corpos e cinco tentativas de preparação**, sem chamadas de receita/modelo ou novos votos semânticos durante o invocador. As identidades do runtime antes/depois coincidem. A conclusão do CI é **failure**, por M0 e M1; não se declara manutenção aprovada.

A falha anterior veio de recibos seletivos enquanto o rebuild exigia cobertura de todos os membros declarados. A retomada a tratou explicitamente com o novo contrato/candidato V2 e runtime R2 qualificado; seus controles sucessores e o target real estão registrados acima. Não filtrar artificialmente a listagem de membros, alterar o resultado original nem repetir o bootstrap zerando ledgers. O estado ativo arquivado não autoriza editar descriptor para reativação em outro host.

### Próximo trabalho

1. Executar o consumidor original D10 através de acesso nativo próprio. O contexto novo `/root/d10_consumer` recebeu apenas caso/portas/limites e pediu primeiro `ownership.index`. Essa consulta ainda não foi executada. O novo host exige geração baseline específica e suplemento do mesmo par sobre a política/ponte; o descriptor do target concluído não pode ser reativado por edição. Preservar a adaptatividade do consumidor no mesmo host/store.
2. Completar bindings e consumo aplicável dos nove corpos documentais adicionais (Core ×3, LocalContracts L2, IntegratedImpact L3, Maintenance L4, LLM L1 ×2 e LLM Contracts L2), mantendo os oito casos originais e os 61 acessos encerrados separados. MAINT-TARGET não conta como resposta independente de D10.
3. Avançar a fila documental finita de S1: dos 69 corpos preparados, dez têm admissão e nove adicionais têm aceite documental atual; restam **50 revisões/aplicabilidades** de corpos existentes (28 independentes, 22 dependentes). O próximo lote já está congelado: Effect SQLite, HTTP Recorder e LLM Recording (12.139 bytes de corpos, zero patch novo), predecessores diretos de Storage Evidence L2. A revisão ainda não foi enviada. [Pacote completo](parallel-maintenance-s1/resume-1324/s1-storage-l1-public.zip).
4. Reutilizar provas válidas de S2–S5 e resolver apenas as lacunas atuais. S2 já tem 131 testes (11 de browser), S4 tem 78 testes, e o escopo histórico S5 isolado de 29/11 terminou com 82/82 bindings/readbacks, quatro consumidores e manutenção aprovados. Não repetir essa qualificação S5 concluída; conferir deltas e custódia atuais separadamente. [Mapa finito com fontes e limites](parallel-maintenance-s1/resume-1324/remaining-work-map.json).

O bloco 1 e a correção 02 do bloco 2 preservam seus alcances anteriores: dez PASS originais, três novos PASS corretivos e V1 com complemento aceito, sem alegar catorze PASS sob um único candidato novo. Os 190 corpos recuperados e 51 obrigações não são percentuais nem uma lista nova de trabalho.

Não há aceite global, ativação em produção, PR ou merge neste checkpoint. O guard de `97d7f501de3e98d62e56678092e20203ecca7230` passou: 78 regras, 1.258 paths, zero gates, 26 avisos e zero erros, sem waivers. [Recibo](parallel-maintenance-s1/resume-1324/guard-success-97d7.json). Esse resultado não é atribuído retroativamente ao runtime sucessor nem a checkpoints posteriores; a higiene final deve verificar o commit integrado pertinente. O [estado anterior completo](history/CURRENT-20261213-before-resume.md) preserva o fechamento anterior e todos os links de evidência.
