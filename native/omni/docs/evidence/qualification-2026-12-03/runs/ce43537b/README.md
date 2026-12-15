# Lean · diagnóstico por etapa dos comandos no Windows e no Mac Intel

[Execução 49458223657](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49458223657),
[tentativa 1 com instrumentação separada](https://github.com/gustavomhss/hugr-orchestra/tree/ce43537b6177447bf5c5277056cf3a3ba82a7924/native/omni/scripts/k4-v4).
O [plano](../../../../k4-v4.md) precede a coleta. Os binários vêm do lock 0.1.0.
Medições diagnósticas fora do julgamento. Nenhuma execução de controle, margem ou oficial.
Cada job preserva os 10 pares de aquecimento e 100 pares em ordem alternada. Mantidos
os mesmos bytes de saída e filtro do Lean, códigos e erros esperados. Conferir as identidades
antes e depois em cada lean.json e os [digests dos artefatos](artifacts.json).

## Windows · nova busca com CLI

Mediana das diferenças por par em ms (Omni menos Node). Cada coluna usa os 100 pares.
As medianas de etapas não são aditivas. Os dois braços abrem novo processo Node.
A primeira chamada executa rg e a segunda chama o filtro da CLI do Lean.

| Alvo | Total | Carregar JS | Configurar addon | Busca completa | Chamada síncrona da busca | CLI completa | Chamada síncrona da CLI |
|---|---:|---:|---:|---:|---:|---:|---:|
| [x64](k4-profile-win32-x64-msvc/pairs.jsonl) | +26,605 | +2,137 | +2,547 | +19,455 | +18,065 | +0,834 | −0,436 |
| [ARM64](k4-profile-win32-arm64-msvc/pairs.jsonl) | +34,401 | +4,041 | +1,937 | +27,611 | +25,752 | +0,362 | −0,527 |

O tempo ponta a ponta e o da primeira chamada síncrona foram maiores em 100 de 100 pares
nas duas arquiteturas. O intervalo síncrono vai até o retorno da Promise e está incluído na
etapa completa. Em x64, as medianas totais dos braços foram 197,554 e 224,587 ms. Em ARM64,
353,924 e 387,081 ms. A leitura da CLI em processo novo continua relevante mesmo que o
mesmo supervisor seja usado para os dois comandos. O pequeno custo da segunda consulta ao
cache CommonJS está em configure. O residual inclui abertura e saída do chamador, módulos ESM,
transporte e serialização.

Na primeira chamada o cliente prepara o runtime e inicia o supervisor, espera Ready e pede a
criação do filho. O segundo comando reutiliza o supervisor. Os comandos são diferentes.
A decomposição localiza o custo no primeiro lançamento sem distinguir quanto é criação do
supervisor, console privado, canal, primeira execução ou preparação específica do comando.
Não atribuir a diferença inteira ao supervisor nem removê-lo, pré-iniciá-lo fora da janela,
mudar o fluxo para processo persistente ou alterar o pacote com base nesta comparação.

## Mac Intel · biblioteca em série no i7-8700B

Nos [100 pares](k4-profile-darwin-x64/pairs.jsonl), o Omni foi mais lento em 76.
As medianas por braço foram 103,073 e 107,602 ms (+4,39%). Os p95 foram 160,679 e
164,985 ms (+2,68%). A mediana das diferenças pareadas foi +4,775 ms.
O [piloto de três fluxos](../8ba78a77/README.md) registrou +14,33% para a mediana
da série. As duas coletas têm composição diferente. Esta instrumentação não substitui
o dado anterior nem permite aprovar o candidato no Lean.

| Comando | Mediana do custo adicional de executar em ms | Mediana do custo adicional do filtro em ms |
|---|---:|---:|
| git status | +0,979 | +0,007 |
| git diff | +1,175 | +0,006 |
| rg | +1,396 | −0,005 |
| git log | +0,935 | +0,006 |

A diferença se distribuiu pelas quatro execuções. A hipótese de custo concentrado no
filtro não encontra suporte nas medianas. O tempo médio por bloco de dez pares variou de
98 a 138 ms em Node e de 104 a 151 ms em Omni (arredondados). Os contadores de
ociosidade do host equivalem a 1,38–1,80 CPUs ocupadas em média por bloco, incluindo o
próprio trabalho. Não identificam a carga de terceiros. Ver [identidade e contadores de
preparo](k4-profile-darwin-x64/lean.json). Não confundir este teste com o controle
técnico de dez comandos Git que limitou o [dimensionamento](../509bab99/README.md).

## Encerramento

Três jobs completos com paridade verificada e SHA-256 dos três ZIPs e arquivos de pares
conferidos. Não integrar a branch temporária, promover os tempos a margem ou mudar o
produto sem evidência de uma correção segura. Sem merge, tag, staging ou publicação.
