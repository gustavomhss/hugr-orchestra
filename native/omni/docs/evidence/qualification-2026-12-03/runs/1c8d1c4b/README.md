# Comunicação do supervisor e inventário do macOS · 13/12/2026

## Veredito

**K4 bloqueado.** Os nove jobs do diagnóstico terminaram com sucesso. O tempo até PID ficou dentro
do critério em **6/12** blocos do candidato e **1/12** da base. Na ida e volta foram **12/12** e
**11/12**. Todos os 2.304 pares medidos estão registrados. Nenhuma execução oficial adicional ocorreu.

- O M1 passou nos quatro blocos, com pelo menos 101,667 µs de folga. No Intel, a margem média aumentou
  278 a 353 µs conforme o host. Três blocos ainda excederam o limite, o pior por 48,954 µs.
- O Windows usou duas CPUs distintas. No Xeon a margem melhorou 39,7 µs em média, com déficits de
  21,9 e 18,0 µs. No EPYC o resultado oscilou de −38,350 a +72,325 µs. O sistema operacional também
  variou. O valor de referência std oscilou muito no EPYC e no M1 com macOS 26. Melhorar a margem
  média nessas máquinas não demonstra redução equivalente na latência absoluta.
- Os Macs repetiram um único modelo por arquitetura em imagens distintas. O repositório não tinha
  runners próprios registrados. Os [runners ARM64 padrão do GitHub](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)
  usam M1. Para demonstrar diversidade faltam runners nativos com outro Apple Silicon e outro Intel.

**Próxima investigação.** A penalidade de criações consecutivas caiu no Intel. Separando por ordem
só para diagnóstico, o p50 do Omni menos o p50 de std nesses pares passou de 689–866 µs na base
para 162–264 µs no candidato. Com std intercalado, a diferença no candidato ainda foi 397–456 µs.
Isso justifica medir o custo fixo de preparação e entrega no novo caminho. No Xeon a diferença
também excedeu 300 µs nas duas ordens. Não há evidência para atribuir o saldo ao inventário ou
relaxar sua segurança. Não repetir o mesmo candidato em busca de outra distribuição de tempos.

## O que mudou

