# Capturas existentes: liberação de metadados públicos

Os sete arquivos explicitamente nomeados foram lidos como JSON completo e liberados nos hashes de `capture-catalog.json`. São registros de identidade, origem, ocorrência e mapeamento; não contêm os payloads das fontes nem respostas reservadas detectadas. Nenhum original foi copiado, alterado ou substituído. A lista exata de caminhos absolutos e hashes permite à raiz ler os registros existentes diretamente.

## Fontes úteis para captura C

- `binding-original-current-captures.json`: lista compacta de 293 capturas em C, com path, commit, Git blob, SHA256, tamanho e locator local.
- `review121-source-captures.json`: os mesmos 293 tuples de identidade, acrescidos de ocorrências por documento/ledger e capture_state historicamente registrado. O estado não foi convertido em nova verificação de fonte.
- `binding-input-materialization.json`: mapeamento de nove documentos e 656 payloads, incluindo 312 registros com origem C. O arquivo público arquivado em `docs/atlas-genesis-requalification/native-api-preparation/input-materialization.json`, lido em d0d1aeff818cc9febf259e982cc4944583cf538e, informa o mesmo Git blob a320142f2811017a311f11cb37ea40f75a54ecce e tamanho 1241998 da cópia local.

## Membership: limite concreto do registro

`binding-membership-capture-plan.json` é um PLANO em C: 631 paths, 303 existentes e 328 faltantes naquele momento. Não é um recibo posterior de conclusão. A comparação apenas entre esse plano e a materialização antiga encontra 307 paths com o mesmo blob/tamanho; 324 paths do plano não aparecem naquela materialização. Não houve divergência de identidade nos paths encontrados. Esses números não afirmam ausência atual no carrier nem alteram o candidato. Eles impedem apenas interpretar o snapshot antigo como captura integral posteriormente concluída.

## Outros registros

`binding-external-captures.json` contém 50 referências históricas/protocolares; `binding-runtime-captures.json` contém 22 registros distribuídos por três pins, sem equivaler à identidade instalada de 1172 arquivos; `review121-historical-captures.json` contém 293 capturas em H. Preservar os pins originais e não relabelar esses registros como capturas C.

Os estados NOT_RUN/pending/missing dos originais pertencem aos seus checkpoints. Não foram atualizados retroativamente. A liberação trata de divulgação e identidade dos registros, não decide suficiência ADMIT. Nenhum arquivo-fonte referenciado, carrier ou produto foi aberto/executado nesta conferência; nenhuma nova revisão foi iniciada.
