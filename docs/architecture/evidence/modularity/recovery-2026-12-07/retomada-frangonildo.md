# Retomada da sessão Frangonildo

O trabalho está no repositório **gustavomhss/hugr-orchestra**. A sessão foi recuperada e a rodada de inspeção do predecessor foi executada. O produto não está qualificado para integração em dev.

## Onde retomar no Git

| Referência | Commit confirmado | Significado |
| --- | --- | --- |
| dev | [41719f97](https://github.com/gustavomhss/hugr-orchestra/commit/41719f974faa72531e08caffb08496f024b1f189) | Base observada, incluindo a alteração Genesis #1971. Conferir novamente antes de qualificar. |
| modular-toolkit-shared | [35797b32](https://github.com/gustavomhss/hugr-orchestra/commit/35797b320201efbb64230f08e948b61a736e0a21) | Branch de trabalho preservada durante a recuperação. |
| Composição preparada | [da13ac46](https://github.com/gustavomhss/hugr-orchestra/commit/da13ac4657e80ca9a08d1175f00ee639486cfca6) | Reúne Atlas, Genesis, Omni e a base dev; revisada como fonte. Ainda falta o README gerado de packages/core e a composição final. |
| Workflow de inspeção Debian | [c1b6ee67](https://github.com/gustavomhss/hugr-orchestra/commit/c1b6ee6712d4f52938eb0f2b05161a6f4a996868) | Commit efetivamente executado, separado da branch de produto. |

O [estado estruturado](state.json) registra também as identidades anteriores e as pendências. Os resultados parciais abaixo não substituem os requisitos finais.

## Última execução real

[Run 48033393997, job inspect](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48033393997/job/147363898388), primeira tentativa: **falhou**. Os 12 ativos conferiram com nomes, tamanhos, IDs e hashes esperados: 1.076.682.462 bytes. A inspeção produziu evidência de esquemas, CLI, Debian e RPM. A inspeção Debian agora aceita o caso observado após validar a estrutura do arquivo e a concordância do leitor nativo. A imagem AppImage foi adquirida, mas sua identidade interna e o lançador AppRun não foram demonstrados. Nenhum ativo foi instalado ou executado. Duas verificações de limpeza confirmaram que o checkout e os auxiliares foram preservados. A saída vermelha da etapa de limpeza preserva a falha original.

O inventário da imagem foi lido. Na primeira leitura de um arquivo selecionado, o comando 42, unsquashfs, retornou 1 quando se esperava 0. O [estudo da opção](appimage-selected-read-option-investigation.json) confirmou que o coletor inclui `-mem 64M`, ausente do [parser da versão 4.6.1](https://github.com/plougher/squashfs-tools/blob/d8cb82d9840330f9344ec37b992595b5d7b44184/squashfs-tools/unsquashfs.c#L4177-L4431). Os controles de fila de dados e fragmentos limitam caches; não demonstram um limite total do processo. A mensagem privada de erro não foi consultada. A incompatibilidade de fonte é concreta; não há prova de corrupção da imagem.

Evidência: [parecer da execução](debian-ar-format-runtime-root-review.json), [revisão independente](review-debian-predecessor-runtime-independent.json) e [revisão do código Debian](review-debian-ar-correction-source-independent.json). A revisão independente verificou 224 itens de transporte e conteúdo. O protocolo é deliberadamente parcial; a íntegra do arquivo de artefatos não foi exportada pelo log.

## O que impede o fechamento

| Frente | Evidência obtida | Próximo passo e condição |
| --- | --- | --- |
| AppImage | Listagem e inventário passaram; falha na primeira leitura de membro. | Validar um comando compatível e o limite de memória de forma independente, com um arquivo de teste pequeno, antes de reler os ativos. Não repetir a execução inalterada. |
| Backend e README | O produtor anterior parou na validação do modo de arquivo, antes de chamar o gerador. A causa exata daquela falha não foi identificada. O novo [diagnóstico V1](review-backend-observation-source-v1-independent.json) ficou bloqueado na revisão por três achados. | Corrigir o gatilho da observação, o registro do estado anterior à entrada e a identificação do grupo de processos. Revisar de novo antes de executar. O README deve vir do gerador. |
| Observação B10 | [Revisão V1](review-b10-operand-observation-source-independent.json): cinco bloqueios, além do tipo do título do commit. A versão submetida não foi executada. | Confirmar identidade do processo; exigir autorização prévia para restaurar; preservar a primeira falha; não alongar o prazo herdado; validar o registro de conclusão inteiro. Preservar as verificações originais. |
| Leitor de testes e B9 | [Diagnóstico conjunto](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48019427405) falhou; localizou a validação das linhas do relatório e a etapa de download B9. | Delimitar uma observação que identifique a razão sem inventar a origem do erro, o status HTTP ou repetir testes antigos. B8/B11 e os demais resultados dependentes continuam pendentes. |
| Inventário 90-C | Os 3.440 caminhos nominais originais foram classificados. A [comparação de árvores](inventory-prepared-composition-tree-comparison.json) encontrou 300 caminhos alterados entre o inventário original e a composição preparada: 127 adicionados, 91 removidos, 82 modificados. Destes 300, 82 atingem a população nominal original. | Refazer a classificação na composição final. O delta de Git não é a classificação atual completa. |
| Qualificação e pessoas | O [exercício 90-E](https://github.com/gustavomhss/hugr-orchestra/blob/35797b320201efbb64230f08e948b61a736e0a21/docs/architecture/evidence/modularity/cold-human-exercise.md) ainda requer uma pessoa sem familiaridade com o fluxo. Sete caminhos protegidos foram identificados na base observada. | Recalcular os caminhos na fonte final, obter a revisão humana autorizada e realizar o exercício com a pessoa real. Os testes finais cold/fresh, cache, guardas, produção e a matriz de plataformas têm requisitos próprios. A rodada atual não ratifica o ciclo 90-B. |

Executar código de produto, geradores e testes somente nos fluxos Linux do GitHub Actions já admitidos pela sessão. Preservar a ancestralidade, as falhas históricas e os limites. Atualizar esta leitura a partir dos recibos reais quando novas versões forem revisadas ou executadas.
