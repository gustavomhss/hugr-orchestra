# Atlas — revisão metodológica da avaliação de primeiro uso

**Data:** 4 de dezembro de 2026.
**Veredito final:** **qualidade metodológica aceita com limites documentados**. As três correções de enquadramento foram aplicadas e conferidas na cópia canônica. Nenhum outro erro material foi encontrado. Este veredito não é `PASS_UX`, aceite visual ou aceite humano.

## 1. Alcance e independência

Foram lidos o relatório Markdown, seu JSON, a impressão inicial congelada e o inventário de evidências. A conferência comparou os oito achados entre os formatos e os 32 registros de imagem com o inventário. Abri os originais **E01, E08, E11, E13, E14 e E20**, escolhidos para conferir as alegações de maior consequência e a descrição do estado vazio.

O revisor metodológico tem contexto técnico anterior do Atlas. Portanto, não reivindica um olhar humano ingênuo e não substitui a leitura independente do avaliador por explicações da implementação. Não foram executados navegação, cliques, testes de produto, builds, typecheck ou coleta com participantes.

## 2. Consistência e sustentação

| Item | Resultado da conferência |
| --- | --- |
| Achados | Oito IDs, AT-01 a AT-08, sem divergência entre Markdown e JSON nos títulos, severidades, prioridades e textos de esperado, observado, interpretação, impacto, recomendação e questão de validação. |
| Jornadas | Doze IDs, J01 a J12, com referências de evidência válidas. São tarefas propostas, não doze tarefas executadas. |
| Evidências | 32 IDs; caminhos existentes, dimensões e hashes reportados iguais ao inventário. 27 imagens de 1440 × 900, uma de 1024 × 900 e quatro de 390 × 900. |
| Severidade | Sete S2 moderados e um S1 baixo. Prioridades: cinco P1 e três P2. **S1 não significa P1**; não há S3/S4 atribuído nem bloqueio funcional demonstrado. |
| Métricas humanas | Não foram encontrados tempos, taxas de sucesso, número de cliques ou pontuações de acessibilidade inventados. Critérios de validação aparecem como propostas futuras. |
| Recomendações | Limitadas a decisões existentes; descrevem ação e critério verificável. Quando dependem de comportamento não observado, pedem confirmação do contrato real em vez de inventá-lo. |

As imagens examinadas sustentam os indícios usados. Em E01, o convite por propósito/pergunta/tela convive com o campo “Encontrar código...”. Em E11, T1/Governante, ADVISORY e “Sem prova registrada” coexistem visivelmente. Em E14, o alvo de diretório difere do arquivo em detalhe, há ação explícita para adotá-lo como alvo e aparecem “4 fatos” e “Fatos 5”. Em E20, o estado não confirmado e o botão de reconciliação são visíveis. E08 e E13 sustentam a descrição do vazio e da prévia.

O relatório distingue corretamente esses fatos visuais de suas consequências hipotéticas. **Não conclui que as contagens estejam erradas, que identidades sejam misturadas, que uma operação seja duplicada ou que uma entrega tenha ocorrido.** A gravidade adotada é proporcional a essa evidência. Não se recomenda mudar severidades ou conclusões para acomodar expectativas do responsável.

## 3. Correções de coordenação antes da entrega canônica

### MR-01 — E01 não é uma entrada natural observada

O texto chama E01/E30 repetidamente de “página inicial” e enquadra AT-01 como “entrada principal”. O método, contudo, escolheu E01 como tela geral para iniciar a leitura; não observou a rota natural de entrada.

**Correção:** identificar E01 como **visão geral/de orientação escolhida para a avaliação**, declarar explicitamente que a entrada natural não foi navegada e limitar as conclusões à superfície observada. Preservar a impressão fria original como registro histórico; a nota posterior é coordenação, não uma descoberta retroativa do avaliador.

A coordenação relatou separadamente que o link nu do Atlas leva à Biblioteca e que a orientação fica em Ferramentas. Essa informação de implementação não foi reverificada nesta revisão e deve permanecer como contraponto separado, sem substituir os indícios visuais ou orientar retrospectivamente a primeira impressão.

### MR-02 — Evitar transformar nome de exibição em identidade estável

J03, AT-06 e a descrição de E08 usam o nome de exibição de um seat da fixture como nome do ator.

**Correção:** usar **“agente selecionado em E08”**, ou role/id verificado quando houver. Não inferir um ID que a imagem não mostra e não introduzir novo nome de exibição fixo na documentação. A evidência original permanece intacta; o ajuste alcança também os campos correspondentes do JSON.

### MR-03 — Preservar o protocolo humano existente

O plano proposto menciona 6–8 participantes e seis cenários. Ele já diz corretamente que não houve execução e que isso não é um novo gate; porém, omite o estado e o protocolo de aceite existentes.

**Correção:** manter **AT2-UX-FIND em 0/5**: **duas tarefas, cinco pessoas, pelo menos quatro sucessos de cinco por tarefa em até 240 segundos, sem orientação e com objeto/evidência corretos**. Os seis cenários podem permanecer somente como perguntas exploratórias opcionais. Retirar a amostra concorrente de 6–8 e não transformá-los em seis testes obrigatórios, novo recrutamento ou novos gates.

Essas três adaptações devem ser registradas como coordenação posterior. Não representam revisão da primeira impressão nem alteração dos achados para justificar o trabalho anterior.

## 4. Limites do veredito

Esta é uma revisão de qualidade metodológica, não uma nova auditoria completa das 353 imagens disponíveis. Seis originais foram reabertos; os 32 registros de metadados foram conferidos. As capturas curadas de CI/fixtures permitem examinar texto e composição, mas não demonstram interação, foco por teclado, persistência, autorização ou efeitos reais das ações. Não substituem observação do Desktop instalado nem pessoas usando o produto.

Não se acrescenta aceite humano, pontuação de qualidade ou rótulo de excelência. O roteiro humano continua pendente, e as propostas exploratórias não ampliam o contrato de aceite.

## 5. Encaminhamento

**Os três ajustes editoriais acordados são suficientes. Não foram encontrados outros erros materiais.** Após sua incorporação coordenada em Markdown e JSON, o relatório pode ser entregue como inspeção independente de capturas, com prioridades de trabalho e hipóteses para validação — sem apresentar essas hipóteses como defeitos funcionais confirmados ou desempenho humano medido.

O recibo estruturado e os hashes dos arquivos lidos estão em [method-review.json](method-review.json). Nenhum arquivo do produto foi alterado por esta revisão.

## 6. Conferência da cópia canônica — concluída

A cópia em `atlas-first-use/docs/specs/atlas-2/execution/UX-FIRST-USE.md` e seu `evidence/first-use/review.json` incorpora as três adaptações. A nota inicial atribui-as à coordenação; `publication.json` registra alterações e hashes dos originais. Foram confirmados os mesmos oito IDs, severidades e prioridades, as mesmas doze tarefas e os mesmos 32 IDs de evidência.

A entrada natural não observada está explícita, o nome de exibição foi retirado e o protocolo AT2-UX-FIND permanece em 0/5, com cinco pessoas e duas tarefas; a amostra concorrente de 6–8 foi removida e os cenários não criam gates. A comparação da impressão fria encontrou **somente a linha do caminho do PNG normalizada**: texto, hipóteses e dúvidas originais foram preservados.

**MR-01, MR-02 e MR-03: aplicados e verificados. Não há outra correção material pendente nesta revisão.** O aceite é exclusivamente metodológico e não concede `PASS_UX`, aceite visual do responsável ou aceite humano. Os hashes da cópia conferida constam no recibo JSON.
