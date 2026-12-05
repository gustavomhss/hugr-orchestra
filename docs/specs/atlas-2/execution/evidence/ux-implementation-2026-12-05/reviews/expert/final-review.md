# Atlas — fechamento do perfil de uso experiente

## Decisão

**Perfil encerrado, sem achado aberto dentro do recorte revisado.** A Lista estreita mostra a direção completa, a Lista desktop mantém linhas independentes e a preparação não provoca a colisão entre câmera e rodapé observada na primeira rodada.

Status: **PROFILE_REVIEW_COMPLETE_NO_OPEN_FINDINGS**.

Este é o fechamento da revisão de simplicidade, eficiência de investigação e composição visual. **O gate global permanece pendente. O aceite visual do usuário não foi concedido.**

## Evidência final examinada

Pessoalmente reabri os três PNGs originais solicitados, sem repetir as demais capturas. Recalculei seus SHA-256 e confirmei correspondência com a galeria. Os três arquivos são idênticos aos da fonte 4 já examinados.

- Fonte renderizada: `5a513fc571517df5f698f7c585bfb85d8ddd620a`.
- Execução: **47562972043**.
- Snapshot: `88cc86acafed3e88eaf83d4605dde4a15c4f048a`.
- Galeria: `evidence/ui-flow-round-4-gallery.json`.
- Resultado do grupo: **18 passaram / 3 falharam**.
- Continuidade: **14 passaram**, conforme o coordenador. Os casos específicos de consulta e A/B/C estão `expected` na galeria.

| PNG original pessoalmente visto | SHA-256 | Resultado do teste pai |
|---|---|---|
| `atlas-v2-synthetic-compact-comparative-list-390-light.png` | `f2c35b7ffe272fbc61290368fc4c89547add0cc9f26b08fef9d9c407a3e9c148` | `unexpected` |
| `atlas-v2-synthetic-compact-comparative-list-1440-light.png` | `4badfa7a2fc2f5758f484f30c904632e6b7af9629a294cafd4ba16c6faa408ea` | `unexpected` |
| `atlas-v2-synthetic-continuity-preview-a-target-b-read-c-1440-light.png` | `87f46ac73a475723bcf46237b2c644278b36f6c17d4df976e38edd7da762435a` | `expected` |

As duas imagens da Lista pertencem a testes pais que terminaram em `unexpected`. Elas confirmam seus estados visuais, mas não comprovam o sucesso dos respectivos percursos completos.

## Fechamento dos achados

### EXP-01 — direção cortada no rodapé da Lista estreita

**Fechado por inspeção visual da fonte 5.** Em 390 px, “Consumidor → dependência” cabe inteiro. Contagens e cobertura ocupam linhas próprias, sem recorte à esquerda. Não há necessidade de ajuste adicional desse rodapé.

### EXP-02 — singular da profundidade

**Fechado por implementação e teste remoto existente.** O parecer da rodada 3 registra as traduções singular/plural e a chamada de `language.plural`. O caso de continuidade da consulta, que contém a asserção exata “Até 1 relação”, está `expected` nesta execução.

A captura do retorno da consulta não foi reaberta nesta rodada; sua posição é no resultado, abaixo do seletor. Portanto, o fechamento não é descrito como observação visual da frase. Não é necessário criar outra captura apenas para essa correção textual.

### Sobreposição de linhas da Lista

**Ausente na composição final de 1440 px.** `v2`, `atlas-route.ts` e `atlas.tsx` mantêm linhas distintas. A seção “Consumidores” começa depois da linha de `atlas.tsx`. Os campos de nome, finalidade e metadados apoiam a comparação entre objetos.

### FC-01 — extensão ao painel de preparação

**Ausente na composição final de 1440 px com preparação aberta.** Os controles de câmera ficam acima do rodapé de direção, contagens e cobertura. “Ajustar mapa à tela” continua visível e separado do rodapé.

### Clareza da prévia, próximo alvo e leitura

A prévia de `atlas` aparece na ação de continuação e no painel; `atlas-route.ts` é identificado como próximo alvo; `atlas.tsx` mantém seleção própria no mapa. A composição distingue os papéis sem exigir que o usuário infira que mudar o alvo recria a prévia.

### Densidade móvel

OBS-01 permanece uma observação sem bloqueio: o contexto da Lista consome uma parte grande da altura inicial em 390 px. As linhas legíveis e a apresentação consistente de metadados sustentam o uso dessa composição. Não há evidência de tarefa humana que justifique transformar essa preferência de densidade em nova exigência.

## Limites do fechamento

O coordenador informou que a fonte 6 mantém o produto da fonte 5 e muda apenas um teste C1. Uma alteração futura no retorno ao acionador não está representada nestes PNGs. Este parecer identifica a fonte efetivamente vista e não atribui capturas a uma fonte ainda não renderizada.

As falhas remanescentes do grupo, descritas pelo coordenador como foco em responsabilidades e retorno nativo após pan, continuam no gate global. Seu tratamento e a confirmação funcional correspondente ficam fora deste fechamento visual.

Não executei runtime, navegador ou testes locais; não alterei produto nem testes; não fiz tarefas humanas cronometradas. Nenhuma evidência adicional é necessária para fechar os achados deste perfil. O relatório detalhado anterior permanece em `round-3-review.md/json`; os metadados finais estão em `final-review.json`.

