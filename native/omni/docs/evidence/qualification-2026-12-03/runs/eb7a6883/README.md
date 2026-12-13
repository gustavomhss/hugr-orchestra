# Saída da raiz e ida e volta no macOS · 13/12/2026

## Decisão

**Não integrar eb7a6883. K4 oficial bloqueado.** Os sete jobs do diagnóstico concluíram com
sucesso. Os dois Macs passaram nas 432 verificações nativas selecionadas, inclusive os testes
novos de agendamento e o de reúso real de PID. Cada suíte executa em processo próprio um auxiliar
marcado como ignorado. A latência é avaliada separadamente. A ida e volta ficou dentro do critério
em 8/8 blocos das duas versões. O PID ficou dentro em 5/8 da base e 4/8 do candidato.

- **ARM64.** As duas métricas passaram em 4/4 blocos das duas versões. A menor folga do candidato
  foi 60,292 µs no PID e 316,582 µs na ida e volta. O controle teve 49,739 µs e 310,093 µs.
  A margem média de ida e volta perdeu 82,12 µs no macOS 15 e ganhou 11,74 µs no macOS 26.
  O controle também passou, portanto a rodada não demonstra correção da falha histórica.
- **Intel.** A ida e volta passou em 4/4. O PID passou em 1/4 na base e 0/4 no candidato.
  A pior margem do candidato foi −215,569 µs. A margem média até o PID caiu 96,22 µs no macOS 15 e
  199,82 µs no macOS 26. A mudança não é adequada para seguir para integração.
- **CPU.** As imagens 15 e 26 voltaram a usar Apple M1 virtual e i7-8700B, um modelo por arquitetura.
  Os dois modelos alternativos não estavam disponíveis. Não transferir aprovações de outras árvores,
  descartar blocos ou escolher resultados entre execuções.

Nos [recortes por ordem](order.json), cada valor a seguir é a média das diferenças de p50 de PID
entre Omni e std dos dois blocos de cada versão, em µs. Em pares iniciados pelo Omni, após outra
chamada Omni, o custo adicional no Intel passou de 285,627 para 447,522 no macOS 15 e de 344,125
para 526,389 no macOS 26. Na outra ordem, de 512,979 para 546,493 e de 459,351 para 494,538.
A maior perda é nas chamadas consecutivas. Uma hipótese é a competição entre a inspeção do Stop
anterior e a criação seguinte. A captura instrumentada é ARM64 e não estabelece essa causa no Intel.
A intervenção também mudou dois caminhos. Para trabalho futuro, isolar a agenda do inventário
e o tratamento da interrupção e correlacionar Stop, início de spawn e entrega do PID no Intel.
Não repetir o mesmo candidato em busca de outra distribuição.

A referência de investigação segue sendo `1858b64e`, com sua falha preservada. O modelo privado
no fim deste documento está fixado ao experimento, não aprovado para qualificação. A comparação
em novos processadores deve priorizar um candidato sem a regressão no Intel.

## Diagnóstico em ARM64

