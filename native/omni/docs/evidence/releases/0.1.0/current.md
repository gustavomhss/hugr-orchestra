# Omni 0.1.0 · publicação confirmada e decisão de desempenho

Em 16/12/2026 o titular retirou o K4 dos bloqueios **somente para os nove
arquivos da 0.1.0** identificados no [lock](scoped-release-lock.json).
O [resultado técnico](https://github.com/gustavomhss/hugr-orchestra/blob/7f505889e9254c5697fb04df1e81bb4c64b6d046/native/omni/docs/evidence/qualification-2026-12-03/runs/02fc3df5/closure/README.md)
continua inconclusivo. A margem e a medição oficial não ocorreram. Esta decisão
substitui o bloqueio registrado no fechamento da campanha. Preserva os limites,
os controles e todos os demais requisitos. Não se estende a outros artefatos,
versões ou revisões e não autoriza executar o publisher.

## Distribuição

O npm recebeu os oito pacotes nativos em 04/12/2026, entre 23h48 e 23h52 UTC,
e o [principal](https://registry.npmjs.org/hugr-omni/0.1.0) às 23h56 UTC.
Os [registros da consulta pública](registry-2026-12-16.json) incluem os horários,
as URLs dos arquivos e os hashes. Cada um dos nove tarballs baixados em 16/12
tem o tamanho e o SHA-256 exatos do lock
`38de83d447d52c5dd93d2a886ecc893ed9af4eea4e757d9b4c6bf0a568d82c75`.
Todos indicavam 0.1.0 em latest. O estado anterior no lock descreve o momento
do congelamento. Preservar o documento original e não repetir o envio.

- [Staging dos nativos](https://github.com/gustavomhss/hugr-fabric/actions/runs/47449239612)
  e [do principal](https://github.com/gustavomhss/hugr-fabric/actions/runs/47450227914).
  Os nomes históricos do espelho foram preservados nos pacotes. A URL antiga do
  repositório no GitHub agora redireciona para hugr-fabric.
- [Instalação limpa do npm](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47450615176)
  aprovada em Node 22.23.5 sobre Linux x64 glibc. Os sete nativos inalterados
  conservam a cobertura K9 com o principal anterior descrita no lock.
- A [tag canônica omni-v0.1.0](https://github.com/gustavomhss/hugr-orchestra/tree/omni-v0.1.0/native/omni)
  aponta para 61755cf0984f176c8bb9e10f14612fa8022dcaff. A [tag v0.1.0 do espelho](https://github.com/gustavomhss/hugr-fabric/tree/v0.1.0)
  aponta para 9426a558e08811a8213575de7a93911826c782ae. A subárvore canônica e a
  raiz do espelho são 21266ff8d3ef4b30dc267f42b8da54e4d1ea5678. O trailer
  Orchestra-Commit identifica o mesmo commit canônico. [Sincronização](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47451730549).

## Acompanhamento pós-publicação

- O [CI da tag](https://github.com/gustavomhss/hugr-fabric/actions/runs/47452051843)
  terminou cancelado. A verificação de imports no Linux e a leitura da listagem de
  tar no Windows falharam. O Mac ficou sem runner. Preservar esse histórico. As
  [provas de correção](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48931442447)
  e o [QA do Windows ARM64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48937196878)
  pertencem a revisões posteriores. A fonte canônica reconhece o módulo de nomes
  no Linux, usa macOS 15, trata as quebras de linha do tar do Windows e executa
  o QA no Windows ARM64 com PowerShell. Os exemplos de instalação de npm, Bun e
  Deno dos dois READMEs passaram a integrar a verificação em projetos temporários.
  Eles especificam a versão 0.1.0 e não recertificam os arquivos da tag.
- [Otimização futura #2048](https://github.com/gustavomhss/hugr-orchestra/issues/2048).
  Priorizar a primeira chamada no Windows em processo novo. O piloto do Lean
  mediu +25,85 ms na mediana x64 e +35,06 ms na ARM64. A decisão não constitui
  garantia de desempenho nem altera a evidência das demais plataformas.
