# Atlas — uso independente por cinco agentes

**Rodada: `atlas-usage-20261205-r1` · Coleta encerrada: 10 tentativas originais, T1 = 4/5 e T2 = 4/5. Correções de continuidade qualificadas em CI Linux.**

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

Enunciados efetivamente entregues, preservados nas observações de início:

| Tarefa | P01–P04 · português | P05 · inglês |
| --- | --- | --- |
| T1 | Encontre a parte que atende às chamadas do Atlas no projeto em uso. Mostre qual implementação você encontrou e a evidência que sustenta sua escolha. | Find the part that handles Atlas calls in the current project. Show which implementation you found and the evidence supporting your choice. |
| T2 | Esta é a tela de responsabilidades do Atlas. Partindo dela, encontre a implementação que monta esse documento e mostre a evidência que liga a tela ao código. | This is the Atlas responsibilities screen. Starting from it, find the implementation that assembles this document and show the evidence connecting the screen to the code. |

O termo “responsabilidades” acompanha o rótulo da interface aprovada; o enunciado histórico de `UX-FIND.md` usava “ownership”. O alvo e o critério permaneceram os mesmos. T2 foi acompanhada apenas pelo estímulo da tela, sem revelar seu caminho de implementação.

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

## Resultado das dez tentativas originais

A adjudicação conferiu as respostas recebidas no CI e as observações efetivamente
entregues aos participantes. **A meta predefinida foi atingida nas duas tarefas:
T1 = 4/5 e T2 = 4/5.** São oito sucessos em dez tentativas; os dois timeouts
continuam no denominador. A correção posterior do produto não altera estes resultados.

| Participante | Ordem | T1 — finalidade → implementação | T2 — tela → implementação |
| --- | --- | --- | --- |
| P01 · negócio | T1 → T2 | Prazo esgotado; resposta aos 254,07 s e alvo CLI/MCP diferente do handler HTTP esperado | Sucesso · 187,23 s |
| P02 · desenvolvimento | T2 → T1 | Sucesso · 173,11 s | Prazo esgotado; objeto e evidência corretos, resposta aos 242,96 s |
| P03 · liderança técnica | T1 → T2 | Sucesso · 101,71 s | Sucesso · 213,50 s |
| P04 · teclado e legibilidade | T2 → T1 | Sucesso · 169,66 s | Sucesso · 214,24 s |
| P05 · desenvolvimento em inglês | T1 → T2 | Sucesso · 127,37 s | Sucesso · 219,94 s |

Os valores acima são arredondados apenas para leitura. A decisão usou os
milissegundos originais, sem desconto de transporte ou tolerância adicional.
O timeout bruto permanece em 240.000 ms; a resposta posterior é registrada
separadamente. Não houve orientação de navegação ou de solução durante as tarefas.

O alvo predefinido de T1 era `packages/server/src/handlers/atlas.ts`;
o de T2 era `packages/app-shell/src/orchestra/chapters/atlas/v2/ownership-document.tsx`.
Os cinco participantes localizaram o componente e evidência da sua relação com a
tela, mas P02 entregou sua conclusão depois do limite. P05 também investigou um
compositor do backend; sua resposta completa identifica explicitamente o renderer
esperado, o código lido e a ligação observada com a tela. Essa investigação adicional
não substitui a prova exigida nem cria um critério novo de “alvo principal”.

Os recibos, respostas, referências de observação e limites ficam em
[evidence/ux-usability-live-2026-12-05](evidence/ux-usability-live-2026-12-05/qualification.json).

## Fontes e condições efetivamente usadas

| Grupo | Instrumento / checkout | Execução | Catálogo |
| --- | --- | --- | --- |
| P01–P03 | `991a4f30bd3cc48a2c86998e3d89e4e4ced566f3` | [47578175283](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47578175283) | `8d84a129451c9ff50af02c3f01586590f8f186b82a361c55c54c5d8efbdcb4e5` |
| P04–P05 | `8b033eb20f8588e7146e067b9a9070eeef4fec73` | [47581571283](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47581571283) | `4428c6df6010d272e3ace32e43b0b4b65eec8b75414040c763728705b36d5527` |

O código de produto permaneceu igual ao merge aceito `016c813d…` nos dois
checkouts. Os manifestos diferem porque o checkout inclui os arquivos do
instrumento. Cada ambiente registrou 10.913 documentos indexados, 28.214 objetos,
91.202 relações e zero fatos no store de avaliação. Cada participante teve backend
próprio; cada tarefa usou contexto novo de navegador. A experiência adquirida na
primeira tarefa pelo mesmo agente não foi apagada.