No [candidato anterior](https://github.com/gustavomhss/hugr-orchestra/blob/be622a4e44ff75620f6f9028aea3d3eb114b8fa0/native/omni/docs/evidence/qualification-2026-12-03/runs/1858b64e/README.md), a ida e volta ultrapassou o limite em 114,041 µs no primeiro bloco do macOS 26.
Não há trace daquela execução. Os valores abaixo vêm de uma intervenção posterior, sem
substituir nem remover o resultado desfavorável.

No [primeiro build de diagnóstico](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49116635217)
o marcador de entrada foi definido fora do escopo do interpretador de comandos da fixture.
A compilação terminou com E0425 antes da coleta. O [ajuste](https://github.com/gustavomhss/hugr-orchestra/commit/1fd9199f56cd95a445512be1548b9268aed3add1) passou o instante de entrada como argumento.
A [coleta instrumentada](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49116810396)
usou as imagens 15 e 26. Cada máquina executou uma série com a fixture silenciosa e outra com
uma cópia temporária que emite o PID, a hora de entrada em main e a hora antes de escrever e sair.
Em cada série, a ordem fixa foi base, envio antecipado, envio com agrupamento, agrupamento, envio e base.
Cada bloco tem 16 pares de aquecimento e 96 medidos. A ordem dos braços alterna em cada par.

Na série silenciosa do macOS 26, as duas execuções de referência somaram 224 chamadas, incluindo
aquecimentos. Houve 223 interrupções de poll e 224 notificações de SIGCHLD. O p50 medido entre
o retorno interrompido e o consumo da notificação foi 12,792 µs. A confirmação de saída por
waitid já precedia o início do envio por somente 0,209 µs. Da confirmação até o retorno de wait()
foram 70,250 µs. Antecipar o envio isoladamente não demonstrou redução consistente.

O protótipo que agrupou inventários no macOS 26 reduziu o número de varreduras iniciadas de 526
para 440, as substituídas de 220 para 149 e as amostras com sobreposição entre PID e observação da
saída de 127 para 89 em 192. A mediana pós-PID absoluta passou de 2.905,084 para 3.047 µs no Omni
e de 2.918 para 3.143 µs no std. A redução de trabalho não basta para inferir ganho de tempo.

Na série marcada de referência do macOS 26, o p50 do retorno do PID até a entrada em main foi
2.453,208 µs. Do início da fixture até o marcador de saída foram 10 µs. Do marcador até a confirmação
foram 270,813 µs, incluindo a escrita em stdout e a finalização pelo sistema. A maior parte do tempo
do filho nessa amostra antecede main. O diagnóstico não distingue escalonamento, carregador e demais
custos de inicialização, nem prova qual deles causou a falha anterior. Percentis de fases não se somam.

Os registros usam relógio monotônico ancorado no relógio de parede de cada processo. Os valores do
filho usam o relógio de parede. A gravação do trace afeta a última amostra de cada bloco. Uma varredura
ainda aberta no fim de uma captura não entra no cálculo de sobreposição. As séries completas ficam em
[macOS 15](exit-macos-15.jsonl) e [macOS 26](exit-macos-26.jsonl), com
[resumo em µs](trace.json), [hashes dos arquivos](trace-files.json), [execução](trace-run.json) e
[falha anterior](trace-failure.json). O trace nunca é usado para conceder margem.

## Alteração do produto

O [commit eb7a6883](https://github.com/gustavomhss/hugr-orchestra/commit/eb7a6883415d1936df9c294d96260722a267e264)
altera cinco arquivos do supervisor Unix. O caminho novo é específico do macOS.

- Após EINTR, a thread de controle drena o pipe não bloqueante e confirma a saída com
  waitid(WNOWAIT). Não usa os revents de um poll interrompido. Uma interrupção isolada não
  confirma saída. A prioridade da morte do host e a retenção dos números permanecem.
- A primeira inspeção passiva de uma raiz encerrada sem membros conhecidos pode compartilhar o
  inventário com o Stop subsequente, até o próximo intervalo de 10 ms. A resposta Exited segue sem
  aguardar confirmação de sessão vazia. Stop, morte do host e saídas urgentes mantêm a via imediata.
  O novo agendamento nunca substitui um despertar anterior por um mais tardio. Nenhum agendamento
  conta como confirmação. O supervisor continua exigindo duas varreduras completas vazias.
- O [CI de preparação](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49117095505)
  aprovou 67 testes Linux, tamanho, formatação e Clippy. Uma revisão independente encontrou o caso
  de um despertar já vencido durante outra saída urgente. O candidato preserva o horário anterior
  também nessa situação e adiciona a asserção correspondente. Essa última alteração é exclusiva do Mac.
  O [recibo Linux](prep.json) identifica o SHA de preparação.

## Comparação sem instrumentação

A [matriz nativa](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49117212747) usou o
[workflow isolado](https://github.com/gustavomhss/hugr-orchestra/blob/82b2daa595d89f5aa17390d1ce0daaad30842b67/.github/workflows/omni-artifacts.yml)
e a árvore Omni `d81d13c52b888bb4029a201aebe6643801a147e4`. O CI verificou os dois tar anteriores por SHA-256
antes de extrair os arquivos. O host Rust, caminho do executável de medição e fixture são os mesmos
nos dois braços. Somente o supervisor varia. O pacote de cada arquitetura é compartilhado pelos dois
hosts. O candidato não contém os marcadores nem o seletor de modos do diagnóstico.

As ordens são base, candidato, candidato, base no host A e a inversa em B. Cada bloco aquece 16 pares
e mede 96, alternando a ordem de Omni e std. As 1.536 amostras pareadas estão nos links da tabela.
A margem em µs é `max(1,25 × p50(std), p50(std) + 300) − p50(Omni)`, usando índice ordenado
`n / 2` a partir de zero. A média de ganho por máquina compara a margem do candidato à do pai.

| Máquina | Base PID | Novo PID | Ganho PID | Base ida e volta | Nova ida e volta | Ganho ida e volta |
|---|---:|---:|---:|---:|---:|---:|
| [macos-15](darwin-arm64-a.jsonl) | +130,01 / +49,74 | +79,84 / +60,29 | −19,81 | +624,56 / +560,48 | +626,35 / +394,44 | −82,12 |
| [macos-26](darwin-arm64-b.jsonl) | +175,13 / +160,75 | +161,38 / +163,58 | −5,46 | +310,09 / +319,43 | +316,58 / +336,42 | +11,74 |
| [macos-15-intel](darwin-x64-a.jsonl) | −73,52 / −49,99 | −146,22 / −169,74 | −96,22 | +725,97 / +803,03 | +725,73 / +694,11 | −54,58 |
| [macos-26-intel](darwin-x64-b.jsonl) | −26,93 / +23,35 | −215,57 / −187,65 | −199,82 | +1174,75 / +1574,57 | +1178,80 / +1444,55 | −62,98 |

A tabela seguinte mostra os p50 absolutos de ida e volta em µs para conferir a variação do std.

| Máquina | Base Omni | Base std | Novo Omni | Novo std |
|---|---:|---:|---:|---:|
| [macos-15](darwin-arm64-a.jsonl) | 3526,17 / 4346,08 | 3320,58 / 3925,25 | 3774,58 / 2833,79 | 3520,75 / 2582,58 |
| [macos-26](darwin-arm64-b.jsonl) | 1875,79 / 2171,46 | 1748,71 / 1992,71 | 2052,58 / 1985,46 | 1895,33 / 1857,50 |
| [macos-15-intel](darwin-x64-a.jsonl) | 5991,03 / 6418,92 | 5373,60 / 5777,56 | 6197,91 / 5778,76 | 5538,91 / 5178,30 |
| [macos-26-intel](darwin-x64-b.jsonl) | 8512,39 / 9282,47 | 7749,71 / 8685,62 | 7940,51 / 9273,64 | 7295,45 / 8574,55 |

| Build e testes | Resultado do job | Testes aprovados por executável | Falhas |
|---|---|---|---|
| [Build darwin-arm64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49117212747/job/151090122847) | success | 158 + 25 + 13 + 2 + 8 + 10 | 0 |
| [Build darwin-x64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49117212747/job/151090123145) | success | 158 + 25 + 13 + 2 + 8 + 10 | 0 |

Os [metadados do CI](run.json), [recibos por bloco](receipt.json) e
[procedência dos binários](provenance.json) preservam os SHAs, digests, dados de CPU e hashes
antes e depois da medição. Uma auditoria independente conferiu os 16 blocos, os 18 arquivos internos, os dez arquivos reutilizados e os manifestos dos quatro hosts. Esta matriz não executa o K4 oficial, que exige Rust e Node,
30 aquecimentos e 1.000 amostras por braço. Nenhum gate Windows foi repetido.

## Outros modelos de Mac

Os [runners padrão](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)
especificam M1 no ARM64. A conta pessoal não dispõe de
[runners maiores](https://docs.github.com/en/actions/concepts/runners/larger-runners) e não foram
encontrados runners próprios disponíveis. O [XLarge fornece M2](https://docs.github.com/en/actions/reference/runners/larger-runners)
e o Large não garante um modelo Intel distinto. Não houve contratação nem registro de hardware.

O [modelo manual inativo](alternate-mac.yml.txt) e as [entradas fixadas por modelo](alternate-inputs.json)
destinam-se a CI privado controlado com runners efêmeros macOS nativos, label `omni-alternate-mac`,
ARM64 ou X64, ferramentas Apple e Python 3. O acesso de leitura ao repositório público é limitado ao
job Ubuntu por meio do segredo `OMNI_PUBLIC_ACTIONS_READ`. O Mac recebe somente os arquivos verificados
e rejeita M1, i7-8700B e Rosetta. O modelo não foi executado. Verificar existência e validade dos
artefatos e ausência de medição prévia do mesmo candidato e arquitetura antes de qualquer disparo.
