# Atlas — adjudicação independente de P01

**Revisor:** `/root/audit_plan`. Run `47578175283`, attempt `1`, candidato `991a4f30bd3cc48a2c86998e3d89e4e4ced566f3`. Artefatos originais preservados; sem contato com o participante ou nova execução.

| Tarefa | Resultado bruto | Alvo/evidência | Tempo original do CI | Adjudicação |
| --- | --- | --- | --- | --- |
| T1 · 1ª | timeout, com lateAnswer | Handler CLI/MCP funcionalmente sustentado, diferente do handler HTTP previsto | Corte 240.000 ms; resposta recebida em 254.066,5579619999 ms | **timeout**; também não corresponde ao alvo fixado; medição comprometida perto do prazo |
| T2 · 2ª | submitted | Componente v2 e ligação demonstrados antes do finish | 187.229,98465700005 ms | **success**, pelo contrato original |

## T1 — separar alvo previsto, interpretação alternativa e prazo

P01 não identificou `packages/server/src/handlers/atlas.ts`, o alvo previamente fixado. Encontrou `modules/atlas/packages/tools/src/handler.ts`, especialmente `createHandler`/`handle(tool,args)`. Essa resposta alternativa tem **evidência funcional real**: a observação 14 contém o README que relaciona CLI e MCP ao mesmo handler; a observação 19, aos 211,619 s, contém a implementação que seleciona `legs[tool]`, valida argumentos, executa a operação e devolve um `Verdict`. O cabeçalho da fonte também se apresenta como o handler por trás dos transportes.

O enunciado público “atende às chamadas do Atlas” não nomeia HTTP nem a interface do Orchestra. A resposta qualificada do participante é plausível para CLI/MCP e reconhece que não confirmou outra camada específica do Orchestra. Preservar essa ambiguidade de linguagem; **não descrever a conclusão como chute sem fonte**. Ela, contudo, não demonstra o alvo HTTP exigido pelo gabarito original. Não alterei o gabarito depois da tentativa.

O deadline foi `23:04:53.814Z`. O finish do comando 20 chegou às `23:05:07.881Z`, **14,066557962 s tarde**, e foi preservado como `lateAnswer`. O timeout permanece, independentemente da distinção de alvo.

O mesmo defeito de transporte de P02 também ocorreu em P01:

| Instante UTC | Tempo aproximado da tarefa | Erro de polling |
| --- | --- | --- |
| 23:04:47.375Z | 233,561 s | delay precisa ser inteiro; recebeu `6439.556391000049` |
| 23:04:52.377Z | 238,563 s | delay precisa ser inteiro; recebeu `1437.233761999989` |
| 23:04:53.816Z | 240,002 s | operação abortada por timeout, junto da detecção do deadline |

Os dois primeiros eventos comprovam comprometimento do instrumento nos segundos finais. Os artefatos não registram o instante em que o finish ficou disponível no GitHub; não permitem reconstruir uma entrega pontual contrafactual. Não descontar essa falha, não promover resposta tardia a sucesso e não atribuir causalmente o timeout apenas ao produto/participante.

No percurso, o clique no README pelo mapa foi seguido por observações 8/9 sem detalhe aberto; P01 mudou para Lista e conseguiu inspecioná-lo na observação 11. A [análise forense posterior](sandbox:/workspace/scratch/c7aa8aa9d694/atlas-implementation/notes/usability-navigation-diagnostic-P01-P02-P03.md) mostra o alvo inicialmente fora do recorte e interação entre autoscroll, foco e câmera; a explicação da perda de ativação é uma inferência forte dos estados, não medição direta dos eventos DOM. O caso não comprova falha de clique humano em cartão previamente visível. A atribuição fica na interação entre instrumento e câmera, sem mudar resultado ou tempo.

## T2 — sucesso no alvo v2 com a ressalva preservada

A observação 28 contém as importações/usos; a 29, aos 124,984 s, contém `AtlasOwnershipDocument`, o artigo e a composição do documento; a 30, aos 147,641 s, contém o caso `route.view === "ownership"`, a instanciação do componente e `document={props.currentDocument()}`. A observação 27 contém o adaptador. Essas fontes estavam expostas pela UI antes da resposta final do comando 32, em 187,230 s.

P01 informou que a conclusão seria parcial se a missão pedisse o gerador original do backend. O gabarito original pede o componente v2 e a ligação da tela ao código, já demonstrados. Essa ressalva não é uma falha por requisito novo de backend ou de igualdade com os bytes em execução.

**Exclusão explícita de prova privada:** observações públicas 31/32 têm texto vazio e erro de limite de 190 KB. Os arquivos `atlas-usability-observation-31-full.json` e `32-full.json` ficaram apenas nos artefatos do facilitador. Não foram usados como prova de conteúdo visto pelo agente. A resposta final cita as observações 27–30, suficientes e efetivamente públicas; não se apoia no arquivo privado completo de workspace.

## Isolamento e limites

Binding e observações iniciais registram o mesmo candidato/manifesto da primeira execução, pt-BR, 1440×900 e backend próprio `http://127.0.0.1:38759`. As tarefas começam em contextos distintos e entrada neutra. A sessão registra `pageErrorCount=0`; lifecycle não registra erro primário, falhas de cleanup ou perda de eventos. Houve os erros de polling descritos acima e a rejeição do finish tardio.

A conclusão sem orientação se baseia no registro de comandos/observações e na declaração da coordenação de que houve somente admissão administrativa e ajuste do nome de campo antes de START, sem dicas. O CI não contém sozinho toda a conversa externa. O tempo é o original do CI, sem descontar transporte, espera de leitura ou raciocínio.

O JSON correspondente registra referências e hashes dos arquivos. O manifest identifica o ZIP de P01 com SHA-256 `5408bde352190414340057cc6e2470a4d2b886f0eab76c667ed78108abae1d91`, conferido contra GitHub pela coordenação. Estes dois resultados não fecham a rodada de cinco agentes.
