# Composição das bibliotecas e fronteiras de prova

## Quatro caminhos até a composição real

LLM distingue fachada, modelo/configuração, lowering e execução do turno. Preserve a ordem de contexto e a sequência de tool calls/results ao modificar a conversão. Um provider declarado e uma fixture offline não qualificam a rota física escolhida pelo Core. Para billing ou terminal, correlacione o executor efetivo com o recibo correspondente. [llm-contracts.l2]

Plugin e CodeMode declaram interfaces que o host pode compor. A normalização da definição e a validação do input pertencem ao mecanismo capturado, com alcance distinto para JSON Schema e Effect Schema. Verifique a folha executável, o encerramento e a limitação configurada; disponibilidade sem limite configurado preserva essa lacuna. O handoff de Tools fixa loader/trust, registro/capability e autoridade local no host. O runtime de biblioteca tem sua própria unidade de execução. [extension-contracts.l2, tools.integration.l3]

SQLite de biblioteca oferece contrato de conexão, transação e finalização dentro do adapter. Core projetando EventV2 usa seu contrato de persistência. Recorder HTTP, gravação LLM e replay de eventos observam coisas distintas: requisição/resposta em fixture, fronteira serializada de provider e fatos projetados de domínio. Confira caminho real, representação e modo de gravação antes de usar fixture como confirmação. Um socket ou helper parcial só comprova a fronteira que realmente registra. [storage-evidence.l2]

Configuração tem evidência de decoder, schema publicado e orientação humana. A tolerância a propriedade excedente no decoder e o schema publicado inspecionado fechado são fatos de caminhos diferentes. Se o contrato muda, examine a fonte autoritativa, o gerador e o consumidor efetivo antes de declarar quebra ou compatibilidade. A orientação de manutenção informa qual evidência buscar. [intent-authority.l2]

## Sequência observável da chamada no CodeMode

Para investigar input inválido e timeout, acompanhe a chamada no runtime de ferramentas do próprio CodeMode. Ele resolve o caminho da ferramenta e, quando é uma definição tipada, decodifica o input antes de registrá-la. Uma chamada admitida entra na lista antes de executar a folha, respeitando o limite de chamadas quando configurado. onToolCallStart recebe a chamada registrada e os argumentos já preparados. onToolCallEnd observa o sucesso ou a falha emitida pelo settlement; interrupção do Effect, inclusive a do timeout de execução, não dispara nenhum desses dois resultados. Um timeout deixa em aberto a conclusão da folha e um start registrado não demonstra que o efeito terminou. JSON Schema descritivo serve à assinatura; Effect Schema valida nas fronteiras declaradas, e os valores ainda passam pela cópia de dados simples. Se timeout, maxToolCalls ou maxOutputBytes não forem configurados, o runtime não promete esses limites. [Tool Runtime CodeMode, fonte exata abaixo; extension-contracts.l2]

Fontes deste parágrafo no baseline da receita: packages/codemode/src/tool-runtime.ts, linhas 721–801; packages/codemode/src/codemode.ts, opções de execução nas linhas 29–46. A prova descreve o código, sem atribuir execução a uma chamada real do produto.

## Diagnosticar pela fronteira

Para sessão falha depois de tool outcome, considere projeção de histórico, execução do provider e resultado real da ferramenta separadamente. Para commit rejeitado, retenha falha do corpo, commit e cleanup; evite inferir efeito do namespace do pacote. Para replay que divergiu, confira igualdade de input, sequência e estado inicial na porta correta. Em resultado desconhecido ou implantação não capturada, encaminhe para owner da operação com a hipótese ainda aberta. O recorte carrega fontes metadata-only, exports sem composição confirmada e fixtures declaradas com seus limites.
