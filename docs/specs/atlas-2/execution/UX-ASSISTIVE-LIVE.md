# Atlas — qualificação assistiva das jornadas

**6 de dezembro de 2026 · Pacote autorizado após o aceite visual e o encerramento de K1.**

## Escopo e critério registrado antes da execução

Fonte inicial: `a046b53a1b6ddb56085bf7e16262dbfed2abaa99` (`dev`, PR #1889 integrada).
Este pacote fecha a lacuna assistiva explicitada em `UX-NAVIGATION-PLAN.md` e
`UX-EXPERIENCE-IMPLEMENTATION.md`. A–F, o aceite visual do responsável, T1/T2
(4/5 cada) e K1 (5/5) permanecem registrados em seus estudos originais.

Não é uma nova rodada cronometrada nem um estudo com participantes humanos.
Não altera os resultados originais, a fonte histórica `UX-IMPLEMENTATION.md`,
o encerramento de performance, a aplicação instalada ou uma release.

| Caso | Ação e resultado exigido | Evidência própria |
| --- | --- | --- |
| Z200 / Z400 | Zoom nativo do Chromium em 200% e 400%; buscar código, ler objeto, abrir fato/fonte/arquivo atual e retornar à mesma afirmação, com controles alcançáveis e texto de leitura sem corte horizontal. | `chrome.tabs.getZoom`/settings, viewport efetivo, DPR, identidade da URL, foco e PNGs sem alteração cosmética. |
| S1440 / S390 | Aumentar simultaneamente entrelinha, espaço de parágrafo, letras e palavras; percorrer o leitor e a cadeia de fontes preservando texto e ações. | Valores computados, retângulos de texto/contêineres, identidade, ações e PNGs nas larguras declaradas. |
| M | Preferência de movimento reduzido ativa antes da interação; abrir/fechar leitura e usar a câmera sem movimento animado não essencial. | Eventos e propriedades reais de animação/transição, preferência computada e capturas com animações permitidas. |
| T | Toque abre o objeto correto; arrasto com um contato move o mapa; pinça com dois contatos amplia a página sem trocar a identidade; retorno continua disponível. | Entrada de toque confiável via Chromium CDP, eventos de ponteiro, câmera e `visualViewport.scale`. É emulação de entrada, não aparelho físico. |
| R | Orca real anuncia identidade, função do controle, mudança de contexto, arquivo atual e retorno. | Entrada pelo sistema/AT-SPI, log original do Orca com backend Speech Dispatcher ativo e falas efetivamente encaminhadas ao sintetizador. Snapshot ARIA sozinho não aprova o caso. |

Os cenários usam a aplicação compilada para produção com o backend sintético já
declarado pela fixture existente. Nenhuma leitura neste pacote certifica indexação
nativa, verificação de fatos, entrega a agente ou funcionamento da versão Desktop
instalada. Não há nova exigência de recrutamento humano.

Execução exclusivamente em GitHub Actions Linux; um worker, uma repetição, zero
retry de teste. O teste não usa CSS zoom, escala de dispositivo ou viewport estreito
como substituto do zoom nativo. As falhas originais permanecem no histórico e nos
artefatos; uma mudança do instrumento será identificada separadamente de correção
do produto. Fatos/fonte/retorno devem conservar IDs e não emitir POST de preparação.

## Estado da execução

Instrumentação em preparação. **Nenhum dos casos acima está aprovado por este
registro inicial.** Os resultados, fontes exatas e limites serão acrescentados após
a execução e revisão dos artefatos originais.

## Referências para o instrumento

- [Playwright: Chrome extensions](https://playwright.dev/docs/chrome-extensions)
  e [Chrome tabs API](https://developer.chrome.com/docs/extensions/reference/api/tabs):
  contexto persistente e zoom nativo da aba.
- [W3C: Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) e
  [Resize Text](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html):
  ampliação, leitura a 320 CSS px e exceção limitada para mapas bidimensionais.
- [W3C: Text Spacing](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html):
  entrelinha 1,5; parágrafos 2 em; letras 0,12 em; palavras 0,16 em.
- [W3C: Animation from Interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html)
  e [Pointer Events](https://www.w3.org/TR/pointerevents3/#the-touch-action-css-property).
- [Orca: debugging](https://orca.gnome.org/debugging): registro de eventos e saída
  do leitor. O instrumento também exige evidência do backend de fala ativo.

Esses casos dirigidos não constituem certificação geral de conformidade WCAG.
