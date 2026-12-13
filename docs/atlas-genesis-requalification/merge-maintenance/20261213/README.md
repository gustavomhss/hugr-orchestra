# Manutenção incremental — 13/12/2026

Primeira rodada de atualização por merge, após a nova diretriz do proprietário. [CI 49148719550](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49148719550) preserva os 156 commits first-parent e os 190 documentos indexados; o ZIP de 291.988 bytes foi baixado e sua SHA-256 conferida. Nenhum julgamento ou execução de produto novo.

## Fila recente real

| Frente, pelo último merge que alterou o path | Paths líquidos C→D | Sem vínculo direto |
|---|---:|---:|
| UI craft | 446 | 419 |
| Plugin Mode | 205 | 158 |
| Desktop/release/Atlas | 126 | 91 |
| Launch hardening/docs | 76 | 38 |
| Total | 853 | 706 |

São **31 integrações**, não 190 novas avaliações. Dos 98 documentos diretamente sinalizados após C, 25 têm apenas AGENTS.md como interseção: o diff C→D deste arquivo substitui uma única linha sobre os hosts registrados e o contrato de provider turn. Tratar apenas afirmações que realmente dependem dessa linha. Dos 6.446 paths sem vínculo direto em A→D, 5.740 não aparecem no delta C→D; reaproveitar análise existente do intervalo anterior. Não excluir paths por extensão ou diretório sem avaliar sua autoridade. A classificação de frentes é por último assunto de commit, não atribuição semântica final.

## Atualizações já escritas

- [s3-l1-integrations](bodies/s3-l1-integrations.md) — PRs #1976, #2003, #2004, #2005.
- [s3-l2-integrations](bodies/s3-l2-integrations.md) — PRs #1976, #2003, #2004, #2005.
- [S4:L1:host-boundaries](bodies/S4-L1-host-boundaries.md) — PRs #2006, #2007.
- [s1.runtime.guides_intent.l1](bodies/s1.runtime.guides_intent.l1.md) — PRs #2003, #2004, #2005.

Os quatro sucessores preservam integralmente os textos anteriores e adicionam apenas a seção de delta, com âncoras reversíveis e fontes D pinadas. O [ledger](delta-ledger.json) contém os patches literais, as identidades anteriores e os limites. A preparação C era uma candidata não admitida; o sucessor não herda automaticamente seu aceite. Os recibos históricos e a aprovação ROOT original não foram alterados. Não é uma nova campanha global de julgamentos, não é publicação Atlas e não avança o cursor ainda.
