# HuGR - Fabric — Campanhas de produto

Um agente sobe uma API, espera o serviço ficar pronto e passa a sessão para outro agente testar.
O teste falha no Windows. Quem investiga consegue voltar ao instante da falha, abrir o relatório
e comparar o que aconteceu no Linux, mesmo depois de fechar a janela original.

Essa é a visão de um **runtime universal de execução para software e agentes**. Um desenvolvedor
também poderia usar as mesmas capacidades diretamente em uma CLI, IDE ou ferramenta de CI.

| Campanha | Pergunta que ela responde | Capacidades |
| --- | --- | --- |
| [C1 · Runtime](#c1-runtime) | Como iniciar, coordenar e retomar o trabalho? | 6 |
| [C2 · Intelligence](#c2-intelligence) | O que aconteceu e quais resultados ainda servem? | 5 |
| [C3 · Platform](#c3-platform) | Onde executar e como comparar os ambientes? | 3 |

As 14 capacidades são propostas agrupadas por finalidade. A [prévia de sessões Linux](guide/service.md) já oferece parte de Sessions. As propostas descrevem o alcance futuro. A ordem de entrega, as versões e as APIs
ficam para o planejamento. O [plano de execução](../PLAN.md), o [contrato atual](api-contract.md)
e as [garantias por sistema operacional](../GUARANTEES.md) continuam valendo. O nome público escolhido é **HuGR - Fabric**.

A [base compartilhada C0](../contracts/README.md) define o que as três frentes podem trocar desde o primeiro dia.

## C1 Runtime

**Um ambiente de trabalho por sessão.** Oito agentes poderiam subir oito cópias do mesmo projeto,
cada uma com suas portas e serviços, dividindo um orçamento de CPU e memória da máquina.

| Capacidade | O que permitiria fazer |
| --- | --- |
| **Sessions** | Nomear e localizar sessões, desconectar, retomar o histórico e acompanhar uma execução com vários observadores. Transferir o controle entre agentes ou para uma pessoa. Definir quem mantém a sessão viva e quando ela expira. |
| **Services** | Subir serviços em paralelo respeitando dependências, alocar portas e verificar prontidão por HTTP, TCP, arquivo ou saída. Monitorar a saúde, reunir logs, reiniciar conforme a política escolhida e encerrar em ordem inversa. |
| **Pipeline** | Conectar a saída de um programa à entrada de outro diretamente, sem depender da sintaxe de shell. Saber qual etapa falhou e cancelar o conjunto. |
| **Resources** | Compartilhar limites de concorrência, CPU e memória. Organizar filas, prioridades e reservas para trabalho interativo. Adiar novas tarefas sob pressão de memória, carga alta ou bateria baixa. |
| **SDK** | Oferecer uma interface nativa estável para integrar o núcleo a outras linguagens, como Go, Java, C# e Swift, preservando a semântica comum de execução. |
| **Universal Agent Runtime** | Dar a qualquer framework operações para executar, observar, interagir, inspecionar, esperar, cancelar, retomar, transferir controle e coletar resultados. O Orchestra seria um possível consumidor. |

**Duas distinções importantes.** Hoje o [supervisor](adr/0005-supervisor.md) encerra as árvores quando o
host morre. Para sobreviver à queda de um cliente, uma sessão persistente precisaria de um proprietário
independente e explícito. E cada plataforma precisaria informar quais limites consegue impor e quais
consegue apenas monitorar.

## C2 Intelligence

**Investigar uma execução sem repetir o trabalho.** O agente viu o servidor ficar pronto. Dez minutos
depois, o teste falhou. Quem investiga poderia ver o que o servidor imprimiu nesse intervalo, quanto
consumiu e qual relatório o teste produziu.

| Capacidade | O que permitiria fazer |
| --- | --- |
| **Observe** | Acompanhar a árvore de processos, CPU, memória, atividade de I/O, portas e tempo desde o último progresso. Distinguir medições de hipóteses como espera por entrada, travamento ou crescimento anormal de memória. |
| **Recorder** | Registrar numa linha do tempo portátil os eventos, a saída, as mudanças na árvore, o terminal, o consumo de recursos e o motivo do encerramento. Rever uma interação com captura opcional, retenção limitada e proteção de dados sensíveis. |
| **Artifacts** | Associar arquivos produzidos, relatórios e evidências à execução e à etapa que os gerou. Abrir o resultado original a partir da linha do tempo. |
| **Cache** | Reutilizar resultados e artefatos de tarefas determinísticas quando os insumos e o ambiente relevante forem equivalentes. Identificar a execução de origem e explicar por que houve ou não reaproveitamento. |
| **Inspector** | Explorar visualmente processos, logs, recursos, eventos e artefatos ao vivo ou após o término. Selecionar um instante e ver o que estava acontecendo naquele momento. |

Hoje, sair do loop que espera por `ready` na [receita do servidor](guide/recipes.md) encerra o acesso
daquele consumidor à saída. A gravação proposta precisaria acompanhar a execução desde o início,
indicar lacunas e permitir consulta independente. Rever uma gravação mostra o que foi observado.
Reexecutar o comando pode produzir efeitos e resultados diferentes.

## C3 Platform

**Operar várias máquinas a partir de um lugar.** Uma equipe poderia pedir a mesma bateria de testes em
Windows, macOS e Linux, comparar Node, Bun e Deno e abrir a evidência exata da combinação que falhou.

| Capacidade | O que permitiria fazer |
| --- | --- |
| **Fleet** | Coordenar máquinas e workers, consultar capacidade disponível, distribuir execuções, acompanhar o progresso e recuperar o acompanhamento após uma desconexão. |
| **Matrix** | Cruzar sistemas, arquiteturas, runtimes e versões. Comparar inicialização, argumentos, terminal, saída, cancelamento e limpeza, distinguindo falha observada de combinação sem evidência. |
| **Desktop** | Gerenciar sessões, serviços, máquinas e execuções locais ou distribuídas em um aplicativo. Incorporar o Inspector para passar da visão geral ao diagnóstico de uma execução. |

O [formato de cenários](../conformance/SPEC.md), o [programa de teste](../conformance/FIXTURE.md)
e os [critérios de aceitação](acceptance.md) inspiram outra aplicação de Matrix. Equipes poderiam
qualificar suas próprias CLIs e bibliotecas usando os mesmos cenários em plataformas diferentes.

## Para outro dia — o Git dos Processos

**Fabric History** é uma ideia reservada, fora das três campanhas. O Git registra como o código mudou.
O que aconteceria se também pudéssemos consultar como o comportamento desse código mudou?

Imagine descobrir o primeiro build que passou a usar o dobro de memória. O código permaneceu igual,
mas a versão do runtime mudou. O histórico permitiria comparar as duas execuções e testar essa hipótese.

Cada execução teria identidade própria, revisão do código quando disponível, contexto do ambiente,
eventos, resultado e artefatos. Quatro operações ilustram a ideia, com nomes provisórios.

| Operação | Pergunta |
| --- | --- |
| `log` | Quando esse teste começou a falhar e em quais ambientes? |
| `show` | O que ocorreu nessa execução e onde estão as evidências? |
| `diff` | O que mudou em entradas, ambiente, saída, duração, recursos e artefatos entre duas execuções? |
| `reproduce` | Quais condições consigo reconstruir para uma nova execução e quais continuam desconhecidas? |

Recorder preservaria uma execução. History conectaria várias delas ao longo da evolução do projeto.

## Outras ideias guardadas

Estas possibilidades do brainstorm ficam fora das 14 capacidades selecionadas. Algumas se sobrepõem
às campanhas e podem ajudar a explorá-las mais tarde.

| Ideia | Uso possível |
| --- | --- |
| **Terminal Automation** | Um “Playwright dos terminais” para operar CLIs e TUIs, interpretar ANSI, reconhecer menus, enviar teclas, capturar telas e testar estados em vários sistemas. |
| **Output Intelligence** | Indexar logs, agrupar erros, extrair stack traces e consultar trechos do original por referência. Possível integração com o Lean. |
| **Doctor** | Explicar por que um comando resolve executáveis diferentes no terminal, na aplicação ou em outra máquina. |
| **Remote** | Usar uma API comum para acompanhar e cancelar uma execução em outra máquina, container, VM ou runner de CI. |
| **Sandbox** | Declarar políticas de arquivos, rede e recursos, informar capacidades por plataforma e recusar a execução quando faltar uma garantia exigida. Também aparece no plano original. |
| **MCP Runtime** | Iniciar servidores MCP sob demanda, verificar disponibilidade e versões, acompanhar consumo e encerrar por inatividade. |
| **Diff e Replay** | Comparar execuções ou repetir uma interação de terminal gravada em outro ambiente e confrontar os estados observados. |
| **Benchmark** | Medir o desempenho de CLIs em condições comparáveis entre plataformas. |
| **Watch e Tasks** | Declarar tarefas portáveis e reiniciá-las quando arquivos relevantes mudarem. |
| **WASM e Portable** | Explorar workloads WASI e a distribuição de aplicações com as dependências necessárias para rodá-las. |
| **Simulate e Chaos** | Simular comandos externos e introduzir lentidão, interrupções ou falhas controladas em testes. |
| **Handoff** | Explorar a transferência de um terminal entre pessoa e agente, com devolução do controle na mesma sessão. |
| **Mobile** | Acompanhar e controlar execuções autorizadas pelo celular. |
