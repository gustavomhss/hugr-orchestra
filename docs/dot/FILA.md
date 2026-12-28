# Fila de manutenção · foto em `b9a0119824`

**18 PRs abertos na consulta:** 1 para diagnóstico, 3 em espera, 7 de outras frentes e 7 de dependências. Atualize a lista pelo GitHub antes de agir. Um draft antigo ou sem assignee não significa abandono.

## Prioridade e limites

| Frente | PRs | Próxima decisão |
| --- | --- | --- |
| Runner | [#1802](https://github.com/gustavomhss/hugr-orchestra/pull/1802) | Primeiro diagnóstico. Confirmar se outra sessão está no mesmo trecho. [Roteiro](1802.md). |
| Atlas Ownership | [#2064](https://github.com/gustavomhss/hugr-orchestra/pull/2064) · [#2065](https://github.com/gustavomhss/hugr-orchestra/pull/2065) | Em espera. Se liberados, comparar piloto e lote de 92 candidatos com o que já existe em `dev`. Não tratar candidatos como decisões ratificadas. |
| Fabric | [#2059](https://github.com/gustavomhss/hugr-orchestra/pull/2059) | Em espera. Verificar se a árvore upstream e o consumidor ainda correspondem à versão C1 antes de propor retomada. |
| Board | #2085 → #2086 → #2089 → #2087; #2088 é o épico separado | Trabalho de outras sessões. Não tocar nos PRs, branches, fixtures, runtimes ou worktrees. |
| Rivet / integração Board | #2092, #2100 | Trabalho de outras sessões. Não tomar a fila de conformance nem alterar a política para destravar outro PR. |
| Dependabot | #2079 (188 atualizações), #1906 (Actions), #2069, #2063, #1557 (Atlas), #2062 (Omni QA), #1805 (Maestro) | Em espera. Se autorizado, conferir sucessores e lockfiles por ecossistema; não fundir em bloco só por estarem verdes. |

## O que já foi entregue

| PR | Resultado no histórico |
| --- | --- |
| #2067 | Gate godfile integrado em `8c142a1db6`. Waivers fora de prioridade. |
| #2066 | Rework Atlas em `052370142e`. Entrada em Visão geral; preservado o preparo na barra. |
| #1588 | Regressão de publicação atômica de Memory em `35d64a3be2`. O [job Atlas](https://github.com/gustavomhss/hugr-orchestra/actions/runs/52174644394/job/161337928475) passou os 18 testes do arquivo. A execução agregada foi cancelada. |
| #2095 | Reabertura do Atlas em `cbb62a3745`. [Playwright de produção](https://github.com/gustavomhss/hugr-orchestra/actions/runs/52166091627) 1/1. |
| #2036 | Retenção do arquivo verificado do Genesis em `6aaf188469`. |
| #1860 → #1850 | Outlines automáticos incorporados em `code-symbols` via `93912d1fec`, depois squash conjunto em `b9a0119824`. [56 testes focados](https://github.com/gustavomhss/hugr-orchestra/actions/runs/52174252995) na pilha anterior. [Rivet Linux/Windows](https://github.com/gustavomhss/hugr-orchestra/actions/runs/52186755446) e [typecheck](https://github.com/gustavomhss/hugr-orchestra/actions/runs/52186753330) na integração final. |

O push de `b9a0119824` passou `cache-warm`, `atlas-worklist` e `Atlas Genesis freshness`. Isso não equivale à suíte completa nem prova nada sobre o #1802.

**Encerrados na triagem anterior:** #1587 superado por #1620; #1917–#1920 já integrados. Também foram encerrados #1291, #1300, #1302, #1317, #1318, #1325, #1326, #1330, #1646, #1667, #1703, #1720, #1769, #1779, #1784, #1812, #1824, #1834, #2014, #2039 e #2041. As branches foram preservadas. Não reabrir por padrão.

## Lições que economizam uma rodada

- `CLEAN` no GitHub vale para o par base/head consultado. Um merge em `dev` pode invalidar uma decisão Rivet vinculada ao diff. Confira a base efetiva do PR, sobretudo em pilhas.
- O teste de um passo deve falhar pelo motivo esperado antes da correção. Não conte um job cancelado, um filtro vazio ou o histórico de outro commit como verde atual.
- Depois de squash, o SHA original pode não ser ancestral de `dev`. Confira o commit de merge do PR e o comportamento entregue antes de ressuscitar código antigo.
- A ausência de um nome antigo na busca pode significar extração de arquivo. Foi o que aconteceu com `llm.ts` → `llm-turn.ts` no runner.
