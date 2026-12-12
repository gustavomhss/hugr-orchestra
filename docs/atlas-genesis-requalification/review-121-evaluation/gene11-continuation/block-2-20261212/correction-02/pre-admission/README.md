# Checkpoint anterior à admissão — correção 02

Estado deste recorte: **PREPARES_CONCLUÍDOS / ADMISSÃO_NOT_RUN / CONSUMIDORES_NOT_RUN**.

Este pacote suplementa o checkpoint publicado em `791cf7f528fb8fc5996e49d00f5f13d8ccac4aa7`. Os registros originais permanecem preservados nessa publicação, incluindo o resultado original de **10 PASS, 3 FIX e 1 HOLD**. Este recorte não substitui nem reclassifica esse resultado.

Os dois prepares reais concluíram com código 0: `successor-native-02/receipt.json` registra o prepare nativo e `successor-evaluation-02/receipt.json` registra o prepare de avaliação. Seus stdout, stderr e representações prepared completos constam do arquivo. A revisão pareada da delta documental teve PASS dos mesmos dois juízes, conforme o registro fechado pelo coordenador; as duas respostas originais, solicitações, entregas e índice foram preservados sem nova avaliação por este empacotamento. Esse PASS tem somente o escopo documental registrado.

A admissão e a execução corretiva de `S1-04-P1`, `S1-04-V1`, `S1-O3` e `S1-04-A1` estão **NOT_RUN neste checkpoint**. Os sete arquivos de scaffolding foram preservados no estado não configurado e não executado. O diretório ativo de revisão de admissão foi excluído. A geração registrada é uma identidade futura explícita, não uma atribuição de recibos antigos à nova execução.

## Identidades

- Fonte C: `96f273df8a5896e6aef0343b60d5a424ba5e2f66`.
- Runtime R: `34da8aa2aa2685324894aa3f8c52cfcf6d525b12`.
- Candidato original: `5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04`.
- Geração original: `0c9177938463ca14c2736685a4af4e0609c522990b54fe6152b8cc066a9b835f`.
- Prepare nativo sucessor: `2590715b8cd8a0132fa201e22be7bcf8f8e8cc53ec943e6b92e8093a649a45fe`.
- Prepare de avaliação sucessor: `e4efc9df466afab2f9ef5ec85f177229699625a1572194e0ec19ffb4dc019795`.
- Geração sucessora: `fb766a582a8641ee7e3b9d9378fe20161b73b4ccaa44cac92b909ee05dab7e9d`.

## Conteúdo e reconstrução

`checkpoint.tar.gz` contém somente os registros fechados selecionados, com caminhos relativos a `genesis-block2`. `checkpoint-index.json` enumera todos os membros com caminho, origem local, tamanho e SHA256, além do hash do arquivo e do resultado da verificação de cada membro descomprimido contra os bytes de origem.

Os 14 arquivos exatos de `candidate-02-evaluation/evaluation-plan-correction-02/` estão preservados dentro do arquivo compactado, sob o prefixo `repairs/evaluation-plan-correction-02/`. O índice explicita esse mapeamento. Para reconstrução documental, extraia em um diretório novo e mantenha o índice junto ao arquivo; os caminhos locais registrados identificam as origens e não autorizam a execução dos scripts preservados.

Foram excluídas as árvores completas dos carriers original, de fonte e de avaliação, `.atlas`, links simbólicos e `admission-review-02`. Os overlays e metadados congelados explicitamente selecionados foram conservados integralmente. Nenhum arquivo de origem foi alterado. As verificações realizadas aqui são de integridade dos artefatos: não são novos testes de produto, CI, operações nativas ou escrita em rede/Git.

Não se afirma CI no tip exato, PASS atual dos quatro consumidores, admissão nativa, ativação de produção, aceitação final das 51 obrigações ou conclusão da campanha global de 190 corpos. O isolamento continua limitado por instruções; este checkpoint não fornece atestação de bytes pelo host ou prova de sandbox do sistema operacional. Estados históricos dentro dos documentos permanecem literais e não foram atualizados retroativamente.
