# Atlas — uso independente por cinco agentes

**Rodada: `atlas-usage-20261205-r1` · Estado: preparação, sem resultado de tarefa atribuído.**

Gustavo concedeu o [aceite visual](OWNER-VISUAL-ACCEPTANCE-2026-12-05.md) da entrega integrada pelo PR #1887 e autorizou a avaliação das jornadas com cinco agentes novos e as correções necessárias. Esta rodada trata de descoberta e conclusão de tarefas na interface viva. Os 56 cenários automatizados e os pareceres visuais anteriores conservam seus próprios escopos.

## Candidato e ambiente

O produto de referência é o merge `016c813d989599aed0c8b3788b795072be6db878`. A preparação acrescenta somente documentação e instrumentos de avaliação; a workflow verifica que o código de produto preserva essa origem. Cada participante recebe um backend HttpApi nativo, o checkout completo, uma projeção de avaliação nova e vazia e o bundle de produção da interface, em GitHub Actions Linux. O uso de uma projeção nova é explícito: não é recuperação de um store histórico nem nova qualificação de C05.

O navegador local estava conectado, mas a tentativa de abrir a entrada documentada `http://localhost:3000` retornou `ERR_CONNECTION_REFUSED`. Nenhum app ou servidor do usuário foi reiniciado. O ambiente de Actions é efêmero e não publica um endpoint externo.

Uma ponte autenticada no próprio repositório transmite comandos de interface e devolve a observação resultante do Chromium. O agente decide cada próxima ação a partir da interface observada. A ponte não fornece consultas prontas, caminho até o alvo, gabarito, acesso arbitrário ao JavaScript da aplicação, shell ou leitura direta do backend.

## Participantes e isolamento

São cinco contextos de agente novos, sem herdar a conversa, código ou pareceres de preparação. O coordenador e os revisores do instrumento não podem ocupar essas vagas.

| Participante | Perfil solicitado | Idioma da interface | Início das tarefas |
| --- | --- | --- | --- |
| P01 | Negócio: busca compreender a finalidade, sem pressupor a organização do código | Português brasileiro | T1, T2 |
| P02 | Desenvolvimento: experiência em código, primeiro contato com o Atlas | Português brasileiro | T2, T1 |
| P03 | Liderança técnica: exige uma resposta sustentada por evidência | Português brasileiro | T1, T2 |
| P04 | Legibilidade e navegação por teclado; registra qualquer necessidade de mudar de método | Português brasileiro | T2, T1 |
| P05 | Desenvolvimento internacional: primeiro contato com o Atlas em inglês | Inglês | T1, T2 |

A composição inicial é 1440 × 900, tema claro, em todos os participantes. Cada tarefa começa em um novo contexto de navegador. A experiência adquirida pelo mesmo agente na primeira tarefa é registrada pela ordem acima; não é apresentada como dois primeiros contatos independentes.

## Tarefas e critério

Os enunciados são liberados somente quando o agente inicia cada tarefa. O gabarito fica com a coordenação, separado das observações do participante. A primeira tarefa exige encontrar uma implementação pela finalidade e apresentar evidência. A segunda parte da tela de Responsabilidades e exige localizar sua implementação e demonstrar o vínculo da tela ao código. O [protocolo de encontrabilidade](UX-FIND.md) conserva os alvos e a meta.

Cada tentativa exige objeto correto e evidência suficiente, sem orientação, em até **240 segundos**. São dez tentativas originais. A aprovação exige **T1 ≥ 4/5 e T2 ≥ 4/5**, separadamente. A opinião favorável de um agente e a aprovação da workflow não contam como sucesso de tarefa.

O relógio é registrado no CI. Inclui deliberação do agente, interação com o produto e transporte da ponte após o início. A preparação do ambiente e a leitura do protocolo operacional precedem a tentativa. A resposta final precisa ser recebida dentro do prazo. O ensaio prévio mede o ciclo completo do comando até sua observação; os registros de publicação e recebimento permitem analisar o custo da ponte durante a coleta, sem desconto retrospectivo do resultado.

## Transporte e registros

Cada participante usa uma branch `atlas-usage-p01` até `atlas-usage-p05`. Apenas os seguintes arquivos fazem parte da sua superfície operacional:

| Arquivo | Uso |
| --- | --- |
| `usage/command.json` | Um comando com identificador crescente, identidade da rodada, participante e tarefa |
| `usage/observation.json` | URL, texto/papéis/estados expostos pela interface, ação, resultado, tempo e identificador da observação |
| `usage/screenshot.json` | Captura original do navegador, separada do texto |
| `usage/session.json` | Disponibilidade e estado das tarefas, sem gabarito |
| `usage/stimulus.json` | Referência visual atual de Responsabilidades, liberada somente ao iniciar T2 |

Os comandos permitidos são preparação, observação, captura, início, clique, preenchimento, tecla, retorno, rolagem e resposta final. Cada comando também vincula o run e a tentativa ativos. Um comando reconhecido não é reaplicado por repetição de consulta. O participante usa alvos efetivamente observados e mantém no máximo um comando pendente. O diário original e os traces ficam nos artefatos do run.

O estímulo de T2 é capturado da interface atual por um contexto de preparação separado. A captura mostra Responsabilidades sem abrir a implementação nem a fonte que resolveria a tarefa. A tentativa parte da entrada neutra, com essa referência visual disponível. A preparação da referência acontece antes do relógio de tarefa e é registrada como tal.

Antes dos participantes, a coordenação faz um ensaio de transporte sem executar as tarefas. O início de cada tarefa recria o contexto, preservando a separação dessa verificação. O token da ponte não deve chegar ao servidor da aplicação, ao processo de build/preview nem ao Chromium.

## Avaliação dos resultados

O harness registra ações e respostas; a coordenação confere depois o objeto encontrado e a evidência efetivamente aberta. Sucesso, objeto incorreto, evidência insuficiente, prazo esgotado, desistência, assistência e interrupção técnica são estados distintos. Uma falha de ambiente não vira achado de usabilidade sem análise.

As primeiras tentativas permanecem preservadas. Correções de produto só são feitas depois de coletar a rodada; uma reavaliação usa outra identificação de rodada e relata a experiência prévia dos participantes ou novos contextos independentes. Nenhuma tentativa original é sobrescrita para produzir uma taxa favorável.

## Situação desta revisão

O aceite visual está concedido. O instrumento e o ambiente estão em preparação. **Nenhuma das dez tentativas recebe sucesso, duração ou conclusão inferidos neste documento.** Os recibos do run e a adjudicação individual serão acrescentados quando existirem.
