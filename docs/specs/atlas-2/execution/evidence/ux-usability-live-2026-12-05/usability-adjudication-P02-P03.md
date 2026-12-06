# Atlas — adjudicação independente de P02 e P03

**Revisor:** `/root/audit_plan` · **Fonte:** run `47578175283`, attempt `1`, revisão `991a4f30bd3cc48a2c86998e3d89e4e4ced566f3`. Revisão dos artefatos originais, sem contato com participantes, nova execução ou alteração dos critérios. Todos os tempos abaixo incluem transporte e raciocínio do agente, conforme o relógio do CI.

## Resultado

| Participante / tarefa | Estado bruto | Objeto | Evidência | Sem orientação | Tempo CI original | Adjudicação |
| --- | --- | --- | --- | --- | --- | --- |
| P02 · T2 · 1ª | timeout; resposta tardia preservada | Correto | Correta e já disponível antes do prazo | Sim, conforme registro e declaração da coordenação | Corte 240.000 ms; resposta recebida em 242.963,123292 ms | **timeout**, com falha do instrumento nos segundos finais |
| P02 · T1 · 2ª | submitted | Correto | Correta, inspecionada antes do finish | Sim, mesma base | 173.113,099208 ms | **success** |
| P03 · T1 · 1ª | submitted | Correto | Correta, inspecionada antes do finish | Sim, mesma base | 101.712,179152 ms | **success** |
| P03 · T2 · 2ª | submitted | Correto | Correta, inspecionada antes do finish | Sim, mesma base | 213.502,3566079999 ms | **success** |

Esses quatro resultados não fecham a rodada de cinco agentes. Não foi usado código lido depois para suprir evidência ausente e não foi exigida comprovação de bootstrap, bytes do aplicativo em execução ou gerador do backend.

## P02 — evidência e ressalvas

**T1:** as observações 23 e 24 contêm o corpo de `packages/server/src/handlers/atlas.ts`, inclusive `AtlasHandler = HttpApiBuilder.group(Api, "server.atlas", ...)`, handlers Atlas e o helper que obtém `Location.Service` e abre Atlas no diretório/projeto solicitado. A observação 24 ocorreu em 80,625 s; a resposta final chegou em 173,113 s. A observação 29 acrescentou a correspondência com `AtlasGroup` e endpoints HTTP do contrato. A ressalva do participante sobre bootstrap/execução ao vivo não invalida o alvo e a evidência exigidos por T1.

**T2:** a observação 6 identifica `AtlasOwnershipDocument` e seu caminho v2; a observação 7, aos 72,959 s, contém o código do componente que monta o `article` do documento, resumo, fonte e regras. A observação 9, aos 102,713 s, mostra as importações/usos que ligam o capítulo, workspace e componente. A observação 10 acrescenta o workspace. O objeto e a ligação previstos no gabarito foram encontrados durante a tentativa. Contudo, o finish de comando 17 foi recebido às `23:03:46.604Z`, após o deadline `23:03:43.641Z`: **2,963123292 s tarde**. Não há submissão final pontual a promover a sucesso.

Há duas ocorrências concretas que precisam acompanhar o timeout:

- **Limitação da interação semântica da ponte:** comandos 14 e 16, ao clicar o nó `atlas-api.ts`, atingiram dois timeouts de 10.000 ms com interceptação pelo `header.atw-investigation-bar`. A análise forense posterior confirmou que o alvo estava fora do enquadramento da câmera antes de cada clique; o autoscroll não o revelou verticalmente. A segunda tentativa ocorreu depois de fechar a fonte, sem mudar essa geometria. Isso não comprova um cartão previamente visível quebrado no produto. Atribuição e frames: [diagnóstico de navegação](sandbox:/workspace/scratch/c7aa8aa9d694/atlas-implementation/notes/usability-navigation-diagnostic-P01-P02-P03.md).
- **Falha do instrumento:** às `23:03:38.877Z`, aproximadamente 235,236 s da tarefa, `control-read-error` registra: `The value of "delay" is out of range. It must be an integer. Received 4765.054431000026`. O polling não concluiu essa leitura nos segundos finais. O artefato não demonstra quando o comando final ficou disponível no GitHub; não permite afirmar que o finish teria chegado no prazo sem a falha. Preservar **timeout** e tempo original, mas não atribuir causalmente o excesso só ao produto ou ao participante. Não descontar os dois timeouts nem o erro da ponte.

**Interpretação do enunciado:** P02 continuou do renderizador/adaptador para o controlador e tentou alcançar o backend. A resposta tardia distingue corretamente o que encontrou do que não confirmou. A UI dizia que o adaptador não comprova o gerador do backend; associada ao enunciado “monta esse documento”, essa distinção pode ter ampliado o escopo percebido. É um achado de compreensão, não uma nova exigência do gabarito.

