# Preparação e entrega do PID em Rust · 13/12/2026

## Decisão

**K4 oficial bloqueado.** O diagnóstico completou os dez jobs. Dos 12 blocos por versão, o PID
passou de **7/12 para 12/12** e a ida e volta de **12/12 para 11/12**. As 2.304 amostras pareadas
permanecem no recibo. Concluir a coleta não qualifica o candidato.

- No **Mac Intel**, o PID passou de 2/4 para 4/4. A margem média ganhou 51,510 µs no macOS 15 e
  35,243 µs no macOS 26. A menor folga de 5,604 µs ainda é estreita. Ambas as imagens usaram i7-8700B.
- No **Windows x64**, o PID passou de 2/4 para 4/4. As duas métricas ficaram dentro do limite nas
  duas CPUs, EPYC 9V74 e EPYC 7763. A folga mínima foi 26,675 µs até o PID e 289,825 µs na ida e volta.
  Não houve medição deste candidato no Xeon 8573C. Não transferir a ele o resultado dos dois AMD.
- No **Mac ARM64**, os quatro blocos passaram até o PID. No primeiro bloco do macOS 26, o p50 de
  ida e volta foi 4.450,291 µs para Omni e 3.469,000 µs para std. O teto era 4.336,250 µs,
  déficit de **114,041 µs**. O outro bloco do candidato, com margem de 589,771 µs, não elimina a falha.
  As duas imagens usaram Apple M1 virtual.

**Localização do déficit no M1.** No bloco que falhou, o PID tinha 151,667 µs de folga.
Calculando em cada amostra o intervalo entre a devolução do PID e o retorno de `wait()`,
os p50 foram 3.313,917 µs no Omni e 2.791,458 µs no std. Quando Omni veio primeiro no par,
esse intervalo foi de 3.626,8 contra 2.791,5 µs. Na ordem inversa foi de 2.888,2 contra
2.908,1 µs. Os [recortes por ordem e tempo](arm64-post-pid.json) são diagnósticos em µs,
sem recombinar percentis nem alterar os 96 pares da decisão. A diferença aponta para o trecho
após o PID. O teste mede até a saída da raiz, sem esperar a limpeza da árvore. Não separa execução do
filho, observação da saída pelo supervisor, entrega de `Exited` e retomada de `wait()`.
Instrumentar essas fronteiras antes de outra mudança no caminho do macOS. Não repetir o mesmo
ensaio para selecionar um resultado mais favorável.

## Mudanças sob medição

