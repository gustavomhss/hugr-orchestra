# Aceite do Ownership

Preencha com resultados reais no PR de implementação. Este arquivo descreve os testes a executar. Não representa uma execução aprovada.

## Métricas obrigatórias

| Medida | Como contar |
| --- | --- |
| Unidades elegíveis | Inventário independente, antes de ler o conjunto de skills |
| Cobertura útil | Unidades com conteúdo revisado, atual e legível pelo host dividido pelas elegíveis |
| Cobertura de arquivos | Arquivos versionados elegíveis com unidade válida dividido pelos elegíveis, sem dupla contagem |
| Lacunas | Liste ausentes, obsoletas, sem responsável, sem fatos, contestadas ou em espera de ratificação |
| Exclusões | Caminho, justificativa, evidência e responsável pela decisão |

Exija igualdade de conjuntos por ID. Comparar somente as contagens esconde uma unidade trocada. A meta é cobrir todas as unidades elegíveis. Exponha qualquer exceção. Não reduza o denominador para fechar a meta.

## Matriz de prova em Linux

| Caso | Resultado que deve ser demonstrado |
| --- | --- |
| Bootstrap e host | A unidade do módulo continua operando. Uma unidade de produto fora do módulo é lida pela raiz correta. |
| Proveniência | Escolha uma afirmação por unidade piloto e trace fonte, revisão, fato, skill, recibo e decisão do agente. |
| Caso #2042 | O agente distingue seleção inicial e recuperação do serviço local e cita fontes atuais da CLI e do Desktop. A leitura obsoleta é recusada após mudar uma âncora na cópia de teste. |
| Determinismo | Duas gerações com as mesmas entradas produzem os mesmos arquivos, hashes e cobertura. |
| Qualidade | Recuse como cobertura útil um artefato só com cabeçalhos, texto genérico ou alegações sem fonte. Não confunda ausência comprovada de relações com grafo incompleto. |
| Escopo e acesso | O catálogo retorna metadados. A unidade exata retorna o conteúdo autorizado. ID aproximado, projeto alheio e papel sem permissão não ganham acesso. |
| Corrupção | Altere um byte da skill, recibo, catálogo ou fonte em fixture isolada. Verifique a recusa com diagnóstico e a preservação do conjunto válido. |
| Atualidade | Fato vencido ou divergente, fonte ausente e revisão não ancestral impedem publicação. Evidencie recuperação após correção legítima. |
| Expansão | Adicione unidade elegível sem skill e arquivo novo dentro de unidade conhecida. Ambos precisam aparecer mesmo sem âncora anterior. |
| Mudança estrutural | Renomeie e remova arquivos e unidades. Detecte referência órfã e dependentes. Preservar tudo silenciosamente falha. |
| Reparo | Demonstre alteração relevante, fila ordenada, regeneração, revisão, CI e leitura final. Repita o mesmo evento sem produzir outro PR. |
| Concorrência | Faça a base avançar durante o reparo. O resultado antigo não pode sobrescrever o novo. |
| Sem impacto | Uma alteração fora do escopo não dispara reescrita. Diferencie mudanças globais de metadados da recomposição de fatos. |
| Isolamento | Confirme que falhas ou reparos de Own não modificam o cursor, as gerações privadas ou as permissões de Genesis. |

## Comandos de referência

Rode em Actions Linux, com histórico Git suficiente e dependências preparadas. Estes exemplos cobrem o layout atual do módulo. Para o host, prove os caminhos resolvidos antes de escrever. O comando de reparo real cria branch e PR.

```sh
# Na raiz do monorepo
bun run check:guards --base origin/dev

# No workspace independente do Atlas
cd modules/atlas
npm ci
npm run typecheck
npm run own-snapshot-guard
node harness/gates/own-snapshot-guard.mjs --worklist "$RUNNER_TEMP/own-worklist.json"
```

O guard pode escrever a fila e ainda retornar erro se detectar fontes obsoletas. Verifique tanto o código de saída quanto a presença e o conteúdo da fila. A falta do arquivo não equivale a uma fila vazia.

## Resumo para entrega

Inclua SHA de origem e de entrega, links de PR e jobs Linux, inventário e exclusões, contagens antes e depois, unidades bloqueadas, um recibo nativo positivo e um negativo sem conteúdo privado, resultado da repetição e instruções de rollback. No rollback restaure catálogo, snapshot e skills compatíveis na mesma revisão. Reexecute os guards e preserve a recusa se as fontes atuais já divergirem.
