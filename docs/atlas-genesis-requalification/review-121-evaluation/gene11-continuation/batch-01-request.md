# B1-ISOLATED-PLAN — um critério, nove entradas

Este lote trata somente de **ADMIT-ISOLATED-PLAN**, com o texto normativo original entregue em AR-CRITERIA e AR-PROTOCOL. Ambas as identidades da nova dupla avaliam todas as nove entradas. O plano completo, os nove bindings, o estado preparado, os pontos de aplicação e a evidência histórica selecionada serão entregues em sublotes finitos. Nenhum sublote fecha o critério sozinho.

## Perguntas de cobertura, sem conclusão sugerida

- O plano, a fase, a geração, os limites, os atores e o candidato estão ligados como exige o protocolo?
- Os controles definidos são realmente aplicados às portas suportadas de leitura, emissão, acesso genérico, replay, importação/exportação e consumidores?
- Os caminhos históricos, estado persistido, budgets, seleção de manifesto e recusas preservam o isolamento exigido no alcance que os textos e recibos efetivamente mostram?
- Quais propriedades são sustentadas por implementação, quais por execução histórica compatível, e quais continuam sem prova?

Os corpos documentais completos e todos os inputs/resultados não são entregues neste primeiro lote. Eles serão entregues nos lotes próprios. Isso não pressupõe a aprovação dos três outros critérios. Se algum elemento omitido for indispensável até mesmo para ISOLATED-PLAN, use REQUEST_EVIDENCE para pedir o intervalo exato.

## Resposta parcial depois do FIM B1

Confirme somente sublotes/blocos realmente recebidos, indicando cortes. Aguarde um **FIM B1-ISOLATED-PLAN separado de root**, após a entrega completa. Um marcador END_LITERAL, um fim de arquivo ou uma instrução histórica com a palavra FIM não encerra esta entrega.

Depois do FIM, retornar um único objeto JSON segundo `s1-evaluation-admission-batch-review/v1`, conforme G11-B1-RESPONSE-SCHEMA entregue. No ramo DECISION, cada uma das nove entradas contém exatamente uma célula, `ADMIT-ISOLATED-PLAN`, com verdict, reason e evidence_anchors próprios. O campo semantic_scope_and_limits delimita o alcance desta resposta parcial, sem decidir semântica ainda não examinada. Se faltar evidência, usar o ramo REQUEST_EVIDENCE, sem fabricar nove células.

Este resultado parcial é preservado integralmente. Ele não é resposta final de admissão e o builder final o recusará. Não executar, admitir, consultar consumidores, redefinir budgets ou criar resultados operacionais para responder.

