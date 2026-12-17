# Ownership: operar o rollout no Orchestra

Use o [inventário](inventory.md) para descobrir candidatos e o [aceite](ACEITE.md) para julgar a entrega.
Não há equivalência entre documento Genesis, fato admitido, território e skill.
O controle `modules/atlas/OWN-SNAPSHOT.json` é relativo ao **módulo**. Não o copie para a raiz.
No **host**, o diretório do catálogo e o diretório das fontes são a raiz do repositório. Configure o provedor
para o ID real do projeto; o caminho relativo da consulta é em relação às fontes.

## Antes de publicar

1. Em um checkout completo, fixe o commit das fontes, regenere e revise o inventário. Verifique **todos**
   os IDs e arquivos de `structural.json`, inclusive exclusões. A unidade `.` representa apenas os membros
   da raiz; a seleção por prefixo simples não reproduz essa partição. Mudanças de membros exigem nova geração.
2. Para cada unidade, obtenha a decisão de território (seat, nível e caminhos) e fatos vigentes no store
   autorizado, com proveniência e relações revisadas. Uma permissão de escrita, um nome de pasta ou um
   exemplo de teste não ratificam nada. Não transfira o store nem o arquivo de instalação para a CI.
3. Siga [own-export](../../modules/atlas/docs/reference/commands/own-export.md). Revise a exportação
   inteira, não só as unidades reconstruídas. Materialize e submeta juntos catálogo, snapshot e skills
   correspondentes. O provedor nunca deve apontar para um conjunto parcial apresentado como completo.
4. Em projeto descartável, use [o caminho nativo](../guides/atlas-ownership.md): peça o catálogo por
   arquivo e depois uma unidade pelo ID exato. Verifique conteúdo, revisão e recibo antes de decidir.
   Altere uma fonte na cópia e confira a recusa. O caso #2042 usa quatro blobs de produto e contexto
   descartável. Um teste verde nesse cenário não é um recibo de uso no produto instalado.

## Guard e filas

D25 é ampliada: em vez de filtrar apenas âncoras conhecidas, todo PR compara as árvores da base e do
merge de teste e verifica a projeção do módulo. Assim surgem também inclusões e remoções sem âncora.
A ausência inicial de snapshot do host é **bootstrap**, não aprovação de cobertura. Uma vez presente na
base, sua remoção não faz o guard voltar ao bootstrap. A habilitação como verificação obrigatória é
decisão separada. A automação não altera proteção de branch.

- **PR:** o artefato `atlas-pr-worklists` descreve o merge sintético. Use `structural.json` e, quando
  aplicável, `host-review.json` como diagnóstico. Corrija **na branch do PR** com exportação no SHA
  real das fontes, não com `atlas repair` no merge sintético.
- **Push em dev:** D24 gera o artefato `atlas-worklist`. O módulo usa `atlas-worklist.json`. No host,
  `host-worklist.json` registra âncoras vencidas. `host-repair.json`, quando disponível, combina-as com
  lacunas estruturais e dependentes para o [reparo autorizado](../../modules/atlas/docs/reference/commands/repair.md).
  Um responsável com store executa o reparo; a CI não abre um PR a partir de dados não verificados. A fila
  é vinculada ao HEAD. Refaça a comparação se a base avançar. A remoção de uma unidade ou uma atribuição
  nova exige revisão explícita. Não interprete ausência de arquivo como fila vazia.
- O status `3` do guard com classificação ligada distingue fontes regulares alteradas sem outra corrupção.
  Bloqueia o PR; no pós-merge, permite publicar a fila. Falhas estruturais continuam vermelhas mesmo que
  exista um artefato de diagnóstico.

## Aprovação e reversão

Registre no PR os hashes de produto e entrega, links de runs e tentativas, exclusões por motivo,
achados em aberto e cobertura útil de unidades e arquivos sem duplicação. `null` não significa zero nem
sucesso. Conte apenas conteúdo revisado e verificável pelo host, não toda entrada com hash.
Uma relação parcial não é evidência de ausência de dependências. O leitor de preparação da interface
tem limites próprios (5.000 fontes, 1.000 arquivos de saída); não extrapole a prova do Maestro para a UI.

Se precisar reverter, abra um PR restaurando a última combinação coerente de catálogo, inventário,
evidências, snapshot e árvore de skills na mesma revisão. Execute os guards no estado atual. Se fontes
ou decisões já divergiram, mantenha a recusa e regenere em vez de republicar conteúdo vencido.
Não altere o cursor, os escopos ou as gerações privadas do Genesis.
