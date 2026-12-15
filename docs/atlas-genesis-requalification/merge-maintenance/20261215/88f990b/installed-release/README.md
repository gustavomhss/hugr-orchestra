# Atlas Genesis no Desktop Linux após #2031

O [ensaio de #2031](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49464314809) instalou a geração `f9ed8b84f96a1912306e362d2163cda1b6edef740c8adedf41ec499f6aaad387` no Desktop Linux x64 isolado. A [leitura HTTP](readback.json) devolveu todos os 190 textos depois de remover o diretório de origem do caminho de instalação. A consulta ao projeto de controle devolveu `not-configured`.

## Composição

O [ensaio do #2029](../../8dc675a/installed-release/README.md) e o do #2031 partiram de cópias separadas da geração de #2021. A comparação dos recibos de ativação confirma que apenas S3 mudou entre os dois ensaios. O runtime preservou os vínculos pelo identificador exato de cada candidato.

| Escopo | Textos | Origem do vínculo |
| --- | ---: | --- |
| [S1](S1.json) | 69 | #2029 |
| [S2](S2.json) | 13 | #2021 |
| [S3](S3.json) | 11 | #2031 |
| [S4](S4.json) | 15 | #2029 |
| [S5](S5.json) | 82 | #2021 |

O [pedido de S3](../genesis-bindings/requests/S3.json) foi reproduzido no [preparo da dev](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49462055444), no [segundo ensaio](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49463912467) e na instalação final. Os [dois pareceres](../genesis-bindings/index.json) cobrem 11 entradas e 32 critérios no vínculo incremental. Mantêm os limites históricos e não certificam o sucesso de uma operação com modelo.

Dos 190 textos da geração anterior de #2021, 187 permaneceram idênticos. Os três novos hashes coincidem com os blobs do [índice de #2031](https://github.com/gustavomhss/hugr-orchestra/blob/88f990ba4f336297ad181013ab58c98a93d1c59c/modules/atlas/docs/genesis-maintenance/index.json) para `s1.api.schema-contracts`, `s3-l1-integrations` e `s3-l1-maestro`. A conferência do pacote verificou os cinco candidatos, os arquivos de aprovação, os pedidos e respostas referenciados, 190 corpos e os 380 vínculos de revisão do armazenamento.

## Instalação e alcance

O arquivo operacional privado `atlas-genesis-2031.zip` tem 99.021.496 bytes. Confira o [SHA-256](archive.sha256) antes de extrair em pasta vazia. Preserve as pastas ocultas. A raiz extraída contém `bundle.json`, `carrier` e `stores`. Com a CLI compatível e o caminho dos dados do Desktop, o comando abaixo registra a geração para o projeto indicado.

```sh
orchestra genesis install-bundle "$PROJETO" "$PACOTE_EXTRAIDO" "$DESKTOP_USER_DATA"
```

- [Preparo](staged.json), [ativação](active.json) e [ratificação isolada](https://github.com/gustavomhss/hugr-orchestra/blob/e1b7d5e232a0d0783e165fc5685d018872427de2/docs/atlas-genesis-requalification/merge-maintenance/20261215/88f990b/release/ratification.json). O artefato de recibos é `16845206766`.
- A comprovação cobre o Desktop empacotado no CI Linux. A estação do proprietário e o consumo por agentes em tarefas reais ficam fora do ensaio.
- O planejamento automático na dev continua ancorado na captura de #2021. O novo ZIP é de instalação. A troca da base de preparo requer uma captura compatível com os cinco escopos e com a recuperação pelo CI. Não substitua somente o hash do ZIP.
