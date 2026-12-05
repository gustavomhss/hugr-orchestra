# Atlas — fechamento da matriz nativa de capturas

A fonte9 `fbda53ccbaa9fcb027e3f896c766ff9e426f5b82` passou 23/23 no mapa, 21/21 nos fluxos e 2/2 gates de tipos. No grupo de captura,11/12 passaram; o caso nativo completou as quatro variantes 1440/1024 × claro/escuro, incluindo retorno de foco, preservação da rolagem e consulta. A falha ocorreu depois, no fechamento do registro: `captures.length` ainda esperava 12, embora quatro novas capturas de leitura retomada elevassem o total para 16.

O coordenador acrescentara as quatro imagens e não havia atualizado essa conferência. A fonte10 `255fbe129b7bb2d42b3861f805210ea00866fde0` corrige somente o spec. A assertion agora exige exatamente os 16 nomes de arquivo: exploração, responsabilidades, leitura retomada e resposta de consulta em cada uma das quatro variantes. Isso também rejeita faltas, duplicações ou nomes indevidos. A produção é byte a byte igual à fonte9.

O grupo de 12 cenários de captura e o typecheck E2E são reexecutados para obter o resultado formal. O estado final consta em qualification-final.json. Esta nota histórica não antecipa aprovação.