## P03 — evidência e ressalvas

**T1:** observações 10 e 11 contêm o handler do servidor. Na 11, aos 74,472 s, estão visíveis o agrupamento `server.atlas`, a implementação dos handlers e o vínculo via `Location.Service`/`Atlas.open`. A resposta final do comando 12 chegou em 101,712 s. O participante separou a hipótese inicial por nome/caminho da confirmação no corpo da fonte. Sua cautela sobre composição do servidor e revisão executada é compatível com sucesso no contrato original.

**T2:** observação 19, aos 77,534 s, contém o corpo de `AtlasOwnershipDocument`; observação 22 mostra as importações/usos; observação 24, aos 152,899 s, contém o `Match` de `props.route.view === "ownership"`, a instanciação de `AtlasOwnershipDocument`, `document={props.currentDocument()}` e o vínculo do botão de inspeção com `screenSection: "ownership"`. As observações 23 e 25 acrescentam o adaptador e a obtenção do documento. Tudo precede o finish do comando 26, recebido em 213,502 s.

P03 chamou sua conclusão de parcial **se** “monta documento” incluísse o gerador original no backend. A adjudicação é **success para o alvo v2 previamente fixado**: o componente e sua ligação foram demonstrados. Preservar integralmente a ressalva do participante, sem transformá-la em falha por um requisito acrescentado depois nem em alegação de prova dinâmica que ele não fez.

**Defeito de produto confirmado posteriormente:** abrir/fechar a fonte em P03 relê e desmonta a seção já pronta, e o retorno cai no `main` em vez do elemento de origem. Rede, DOM e código sustentam essa classificação no [diagnóstico de navegação](sandbox:/workspace/scratch/c7aa8aa9d694/atlas-implementation/notes/usability-navigation-diagnostic-P01-P02-P03.md). O intervalo até a próxima observação da ponte não é duração do loading do produto. Esta classificação não altera o sucesso da tentativa nem declara a correção concluída.

## Isolamento, intervenção e transporte

Os bindings têm o mesmo candidato e manifesto `8d84a129451c9ff50af02c3f01586590f8f186b82a361c55c54c5d8efbdcb4e5`, com backend próprio para cada participante (`38235` e `36815`), viewport 1440×900, pt-BR e tema claro. Nos ZIPs originais de trace, contextos 2, 3 e 4 têm IDs distintos; cada tarefa começa por navegação neutra no contexto novo. As observações iniciais estão sem busca/seleção e com foco nulo.

P03 executou snapshot/Tab/screenshot neutros nos comandos 2–4, antes de START. O foco observado foi o botão “Escuro”; o contexto foi substituído antes do comando 5 e a observação inicial da tarefa volta a foco nulo. Isso não é execução prévia de T1/T2.

A coordenação informou somente admissão administrativa e correção do nome do campo `focus` antes de START, sem dicas. Os logs da UI não mostram intervenção de navegação/solução. A conclusão `unaided` usa essa declaração junto dos registros completos de comandos; os artefatos CI, isoladamente, não contêm toda a conversa externa de coordenação.

Ambas as sessões registram `pageErrorCount=0`; os lifecycle receipts não têm erro primário, falhas de cleanup ou perda do log. P03 não tem `command-error` nem `control-read-error`. Isso não apaga os erros de actionability e transporte de P02 descritos acima.

As fases internas normais entre recepção do comando no CI e confirmação da publicação da observação ficaram entre 1,300–2,091 s em P02 e 1,235–2,255 s em P03, considerando somente eventos `observed` durante tarefas, sem START/finish/erro. Esses intervalos **não são o tempo total da ponte**: não incluem espera anterior ao recebimento, leitura pelo participante ou raciocínio. Nenhuma parcela foi deduzida do relógio da tarefa. No piloto P03, as mesmas fases internas foram 1,690 s, 1,436 s e 3,471 s; os artefatos CI não substituem o recibo externo de recebimento/visualização do operador.

## Referências e integridade

O [JSON desta adjudicação](usability-adjudication-P02-P03.json) contém, para cada resultado, caminhos absolutos dos registros, hashes SHA-256, commandIds, instantes, provas usadas e limitações. Os artefatos brutos permanecem intactos. Os manifests recebidos identificam P02 como artefato `15958097060`, SHA-256 `34e3e4f59f1286ef45c2a8449300ff111464ca5bf52c5bd261877fbe5888349d`, e P03 como `15957912398`, SHA-256 `639c4459b9bfdec91b37489d11f3c51b3736e88373911716b9c974f0b1737763`; a conferência contra GitHub foi informada pela coordenação.
