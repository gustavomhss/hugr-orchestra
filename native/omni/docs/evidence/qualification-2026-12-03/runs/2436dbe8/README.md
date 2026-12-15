# Impacto do Omni no consumo do Lean em Linux x64 · 14/12/2026

**Com o processo já aberto, os dois fluxos tiveram medianas menores com o Omni.**
Uma busca com chamador e CLI novos teve mediana 2,725 ms maior. Os dois executores
entregaram os mesmos bytes, códigos e resultados do Lean. Encerrar este diagnóstico.
Para consumidores persistentes, reutilizar o processo quando o ciclo de vida permitir.
Estes dados por si só não justificam uma nova rodada de otimização geral.

## Tempo observado pelo chamador

Ubuntu 24.04, AMD EPYC 9V45, quatro CPUs lógicas, Node 22.23.5, Git 2.56.1 e ripgrep 14.1.0.
Cada linha contém 100 pares, 50 iniciados por cada executor. Valores em ms. Δ é Omni menos
Node, calculado separadamente para cada percentil, antes do arredondamento.

| Fluxo | Mediana Node | Mediana Omni | Δ | p95 Node | p95 Omni | Δ | Omni mais rápido |
|---|---:|---:|---:|---:|---:|---:|---:|
| Quatro comandos em série e filtro de biblioteca | 35,185 | 31,678 | −3,507 | 38,332 | 33,512 | −4,820 | 98/100 |
| Mesmos comandos em paralelo e filtro de biblioteca | 22,301 | 21,827 | −0,474 | 23,946 | 23,598 | −0,349 | 68/100 |
| Novo chamador, busca e CLI filter | 93,833 | 96,558 | +2,725 | 97,236 | 102,111 | +4,875 | 7/100 |

Os dois lotes usam status, diff do README, busca de readonly no código do Lean e último
commit. O terceiro fluxo inclui dois subprocessos e o início e fim do chamador, com cache
de arquivos aquecido. Ele não separa o custo de carregar o módulo, iniciar o supervisor,
executar a busca e filtrar. Não atribuir toda a diferença ao supervisor.

Os p95 das diferenças dentro de cada par foram −0,929, +1,423 e +7,029 ms, respectivamente.
Uma diferença menor entre os p95 dos braços não significa ganho em cada par. Os valores são
descritivos para um runner. Não extrapolar para macOS, Windows, Rust, terminal interativo
ou uma migração interna do Lean. O código do Lean ficou intacto.

## Preservação e evidência

A biblioteca reduziu o status de 279 para 146 bytes e a busca de 41.071 para 31.445 bytes
com ambos os executores. Diff e log permaneceram intactos. Antes dos tempos, o controle
com referência Git inexistente preservou código 128 e os 207 bytes de stderr. A busca
pelo CLI reproduziu a saída da biblioteca. Nenhuma divergência nas 300 comparações.

O [recibo e as observações](lean-impact.json) preservam as ordens, tempos, hashes e
fontes. O ZIP de resultado foi conferido com o [SHA-256 do GitHub](artifacts.json).
O ensaio não altera a calibração do [K4 v2](../../../../k4-agent.md). A melhor matriz
completa continua em 18/20. Sem margem, oficial, integração, tag, staging ou publicação.

## Identidade e alcance

- [Execução 49445934450](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49445934450),
  tentativa 1, solicitada em 14/12/2026 às 23h20 de Brasília. A [fonte de CI](https://github.com/gustavomhss/hugr-orchestra/commit/2436dbe8c80b70b9d7c27a03b5b633bdb77131d1)
  acrescenta somente o workflow descartável à [fonte do ensaio](https://github.com/gustavomhss/hugr-orchestra/commit/3f7fb16587c2ff76419e6bc6f9f746275849879e).
  Não integrar a branch temporária.
- [Lean 0.11.0](https://github.com/gustavomhss/HuGR-Lean/tree/4c1558e93c9f50858676545c84636342a61fa7fa)
  compilado em cópia separada. Os consumidores usam a biblioteca pública e o CLI filter.
  A alteração do README para obter uma diferença local existe só no runner. Sem ativação.
- [Lock do Omni 0.1.0](../../../releases/0.1.0/scoped-release-lock.json) e [artefato Linux](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47391829931/artifacts/15871366601).
  A verificação cobre o ZIP, o tarball Linux, o addon e o supervisor. Para o pacote
  principal cobre os dois arquivos JavaScript carregados. O ensaio não instala os nove
  pacotes nem qualifica o processo de publicação.
- [Protocolo anterior à coleta](../../../../../scripts/lean-impact/README.md). Uma revisão
  estática independente conferiu a seleção dos perfis, a preservação de bytes e o escopo.
  Cada par executa as mesmas operações com subprocessos Node ou Omni, alternando quem começa.
  A rotação entre cenários distribui o efeito da passagem do tempo. Todos os tempos brutos
  permanecem no recibo, inclusive os seis pares de aquecimento de cada cenário.
