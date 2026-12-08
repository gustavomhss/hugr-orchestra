# Atlas 2.0 — fechamento da qualificação nativa

## Resultado terminal — 2026-12-07 BRT (2026-12-08 UTC)

**9/9 jornadas instaladas aprovadas, aggregate verde, política de assinatura aprovada.**
A [PR #1930](https://github.com/gustavomhss/hugr-orchestra/pull/1930) foi integrada em
`6fd538bb559c0bbb832065f6e5af94dd8026b09c`, árvore `5396ad2ff353af1451ad6f1098348f252cb79a61`, exatamente a árvore do candidato aprovado.
A [execução 47950805426](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426), tentativa 1, contém todos os nove formatos
na mesma identidade congelada, versão 1.18.27, canal beta, política macos-signed.
Catálogo de modelos SHA-256 `b2e9e4b4cfe2c4994807a6f9bbb88dd3aa41e91af1e15e52f52503e76cb0c2fd`.

O [agregado original](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426/artifacts/16121403024) tem SHA-256 externo
`2f64105edf2a9b4d6968de537c27541f0f216d344dc96720d17ce358241d85df`.
Resultado: functionalGates=pass; signingPolicyGates=pass;
platformTrustGates=incomplete-or-limited; independentQualification=pending-independent-review;
published=false. A autorização de revisão individual não substitui aprovação independente.
A campanha funcional nativa está concluída; não há publicação nem certificação global.

## Identidades dos instaladores

Os hashes abaixo são os hashes dos **instaladores originais** observados nos recibos,
não dos ZIPs externos de transporte. Cada arquivo de evidências e candidato pertence
à mesma tentativa. Os links são artefatos temporários do GitHub Actions; faça download
antes da expiração da retenção. Não se trata de links de release.

| Formato | Candidato | Evidência | Funcional | Confiança | Bytes | SHA-256 do instalador |
| --- | --- | --- | --- | --- | ---: | --- |
| darwin-x64-dmg | [16120003234](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426/artifacts/16120003234) | [16121370182](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426/artifacts/16121370182) | PASS | verified | 308808766 | `e67f5ede8ec893cc3cd1a8da5cf4121b8e2fce96c674f946c9b20c9440f0aaf3` |
| darwin-x64-zip | [16119488894](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426/artifacts/16119488894) | [16120580881](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426/artifacts/16120580881) | PASS | verified | 308239411 | `e253561b8e49697b541e158275b0374bc1735f7b4a79750160fce8f125c41534` |
| darwin-arm64-dmg | [16119174120](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426/artifacts/16119174120) | [16119462933](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426/artifacts/16119462933) | PASS | verified | 295386356 | `f04ed3340b19f621c62d6f2e521cdb10bea8ef61271ddb317a4c7e483602d867` |
| darwin-arm64-zip | [16118568831](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426/artifacts/16118568831) | [16118759817](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426/artifacts/16118759817) | PASS | verified | 294689124 | `6fcc8d8f99cfbe10edf0ed05ce76bd61ef24f8650f0e05a492fe38de42e095ce` |
| win32-x64-nsis | [16118923484](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426/artifacts/16118923484) | [16119249026](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426/artifacts/16119249026) | PASS | unsigned | 340706155 | `adbe3ffa42b75afbde3d24d499cf2265a34dbc76cfdb1d25c36fc5bc98170380` |
| win32-arm64-nsis | [16120451216](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426/artifacts/16120451216) | [16120083955](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426/artifacts/16120083955) | PASS | unsigned | 340742887 | `c9e8548a9bd4d5926d34321b6a5adec7e2adf8647eaa7f96d30294ffae48e1c7` |
| linux-x64-AppImage | [16117409460](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426/artifacts/16117409460) | [16119289218](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426/artifacts/16119289218) | PASS | not-applicable | 330052727 | `ed619d1eab0385df8aefdd0f908d1f3d75360b8197956fc90d4305710b86a05e` |
| linux-x64-deb | [16118193218](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426/artifacts/16118193218) | [16118592972](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426/artifacts/16118592972) | PASS | not-applicable | 265222600 | `490123d379fe2f8d908e1092e8ef5fdebde7b1bd8533d7e944cc2e546c758776` |
| linux-x64-rpm | [16119565680](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426/artifacts/16119565680) | [16120205323](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47950805426/artifacts/16120205323) | PASS | not-applicable | 235287217 | `b70f67cfa0e27365ef4578f93079584946db16b006a7c61fe00fa1c05ff6b5a3` |

## Auditoria dos recibos originais

A revisão de fechamento baixou o agregado e os nove ZIPs de evidência; calculou e comparou
os dez SHA-256 externos com os valores da API de artefatos. Para cada célula, comparou o
CELL-RESULT.json ao agregado, verificou os hashes e comprimentos dos três recibos
(CELL-RESULT, INSTALL-RECEIPT e journey), a identidade do candidato, inventário instalado,
recibos de instalação/confiança/build e manifesto. Conferiu todos os **621 arquivos** (69 por
jornada) enumerados em journey.artifacts, sem faltas nem divergências. Os instaladores de
centenas de MB não foram baixados novamente para esta auditoria: os hashes de suas
identidades vêm dos recibos originais de build/instalação vinculados e verificados no CI.

As nove jornadas terminaram com completed=true, step=completed, nenhum erro de página,
nenhuma falha de cleanup, zero retries automáticos de jornada e nenhuma resposta sintética.
As nove abriram o pacote real descartável @atlas/contracts, prepararam e indexaram código,
admitiram o fato T2 declarado, abriram src/status.ts no Mapa e Lista, leram o fato e as
fontes, fecharam normalmente e reabriram a mesma instalação/perfil. Os recibos registram
mesmo catálogo/manifesto/fato/fonte e mesmos bytes do store; os dois inventários originais
do store após fechamento e reabertura são iguais. Nenhuma inferência autônoma de modelo
ou ratificação humana foi comprovada por esse fato declarado.

### Geometria e clique reais

| Formato | Viewport CSS | Zoom inicial | Fit público para alvo distante (zoom observado) |
| --- | --- | --- | ---: |
| darwin-x64-dmg | 1280×800 | 100% | 0.3870 |
| darwin-x64-zip | 1280×800 | 100% | 0.3870 |
| darwin-arm64-dmg | 1024×684 | 100% | 0.2679 |
| darwin-arm64-zip | 1024×684 | 100% | 0.2679 |
| win32-x64-nsis | 1024×728 | 100% | 0.3131 |
| win32-arm64-nsis | 1024×720 | 100% | 0.3049 |
| linux-x64-AppImage | 1280×800 | 100% | 0.3870 |
| linux-x64-deb | 1280×800 | 100% | 0.3870 |
| linux-x64-rpm | 1280×800 | 100% | 0.3870 |

Cada recibo inicial registra um cartão completo exposto a 100%. Nos nove ambientes o alvo
distante foi alcançado pelo Fit graph público. O teste exigiu o cartão src/status.ts
exposto, realizou clique real e abriu o inspetor desse arquivo. Os eventos originais
pointerdown, pointerup e click são trusted, identificam src/status.ts, conservam a
mesma câmera durante a ativação e têm scroll nativo x=0/y=0. O zoom de overview é
explícito, não uma redução automática do tamanho inicial de leitura.
A qualificação não promete que todos os cartões de um grafo denso são simultaneamente
legíveis a 100% ou que toda geometria possível está coberta.

## Histórico negativo e correções

- [47928525616](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47928525616): 6/9; os dois formatos
  Apple Silicon e Windows ARM64 falharam ao abrir o inspetor; assinatura aprovada.
- [PR #1929](https://github.com/gustavomhss/hugr-orchestra/pull/1929): reproduziu deslocamento de câmera de
  223 px entre pressionar/soltar e corrigiu a corrida de foco. A rodada browser passou
  25/25 e assistiva 7/7; isso não solucionou a falha instalada de enquadramento.
- [47942059445](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47942059445): 6/9 novamente.
  Agregado original 16116758057 (SHA-256
  `23ba47fa7c9c28866439bf1f27ae2d897bd17e66f2398114fdc0195f3dc26d21`),
  negativos 16116452937, 16116512686 e 16118040559.
- [47949316299](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47949316299): topologia observada
  transcrita em fixture sintético, negativo confirmado em 1024×684: nenhum cartão completo
  exposto. O caso 1024×720 passou; não se trata de reprodução exata do Windows nativo.
- [PR #1930](https://github.com/gustavomhss/hugr-orchestra/pull/1930): entrada em região grande começa em
  cartão real sem alterar layout, escala de leitura ou identidade. Instrumento registra
  hit, câmera, scroll e eventos originais e navega por Fit público, sem clique forçado.
  [30/30 casos de mapa e leitor](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47949504991),
  [7/7 assistivos e tipos](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47949628896) e guards
  aprovados. A nova matriz 47950805426 é a única que qualifica a entrega final; nenhum
  resultado anterior foi transplantado ou reclassificado.

## Limites e encerramento

Mac Intel e Apple Silicon: assinatura verificada nos quatro formatos. Windows x64/ARM64:
avaliação funcional sem assinatura conforme decisão do responsável; não qualifica
SmartScreen ou confiança de distribuição assinada. Linux: assinatura de plataforma não
aplicável ao contrato. Não houve promoção de release, alteração de feeds nem instalação
na máquina do responsável.

O recorte nativo usa o pacote real descartável, não o monorepo inteiro ou acervo Genesis
ao vivo; verifica um ciclo de fechamento/reabertura, não upgrades, recuperação após
crash, longa duração ou todos os fluxos do produto. C05 e engenharia de performance
permanecem encerrados, performance NOT_CERTIFIED conforme decisão anterior; não são
reabertos pelo fechamento funcional. Os resultados de UX integrados anteriores mantêm
as próprias fontes, amostras e limites. Este registro documental não muda os bytes do
produto qualificado; a identidade de entrega continua sendo o commit e árvore acima.
