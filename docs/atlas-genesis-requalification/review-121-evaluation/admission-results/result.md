# S1-121-E-ADMIT — duas respostas originais REQUEST_EVIDENCE

**A dupla ainda não decidiu a admissão isolada.** J1 retornou cinco pedidos de evidência; J2 retornou quatro. Ambos usaram o ramo `REQUEST_EVIDENCE` previsto no pedido. Nenhum emitiu as 36 células da alternativa `DECISION`, e o custodiante não converte esses pedidos em PASS, HOLD ou FIX_FIRST.

O candidato permanece `5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04`, com o pedido congelado em `985bce374003f93ce075f33bab5041df65602ead` e o suplemento em `0ecfe266b3956328a8dbdc62d27f6d4d46f10360`. Nenhuma admissão ou consumidor foi executado. As 51 obrigações finais permanecem `PENDING_FINAL_EVIDENCE`.

## Originais e preservação

| Juiz | Resposta original preservada | Resultado formal | Pedidos | Células ADMIT decididas |
|---|---|---|---:|---:|
| J1, mesma handle | `j1/response-01-original.md`; JSON literal em `j1/response-01.json` | REQUEST_EVIDENCE | 5 | 0 |
| J2, mesma handle | `j2/response-01-original.md`; JSON literal em `j2/response-01.json` | REQUEST_EVIDENCE | 4 | 0 |

Ambos afirmam que não havia resposta formal final concluída antes da interrupção. Estes são seus primeiros resultados formais desta etapa, produzidos pelos próprios juízes após a continuidade; nenhum parecer anterior ausente foi reconstruído. Os textos foram preservados como UTF-8 local, com LF terminal; os JSONs foram extraídos dos blocos originais, sem reserializar a prosa. Os scans individuais registram as identidades dos arquivos e os limites da verificação de divulgação.

Os dois juízes reiteram a leitura dos 20 blocos, seis partes do plano, nove corpos, 15 excertos históricos, suplemento e FIM. As três erratas de transporte permanecem atribuídas a seus destinatários. Ambos distinguem explicitamente os conteúdos recebidos das fontes, arrays e preimages omitidos. Os recibos são relatos atribuídos de leitura, não prova criptográfica de leitura ou exportação dos payloads do host.

## Lacunas pedidas, sem substituir os textos originais

| Grupo | J1 | J2 | Evidência solicitada |
|---|---|---|---|
| Transformação exata | EV01 | Pedido 1 | Nove resultados públicos completos, relação com corpos, verificador literal e limite das dez omissões auxiliares de SHA256; J1 inclui o recorte de assembly |
| Inputs e referências | EV02 | Pedido 2 | Pares key/version, membresia por entrada, observações e referências efetivas; qualquer apresentação compartilhada deve conservar a reconstrução exata necessária |
| Captura e identidade | EV03 | Pedidos 2 e 4 | Preparação nativa, observador de inputs, I/O e identidade do runtime; captura já existente, compatibility/files e recibo Noble |
| Reader e isolamento aplicado | EV04–EV05 | Pedido 3 | Restante do reader, validadores, estado/binding e call sites efetivos; J1 inclui types/UI e J2 explicita o seletor historical |
| Prova histórica do mecanismo | EV03/EV05 | Pedido 4 | Trechos decisivos de testes/logs já referidos e fundamento do reúso em R, sem nova execução |

Esta tabela é um índice editorial. As razões e exigências completas de cada juiz estão preservadas literalmente nos originais e em `result.json`. Não se atribui a um juiz a redação do outro; a sobreposição temática não elimina pedidos particulares.

Há pedidos nos critérios `ADMIT-EXACT-TRANSFORM`, `ADMIT-SOURCE-BINDINGS` e `ADMIT-ISOLATED-PLAN`. A ausência de um pedido específico para `ADMIT-SEMANTIC-SCOPE` não constitui aprovação desse critério: não há células decididas nesta resposta de nenhum juiz.

## Continuidade e limites

A listagem havia omitido as handles. Sob autorização de /root, o custodiante consultou as mesmas duas handles sem reenviar pacote ou FIM. A primeira ativação de J2 retornou literalmente `collab tool failed: agent thread limit reached`. O erro foi preservado; após /root liberar o slot de preparação opcional, a consulta à mesma J2 foi aceita. A listagem então confirmou ambos em execução, e ambos devolveram seus próprios resultados. O recibo `continuity-record.json` preserva o texto local da consulta, tentativas, limitações e identidades dos originais. Nenhum juiz foi substituído, e nenhum voto atual foi compartilhado com o outro.

Os pareceres documentais anteriores, o HOLD processual de R2 e a qualificação prospectiva limitada de R3 continuam intactos. Preparação, inicialização do store, materialização do runtime e guard não foram convertidos em decisão ADMIT ou qualificação de campanha. O guard PASS referido permanece atribuído somente a `d7100f44a098a9bf550cc157118376df1b65e8f2`.

O próximo material pedido é público e pertence a fontes/recibos já fixados. Não se pediu novo oracle, alteração dos corpos, execução de produto, admissão antecipada ou consumidor. A continuação pertence à mesma dupla. Esta consolidação contém as duas respostas e não deve ser usada como pacote de despacho para um juiz; o suplemento comum pode conter a evidência pertinente sem comunicar o parecer atual do par.
