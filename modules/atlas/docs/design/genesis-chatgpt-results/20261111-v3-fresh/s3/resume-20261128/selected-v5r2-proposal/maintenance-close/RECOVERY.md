# Recuperação dos casos originais M0–M3

Em 28 de novembro de 2026, os quatro casos seguiram em `INCOMPLETE_BLOCKED`. A busca recuperou a referência à fila original e uma pista sobre o efeito esperado de M1. As receitas executáveis, os insumos das mutações e os resultados esperados completos ficaram indisponíveis. A execução desta rodada foi de **0 de 4 casos**.

| Fonte consultada | Evidência encontrada |
| --- | --- |
| Sessões originais | O índice do ChatGPT localizou a conversa da execução S3 de 11 de novembro. O histórico retornou limite temporário de requisições no conector, inclusive após nova tentativa. O navegador autenticado exibiu o mesmo bloqueio. Os históricos de continuação e de handoff consultados também estavam indisponíveis. |
| Mac | A busca por nomes, pelo identificador da execução e pelo hash do pacote original examinou worktrees, diretórios temporários de Genesis, downloads e históricos locais do Codex. Os materiais identificados remetem a checkpoints publicados, avaliações de outras fatias e ao teste de impacto da retomada. |
| GitHub | O checkpoint original `68fca8e90c3150416e4e7ef8410df1cc42ee9d1b` lista M0–M3 como pendentes. A busca em refs S3, histórico e Actions não localizou receitas ou resultados esperados completos. O exportador de fontes exclui os resultados da campanha. |

Um [oráculo posterior de dependências](../../review-requests/L4-v5-binding-fix-oracle.json) menciona sete artefatos afetados em M1. Falta associar essa contagem à mutação e à receita originais. A [nota de binding](../../binding-evidence/README.md) menciona propostas M0–M3, enquanto a árvore publicada desse commit contém evidência de prepare e revisão de binding. O [teste de impacto já aceito](maintenance-impact.stdout.json) observou sete afetados e registrou `rebuildAttempted: false`.

Os [sete PASS dos consumidores](../consumers-close/consumer-verdicts.json) continuam vinculados ao manifesto publicado `8f21e321bd7c3b5800636eb88fce87e0e38156de83411bce8247d637517e12f3`. A [execução anterior](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46193390905) conserva o estado isolado para retomada. Esta rodada conferiu os recibos existentes e não despachou testes.

Para desbloquear os quatro casos, o insumo é o trecho da execução original ou os arquivos exportados com as receitas, os insumos e os resultados esperados por caso. O [pedido de exportação](../../original-export-request.md) fixa a identidade original. A retomada deve exercitar apenas M0, M1, M2 e M3 e aproveitar a evidência de consumo já aceita.