As tentativas ocorreram entre 19h59 e 20h41 de Brasília em
5 de dezembro. As fontes completas e os horários por tentativa estão nos recibos.
Os cinco jobs usados para as tentativas concluíram a coleta; o estado verde de um
job não foi usado como critério de sucesso de tarefa. Uma preparação anterior de
P04, sem START, terminou com o job cancelado; seus logs continuaram indisponíveis
na consulta final. A causa do cancelamento não foi determinada. Essa preparação
não é uma tentativa perdida nem foi convertida em diagnóstico de usabilidade.

## Limitações do instrumento e do enunciado

**Erro nos segundos finais.** O instrumento inicial fornecia um valor fracionário
a `AbortSignal.timeout`. Isso produziu erros de leitura da caixa de controle perto
do prazo em P01T1 e P02T2. Os dois timeouts são preservados. Não é possível atribuir
esses atrasos exclusivamente ao produto ou afirmar que teriam sido sucessos sem
o erro. O ajuste para milissegundos inteiros e seu preflight entraram antes de
qualquer START de P04/P05; ambos continuaram como participantes novos da mesma
rodada, com os mesmos enunciados, produto e limite. Seus logs não registraram erros
de comando ou de polling.

**Custo da ponte.** Três ciclos neutros anteriores à coleta levaram 9,079 s,
11,601 s e 14,646 s até a leitura/decodificação utilizável pelo coordenador.
A confirmação visual do terceiro foi registrada aos 64,568 s e inclui o intervalo
de inspeção do coordenador. Esses tempos têm escopos distintos. São três amostras,
sem percentil, garantia de latência ou desconto nas tarefas. A referência visual
de T2 também aqueceu a leitura nativa de Responsabilidades durante a preparação;
esta rodada não mede a performance de uma primeira abertura fria.
O [recibo externo do piloto](evidence/ux-usability-live-2026-12-05/usability-external-pilot.json)
serializa os metadados preservados da medição viva, com amostras monotônicas e
referência à captura original. Ele não é uma nova execução nem um recibo produzido
pelo relógio do CI.

**Ambiguidade de T1.** “Atende às chamadas do Atlas” não especifica HTTP. P01
encontrou uma implementação CLI/MCP real, sustentada por README e código, enquanto
o gabarito fixado exigia o handler HTTP. A resposta não satisfaz o alvo original,
mas não foi uma escolha sem fundamento. O enunciado e o gabarito não foram
reescritos depois da coleta.

**Ambiguidade de T2.** “Monta esse documento” também pode sugerir a geração do
backend. Os participantes distinguiram renderer, adaptador e gerador, e alguns
continuaram além do alvo frontend exigido. A adjudicação considerou a prova
originalmente requerida, sem exigir bootstrap, bytes do aplicativo em execução ou
todo o encadeamento do backend.

**Mapa fora do enquadramento.** Em P01/P02, a ponte tentou clicar por nome semântico
em objetos fora da câmera do mapa. Os traces mostram conflito entre a rolagem
automática do motor e a câmera transformada. Esses episódios são limitações da
interação instrumentada; não comprovam um defeito de clique num cartão visível.

## Achados e correções de continuidade

| Achado | Evidência da rodada | Tratamento |
| --- | --- | --- |
| Abrir/fechar fonte relê os mesmos arquivos da seção e desmonta o acionador | P03T2, comandos 18/20: as mesmas cinco fontes foram lidas novamente; após fechar, o foco foi para o contêiner principal | Insumos efetivos da seção e foco de entrada estabilizados; leitura, detalhes abertos e mesmo acionador preservados na regressão nativa |
| “Ler arquivo atual” remove o botão focado e deixa a leitura sem foco | P04T1, observações 20–24 e trace do contexto 4: Enter remove o botão; HTTP 200, conteúdo presente e nenhum elemento além das raízes focado, inclusive 22 s depois | Foco transferido ao título estável do conteúdo no gesto, sem esperar a resposta assíncrona; fechamento pelo Escape existente e pelo botão verificados |
| Busca por finalidade depende muito do vocabulário e dos caminhos | Busca “atlas” com 7.024 resultados; finalidade ausente no store novo; buscas específicas reduziram a seleção | Registrar limite do corpus vazio e oportunidade de redução por área/tipo; não fabricar finalidades ou fatos para melhorar a taxa |
| Mapa inicial denso e fonte com linhas longas | Relatos dos perfis de teclado e inglês | Feedback qualitativo preservado; não é uma certificação assistiva nem prova isolada de defeito em cada comportamento |

Em P04T2, Escape foi enviado depois de “Ler arquivo atual”, com a fonte aberta e
foco nulo. O painel já possui um handler de Escape; portanto, o episódio é
compatível com o mesmo defeito de foco. Não se tratava de um `<details>` nativo.
Os registros não contêm `event.target` ou confirmação de entrega ao handler;
essa distinção permanece no diagnóstico. A regressão verifica o fechamento
por teclado após a transferência de foco e o fechamento pelo botão.

