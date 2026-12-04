# Evidências do fechamento Desktop

Fonte de produto: `e3c461cf1f5ccd40c8b4980f702664f4dec805a0`. O checkpoint que publica esta pasta acrescenta apenas documentação e evidências.

## Resultados e procedência

- [Qualificação e requests imutáveis](qualification.json).
- [UI: 41 casos aprovados e suas tentativas](ui-result.json).
- [Dois percursos nativos: revisão dos recibos e limites](native-review.json).
- [Tipos e guards nas duas bases](types-guards.json).
- [Composição com dev e identidade dos caminhos R36](integration.json).
- [Baseline negativo da retomada histórica](historical-resume-baseline.json) e [execução original](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47362950587/job/145145063872).
- [Revisão visual legível](VISUAL-REVIEW.md), [dados por imagem](visual-review.json) e [baseline visual](visual-baseline.json).
- [Índice de originais preservados e hashes](saved-records.json).

Os JSONs nativos primários permanecem em [native](native/), incluindo os recibos de operação, hosts, processos e remoção dos temporários. Os manifests visuais são preservados em [visual-manifests](visual-manifests/). Os resultados não certificam o Desktop instalado, o aceite visual do responsável ou as cinco sessões humanas.

## Capturas finais originais

Todas as 20 imagens abaixo foram inspecionadas pelo agente implementador. O root abriu independentemente cinco delas; esses arquivos não são contados novamente. Todas mostram UI de produção com fixtures sintéticas declaradas.

| # | Captura | Decisão |
| --- | --- | --- |
| 1 | [atlas-v2-synthetic-memory-1440-light.png](screenshots/atlas-v2-synthetic-memory-1440-light.png) | VIS-MEM-01 |
| 2 | [atlas-v2-synthetic-memory-checkpoint-1440-dark.png](screenshots/atlas-v2-synthetic-memory-checkpoint-1440-dark.png) | VIS-MEM-01 |
| 3 | [atlas-v2-synthetic-ownership-1440-light.png](screenshots/atlas-v2-synthetic-ownership-1440-light.png) | VIS-OWN-01 |
| 4 | [atlas-v2-synthetic-ownership-390-dark.png](screenshots/atlas-v2-synthetic-ownership-390-dark.png) | VIS-OWN-01 |
| 5 | [atlas-v2-synthetic-activity-materialized-state-action-1440-light.png](screenshots/atlas-v2-synthetic-activity-materialized-state-action-1440-light.png) | VIS-ACT-01, VIS-ACT-OLD |
| 6 | [atlas-v2-synthetic-context-preview-1024-dark.png](screenshots/atlas-v2-synthetic-context-preview-1024-dark.png) | VIS-PRE-01 |
| 7 | [atlas-v2-genesis-expanded-1440.png](screenshots/atlas-v2-genesis-expanded-1440.png) | VIS-LIB-01 |
| 8 | [atlas-v2-genesis-expanded-390.png](screenshots/atlas-v2-genesis-expanded-390.png) | VIS-LIB-01 |
| 9 | [atlas-v2-synthetic-memory-checkpoint-origin-390-light.png](screenshots/atlas-v2-synthetic-memory-checkpoint-origin-390-light.png) | VIS-MEM-01 |
| 10 | [atlas-v2-synthetic-ownership-files-reviewed-1440-light.png](screenshots/atlas-v2-synthetic-ownership-files-reviewed-1440-light.png) | VIS-OWN-01, VIS-PRE-01 |
| 11 | [atlas-v2-synthetic-operation-lookup-retry-restores-confirmed-receipt-1440-light.png](screenshots/atlas-v2-synthetic-operation-lookup-retry-restores-confirmed-receipt-1440-light.png) | VIS-PRE-01, VIS-ACT-01 |
| 12 | [atlas-v2-library-overview-1440.png](screenshots/atlas-v2-library-overview-1440.png) | VIS-LIB-01 |
| 13 | [atlas-v2-library-results-1440.png](screenshots/atlas-v2-library-results-1440.png) | VIS-LIB-01 |
| 14 | [atlas-v2-library-observation-1440.png](screenshots/atlas-v2-library-observation-1440.png) | VIS-LIB-01 |
| 15 | [atlas-v2-library-source-1440.png](screenshots/atlas-v2-library-source-1440.png) | VIS-LIB-01 |
| 16 | [atlas-v2-library-source-390.png](screenshots/atlas-v2-library-source-390.png) | VIS-LIB-01 |
| 17 | [atlas-v2-synthetic-english-default-memory-1440-dark.png](screenshots/atlas-v2-synthetic-english-default-memory-1440-dark.png) | VIS-MEM-01, EN-DEFAULT |
| 18 | [atlas-v2-synthetic-english-default-memory-checkpoint-1440-dark.png](screenshots/atlas-v2-synthetic-english-default-memory-checkpoint-1440-dark.png) | VIS-MEM-01, EN-DEFAULT |
| 19 | [atlas-v2-synthetic-english-default-ownership-preview-1440-dark.png](screenshots/atlas-v2-synthetic-english-default-ownership-preview-1440-dark.png) | VIS-OWN-01, VIS-PRE-01, EN-DEFAULT |
| 20 | [atlas-v2-synthetic-english-default-activity-1440-dark.png](screenshots/atlas-v2-synthetic-english-default-activity-1440-dark.png) | VIS-ACT-01, EN-DEFAULT |

Os 11 originais anteriores estão em [baseline-screenshots](baseline-screenshots/). Seu ZIP de origem e hashes constam em visual-baseline.json. A tabela não afirma inspeção de todas as imagens dos artifacts.

## Limites de medição

Treze capturas têm medidas DOM serializadas e zero overflow/violações no recorte. Sete de Genesis/Biblioteca têm inspeção visual e asserções de jornada, sem geometria por PNG. A fonte em 390 px usa rolagem explícita do teste. Os ZIPs originais tiveram bytes e SHA-256 conferidos, mas não são duplicados integralmente nesta pasta; os originais selecionados e recibos primários preservados estão enumerados em saved-records.json.
