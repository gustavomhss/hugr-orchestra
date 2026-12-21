# Matriz comparativa dos 36 achados — C3 / C6

**Compilação documental concluída.** Classificações dos mesmos cinco autores; não constitui sexto perfil, novo parecer do compilador ou aceite.

O planejamento original permanece em `matrix.plan.original.json`. Cada achado mantém um único grupo primário. C5 foi uma etapa intermediária de qualificação falha e não recebeu pareceres dos perfis.

| Achado | Perfil | Severidade original | Grupo primário | Relacionados | C3 | C6 |
| --- | --- | --- | --- | --- | --- | --- |
| P01-F01 | P01 | alta | M01 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P01-F02 | P01 | alta | M02 | M09 | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P01-F03 | P01 | alta | M03 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P01-F04 | P01 | média | M13 | M08 | PARTIALLY_RESOLVED | RESOLVED_IN_SAMPLE |
| P01-F05 | P01 | média | M05 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P01-F06 | P01 | média | M03 | — | PARTIALLY_RESOLVED | RESOLVED_IN_SAMPLE |
| P01-F07 | P01 | média | M04 | — | PARTIALLY_RESOLVED | RESOLVED_IN_SAMPLE |
| P02-F01 | P02 | alta | M01 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P02-F02 | P02 | alta | M02 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P02-F03 | P02 | média | M06 | M10 | PARTIALLY_RESOLVED | RESOLVED_IN_SAMPLE |
| P02-F04 | P02 | média | M07 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P02-F05 | P02 | média | M03 | — | PARTIALLY_RESOLVED | RESOLVED_IN_SAMPLE |
| P02-F06 | P02 | média | M04 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P02-F07 | P02 | baixa | M05 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P03-F01 | P03 | alta | M01 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P03-F02 | P03 | alta | M02 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P03-F03 | P03 | média | M04 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P03-F04 | P03 | média | M09 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P03-F05 | P03 | média | M05 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P03-F06 | P03 | média | M07 | M08 | PARTIALLY_RESOLVED | RESOLVED_IN_SAMPLE |
| P04-F01 | P04 | alta | M03 | — | PARTIALLY_RESOLVED | RESOLVED_IN_SAMPLE |
| P04-F02 | P04 | média | M08 | M07 | PARTIALLY_RESOLVED | RESOLVED_IN_SAMPLE |
| P04-F03 | P04 | média | M08 | — | PARTIALLY_RESOLVED | RESOLVED_IN_SAMPLE |
| P04-F04 | P04 | média | M04 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P04-F05 | P04 | média | M10 | — | PARTIALLY_RESOLVED | RESOLVED_IN_SAMPLE |
| P04-F06 | P04 | média | M11 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P04-F08 | P04 | média | M15 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P04-F07 | P04 | baixa | M06 | M07 | PARTIALLY_RESOLVED | RESOLVED_IN_SAMPLE |
| P05-F01 | P05 | alta | M01 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P05-F02 | P05 | alta | M02 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P05-F03 | P05 | média | M12 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P05-F04 | P05 | média | M05 | M03 | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P05-F05 | P05 | média | M03 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P05-F06 | P05 | média | M14 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P05-F07 | P05 | média | M04 | — | RESOLVED_IN_SAMPLE | RESOLVED_IN_SAMPLE |
| P05-F08 | P05 | baixa | M13 | M11 | PARTIALLY_RESOLVED | RESOLVED_IN_SAMPLE |

## Resultado por perfil original

| Perfil original | Achados | C3: resolvidos / parciais | C6: resolvidos / parciais / outros | PNGs abertos pelo autor |
| --- | --- | --- | --- | --- |
| P01 — Negócio | 7 | 4 / 3 | 7 / 0 / 0 | 32 |
| P02 — Desenvolvedor | 7 | 5 / 2 | 7 / 0 / 0 | 33 |
| P03 — Liderança técnica | 6 | 5 / 1 | 6 / 0 / 0 | 23 |
| P04 — Acessibilidade | 8 | 3 / 5 | 8 / 0 / 0 | 43 |
| P05 — Internacional | 8 | 7 / 1 | 8 / 0 / 0 | 36 |


## Quinze grupos, sem recontar achados

