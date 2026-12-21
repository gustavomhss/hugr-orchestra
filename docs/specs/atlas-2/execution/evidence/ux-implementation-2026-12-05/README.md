# Atlas R1/R2 — implementação e qualificação

Comece por [UX-EXPERIENCE-IMPLEMENTATION](../../UX-EXPERIENCE-IMPLEMENTATION.md). `qualification.json`
é o agregado técnico; cada lane conserva fonte, snapshot, run e hash de log.
`source-integrity.json` fixa os 55 arquivos da fonte 10. Os dois comparativos
explicam a reutilização delimitada das unidades e a igualdade de produção 9→10.

Os cinco pareceres finais são preservados com seus bytes e limites próprios.
Referências locais presentes nos pareceres são históricas. O artefato de cada
run e o pacote portátil de evidências acompanham os PNGs originais; nenhuma
captura antiga é reatribuída ao SHA final. `original-artifacts/` no agregado
identifica os nomes das galerias derivadas dos artefatos, não uma pasta deste repo.

A qualificação foi consolidada antes da integração. O resultado e SHA do merge
constam na [PR #1887](https://github.com/gustavomhss/hugr-orchestra/pull/1887).
Aceite visual, tarefas T1/T2, Desktop instalado, performance e ensaios assistivos
mantêm os limites descritos no agregado. Não há release ou deploy nesta rodada.