A [implementação](https://github.com/gustavomhss/hugr-orchestra/commit/1c8d1c4ba08975fe2cb5ac40d955f807f71c9641)
tem como pai `95e189a4e9cb1a59b536cc4070b7ef7de22450c8`, cuja
[reprovação oficial no Windows x64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49055625098/artifacts/16652045086)
permanece registrada. O código do produto fica separado dos workflows diagnósticos.

- **Entrega do PID.** Em chamadas síncronas de spawn por pipes no macOS e Windows, o chamador pode
  assumir o leitor ocioso e receber diretamente o aviso da resposta. Há um único dono dos bytes
  e descritores. O roteador original valida a resposta. Quadros parciais e eventos de outras chamadas
  voltam ao leitor assíncrono sem reiniciar o prazo. A morte da geração descarta descritores pendentes.
- **Inventário do macOS.** Um worker de leitura, com um lote em voo, enumera sessões de raízes já
  encerradas e retidas, sem membros conhecidos ou período de graça pendente. A thread de controle
  conserva o estado, sinais, espera pelos filhos e respostas. Um lote superado nunca confirma uma
  sessão vazia. Um resultado positivo disponível conserva os membros do mesmo ID e PID. Lote incompleto,
  vencido, indisponível ou morte do host voltam ao caminho síncrono. São necessárias duas varreduras
  vazias completas para liberar a raiz.
- **Windows.** O supervisor acompanha o escoamento da fila quando ele pode liberar admissão, reaproveita
  a alocação da resposta única e decodifica diretamente no buffer do leitor. E/S continua fora do
  controle. Host e supervisor consultam atributos em caminhos simples e recorrem a metadata para
  links, falhas e caminhos especiais. Nenhuma decisão de acesso é reutilizada entre chamadas.
- **Preparação.** A busca do programa agora constrói candidatos sob demanda e move o caminho escolhido.
  Não mudou a precedência de PATH/PATHEXT, nem a validação de permissões, API, protocolo ou dependências.

## Medição comparável

A [matriz nativa](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49060513790) executou o
[workflow de comparação](https://github.com/gustavomhss/hugr-orchestra/blob/d053a877e43a2215785876ce07415077a199f0b2/.github/workflows/omni-artifacts.yml)
na tentativa 1. Para cada arquitetura, as máquinas recebem o mesmo tar com o candidato, a base e uma
única fixture. As versões alternam na ordem base, candidata, candidata, base na máquina A e na ordem
inversa em B. Cada bloco faz 16 pares de aquecimento e mede 96, alternando a ordem de Omni e std.
Este programa de medição é idêntico ao do [diagnóstico anterior](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49057278280).
O CI mede o conjunto de mudanças. Não permite atribuir o ganho isolado a cada uma.

Margem em µs = `max(1,25 × p50(std), p50(std) + 300) − p50(Omni)`, com o elemento ordenado de
índice `n / 2`, a partir de zero. Cada par de colunas segue a ordem cronológica de cada versão.
O ganho descritivo é a diferença entre as médias das duas margens de PID de cada versão na mesma
máquina. Cada bloco conta por si. Não há compensação entre blocos, máquinas ou métricas.

| Host e amostras | CPU | Base PID 1 | Base PID 2 | Novo PID 1 | Novo PID 2 | Ganho médio | Nova ida e volta 1 | Nova ida e volta 2 |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| [macos-15](darwin-arm64-a.jsonl) | Apple M1 (Virtual) | −11,67 | +9,54 | +135,33 | +101,67 | +119,56 | +335,88 | +461,27 |
| [macos-26](darwin-arm64-b.jsonl) | Apple M1 (Virtual) | −446,46 | −15,00 | +112,85 | +131,58 | +352,95 | +626,21 | +333,53 |
| [macos-15-intel](darwin-x64-a.jsonl) | Intel(R) Core(TM) i7-8700B CPU @ 3.20GHz | −299,97 | −338,47 | −34,34 | −48,95 | +277,57 | +715,80 | +630,59 |
| [macos-26-intel](darwin-x64-b.jsonl) | Intel(R) Core(TM) i7-8700B CPU @ 3.20GHz | −304,77 | −400,56 | +5,21 | −4,11 | +353,22 | +639,78 | +698,99 |
| [windows-2022](win32-x64-msvc-a.jsonl) | INTEL(R) XEON(R) PLATINUM 8573C | −53,70 | −65,60 | −21,90 | −18,00 | +39,70 | +313,38 | +306,20 |
| [windows-2025](win32-x64-msvc-b.jsonl) | AMD EPYC 7763 64-Core Processor | −104,88 | −85,95 | −38,35 | +72,33 | +112,40 | +708,40 | +689,50 |

## Controle de integridade

O [CI de preparação](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49060404306) em
`6b9738032673da3796e23e575f653104df10b59e` conferiu 465 arquivos, executou rustfmt, Clippy e
os testes da biblioteca no Linux. Passaram 164 testes. O único helper marcado como ignorado rodou
em processo próprio no teste de devolução de recursos, que passou. O candidato usa o patch do rustfmt
desse CI. A preparação não qualifica o K4 ou o conjunto completo de gates do Linux.

| Build e testes | Resultado do job | Testes aprovados por executável | Falhas |
|---|---|---|---|
| [Build win32-x64-msvc](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49060513790/job/150910750853) | success | 138 + 33 + 1 + 12 | 0 |
| [Build darwin-x64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49060513790/job/150910751102) | success | 155 + 23 + 13 + 2 + 8 + 10 | 0 |
| [Build darwin-arm64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49060513790/job/150910751165) | success | 155 + 23 + 13 + 2 + 8 + 10 | 0 |

Nas três máquinas de build, Clippy e a conferência de formatação passaram. Os totais dos
executáveis principais somam 606 testes aprovados. Os casos marcados como ignorados são
entradas auxiliares usadas pelos testes em processos separados. Não somamos as execuções
internas em duplicidade. Os dois Macs passaram no teste de reúso real de PID. A revisão
independente antes do CI corrigiu a retenção potencial de descritores de uma geração encerrada e
a perda de evidência de descendentes durante a troca de inventários.

Uma segunda conferência independente recalculou as margens e validou os hashes dos 24 blocos,
três arquivos tar e seus 31 arquivos internos, além dos seis manifestos antes e depois da medição.
A [análise anterior](https://github.com/gustavomhss/hugr-orchestra/blob/f76a1fa86073e32a7c3ff76ec82206931bd92174/native/omni/docs/evidence/qualification-2026-12-03/runs/95e189a4/README.md)
preserva os tempos instrumentados do commit pai e não serve como medição da versão nova.

O [registro do CI](run.json) conserva commits do workflow, IDs e digests declarados pelo GitHub.
O [recibo](receipt.json) conserva os hashes internos dos pacotes e a estatística em nanossegundos.
Cada arquivo JSONL preserva os pares brutos de uma máquina. Os critérios oficiais continuam em
30 aquecimentos e 1.000 amostras por braço, Rust e Node, tempo até PID e ida e volta. Sem dispensa de
métrica. Nenhum K4 oficial, merge, tag, staging ou publicação nesta rodada.
