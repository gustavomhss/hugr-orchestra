# Atlas Genesis no Desktop Linux

O Desktop 1.18.27 empacotado para Linux x64 leu a geração `6bd63d878f21d8e27c9ba04826eeb3e95b5300039a7ed22ae0380bd0d5a6ca5d` após a instalação em um projeto isolado. O pacote de origem foi movido antes do teste HTTP. Um segundo projeto permaneceu sem configuração. Cada instalação usou o leitor verificado da própria compilação. Os executáveis dos leitores têm hashes diferentes e as respostas de conhecimento são idênticas.

| Escopo | Documentos | Manifesto |
| --- | ---: | --- |
| [S1](S1.json) | 69 | `e942f9c362c06a2a0bc5ce40122866ff17d56abd6aca59aab37e1a5d047e2229` |
| [S2](S2.json) | 13 | `a631facf8e7d2d41d0970ec71f0ae4b947785eff572a18c562cba027dcb0952b` |
| [S3](S3.json) | 11 | `0c4aba8edd348e7269afc31fede65acd7dbe305bed18cf6f4b946964abd44955` |
| [S4](S4.json) | 15 | `5c181e6c01eafc84e4b8eef6cbf62171ecea195da05b219ac3170c1b164f8b2e` |
| [S5](S5.json) | 82 | `cf0fa297dc20a4fe9737ee8deaee6d9d8850f132cbff4eb150406c60d36e0cbc` |

- [Primeira execução](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49450329104) e [ativação](initial-active.json). Artefato de recibos `16838511471`.
- [Segunda execução](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49451236285), [preparo da geração](staged.json), [ativação](active.json) e [leitura dos conteúdos](readback.json). Artefato de recibos `16839601885`.
- [Executor](https://github.com/gustavomhss/hugr-orchestra/blob/a20df21a82501c7b1dd387120719e1ef08f954cc/docs/atlas-genesis-requalification/merge-maintenance/20261213/isolated-release/activate.py), [ratificação limitada](https://github.com/gustavomhss/hugr-orchestra/blob/a20df21a82501c7b1dd387120719e1ef08f954cc/docs/atlas-genesis-requalification/merge-maintenance/20261213/isolated-release/ratification.json) e [dez decisões de binding](../genesis-bindings/index.json).

## Instalação do pacote privado

O arquivo `atlas-genesis.zip` tem 98.861.829 bytes e SHA-256 `618efb53d6821acdb01a4236c63a01160e3382c0364190b3d2e33e85fc99d6f3`. A conferência do ZIP verificou o conteúdo dos 190 documentos, os cinco candidatos e os dois vínculos de revisão de cada documento. Trate a cópia como material operacional reservado. Ela contém as evidências preservadas pelo runtime.

Extraia o ZIP em uma pasta vazia, preservando os subdiretórios ocultos. Use uma CLI compatível com o companion verificado do Desktop. A raiz do pacote contém `bundle.json`, `carrier` e `stores`. O último argumento aponta para o diretório de dados do Desktop. A operação registra a geração para o projeto escolhido após a leitura de validação.

```sh
orchestra genesis install-bundle "$PROJETO" "$PACOTE_EXTRAIDO" "$DESKTOP_USER_DATA"
```

## Manutenção após o corte aprovado

O [merge #2024](https://github.com/gustavomhss/hugr-orchestra/pull/2024), em `6d21f04e84b7d37feb339202593a73675f8a99ff`, entrou depois do congelamento da geração. `board_read` aceita a referência canônica de cartão que também chega a `task.card`. A forma com projeto e número inteiro continua disponível. O merge atualizou `s1.api.schema-contracts` e `s3-l1-maestro`, os dois identificadores Git dos documentos e o registro de manutenção. O [guard no push de dev](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49450820312) conferiu 190 documentos, 13 fontes alteradas em relação à base do índice e zero pendências.

No grafo preparado, o cruzamento dos nove caminhos do diff contra o primeiro pai com as entradas `file:` localizou cinco correspondências diretas. S1 tem `s1.api.schema-contracts`, `s1.api.surface-disposition`, `s1.core.automation` e `s1.subslice04.domains`. S3 tem `s3-l1-maestro`. As dependências acrescentam dez entradas em S1 e sete em S3. Este conjunto de impacto orienta a manutenção incremental. A versão instalada permanece fixada no corte anterior. O guard de fontes não publica uma nova geração.

O [merge #2026](https://github.com/gustavomhss/hugr-orchestra/pull/2026) alterou dois workflows existentes e acrescentou cinco arquivos de prova do site. Nenhum caminho de arquivo observado nem conjunto de membros observado no pacote mudou com esse merge. O [guard de fontes](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49452325938) ficou verde em `bc4d64d6e5a61476fa4cc95c2698914524b67e48`.