O [candidato 1858b64e](https://github.com/gustavomhss/hugr-orchestra/commit/1858b64eac301a7e485f14934d1c8fc1bf33ddd9)
é filho de [1c8d1c4b](https://github.com/gustavomhss/hugr-orchestra/blob/3604527e62e84b32fb4b02d855c1b546cf555d75/native/omni/docs/evidence/qualification-2026-12-03/runs/1c8d1c4b/README.md).
A árvore de `native/omni` medida foi `5808533d71c6ff5928f2aa0ae6958f737c212e40`.

- Nos Macs e no Windows, o processo host pode iniciar os leitores de saída assim que o pedido é admitido,
  durante a criação do filho. Há uma única preparação antecipada por geração. Chamadas concorrentes,
  PTYs, stdin por pipe e Linux mantêm a ligação dos leitores depois da resposta. O relógio de espera
  inclui a preparação. A recusa do supervisor prevalece e descarta os leitores. Se a montagem falha
  depois do envio e o supervisor criou a árvore, o dono recebe a árvore e a encerra.
- No macOS, o chamador síncrono que detém o leitor pode aguardar diretamente o socket por até 4 ms
  por oportunidade, dentro do prazo original. A leitura não bloqueante preserva o roteador, o tratamento
  de descritores e o retorno ao Tokio. A varredura e os critérios de confirmação de árvore vazia
  permanecem como no pai.
- No Windows, a transferência dos handles fecha a origem na mesma operação. O supervisor reaproveita
  o observador da raiz após a saída correspondente, conserva uma reserva para sobreposição, reutiliza
  buffers de caminhos e posterga a liberação da mensagem de criação até enfileirar a resposta.
  A revisão do host e a do supervisor foram independentes.

## Evidência comparável

O [CI de preparação](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49063084901)
aplicou rustfmt no Linux, conferiu o limite de 400 linhas e o Clippy e aprovou 165 testes da biblioteca.
O teste interno marcado como ignorado é chamado em processo próprio. Somente o patch de formatação
desse CI foi aplicado para congelar o produto.

A [rodada nativa](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49063235652)
usou o [workflow de diagnóstico](https://github.com/gustavomhss/hugr-orchestra/blob/280903a46d37a1bbb8ca77dcdad933304b9ed799/.github/workflows/omni-artifacts.yml)
na tentativa 1. O CI confere o SHA-256 do tar da [rodada anterior](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49060513790)
antes de extrair a base. Reutiliza os executáveis do pai, a fixture e o código de medição dos pares.
Cada arquitetura recebe um único tar novo. Os hosts executam base, candidata, candidata, base
em A e a ordem inversa em B. Cada bloco aquece 16 pares e mede 96, alternando a ordem de Omni e std.
Essa comparação mede o efeito combinado das mudanças. Variações do std também afetam a margem.

A margem em µs é `max(1,25 × p50(std), p50(std) + 300) − p50(Omni)`, com índice ordenado
`n / 2` a partir de zero. As colunas seguem a ordem temporal de cada versão. O ganho médio é a
diferença entre as médias das margens nos dois blocos de cada versão na mesma máquina.
Cada linha aponta para todas as amostras, inclusive as desfavoráveis.

| Host e amostras | CPU | Base PID 1 | Base PID 2 | Novo PID 1 | Novo PID 2 | Ganho médio | Nova ida e volta 1 | Nova ida e volta 2 |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| [macos-15](darwin-arm64-a.jsonl) | Apple M1 (Virtual) | +69,42 | +147,38 | +149,54 | +119,12 | +25,94 | +295,36 | +97,46 |
| [macos-26](darwin-arm64-b.jsonl) | Apple M1 (Virtual) | +73,67 | −32,54 | +151,67 | +16,96 | +63,75 | −114,04 | +589,77 |
| [macos-15-intel](darwin-x64-a.jsonl) | Intel(R) Core(TM) i7-8700B CPU @ 3.20GHz | −37,89 | −50,64 | +5,60 | +8,89 | +51,51 | +508,52 | +523,49 |
| [macos-26-intel](darwin-x64-b.jsonl) | Intel(R) Core(TM) i7-8700B CPU @ 3.20GHz | +13,58 | +12,16 | +49,76 | +46,46 | +35,24 | +649,95 | +573,20 |
| [windows-2022](win32-x64-msvc-a.jsonl) | AMD EPYC 9V74 80-Core Processor | +63,90 | +64,10 | +63,80 | +81,10 | +8,45 | +289,82 | +311,62 |
| [windows-2025](win32-x64-msvc-b.jsonl) | AMD EPYC 7763 64-Core Processor | −43,02 | −21,38 | +45,35 | +26,68 | +68,21 | +662,25 | +644,90 |

| Build e testes | Resultado do job | Testes aprovados por executável | Falhas |
|---|---|---|---|
| [Build win32-x64-msvc](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49063235652/job/150919500832) | success | 139 + 34 + 1 + 12 | 0 |
| [Build darwin-x64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49063235652/job/150919501064) | success | 158 + 23 + 13 + 2 + 8 + 10 | 0 |
| [Build darwin-arm64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49063235652/job/150919501088) | success | 158 + 23 + 13 + 2 + 8 + 10 | 0 |

Os três builds passaram em Clippy e formatação, com diffs vazios. Nos executáveis principais
foram 614 aprovações, nenhuma falha e cinco entradas auxiliares marcadas como ignoradas.
Os testes iniciam os auxiliares em processos próprios. A contagem exclui a repetição interna
filtrada do Windows. Isso cobre as suítes selecionadas, não todos os gates de release.

Uma revisão independente recalculou as margens dos 24 blocos, conferiu os seis manifestos
antes e depois e verificou os 31 arquivos dos pacotes. Todos os 17 arquivos reutilizados são
idênticos aos da comparação anterior.

O [registro de execução](run.json) inclui jobs, horários e digests declarados pelo GitHub.
O [recibo da comparação](receipt.json) preserva hashes dos pacotes e estatísticas em nanossegundos.
A [checagem de procedência](provenance.json) vincula os arquivos de referência ao CI anterior.
Os critérios oficiais continuam em 30 aquecimentos e 1.000 amostras por braço, em Rust e Node,
para PID e ida e volta. Sem exceção de PID. A [falha oficial do Windows](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49055625098)
continua registrada. Nenhum novo K4 oficial, merge, tag, staging ou publicação.

## Medição adicional nos Macs

O [inventário padrão do GitHub](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)
especifica M1 para ARM64 e não garante modelos Intel distintos. A conta pessoal não apresentou
runners próprios no canônico nem acesso a uma organização com frota alternativa. A versão do macOS
não comprova diversidade de CPU.

O [modelo manual para CI privado](alternate-mac.yml.txt) não está ativo e ainda não foi executado.
Ele usa [entradas fixadas por alvo](alternate-inputs.json) para reutilizar o mesmo tar sem recompilar.
Exige repositório privado controlado, runner macOS efêmero com label `omni-alternate-mac`,
arquitetura nativa ARM64 ou X64, Python 3 e ferramentas Apple. O token somente de leitura
`OMNI_PUBLIC_ACTIONS_READ` é usado apenas na etapa Ubuntu para conferir a origem e o ZIP.
O Mac recebe o tar validado, sem checkout, rejeita Rosetta, M1 e i7-8700B e registra a CPU real,
os hashes e as quatro medições. Não conectar hardware pessoal ao repositório público.
Confirmar antes a disponibilidade dos artefatos originais, a adequação do candidato e a ausência
de rodada anterior para o mesmo alvo. A falta de margem em qualquer bloco impede avançar ao oficial.
