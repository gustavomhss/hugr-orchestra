# Pedidos de gene11 — base até a autorização de leitura direta

Esta base preserva os textos dos pedidos realmente enviados até a autorização prospectiva congelada em `2c0511822414b5c149b158db1840b5409d6b1532`, cujo despacho foi arquivado em `03d361cd1c6b35ed1486cd2ff57fcf2f291ba3be`. É uma montagem arquivística; não foi enviada aos juízes nem é o fechamento final.

| Registro | Quantidade |
| --- | ---: |
| Mensagens de pedido por revisor, incluindo autorização | 52 para J1 e 52 para J2 |
| Eventos de envio | 104 |
| Textos distintos preservados integralmente | 57 |
| Textos comuns a ambos | 47 |
| Textos específicos de um destinatário | 10 |
| Transcrições originais com erro e correções separadas | 3 pares |
| Leituras diretas incluídas nesta base | 0 |
| FIM B1 ou FIM GLOBAL incluídos nesta base | 0 |

## Arquivos e ordem

`request-representation.txt` reúne cada texto salvo uma vez, sem normalizar seus bytes, e termina com o índice completo. As molduras não fazem parte das mensagens. `index.json` é uma cópia separada desse índice. Os spans `[início,fim)` usam offsets de bytes UTF-8. A ordem de cada destinatário está em `recipient_streams`; a ordem de armazenamento do catálogo não é uma ordem cronológica global. `verification.json` registra hashes, referências e verificação da montagem. `build-base.py` preserva o procedimento estático usado e recusa sobrescrever os artefatos.

## Diferenças preservadas

| Revisor | Última unidade manual confirmada | Próximo evento incluído |
| --- | --- | --- |
| `/root/gene11_admit_j1` | B1.DECISION-PROVENANCE integral | Autorização prospectiva |
| `/root/gene11_admit_j2` | B1.PUBLIC-INVENTORY integral | Autorização prospectiva |

Decision-provenance não foi enviada manualmente a J2; construction-readback não foi enviada manualmente a nenhum deles. O envio de decision-provenance a J1 anterior à interrupção foi confirmado pelo ack real, sem reenvio.

As três transcrições com erro permanecem em seus destinatários: plano parte 4 de J2 (`obrigação`), composed-ports bloco 2 de J1 (inserção de `/rawTree`) e composed-ports bloco 3 de J2 (`indexer` em vez de `dump`). Cada original é seguido por sua correção explícita. Respostas e acks estão referenciados como comprovação; seus corpos não são inseridos entre os pedidos nem enviados ao outro juiz.

## Lacunas e limites

O payload literal inicial de criação de cada agente não está disponível no contexto atual da raiz. `recovery.json` preserva configuração e confirmações de prontidão; esses dados não recuperam o texto original. A lacuna está explícita, sem reconstrução. O pedido de revisão foi entregue literalmente em B1.01, dentro do primeiro bloco, e não foi contado duas vezes.

Hashes locais identificam as representações preservadas, não payloads exportados do host ou leitura semântica. Horários de gravação não são apresentados como horários exatos de envio. Não se inventa uma ordenação global entre os agentes. Acks de recebimento não provam retenção de toda a evidência durante a avaliação final.

O manifesto de 47 arquivos é somente controle autorizado nesta fronteira. Os recibos reais de leitura ainda não integram a base. Os fechamentos preparados para leitura direta, os antigos fechamentos e os FIMs intermediários não enviados ficam excluídos como entregas. Também ficam excluídos os blocos pequenos preparados mas não enviados das unidades que passaram ao transporte integral.

## Complementação posterior

Preserve a base e acrescente em uma derivação versionada os recibos reais de leitura com identidades e faixas/seções/seletores, além dos próximos pedidos e fechamentos efetivamente enviados. Inclua os bytes novos ou seus spans imutáveis já existentes. Não transforme autorização ou cálculo de hash em leitura; preserve os eventos originais e as correções. O índice tem campos para extensões e não altera o schema dos revisores.

Esta base ainda não representa o pedido final completo para o builder. A verificação se limita à integridade da montagem e seus registros públicos; não executa produto, código sob revisão, testes, CAS ou builder, nem modifica candidato, schemas ou votos.
