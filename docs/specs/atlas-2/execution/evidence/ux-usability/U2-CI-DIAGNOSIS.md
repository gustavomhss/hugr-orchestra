# U2 — diagnóstico e alcance da correção no CI

Data: 2026-12-04 (America/Sao_Paulo).

## Evidência observada

O [run UI 47444148457](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47444148457), job `145429182442`, terminou com **45 aprovados e 1 falha**, sem retry. O snapshot era `bb2c6112d7873fb9339add09141c3a9f8b1c956a`, derivado da fonte `02b894b825caf5f962f161528f79fc1a3831744a`.

A falha está em `packages/app-shell/e2e/orchestra/atlas-v2-ownership-flow.spec.ts:138`: após reabrir a prévia em **390 × 900**, Enter em “Ver próxima ação” focou o grupo, mas “Gravar arquivos revisados” permaneceu fora da tela. O log registra ratio 0 em 14 observações durante 10 segundos.

O `trace.zip` preservado contém:

| Momento | Registro | Observação |
|---|---|---|
| Reabertura | `after@call@32330` | `.atw-main` com scrollTop 17; limite calculado de 644.828125 px |
| Ação disponível | `after@call@32334` | Mesmo scrollTop e limite |
| Enter | `call@32340` | Concluiu sem erro |
| Foco no grupo | `after@call@32342` | Assertion aprovada; scrollTop ainda 17 |
| Visibilidade da ação | `after@call@32344` | Timeout, ratio 0; mesmo scrollTop e limite |

O corpo do painel não apresenta deslocamento de rolagem nos snapshots. A captura `atlas-v2-synthetic-incomplete.png` continua no topo da prévia. Não foi observado um salto seguido de retorno.

Dados: log do job `145429182442` no run vinculado acima; artifact `15898159189`, membro `packages/app-shell/e2e/test-results/orchestra-atlas-v2-ownersh-f8c7e-tigation-production-channel-chromium/trace.zip`. O [registro da rodada inicial](qualification.initial.json) preserva o digest do ZIP e a [captura incompleta](initial-next-action-failure-390.png).

## Causa identificada por leitura estática

Na fonte `02b894`, `workspace.css:1183` aplicava, dentro do contêiner de até 700 px (`workspace.css:1165`):

```css
.atw-layout.is-preparing .atw-panel-body { max-block-size: none; }
```

Essa override anulava o limite móvel existente em `workspace.css:1177`: `min(70dvh, var(--atw-panel-body-limit, 70dvh))`. O cálculo continuava funcionando: `workspace-panel-focus.ts:53–61` mede a área disponível e publica a variável.

O handler em `host-preparation.tsx:384–398` altera somente `body.scrollTop` e foca com `preventScroll: true`. Com o corpo crescendo sem limite, essa ação não desloca o conteúdo até o CTA. Essa análise explica o foco aprovado e a visibilidade reprovada; o teste foi mantido.

## Correção conferida no GitHub

O compare MCP [02b894…e3b005](https://github.com/gustavomhss/hugr-orchestra/compare/02b894b825caf5f962f161528f79fc1a3831744a...e3b0050a2fa32ab67408840557eb6129f59c5253) confirmou **1 commit, 1 arquivo, 0 adições e 1 exclusão**. O patch remove exatamente a linha acima de `workspace.css`. Nenhum TypeScript, teste, handler ou contrato mudou. O corpo volta a respeitar o limite existente, conservando espaço para o cabeçalho e “Fechar”.

## Reutilização delimitada

- **Tipos:** o [run 47444158052](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47444158052) passou no snapshot `5b080d33933e366c9862fbb596eac2d63caeb261`. O compare MCP contra `02b894` mostrou somente `.ci-run.json`. Como `e3b005` altera apenas CSS, o resultado anterior permanece aplicável aos mesmos arquivos TypeScript e configurações; não é uma nova execução.
- **Nativos de 1440 px:** o [run 47444152487](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47444152487) passou os dois fluxos, sem retry. O compare do snapshot `4e6f1b0bfd1ebe40089313285aa8e4c92a62ab73` contra `02b894` também mostrou apenas `.ci-run.json`. Os layouts capturados permanecem desktop, fora da regra de contêiner alterada. A reutilização cobre esses fluxos e recibos anteriores, inclusive descarte/arquivos, sem alegar nova execução em `e3b005` ou prova móvel.
- **UI e geração visual:** a correção exige nova qualificação das 46 jornadas UI e de paletas/geração. Seus resultados ficam no [recibo final](qualification.json); este diagnóstico preserva a causa e o alcance da mudança, sem substituir as execuções.

Nesta análise foram lidos código, logs e artefatos como dados. Nenhum produto local foi executado e nenhum gate adicional foi disparado.