As releituras de P03 levaram aproximadamente 143 ms e 133 ms. O intervalo de
17 segundos até uma observação posterior inclui transporte e raciocínio; não foi
atribuído ao carregamento do produto. A regressão verificou ausência
de releitura indevida, foco, identidade do acionador, detalhes e atualização
explícita legítima em ambiente nativo de produção. A qualificação da correção
é registrada separadamente dos resultados originais acima.

## Qualificação da correção

As alterações de produto foram publicadas em
[`38fcd997ad86b73da0f4d2115362ee5432a4eacc`](https://github.com/gustavomhss/hugr-orchestra/commit/38fcd997ad86b73da0f4d2115362ee5432a4eacc):
estabilidade dos insumos da seção em `screen-workspace.tsx` e
`screen-section-panel.tsx`, e transferência imediata de foco em
`source-inspector.tsx`. O candidato de teste atual é
[`25f4bde95a7a076b54f7815506a169dad84e5d4f`](https://github.com/gustavomhss/hugr-orchestra/commit/25f4bde95a7a076b54f7815506a169dad84e5d4f).
As revisões posteriores ao patch de produto mudaram apenas o teste:
cobertura explícita de Escape/Fechar e adequação dos seletores herdados à interface aprovada.

| Verificação | Execução Linux | Resultado observado |
| --- | --- | --- |
| Tipos combinados de Schema/Core/Client/Server/app/session-ui/ui e tipos E2E | [47585551563](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47585551563) | 2/2 aprovados na fonte `a7418fb0`; produto e instrumento não mudaram depois |
| Primeira preparação nativa | [47585548290](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47585548290) | Falha antes de preparar o store: o runner normalizou `.ci-run.json`, acionando a condição de checkout limpo; reenvio em formato canônico, sem relaxar a condição |
| Segunda execução nativa | [47586195349](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47586195349) | Ambiente preparado; seletor do H1 do layout anterior falhou antes da regressão de continuidade; atualização dos controles atuais após revisão independente |
| Tipos E2E do candidato atualizado | [47588174008](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47588174008) | 1/1 aprovado; duas verificações fora do escopo filtradas; zero falhas |
| Regressão nativa com navegação atual | [47588170591](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47588170591) | 1/1 aprovado, uma tentativa, zero retries/skips/erros de página; continuidade e atualização real verificadas; arquivo restaurado e cleanup concluído |

Cada commit efêmero de qualificação difere de sua fonte registrada apenas por
`.ci-run.json`. A revisão dos seletores preservou byte a byte o bloco obrigatório
de continuidade: o teste exige o mesmo acionador, foco, detalhes abertos,
rolagem, ausência de releituras indevidas e atualização legítima de bytes reais
com restauração do arquivo. As duas execuções que falharam continuam preservadas;
nenhuma foi reclassificada como aprovação. O
[recibo de qualificação](evidence/ux-usability-live-2026-12-05/qualification.json)
vincula revisões, fontes, runs, hashes e escopo de reutilização dos tipos.
Nenhum teste, build ou typecheck de produto foi executado localmente.

O [recibo nativo original](evidence/ux-usability-live-2026-12-05/native-qualification-receipt.json)
registra `technical-proof-collected` e `sectionContinuity.state = verified`.
Abrir a fonte gerou zero leituras adicionais dos seis arquivos observados;
“Ler arquivo atual” gerou uma leitura do renderer. Escape, reabertura e Fechar
mantiveram essas contagens. A atualização explícita leu os seis arquivos uma vez
cada, apresentou os bytes e o digest alterados e restaurou o arquivo original.
O teste exigiu retorno ao mesmo nó, foco, detalhes abertos e rolagem preservados.
O [recibo de estabilidade](evidence/ux-usability-live-2026-12-05/native-stability.json)
confirma uma tentativa, sem retry, skip ou resultado flaky.

A [revisão independente](evidence/ux-usability-live-2026-12-05/usability-source-fix-native-review.md)
também comparou os bytes do renderer antes da alteração,
depois dela e na leitura posterior à restauração. A prova é técnica: os campos
legados `humanSessions: 0` e `humanAcceptance: NOT_GRANTED` do cenário não descrevem
o aceite visual de Gustavo nem a adjudicação da rodada por agentes. Esses campos
originais permanecem intactos. O resultado das dez tarefas não foi medido novamente
depois do patch. A integração é acompanhada na
[PR #1888](https://github.com/gustavomhss/hugr-orchestra/pull/1888).

## Alcance da conclusão

O aceite visual continua concedido. As duas jornadas medidas atingiram a meta
predefinida nesta amostra de cinco agentes novos e dez tentativas originais.
Os 56 cenários técnicos anteriores mantêm seus próprios recibos e fontes; não
foram repetidos integralmente nesta avaliação. Este resultado não representa
usabilidade universal, sessões humanas, certificação WCAG, recuperação histórica
de C05 ou qualificação de todas as jornadas do produto. Não há release ou deploy.
