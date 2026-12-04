# Atlas — auditoria da composição para integração

**Observação:** 2026-12-04T22:19:23Z. **Estado:** composição estática e nova qualificação nativa aprovadas.

## Fontes distintas

| Papel | Commit | Árvore |
| --- | --- | --- |
| Atlas qualificado | `4be7b70609c36b08948a16fb94bfd283a4f0dc1a` | `82a14d5c062c8d7cf6852014567212be6fda0519` |
| dev atual | `ba79d1dd7c6e0c1679305a336c81eeb6a0f4803a` | `35c54e7f3c376fe390e1ebaa238bc59d2ddb835b` |
| Composição | `aded2449d02785077eaac7a2505d7930157dc853` | `d559aaeff22760655b232a6fec4a77c60ef36e6b` |

A composição tem os parents `4be7b70609c36b08948a16fb94bfd283a4f0dc1a` e `ba79d1dd7c6e0c1679305a336c81eeb6a0f4803a`, nessa ordem. O [recibo estruturado](integration-composition.json) mantém o vínculo de cada observação com essas fontes. Os testes originais estão no [recibo da rodada final](qualification-final-round.json).

## Auditoria estática: PASS

As três áreas completas abaixo são idênticas à fonte Atlas qualificada:

| Área | Hash comum à fonte e à composição |
| --- | --- |
| `packages` | `c81f421e249d222431817233db37c1334c64d040` |
| `docs/guides` | `9165d5e36d242307a081f09103f441de02f97b5d` |
| `docs/specs/atlas-2` | `7a99ea6660dea7f18f1489ff63de00b48e2676f7` |

No nível raiz, a composição difere do dev apenas em `docs` e `packages`. Dentro de `docs`, difere apenas em `guides` e `specs`; dentro de `docs/specs`, apenas em `atlas-2`. Todos os demais nomes, modos, tipos e hashes de entrada foram preservados. As consultas de árvores não estavam truncadas.

O subtree `native` inteiro é `bf814826d54f2261a4ec8962cb0593dd25009b26`, igual ao dev atual. Assim, o novo Omni foi preservado na composição.

O [delta dev → composição](https://github.com/gustavomhss/hugr-orchestra/compare/ba79d1dd7c6e0c1679305a336c81eeb6a0f4803a...aded2449d02785077eaac7a2505d7930157dc853) contém **114 caminhos**, exatamente iguais ao [delta original do Atlas](https://github.com/gustavomhss/hugr-orchestra/compare/a95594df5bf64622c873348ba9b71f038f0d888f...4be7b70609c36b08948a16fb94bfd283a4f0dc1a) em nome, blob SHA, status, adições, remoções e patch. Não houve diferença em nenhum desses registros.

## Qualificação de execução

Os resultados originais permanecem vinculados à fonte `4be7b70609c36b08948a16fb94bfd283a4f0dc1a`: UI **45/45**, nativos **2/2**, tipos combinados aprovados e paletas **16/16**. A igualdade de subárvores preserva o código Atlas e suas evidências; a mudança de native/Omni motivou uma execução adicional dos dois percursos nativos.

**Novo nativo: PASS — 2/2 testes (54,8 s).** [Run 47436592298](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47436592298), job `145403211803`, snapshot `8a4fecf1dfc61251b1a806ea32954469379a2b5d`.

O snapshot é filho direto da composição; seu único delta é `.ci-run.json`. O manifesto seleciona os mesmos dois arquivos de teste da lane nativa original, com a mesma configuração. Run e job concluíram com `success`. Os logs confirmam troca nativa de projeto diante de recusa tardia e gravação/releitura de arquivos Ownership com recuperação do recibo após reinício normal de host.

Artefato: **15895648262**, `playwright-ubuntu-24.04-1`, **7.253.576 bytes**, digest informado pelo GitHub `sha256:d2d34a172426a03c72d8e0a2058ec1b7fa1d15433610b67675bfc61ddabf1137`. Estava não expirado, com expiração em `2026-12-11T22:18:31Z`. Os bytes não foram baixados nem re-hashados por este coletor; o digest é metadata do GitHub. O cleanup da branch temporária concluiu com sucesso.

## Guards provisórios da composição

- [guards, run 47436564553](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47436564553/job/145403114002): **PASS**, 78 regras, 114 caminhos, zero gate, zero aviso e zero erro.
- [own-snapshot, run 47436564549](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47436564549/job/145403114070): **NO_OP**, nenhuma mudança em caminho ancorado. Não é prova funcional.

Estes checks pertencem à composição `aded2449d02785077eaac7a2505d7930157dc853`. O futuro commit de documentação terá guards próprios; os checks pós-merge também precisam de recibo próprio.

## Limites e preservação do histórico

A auditoria de árvores e a execução nativa adicional têm evidências separadas neste recibo. Nenhum resultado futuro de guard do commit documental ou de CI pós-merge foi presumido.

Aceite visual permanece **USER_REJECTED / OPEN**, humanos **0/5**, aceite global **NOT_GRANTED** e Desktop instalado sem validação por este trabalho. C05 e o encerramento da engenharia de performance são preservados, com performance **NOT_CERTIFIED** e meta do mapa **PENDING_ACCEPTANCE**. Não houve release nem deploy.

Este coletor não alterou refs ou registros remotos, não disparou runs nem executou produto ou testes locais. Os recibos da primeira rodada e suas falhas foram mantidos.
