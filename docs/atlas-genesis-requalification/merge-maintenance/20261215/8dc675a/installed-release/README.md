# Desktop Linux após o PR #2029

A [execução 49463912467](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49463912467) ativou a geração `ccab47d6df06bb67e2d0225a5a9a8beabe32a5f29b7b23824943c53bfea9e3e8` no ambiente isolado. A base foi a geração instalada de #2021. O Desktop leu os 190 documentos após a instalação em outro projeto, já sem o diretório original disponível. O projeto de controle recebeu `not-configured`.

O [primeiro ensaio](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49461598381) parou antes de publicar. A identidade de S1 correspondia ao pedido, mas o hash do arquivo preparado divergiu. A [reprodução dupla](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49463410875) fixou os hashes dos arquivos completos de S1, S3 e S4. Os três pedidos permaneceram idênticos aos [aprovados](../genesis-bindings/index.json). A [nova execução](https://github.com/gustavomhss/hugr-orchestra/blob/9bb4704dc3d30a2c4aed371e9bf298f0e4d4a9e7/docs/atlas-genesis-requalification/merge-maintenance/20261215/8dc675a/release/ratification.json) conferiu esses hashes antes da compilação e repetiu a preparação com a CLI instalada.

A [leitura dos conteúdos](readback.json) difere de #2021 somente em `s1.api.schema-contracts` e `s3-l1-maestro`. Os dois textos coincidem com os blobs do índice em `8dc675a`. A comparação de tuplas registra 19 novos resultados, 11 alterações restritas às dependências e 160 tuplas preservadas. S2 e S5 mantiveram os manifestos anteriores.

O [ZIP operacional](archive.sha256) foi conferido separadamente. A verificação incluiu cinco candidatos, dez pareceres, 190 conteúdos e 380 vínculos de revisão. Os recibos estão no artefato `16844267918`. O ZIP fica fora do Git. O ensaio cobre apenas a instalação Linux isolada.
