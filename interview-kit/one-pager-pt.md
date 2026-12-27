# Gustavo Schneiter — Engenheiro de sistemas de IA (resumo de uma página)

**Construo a HuGR: infraestrutura que torna agentes de codificação de IA mais baratos de operar e mais difíceis de cometer erros.**
TypeScript · Rust · Python · MIT/Apache-2.0 · Remoto, Brasil (UTC-3)

## Projetos e provas

- **HuGR Lean** — filtragem local e determinística da saída de agentes, sem chamadas a modelo, original sempre recuperável byte a byte.
  - Um log do GitHub Actions de 2,03M de tokens → **3.291 tokens (99,8%)**; relatório Node de 3.406 → 54 tokens (todos os 62 resultados).
  - A/B ao vivo (8 tarefas fixas): **−47,9% de entrada** (IC 95% −60,0% a −30,1%), sucesso nas tarefas inalterado.
  - `hugr-lean` no npm: versões até **0.16.2**, **mais de 4.100 downloads em 2026**.
- **HuGR Orchestra** — harness multiagente governado: o Maestro planeja, especialistas constroem, um revisor *separado* confere, um humano aprova antes do merge; cada checagem fica num ledger relay.
  - App desktop (builds macOS assinadas) + CLI no npm (`@humanguardrail/cli`).
- **HuGR Fabric** (antes Omni) — runtime nativo em Rust de processos/terminais para TypeScript: nunca trava na saída, encerra toda a árvore de processos em timeout/cancelamento.
  - Uma suíte de conformidade para Node/Bun/Deno; PTY em Linux/macOS/Windows.

## Como trabalho

Design por contrato (documento de protocolo antes do código) · verificar antes de afirmar (todo número vem com seu falsificador) · nunca revisar a si mesmo (revisor separado, gate humano) · entregar a prova junto com o código (benchmarks, ledgers, recibos de CI).

## Limites honestos

Mantenedor open source solo: ainda sem depoimentos de adotantes externos, 0 stars — downloads e benchmarks reproduzíveis são o sinal de adoção hoje. O Fabric é pré-release com o nome novo (o preview publicado sai como `hugr-omni`).

## Links

Repo: github.com/gustavomhss/hugr-orchestra · Lean: github.com/gustavomhss/HuGR-Lean (npm: hugr-lean) · Portfólio: gustavomhss.github.io · humangr.com · helmold9@gmail.com