| Grupo | Título original | Achados primários | C3 | C6 |
| --- | --- | --- | --- | --- |
| M01 | Finalidade funcional separada da autoridade da evidência | P01-F01, P02-F01, P03-F01, P05-F01 | {"RESOLVED_IN_SAMPLE": 4} | {"RESOLVED_IN_SAMPLE": 4} |
| M02 | Ligação da seção ao código que a implementa | P01-F02, P02-F02, P03-F02, P05-F02 | {"RESOLVED_IN_SAMPLE": 4} | {"RESOLVED_IN_SAMPLE": 4} |
| M03 | Identidade e destino conferíveis junto à ação | P01-F03, P01-F06, P02-F05, P04-F01, P05-F05 | {"RESOLVED_IN_SAMPLE": 2, "PARTIALLY_RESOLVED": 3} | {"RESOLVED_IN_SAMPLE": 5} |
| M04 | Motivo visível e recuperação coerente com o resultado | P01-F07, P02-F06, P03-F03, P04-F04, P05-F07 | {"PARTIALLY_RESOLVED": 1, "RESOLVED_IN_SAMPLE": 4} | {"RESOLVED_IN_SAMPLE": 5} |
| M05 | Verbos de memória anunciam a prévia e a etapa seguinte | P01-F05, P02-F07, P03-F05, P05-F04 | {"RESOLVED_IN_SAMPLE": 4} | {"RESOLVED_IN_SAMPLE": 4} |
| M06 | Lista comparável e nomes preservados no mapa | P02-F03, P04-F07 | {"PARTIALLY_RESOLVED": 2} | {"RESOLVED_IN_SAMPLE": 2} |
| M07 | Leitura ampla da fonte com evidência antes dos detalhes | P02-F04, P03-F06 | {"RESOLVED_IN_SAMPLE": 1, "PARTIALLY_RESOLVED": 1} | {"RESOLVED_IN_SAMPLE": 2} |
| M08 | Metadados de confiança e identidades completas legíveis | P04-F02, P04-F03 | {"PARTIALLY_RESOLVED": 2} | {"RESOLVED_IN_SAMPLE": 2} |
| M09 | Cobertura limita explicitamente os totais conhecidos | P03-F04 | {"RESOLVED_IN_SAMPLE": 1} | {"RESOLVED_IN_SAMPLE": 1} |
| M10 | Primeira evidência e próxima ação no viewport estreito | P04-F05 | {"PARTIALLY_RESOLVED": 1} | {"RESOLVED_IN_SAMPLE": 1} |
| M11 | Vazio filtrado e filtros reconhecíveis em Atividade | P04-F06 | {"RESOLVED_IN_SAMPLE": 1} | {"RESOLVED_IN_SAMPLE": 1} |
| M12 | Idioma da interface distinto do idioma da fonte | P05-F03 | {"RESOLVED_IN_SAMPLE": 1} | {"RESOLVED_IN_SAMPLE": 1} |
| M13 | Vocabulário de tarefa e confiança em linguagem comum | P01-F04, P05-F08 | {"PARTIALLY_RESOLVED": 2} | {"RESOLVED_IN_SAMPLE": 2} |
| M14 | Atividade encontrável e vinculada à memória | P05-F06 | {"RESOLVED_IN_SAMPLE": 1} | {"RESOLVED_IN_SAMPLE": 1} |
| M15 | Evidência interativa de teclado, foco e ampliação | P04-F08 | {"RESOLVED_IN_SAMPLE": 1} | {"RESOLVED_IN_SAMPLE": 1} |

## Pareceres e limites

Observações, evidências, resíduos e limites de cada autor são preservados integralmente em `reviews/c3/P01..P05` e `reviews/c6/P01..P05`. O compilador não encerra por conta própria critérios do planejamento. A aprovação automatizada não altera as classificações visuais.

T1/T2: NOT_VERIFIABLE; sucesso e tempo individual null. Meta mantida: objeto/evidência corretos, pelo menos 4/5 agentes por tarefa em até 240s, sem orientação. A revisão estática informada não mede esse desempenho. USER_REJECTED / OPEN; global NOT_GRANTED. C05 CLOSED; performance CLOSED / NOT_CERTIFIED; 2s PENDING_ACCEPTANCE. Sem release ou deploy.
