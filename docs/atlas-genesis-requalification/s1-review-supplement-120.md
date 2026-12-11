# S1-120 — Delta público recomendado aos mesmos juízes J1/J2

Estado de transporte: **preparado, ainda não despachado; aguardando o freeze final de ROOT**. Este texto é o payload público recomendado, não a afirmação de que o superset foi transmitido. O recibo de envio real deverá registrar exatamente estes bytes e quaisquer blocos/limites efetivamente usados.

Destinatários persistentes: `/root/review118_custodian/review118_j1` e `/root/review118_custodian/review118_j2`. Ambos permanecem sem ferramentas, navegação, delegação, edições ou testes. Não busquem os caminhos citados: os trechos adicionais necessários estão inline. Não há novo oracle. Reservem conteúdo esperado já em custódia; os pareceres públicos devem localizar achados sem reproduzir respostas privadas.

Retomada dos corpos completos e dos 21 critérios já recebidos em S1-118: GO-A1–GO-A7, QS-1–QS-6, CC-1/CC-2/CC-3/CC-7 e GO-I1/GO-I2/GO-I7/GO-I8. Não há critério novo nem alteração dos critérios. Avaliem o delta, seu impacto nos três artefatos e todos os critérios pertinentes; mantenham os pareceres originais preservados e emitam a decisão efetiva desta reapresentação. Este é julgamento documental; runtime, geração/freshness, testes, CI, binding, consumer e ativação continuam fora do resultado desta rodada.

## Vínculo aos corpos completos recebidos e três patches exatos

Base pública congelada da rodada anterior: `efee531e82109807998de5cc4ba5d130bdfbc251`; bloco A entregou os três corpos integrais. Os offsets dos patches abaixo referem-se aos bytes UTF-8 do corpo base, antes de qualquer patch. O replay mecânico dos três patches de ROOT produz exatamente os corpos R2 identificados. Nenhum outro byte dos corpos foi alterado por este delta.

| Artefato | Corpo completo anterior (SHA-256; bytes) | Corpo desta rodada (SHA-256; bytes; Git blob) |
|---|---|---|
| `s1.api.boundaries` | `74ae7b7a836d25d3930060f5b932b1fcab56a150fac54a832922d67d8f90c232`; 5921 | `7e0b9b2089dde4324baf0e1420975aeb993059d117842558fd731b497b2a74cc`; 6057; `099a0c82687c09a6275af82d48cbbfa8a812214d` |
| `s1.api.codegen` | `63795a7fdb9e00af7c9e78965a66e655d6040d553fbc42e3b2e6f560b2b74aac`; 7303 | `d843e26a4a0c62ee8dcfb774108bf4e0572602351c1e9c8e05b19b16d445cb7f`; 7477; `11d92bb06de2e5cfe335090510722d59228f684b` |
| `s1.api.client-projection` | `96a2d0ab123e80d938522aef2287dcd2b95b7a0fedc415c57eb99b3d489b8ed5`; 6787 | idêntico ao corpo completo já recebido; nenhum patch |

### P1 — `s1.api.boundaries`; offset base 3568

Antes (literal):

````text
The pin still contains annotations such as `SessionV2.Info` and `ModelV2.Info` and a `ModelV2.ID` brand.
````

Depois (literal):

````text
The historical source definitions contain annotations such as `SessionV2.Info` and `ModelV2.Info` and a `ModelV2.ID` brand.
````


### P2 — `s1.api.boundaries`; offset base 5174

Antes (literal):

````text
The historical body mentions SDK `src/orchestra.ts`, but that path is not a direct source reference of this artifact; this successor does not treat it as a directly pinned implementation proof. Review excerpts and historical identities remain in their original records; current delta note locators accompany this draft.
````

Depois (literal):

````text
SDK `src/orchestra.ts` was not an original direct source reference. This successor now includes its constructor and the relevant Server route and authorization definitions as captured supporting evidence. Their exact source identities and required future native input bindings are recorded in `s1-review-supplement-120.json`. Review excerpts, original reference order and historical identities remain preserved; no execution is claimed.
````


### P3 — `s1.api.codegen`; offset base 1890

Antes (literal):

````text
The compiler reflects the HttpApi definition. It rejects required client middleware without a supplied adapter; accepts a single success schema (defaulting an absent one to no content); rejects multiple success or payload schemas; and flattens params/query/headers/payload into one public input object.
````

Depois (literal):

````text
The compiler reflects the HttpApi definition and skips endpoints named in the explicit omission set before further inspection. For each remaining endpoint it rejects any middleware marked `requiredForClient`; the inspected `compile` options do not expose a way to supply an adapter. It accepts a single success schema (defaulting an absent one to no content), rejects multiple success or payload schemas, and flattens params/query/headers/payload into one public input object.
````


## Mapa dos onze pedidos

| Pedido | Novos recortes/patches/registros neste delta |
|---|---|
| J1-E01 | R001, R002, R003, R004, R005, R006, R007, R011, R012, R013, R014, R015, R017, P1, P2, H-READS |
| J1-E02 | R008, R009, R016, R017, R018, R019, R020, R021, R022, R023, R024, R025 |
| J1-E03 | R026, R027, R028, R029, R030, R038, R039, R040, R053 |
| J1-E04 | R009, R010, R022, R031, R032, R033, R034, R035, R036, R037, P3 |
| J1-E05 | R041, R042, R043, R044, R045, R046, R047, R048, R049, R050, R051, R052, R053, R054, R055, R056, R057, R058, R059, H-READS, I-IDENTITY, O-69, I-ADDITIONAL |
| J2-E1 | R001, R002, R003, R004, R005, R006, P2 |
| J2-E2 | R007, R008, R009, R010, R011, R012, R013, R014, R060, R061 |
| J2-E3 | R026, R027, R028, R029, R030 |
| J2-E4 | R038, R039, R040 |
| J2-E5 | R031, R034, P3 |
| J2-E6 | R041, R042, R043, R044, R045, R046, R047 |

## Material anterior mantido, sem recópia

- Bloco B/B-1: autoridades, dependências declaradas, identidades de middleware e composição do Protocol/Client/Server já recebidas. Este delta acrescenta imports/naming e a implementação embutida pedida.

- Bloco C: `packages/client/src/generated-effect/client.ts`, linhas 3765–3812, `HttpApiClient.make(ClientApi, ...)` e headers; `actions-transfer.ts`, shared request 10–26 e URL/configuração 149–174; constructor de ActionsTransferError e captura limitada; Protocol TransferQuery. O delta completa codec, adaptador, probe, parsing e handler.

- Bloco D: build a partir da linha 7, predicado `isDataEnvelope` 946–955, writer 692–744 e layout/optional-field helpers já recebidos. O delta entrega imports do build, assinatura/reflexão completa, call sites e manifests. Não solicita nova conclusão sobre os pontos já aceitos sem impacto da mudança.

- Bloco E: recibo existente de contagens e população delimitada. O contador não foi executado novamente; acrescentam-se as 69 identidades projetadas e os inputs de tipos que faltavam no mapa de binding.

## Pins e identidades de fonte

C = `96f273df8a5896e6aef0343b60d5a424ba5e2f66` (produto atual); H = `1cde2ff7a71bcf7aecb5d030917b577165135d38` (produto histórico); P = `d81a973d98ebe9b1f6db779bfc78af5152f14041` (registros do produtor); R = `efee531e82109807998de5cc4ba5d130bdfbc251` (recibo público 118).

| Fonte | Pin | Caminho | Git blob | SHA-256 | Bytes integrais |
|---|---|---|---|---|---|
| S120-001 | C | `packages/sdk-next/src/orchestra.ts` | `f8fa48388bd094b8e139e27b0bf19bdbfde57d3f` | `90df48fce5236899aff1a53fc541e58735024e4a1113d5823764dcd75956a278` | 6018 |
| S120-002 | C | `packages/sdk-next/src/operator-transport.ts` | `ef67f666b8ef7a94c270058903d1f8ecf34abbf0` | `66c8859b258c61ee0aa245c3758707eccc73ef3478b1b222f4865e6bfa30e768` | 1926 |
| S120-003 | C | `packages/server/src/routes.ts` | `70ad073d310d48ddf01435807714645bf1650cf5` | `55a27e6fa89fa6972d9aac5d2b0eb9861c657968f53720e4499d8f3173a33ee3` | 8332 |
| S120-004 | C | `packages/server/src/auth.ts` | `c8b4c0006f2fa2b60862f03572a322a476645976` | `9be7a9057d6527dff6b591242913762636e95bdbb7563bed95e8ec9d031df634` | 2339 |
| S120-005 | C | `packages/server/src/middleware/authorization.ts` | `d1624034dd309e5740a3d642357155f405f5839b` | `07734b4c881ba2bb586f7a6561dfd6b77be70bf56d6d5f152dfdf1c4dba1e93f` | 3206 |
| S120-006 | C | `packages/server/src/middleware/capability-authorization.ts` | `ca7a6eaeef94c55cb8c4df36a7b7a89a6256b58d` | `437afc6342984a2cabf7cd72c01ea77c4422fb61761d1a24b2a8bf867f798c88` | 4035 |
| S120-008 | C | `packages/protocol/src/api.ts` | `6cc658a87209de58667cd4ddf897134305646751` | `707ce39fb210ff5f9a9bfae826685a82cbe0412c2d22e1ef4859a691ca80fe02` | 8652 |
| S120-009 | C | `packages/client/src/contract.ts` | `d7bbcd221a31238cdd8fcbba354d608fb68a81a2` | `e2958c1aa94eedc1ca06cdcb572d2854f8d8bd6cbf0ae8fa13c474948ebfcb18` | 4957 |
| S120-010 | C | `packages/client/script/build.ts` | `4daee9edf2f7833481d3215924016725d215c75f` | `77949cc8782c8fdde80bc80f491b3c56cd69905579e8086ccfed7acd7d66d1fd` | 1758 |
| S120-011 | C | `packages/server/src/handlers.ts` | `67bbf04d74adb856a24eb98910ad7920e9443b0b` | `0557a3b734153d853e8da2c1a95a6d3cd416bdaad73871746db3ca3cd73a4317` | 4354 |
| S120-012 | H | `packages/server/package.json` | `1e2d83907eaac06d0da1571ac7ceab9f528102b7` | `4661bb16ff40856fa0320ed8cd54ba9b8b75ea84fdd93741360e94e279f6f860` | 2394 |
| S120-013 | C | `packages/server/package.json` | `24d03614559dd2592d2aeca8f948df3becd38410` | `d53ee1e4d2fd49d83e6d24a7810b58db8573426d5d3a8bc954c09fc149d79495` | 2550 |
| S120-014 | H | `packages/schema/package.json` | `ecf66e31d4fe2d72b2e503a978cedaf09db0080f` | `63f02646858a7b22f4f7928d0fd3552db7b6b100f63ed5337bb18096a9ecd74d` | 5502 |
| S120-015 | C | `packages/schema/package.json` | `d33f9ca6cebf6ebc635cdbcd1995f55c02fba73d` | `08ec98cc44da4c884d4a20a806dcc4b396fec6e97f1fd28c37557fc4b2af8c80` | 6860 |
| S120-016 | H | `packages/protocol/package.json` | `517e462e6c645c726c26b9027d03ee55d6bc2dfc` | `5a4ebf20d2a3b35324cb757d4cf5e7c4dc007d468c27a983bb76d992b2bafb7d` | 3739 |
| S120-017 | C | `packages/protocol/package.json` | `3cc21997dfb0b33d011af7c7da765363ccd2bd44` | `d90987e0a8bb7c3c4f25edbaf9aee05f1d115cd2bdb0d70851d4432095886d81` | 3951 |
| S120-018 | H | `packages/schema/src/session.ts` | `8319d3369ebf6ac5952dd390b3ff8844e995b280` | `79fb348dc00ce9e06fc01fb595df8c05730bb3cbdd604b55c7b57e6d8321cdfa` | 1672 |
| S120-019 | H | `packages/schema/src/model.ts` | `10fa175e247bfcbaa968e41fd7d61bd57945896a` | `cd7717a4699cb24ce617f66352e77981281d0ff1af2b0f52dac8bbfd6d150e84` | 3005 |
| S120-020 | C | `packages/schema/src/schema.ts` | `d19a39b9708cfcaeedc1d7c62503afbadfee5dd7` | `a7cdac1ae9d21d9d71a3783a730ca29bc8fbe769d01479a19101a81eec2bb447` | 1234 |
| S120-021 | C | `packages/schema/src/session.ts` | `8319d3369ebf6ac5952dd390b3ff8844e995b280` | `79fb348dc00ce9e06fc01fb595df8c05730bb3cbdd604b55c7b57e6d8321cdfa` | 1672 |
| S120-022 | C | `packages/schema/src/model.ts` | `d14f8da9628499f8e9f6f8b5877c9e88903371d9` | `ec20224d23df14ed691f438718c5c69afeae29adff3724ca791edfbf09a3a718` | 3225 |
| S120-023 | C | `packages/protocol/src/groups/session.ts` | `e1eb2c953daf8022322746dfa92c17d4691f4e3d` | `c3eda539c02b7bd3f363852298da9357b1b279b140e4a0d22608899ebb70e0eb` | 30629 |
| S120-024 | C | `packages/client/src/generated-effect/client.ts` | `841eb5ea3207fb66438e79be496b8a38ef98783f` | `c2b206c2500c701d46eb4ea3356fc1b47415397479faca6b7315dbdfdcf4fce3` | 191588 |
| S120-025 | C | `packages/client/src/effect.ts` | `7a7ad421735c04dc5a07b51f3591862abda39119` | `f6ed241fc9935c76389d65738bba5cbd348000cf8e58cdc4b5c08936b62da318` | 1527 |
| S120-026 | C | `packages/client/src/actions-transfer.ts` | `0d8607699a560ae9fb671f8bc37bc9d1b473424e` | `3403fb575546d15a203a063ae9e8135dac6593276bf056e63a918129fb9bd47d` | 9473 |
| S120-027 | C | `packages/client/src/actions-transfer-error.ts` | `314b2dc47f3e63182dec1324c1c31f3839dc12d9` | `bef765b9b85ec33b12317a84d6266d5713793768d3f4a63deba06d47c2a66477` | 5266 |
| S120-029 | C | `packages/server/src/handlers/actions-transfer.ts` | `4ebc1caf9fff2f31137697f479d873640108bdf4` | `70967706399cdd72146b42663469427bc5789dc85208ef18bfd17c0983a10771` | 1569 |
| S120-030 | C | `tooling/httpapi-codegen/src/index.ts` | `bc1fb010eb8b6856a1dee1720caf3b142395db4f` | `e83fb89c668d2fdcf51c7cb6568585811713d5042d2340bc8c9e2f038e34abe9` | 60208 |
| S120-031 | C | `tooling/httpapi-codegen/src/imported-effect.ts` | `31a83c34a3503ef25efc08a117d6dfb1e8e12e42` | `6d964ffc3b8cab09862ab6380cb096847b80f79bc01e7ace5a1bebdafcf3f0ed` | 7674 |
| S120-033 | C | `packages/client/src/generated/client.ts` | `e39b4833b48288e04fc6cb33cc1b590157cbc643` | `866c6a4c73ee9f4c8c56507a72f527c76ed623f1725e9152391b9a668ff8b94b` | 160218 |
| S120-034 | H | `packages/client/src/generated/client.ts` | `93cab27e0b902d6e8fbd21d6aaec320a2b9fe09c` | `f032a64d8223ac1b584ba17cf39e7f8da9e0be05f88682425692304a3a8ba20b` | 146714 |
| S120-035 | H | `tooling/httpapi-codegen/src/index.ts` | `0467e68001715795e0851cf5d8a8b3dad1d75126` | `8a0e0c82edbddb08097d285ce523a80f70e9d98b764073941fecdefd0390b069` | 59915 |
| S120-036 | H | `packages/client/src/generated/.httpapi-codegen.json` | `190f92c2c10e6b0126e10ef23b217ef33688dd68` | `8c3b0fc3a95aed8ba5a2efe2033addb2e753444a15bc4b308f5deb618096b243` | 1086 |
| S120-037 | C | `packages/client/src/generated/.httpapi-codegen.json` | `9fcb59790658a841edc7ba21ed8b2576f398c04b` | `f76d26c34fbc7f0341c4f40f9d7ce983e320721740d384877c81d0e3a1366a07` | 1445 |
| S120-038 | H | `packages/client/src/generated-effect/.httpapi-codegen.json` | `4caf4225fe4d24c569bcdc5b4c4310580cea4bbb` | `4e839ccacb669ba2392da1a5173c08c6636c0b64f86f8faa79b0051969bd7285` | 300 |
| S120-039 | C | `packages/client/src/generated-effect/.httpapi-codegen.json` | `649f772e74fe8eec764fe221700d11853962d9c6` | `295e1aafa18f26d118427a95df3d4c3898c8c6f167ee4ac929c3e80f83297182` | 346 |
| S120-040 | H | `tooling/httpapi-codegen/src/layout.ts` | `b14d3a3f669e096c4e72d1fd2ad65ed8c483826f` | `5776ea12d48453e3858c455e01a927e2a55f60bf44637ee6309137ac48ba24dd` | 11580 |
| S120-041 | C | `tooling/httpapi-codegen/src/layout.ts` | `b14d3a3f669e096c4e72d1fd2ad65ed8c483826f` | `5776ea12d48453e3858c455e01a927e2a55f60bf44637ee6309137ac48ba24dd` | 11580 |
| S120-042 | H | `tooling/httpapi-codegen/src/error-symbol.ts` | `be665847a706a68b485b401fdb1a0ed0de05c6a6` | `069b7ba204ea55ab57772bd2036284a84f392a629f8c43b2eabc141e2d4c605d` | 3806 |
| S120-043 | C | `tooling/httpapi-codegen/src/error-symbol.ts` | `be665847a706a68b485b401fdb1a0ed0de05c6a6` | `069b7ba204ea55ab57772bd2036284a84f392a629f8c43b2eabc141e2d4c605d` | 3806 |
| S120-044 | H | `packages/client/src/actions-transfer.ts` | `0d8607699a560ae9fb671f8bc37bc9d1b473424e` | `3403fb575546d15a203a063ae9e8135dac6593276bf056e63a918129fb9bd47d` | 9473 |
| S120-045 | H | `packages/client/src/generated/types.ts` | `fca4633666a639d550065312a13e48c6ce221d12` | `2763d389d2694a6737719865cbabbbdfee937d81a86497b783c246cdaf76ef0f` | 462732 |
| S120-046 | C | `packages/client/src/generated/types.ts` | `bb4c294bd85258ba116ee03a58cc7a704fd3f878` | `55f55e327b82941fb4444d5d7cbbf7690a5448da0c11425e99610df7cfa94ad0` | 485537 |
| S120-047 | C | `packages/sdk-next/test/import-boundaries.test.ts` | `67768189e194eafe084bd2296ca9075e69ac8a4b` | `63a01bae854c4bf01c5a88e5230179268c59e3adad4d66bda0b56c51eb6804a4` | 1906 |
| S120-048 | C | `packages/server/test/client-contract-identity.test.ts` | `6438c7f63dc24ec9406f56be0f451c0e9c49bf9c` | `122799d92aee38fdf9a64316bcf31861df53fcf9d484cdda1566f0c559a151b9` | 3077 |
| S120-049 | C | `packages/client/test/type-conformance.test.ts` | `64f98d31bfc798b556e7d88f34d35116e89d9353` | `86191cde20c21a05d00e6f429ba4e702a7972b91b38b5ba8b58f6db94e1a49f1` | 5579 |
| S120-050 | C | `packages/client/test/effect.test.ts` | `63b5aab18dacd0867f0003b883c63bf1ee9245d6` | `a9aa0bb0af0f0fea62003efe897f90efeeab84c3338c1457c2067aea84185d73` | 11037 |
| S120-051 | C | `packages/client/test/promise.test.ts` | `1d54feb179564885693d6df8ee87d814f82b95a1` | `a411397d3f0cf5fbd3464057313674b414359cf183dfa963ef624af7a5d925e2` | 19706 |
| S120-052 | P | `modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/coverage.json` | `0d0b5ee24aa23ff8c509ebcfb8ec90837ce3b9f3` | `1bc6b1d714b3dadf7cff70325b6c5bc5705cc9edec58a5242b00af78007e50c3` | 454738 |
| S120-053 | P | `modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/source-manifest.json` | `7734388564a69712caea6ae92aff6affc9e1dcce` | `0128bbaf6f49cd47701c61f2dbf7bd30905565714ef7b9c9a4a44d8612bdc56c` | 178587 |
| S120-054 | P | `modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/surface-index.json` | `0075a2d899e3e4e5ac2f9d9a6e2869b668c0823d` | `93accdde3698097860bd203fec193327b0b8f2a7c433efd6f1ae97f5420b1ee1` | 637247 |
| S120-055 | P | `modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/producers/b/reading-classification.json` | `4d8825b9905a31e42ea6eeca82c40955350ab883` | `b803b166faa49ddbcf033f383e44fa55d12356cddabbf2f3de59c980b5ebd032` | 23506 |
| S120-056 | R | `docs/atlas-genesis-requalification/s1-review-counter-evidence-118.json` | `35bf11da5cba3c11b739ee96d701dab72a876608` | `dfe5e2552fbf2131c3e1870044a410c30e6b2fca0bd7f32207ccaef62d821190` | 443464 |
| S120-057 | C | `packages/client/src/generated/activity.ts` | `ecc019cc6a1c2ab9d296d4b059951bccc5650d6b` | `f7502c2bff10f3f9c915da1a4787b40a05d367a952f47a8f8631cdf422f803a0` | 4775 |
| S120-058 | C | `packages/client/src/generated-effect/activity.ts` | `12254a627c3fcf1e716ec01a3f90a8881c68461d` | `0194301270ba238f79332d4e4dbed709b4b205f34005f2aba5c12bef74ab65e7` | 3647 |
| S120-059 | C | `packages/client/src/generated/atlas.ts` | `6b15bdaab8879c58fcbf584322f860c61f984e20` | `47ed3094bd9236c8ef2bc5151da54f7d34c58b7d772bb2267fc46be37decad18` | 18145 |
| S120-060 | C | `packages/client/src/generated-effect/atlas.ts` | `f5680aaca44edae996994d240d755e3be691e1b7` | `d00d792e4498fe7bef43b77a06a82e180c33d503ecf3d207c64c54fd2011cfd3` | 24789 |
| S120-061 | C | `packages/client/src/generated/models.ts` | `898d477cdba99d8a5cdd1db933abdc52440ec30b` | `92d3ef36f61d63e0606fa8b9147019448b9a7db70315fa05c92c5e4eb60c69bf` | 1725 |
| S120-062 | C | `packages/client/src/generated-effect/models.ts` | `428fa889898ece088f863122e9bf06326cba0576` | `37355b8ff512eab2eac856b82189d976a5fb1edbd59990b82e86e6f878e837ce` | 2110 |
| S120-063 | C | `packages/client/src/generated/models-types.ts` | `cdcf9bfae773f97852d8af6bc58e7af374dfea38` | `b133ea1cb91a183c021acf595bcd41cefab341f1b886884870d2e2f3ad0d7181` | 13933 |
| S120-064 | C | `packages/client/src/generated/atlas-types.ts` | `eded07d611e627918205cf7fbdd909ec45314240` | `de3fa9315261b425e94d4dc7243b949cf34ed1424f8dc29b90157a8c18ec9b9c` | 1890 |
| S120-065 | C | `packages/client/src/generated/atlas-types-part-1.ts` | `373f731b003a168adf726d03cfc6a2436d1b6008` | `b5b5700568db56aad2fdd6c2bef72b5bec08e4b2fd9e712643dcf7ca83a56d90` | 13740 |
| S120-066 | C | `packages/client/src/generated/atlas-types-part-2.ts` | `24dc2f7e2fb813910c439ca8025f677fdf622fbd` | `09f16344c12cd9288514703e9f7af2285996357610e62a6d41460f5ccfd6e835` | 9729 |
| S120-067 | C | `packages/client/src/generated/atlas-types-part-3.ts` | `ae6f356b9fe5f9fc286d22dff2d9b01c249f3239` | `6f4119b27ea023512c9a0c9606491b9264c750e44c1fdc4151ccdd6859230422` | 10728 |
| S120-068 | C | `packages/client/src/generated/atlas-types-part-4.ts` | `a529cd150778b45c58846e42e17ddd2e5038fe85` | `912387b2b9d90166ec9a93446506da6ac9b54bdb993525cdd56ef7c22d28d518` | 10477 |
| S120-069 | C | `packages/client/src/generated/atlas-types-part-5.ts` | `1f27eb529ecd0df2ea3edc515710742f501512b0` | `8f67d13d10faa6c352232caa04e465027c93441179b765105834fc20790e9a9b` | 11209 |
| S120-070 | C | `packages/client/src/generated/atlas-types-part-6.ts` | `412c1d8c04ffa255d2ba19045723fc4cf7ba26e1` | `c635f0058e9435435c05e631090f1f1aeef3a1f8faa17b508cd9778dddefa302` | 12790 |
| S120-071 | C | `packages/client/src/generated/atlas-types-part-7.ts` | `78185ee1f15df9858117e5cebe04951ff6aefc3d` | `7d3600b901fdc06053cb1b797850415e5096388a156bd5a671b9bec7cb3fc29f` | 6961 |
| S120-072 | C | `packages/client/src/generated/activity-types.ts` | `b574ffce31983a271a26675ebd1b79c7080a37cf` | `6dd6d1ecc161e2dbb00d39d390db041321fb63c5b85d30ffcaeab587794167d9` | 570 |
| S120-073 | C | `packages/client/src/generated/activity-types-part-1.ts` | `8ea197cda76424ae91473eb5e08f184a1490edc9` | `87fbd0442ab33be426874f582adb7de3fcc50ca120e2560951107ac5769d60b1` | 10761 |
| S120-074 | C | `packages/client/src/generated/activity-types-part-2.ts` | `ed71d06648f3f5cf811a59a7ab25355cb34050be` | `443c91ae78dda2c4f14e7ebef187cb074b6f02ccd469e192dec0bbe09682fed8` | 3629 |

## Novos recortes literais e diffs

Offsets são bytes UTF-8, início inclusivo/fim exclusivo; linhas são 1-based. Cada bloco literal contém somente a faixa indicada. Os diffs são derivados de duas faixas literais e rotulados como tal. Nenhuma omissão dentro de uma faixa está escondida por reticências. Os recortes não relacionados a um pedido foram deixados no superset.


### R001 — SDK Next: complete embedded composition

S120-001; linhas 1–134; bytes [0,6018); SHA do recorte `90df48fce5236899aff1a53fc541e58735024e4a1113d5823764dcd75956a278`.

````typescript
import { Orchestra } from "@orchestra/client/effect"
import { ClaudeCodeAccount } from "@orchestra/core/claude-code-account"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Host } from "@orchestra/core/host"
import { PermissionSaved } from "@orchestra/core/permission"
import { ApplicationTools } from "@orchestra/core/tool/application-tools"
import { createEmbeddedRoutes } from "@orchestra/server/routes"
import { Principal } from "@orchestra/server/principal"
import { CapabilityOperator } from "@orchestra/core/capability/operator/index"
import { Context, Effect, Exit, Layer, Scope } from "effect"
import { FetchHttpClient, HttpRouter, HttpServer } from "effect/unstable/http"
import { makeOperatorTransport } from "./operator-transport"
import { StorageCustody } from "./storage-custody"

export { StoreInUseError, UnsupportedStoreError } from "./storage-custody"

export type Options = {
  readonly database?: string
  readonly host?: ReadonlyArray<Host.Contribution>
}

const databaseContribution = "sdk-next-database"

export const create = Effect.fn("Orchestra.create")(function* (options?: Options) {
  const filename = options?.database ?? Database.defaultFilename
  const contributions = (options?.host ?? []).map((item) =>
    Object.freeze({
      ...item,
      replacements:
        item.replacements && Object.freeze(item.replacements.map((pair) => Object.freeze([pair[0], pair[1]] as const))),
      nodes: item.nodes && Object.freeze([...item.nodes]),
      locationNodes: item.locationNodes && Object.freeze([...item.locationNodes]),
    }),
  )
  yield* Effect.try({
    try: () => {
      Host.merge([...contributions, { id: databaseContribution }])
      if (
        contributions.some(
          (item) =>
            item.replacements?.some((pair) => pair[0].name === Database.node.name) ||
            item.nodes?.some((node) => node.name === Database.node.name),
        )
      )
        throw new Error("Host contributions may not own Database; use the database option")
    },
    catch: (cause) => new StorageCustody.UnsupportedStoreError({ filename, reason: String(cause) }),
  })
  const parent = yield* Scope.Scope
  return yield* Effect.uninterruptibleMask((restore) =>
    Effect.gen(function* () {
      const scope = yield* Scope.make()
      yield* Scope.addFinalizerExit(parent, (exit) => Scope.close(scope, exit))
      return yield* restore(
        Effect.gen(function* () {
          // Registered first, custody closes its retained handle and releases its token after every host resource.
          const custody = yield* StorageCustody.acquire(filename)
          const memoMap = yield* Layer.makeMemoMap
          const selected = Database.layerFromPath(custody.filename)
          const databaseContext = yield* Layer.buildWithMemoMap(
            filename === ":memory:" ? Layer.fresh(selected) : selected,
            memoMap,
            scope,
          )
          const database = Context.get(databaseContext, Database.Service)
          yield* custody.confirm(database)
          // Acquire memory only once: passing a fresh layer to both graphs would create two separate stores.
          const bound = Layer.succeed(Database.Service, database)
          const hosts: readonly Host.Contribution[] = Object.freeze([
            ...contributions,
            { id: databaseContribution, replacements: [[Database.node, bound]] },
          ])
          const merged = Host.merge(hosts)
          const context = yield* Layer.buildWithMemoMap(
            AppNodeBuilder.build(
              LayerNode.group([
                Database.node,
                ApplicationTools.node,
                PermissionSaved.node,
                ClaudeCodeAccount.node,
                ...merged.nodes,
              ]),
              merged.replacements,
              merged.locationNodes,
            ),
            memoMap,
            scope,
          )
          const tools = Context.get(context, ApplicationTools.Service)
          const permissions = Context.get(context, PermissionSaved.Service)
          const account = Context.get(context, ClaudeCodeAccount.Service)
          const operator = yield* CapabilityOperator.make({
            principal: Principal.account(),
            scope: { placements: "instance", actions: ["*"] },
          }).pipe(Effect.orDie)
          const web = yield* Effect.acquireRelease(
            Effect.sync(() =>
              HttpRouter.toWebHandler(
                createEmbeddedRoutes({ operator, host: hosts }).pipe(
                  HttpRouter.provideRequest(
                    Layer.mergeAll(
                      Layer.succeed(PermissionSaved.Service, permissions),
                      Layer.succeed(ClaudeCodeAccount.Service, account),
                    ),
                  ),
                  Layer.provide(HttpServer.layerServices),
                ),
                { disableLogger: true, memoMap },
              ),
            ),
            (web) => Effect.promise(web.dispose),
          )
          const transport = yield* makeOperatorTransport(web.handler, operator).pipe(Effect.orDie)
          const client = yield* Orchestra.make({ baseUrl: "http://orchestra.local", headers: transport.headers }).pipe(
            Effect.provide(FetchHttpClient.layer),
            Effect.provideService(FetchHttpClient.Fetch, transport.fetch),
          )
          return { ...client, tools: { register: tools.register } }
        }).pipe(
          Effect.provideService(Scope.Scope, scope),
          Effect.onExit((exit) => (Exit.isFailure(exit) ? Scope.close(scope, exit) : Effect.void)),
        ),
      )
    }),
  )
})

export type Interface = Effect.Success<ReturnType<typeof create>>

export class Service extends Context.Service<Service, Interface>()("@orchestra/sdk-next/Orchestra") {}

export const layer = Layer.effect(Service, create())
````


### R002 — SDK Next: complete operator transport and bearer renewal

S120-002; linhas 1–28; bytes [0,1926); SHA do recorte `66c8859b258c61ee0aa245c3758707eccc73ef3478b1b222f4865e6bfa30e768`.

````typescript
import type { CapabilityOperatorContract } from "@orchestra/core/capability/operator/contract"
import { Effect, Exit, Semaphore } from "effect"

/** Owning host transport: bearer renewal never delegates authority to request bodies or foreign headers. */
export const makeOperatorTransport = Effect.fn("Orchestra.makeOperatorTransport")(function* (
  handler: (request: Request) => Promise<Response>, operator: CapabilityOperatorContract.Interface,
) {
  const first = yield* operator.issue({ origin: "sdk" })
  const current = { credential: first }
  const renewal = Semaphore.makeUnsafe(1)
  const fetch = Object.assign((input: RequestInfo | URL, init?: RequestInit) => Effect.runPromise(Effect.gen(function* () {
    const request = new Request(input, init)
    // Preserve explicit per-request credentials. Only our captured default is eligible for host renewal.
    if (request.headers.get("authorization") !== `Bearer ${first.bearer}`) return yield* Effect.promise(() => handler(request))
    const credential = yield* renewal.withPermit(Effect.gen(function* () {
      const authenticated = yield* operator.authenticate(current.credential.bearer).pipe(Effect.exit)
      if (Exit.isSuccess(authenticated)) return current.credential
      if (!authenticated.cause.reasons.length || !authenticated.cause.reasons.every((reason) => reason._tag === "Fail" &&
        reason.error._tag === "Capability.Failure" && reason.error.code === "authentication_required"))
        return yield* Effect.failCause(authenticated.cause)
      current.credential = yield* operator.issue({ origin: "sdk" })
      return current.credential
    }))
    request.headers.set("authorization", `Bearer ${credential.bearer}`)
    return yield* Effect.promise(() => handler(request))
  })), { preconnect: () => undefined }) satisfies typeof globalThis.fetch
  return { fetch, headers: Object.freeze({ Authorization: `Bearer ${first.bearer}` }) }
})
````


### R003 — Server: complete route composition, application services and middleware layers

S120-003; linhas 1–175; bytes [0,8332); SHA do recorte `55a27e6fa89fa6972d9aac5d2b0eb9861c657968f53720e4499d8f3173a33ee3`.

````typescript
export type { HttpExtension } from "./http-extensions"
export { isHttpExtensionMount } from "./http-extensions"
import type { HttpExtension } from "./http-extensions"
import { httpExtensionsLayer } from "./http-extensions"
import { Database } from "@orchestra/core/database/database"
import { ActivityWorktreeRegistry } from "./activity-worktree"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { httpClient, llmClient } from "@orchestra/core/effect/app-node-platform"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { EventV2 } from "@orchestra/core/event"
import { ClaudeCodeAccount } from "@orchestra/core/claude-code-account"
import { Credential } from "@orchestra/core/credential"
import { Board } from "@orchestra/core/board/board"
import { FSUtil } from "@orchestra/core/fs-util"
import { AppProcess } from "@orchestra/core/process"
import { Npm } from "@orchestra/core/npm"
import { Observability } from "@orchestra/core/observability"
import { GitCli } from "@orchestra/core/git-cli"
import { Global } from "@orchestra/core/global"
import { Installation } from "@orchestra/core/installation/service"
import { ProjectV2 } from "@orchestra/core/project"
import { Host } from "@orchestra/core/host"
import { PermissionSaved } from "@orchestra/core/permission"
import { PtyTicket } from "@orchestra/core/pty"
import { ScheduledTask } from "@orchestra/core/scheduled-task"
import { SessionRecoveryControl, SessionSubagentModels, SessionV2 } from "@orchestra/core/session"
import { SessionProcess } from "@orchestra/core/session-process"
import { MoveSession } from "@orchestra/core/control-plane/move-session"
import { TaskBackground } from "@orchestra/core/tool/task-background"
import { SessionExecution } from "@orchestra/core/session/execution"
import { LocationServiceMap } from "@orchestra/core/location-service-map"
import { SessionExecutionLocal } from "@orchestra/core/host/session-execution"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { ResearchArtifacts } from "@orchestra/core/research/artifacts"
import { HttpRouter, HttpServer, HttpServerResponse } from "effect/unstable/http"
import { HttpApiBuilder, OpenApi } from "effect/unstable/httpapi"
import { Effect, Layer, Option } from "effect"
import { Api } from "./api"
import { ServerAuth } from "./auth"
import { BodyLimit } from "./body-limit"
import { corsLayer } from "./cors"
import { hostPolicyLayer } from "./host-policy"
import { handlers } from "./handlers"
import { ArtifactWorktreeProvider } from "./handlers/capability-artifacts"
import type { CapabilityArtifacts } from "@orchestra/core/capability/artifact/index"
import { authorizationLayer } from "./middleware/authorization"
import { schemaErrorLayer } from "./middleware/schema-error"
import { layer } from "./middleware/node-request-cancellation"
import { PtyEnvironment } from "@orchestra/core/host/pty-environment"
import { layer as inboxLocationLayer } from "./inbox-location"
import { layer as locationLayer } from "./location"
import { WebUi } from "./web-ui"
import { sessionLocationLayer } from "./middleware/session-location"
import { capabilityAuthorizationLayer } from "./middleware/capability-authorization"
import { ServerOperator } from "./operator"
import { ServerContentTicket } from "./capability-content-ticket"
import { ServerCapabilityVerification } from "./capability-verification"
import type { CapabilityOperatorContract } from "@orchestra/core/capability/operator/contract"
import type { CapabilityConnectionSetupContract } from "@orchestra/core/capability/connection/setup-contract"

const applicationServices = LayerNode.group([
  Database.node,
  EventV2.node,
  Observability.metricsNode,
  httpClient,
  ToolOutputStore.cleanupNode,
  ResearchArtifacts.node,
  SessionV2.node,
  SessionExecution.node,
  SessionSubagentModels.node,
  SessionRecoveryControl.node,
  SessionProcess.node,
  MoveSession.node,
  TaskBackground.node,
  ScheduledTask.node,
  ScheduledTask.daemonNode,
  PermissionSaved.node,
  PtyTicket.node,
  Credential.node,
  ClaudeCodeAccount.node,
  PtyEnvironment.node,
  LocationServiceMap.node,
  FSUtil.node,
  AppProcess.node,
  Npm.node,
  llmClient,
  GitCli.node,
  Global.node,
  ProjectV2.node,
  Installation.node,
  Board.node,
])

export interface Options {
  readonly artifact?: CapabilityArtifacts.WorktreeProvider
  readonly httpExtensions?: readonly HttpExtension[]
  readonly password?: string
  /** Product contributions the application composes (apps/cli `CliHost.contributions`); sdk-next passes none. */
  readonly host?: ReadonlyArray<Host.Contribution>
  /** Directory of the built web UI; when set, the server also serves it at `/`. */
  readonly webRoot?: string
  /** Extra origins the server answers cross-origin, besides the local and desktop ones. */
  readonly cors?: ReadonlyArray<string>
  /** Allowed HTTP hostnames; omitted leaves host admission to the embedding application. */
  readonly allowedHosts?: ReadonlyArray<string>
  /** Replaces the capability operator; tests and sdk-next embed their own. */
  readonly operator?: CapabilityOperatorContract.Interface
  /** Replaces the capability setup verifier; tests avoid vendor calls with it. */
  readonly verifier?: CapabilityConnectionSetupContract.Verifier
}

export function createRoutes(options: Options = {}) {
  return makeRoutes(
    options.password
      ? ServerAuth.Config.configLayer({ username: "orchestra", password: Option.some(options.password) })
      : ServerAuth.Config.layer,
    options,
  )
}

export function createEmbeddedRoutes(options: Pick<Options, "host" | "operator" | "verifier" | "allowedHosts" | "httpExtensions"> = {}) {
  return makeRoutes(ServerAuth.Config.configLayer({ username: "orchestra", password: Option.none() }), options)
}

function makeRoutes<AuthError, AuthServices>(
  auth: Layer.Layer<ServerAuth.Config, AuthError, AuthServices>,
  options: Omit<Options, "password">,
) {
  const merged = Host.merge(options.host ?? [])
  // Contributed global nodes add services and may not fail, so the root keeps the application services' types.
  const serviceLayer: Layer.Layer<
    LayerNode.Output<typeof applicationServices>,
    LayerNode.Error<typeof applicationServices>
  > = AppNodeBuilder.build(
    LayerNode.group([applicationServices, ...merged.nodes]),
    [[SessionExecution.node, SessionExecutionLocal.node], ...merged.replacements],
    merged.locationNodes,
  )

  const api = HttpApiBuilder.layer(Api).pipe(
    Layer.provide(handlers),
    Layer.provide(Layer.succeed(ArtifactWorktreeProvider, options.artifact)),
    Layer.provide(merged.references),
    Layer.provide(sessionLocationLayer),
    Layer.provide(inboxLocationLayer),
    Layer.provide(locationLayer),
    Layer.provide(authorizationLayer),
    Layer.provide(capabilityAuthorizationLayer),
    Layer.provide(schemaErrorLayer),
    Layer.provide(auth),
    Layer.provide(options.operator ? Layer.succeed(ServerOperator.Service, options.operator) : ServerOperator.layer),
    Layer.provide(ServerContentTicket.layer),
    Layer.provide(options.verifier ? Layer.succeed(ServerCapabilityVerification.Service, options.verifier) : ServerCapabilityVerification.layer),
    Layer.provide(ActivityWorktreeRegistry.layer()),
    Layer.provide(serviceLayer),
    // The desktop renderer (`oc://renderer`) calls a desktop-owned server cross-origin, as the earlier runtime did.
    Layer.provide(corsLayer({ cors: options.cors })),
    Layer.provide(BodyLimit.layer),
    Layer.provide(layer),
  )
  // The spec serializes every endpoint. Keep it available without building it before the listener starts.
  let documentation: HttpServerResponse.HttpServerResponse | undefined
  const openApi = HttpRouter.add("GET", "/openapi.json", Effect.sync(() =>
    documentation ??= HttpServerResponse.jsonUnsafe(OpenApi.fromApi(Api)),
  ))
  return Layer.mergeAll(api, openApi, options.webRoot ? WebUi.layer(options.webRoot) : Layer.empty).pipe(
    Layer.provide(httpExtensionsLayer(options.httpExtensions ?? [])),
    Layer.provide(hostPolicyLayer(options.allowedHosts)),
  )
}

export const routes = Layer.suspend(() => createRoutes())

export const webHandler = () =>
  HttpRouter.toWebHandler(routes.pipe(Layer.provide(HttpServer.layerServices)), { disableLogger: true })
````


### R004 — Server: complete auth configuration and credential predicates

S120-004; linhas 1–69; bytes [0,2339); SHA do recorte `9be7a9057d6527dff6b591242913762636e95bdbb7563bed95e8ec9d031df634`.

````typescript
export * as ServerAuth from "./auth"

import { createHash, timingSafeEqual } from "node:crypto"
import { Config as EffectConfig, Context, Effect, Layer, Option, Redacted } from "effect"

export type Credentials = {
  password?: string
  username?: string
}

export type DecodedCredentials = {
  readonly username: string
  readonly password: Redacted.Redacted
}

export type Info = {
  readonly password: Option.Option<string>
  readonly username: string
}

export class Config extends Context.Service<Config, Info>()("@orchestra/ServerAuthConfig") {
  static configLayer(input: Info) {
    return Layer.succeed(this, this.of(input))
  }

  static get layer() {
    return Layer.effect(
      this,
      Effect.gen(function* () {
        return Config.of(
          yield* EffectConfig.all({
            password: EffectConfig.string("ORCHESTRA_SERVER_PASSWORD").pipe(EffectConfig.option),
            username: EffectConfig.string("ORCHESTRA_SERVER_USERNAME").pipe(EffectConfig.withDefault("orchestra")),
          }),
        )
      }),
    )
  }
}

export function required(config: Info) {
  return Option.isSome(config.password) && config.password.value !== ""
}

export function authorized(credentials: DecodedCredentials, config: Info) {
  if (Option.isNone(config.password)) return false
  // Both sides are compared even when the username is wrong, so timing does not say which half failed.
  const username = same(credentials.username, config.username)
  const password = same(Redacted.value(credentials.password), config.password.value)
  return username && password
}

// Hashing first gives timingSafeEqual equal-length inputs, so the length of the secret does not leak either.
function same(a: string, b: string) {
  return timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest())
}

export function header(credentials?: Credentials) {
  const password = credentials?.password ?? process.env.ORCHESTRA_SERVER_PASSWORD
  if (!password) return undefined

  return `Basic ${Buffer.from(`${credentials?.username ?? process.env.ORCHESTRA_SERVER_USERNAME ?? "orchestra"}:${password}`).toString("base64")}`
}

export function headers(credentials?: Credentials) {
  const authorization = header(credentials)
  if (!authorization) return undefined
  return { Authorization: authorization }
}
````


### R005 — Server: complete basic authorization branch, including no-password branch

S120-005; linhas 1–65; bytes [0,3206); SHA do recorte `07734b4c881ba2bb586f7a6561dfd6b77be70bf56d6d5f152dfdf1c4dba1e93f`.

````typescript
import { ServerAuth } from "../auth"
import { UnauthorizedError } from "@orchestra/protocol/errors"
import { Authorization } from "@orchestra/protocol/middleware/authorization"
export { Authorization } from "@orchestra/protocol/middleware/authorization"
import { hasPtyConnectTicketURL } from "@orchestra/protocol/groups/pty"
import { hasCapabilityContentTicketURL } from "@orchestra/protocol/groups/capability-artifacts"
import { Effect, Encoding, Layer, Redacted } from "effect"
import { HttpEffect, HttpServerRequest, HttpServerResponse } from "effect/unstable/http"

const AUTH_TOKEN_QUERY = "auth_token"
// EventSource and WebSocket cannot set an Authorization header, so only their routes read credentials
// from the query string. Everywhere else a URL credential would leak into logs and history for nothing.
const AUTH_TOKEN_QUERY_PATH = /^\/api\/(?:event|session\/[^/]+\/event|pty\/[^/]+\/connect)$/
const WWW_AUTHENTICATE = 'Basic realm="Secure Area"'

function emptyCredential() {
  return { username: "", password: Redacted.make("") }
}

function decodeCredential(input: string) {
  return Effect.fromResult(Encoding.decodeBase64String(input)).pipe(
    Effect.match({
      onFailure: emptyCredential,
      onSuccess: (header) => {
        const separator = header.indexOf(":")
        if (separator === -1) return emptyCredential()
        return { username: header.slice(0, separator), password: Redacted.make(header.slice(separator + 1)) }
      },
    }),
  )
}

function credentialFromRequest(request: HttpServerRequest.HttpServerRequest) {
  const url = new URL(request.url, "http://localhost")
  const token = AUTH_TOKEN_QUERY_PATH.test(url.pathname) ? url.searchParams.get(AUTH_TOKEN_QUERY) : null
  if (token) return decodeCredential(token)
  const match = /^Basic\s+(.+)$/i.exec(request.headers.authorization ?? "")
  if (match) return decodeCredential(match[1])
  return Effect.succeed(emptyCredential())
}

export const authorizationLayer = Layer.effect(
  Authorization,
  Effect.gen(function* () {
    const config = yield* ServerAuth.Config
    if (!ServerAuth.required(config)) return Authorization.of((effect) => effect)
    return Authorization.of((effect) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest
        // Browsers cannot set headers on WebSocket upgrades, so a ticketed PTY connect skips
        // credential checks here; the connect handler consumes and validates the ticket.
        const url = new URL(request.url, "http://localhost")
        if (hasPtyConnectTicketURL(url)) return yield* effect
        // Media elements cannot send headers either; the content handler verifies the HMAC ticket.
        if (hasCapabilityContentTicketURL(url)) return yield* effect
        const credential = yield* credentialFromRequest(request)
        if (ServerAuth.authorized(credential, config)) return yield* effect
        yield* HttpEffect.appendPreResponseHandler((_request, response) =>
          Effect.succeed(HttpServerResponse.setHeader(response, "www-authenticate", WWW_AUTHENTICATE)),
        )
        return yield* new UnauthorizedError({ message: "Authentication required" })
      }),
    )
  }),
)
````


### R006 — Server: complete capability authorization and authority frame

S120-006; linhas 1–85; bytes [0,4035); SHA do recorte `437afc6342984a2cabf7cd72c01ea77c4422fb61761d1a24b2a8bf867f798c88`.

````typescript
import { randomUUID } from "node:crypto"
import { ForbiddenError, UnauthorizedError } from "@orchestra/protocol/errors"
import { CapabilityAuthorization } from "@orchestra/protocol/middleware/capability-authorization"
export { CapabilityAuthorization } from "@orchestra/protocol/middleware/capability-authorization"
import type { CapabilityOperatorContract } from "@orchestra/core/capability/operator/contract"
import { Capability } from "@orchestra/schema/capability"
import { Cause, Context, Effect, Encoding, Layer, Redacted, Result } from "effect"
import { HttpServerRequest } from "effect/unstable/http"
import { ServerAuth } from "../auth"
import { ServerOperator } from "../operator"

/** The authority this request authenticated as; content tickets bind to it so a ticket never widens access. */
export const RequestAuthority = Context.Reference<CapabilityOperatorContract.Authority | undefined>(
  "@orchestra/server/CapabilityRequestAuthority", { defaultValue: () => undefined },
)

export const capabilityAuthorizationLayer = Layer.effect(
  CapabilityAuthorization,
  Effect.gen(function* () {
    const config = yield* ServerAuth.Config
    const operator = yield* ServerOperator.Service

    return CapabilityAuthorization.of((effect) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest
        const authority = yield* Effect.gen(function* () {
          if (ServerAuth.required(config)) {
            const credential = decodeBasic(request.headers.authorization ?? "")
            if (!credential || !ServerAuth.authorized(credential, config)) {
              return yield* new UnauthorizedError({ message: "Authentication required" })
            }
            return operator.configured
          }

          const bearer = /^Bearer ([A-Za-z0-9_-]{43})(?![\s\S])/.exec(request.headers.authorization ?? "")
          if (!bearer) return yield* new UnauthorizedError({ message: "Authentication required" })
          return yield* operator.authenticate(bearer[1])
        })

        const idempotencyKey = request.headers["idempotency-key"]
        if (idempotencyKey !== undefined && !/^[A-Za-z0-9_-]{1,128}(?![\s\S])/.test(idempotencyKey)) {
          return yield* new ForbiddenError({ message: "Request denied" })
        }

        // Only Core's private request frame carries authority. Caller-supplied IDs are not grants.
        return yield* operator.withRequest(authority, { requestID: randomUUID(), idempotencyKey },
          Effect.provideService(effect, RequestAuthority, authority))
      }).pipe(
        // Keep every defect, interrupt and failure annotation, including mixed lifecycle causes.
        Effect.catchCause((cause) =>
          Effect.failCause(
            Cause.fromReasons(
              cause.reasons.flatMap((reason) => {
                if (reason._tag !== "Fail") return [reason]
                return Cause.fail(
                  reason.error instanceof Capability.Failure ? capabilityError(reason.error) : reason.error,
                ).reasons.map((next) => next.annotate(Context.makeUnsafe(new Map(reason.annotations))))
              }),
            ),
          ),
        ),
      ),
    )
  }),
)

function decodeBasic(header: string) {
  const match = /^Basic ([A-Za-z0-9+/]+={0,2})(?![\s\S])/i.exec(header)
  if (!match) return undefined
  const decoded = Encoding.decodeBase64String(match[1])
  if (Result.isFailure(decoded) || Encoding.encodeBase64(decoded.success) !== match[1]) return undefined
  const separator = decoded.success.indexOf(":")
  if (separator === -1) return undefined
  return {
    username: decoded.success.slice(0, separator),
    password: Redacted.make(decoded.success.slice(separator + 1)),
  }
}

export function capabilityError(error: Capability.Failure) {
  if (error.code === "authentication_required" || error.code === "authentication_revoked") {
    return new UnauthorizedError({ message: "Authentication required" })
  }
  return new ForbiddenError({ message: "Request denied" })
}
````


### R007 — Protocol API: complete import block

S120-008; linhas 1–59; bytes [0,3267); SHA do recorte `d41210eef5c0af8001f9a842c95dad09e5122cb08f1e6c55f67eaaa858b6dc31`.

````typescript
import { Context } from "effect"
import { HttpApi, HttpApiGroup, HttpApiMiddleware, OpenApi } from "effect/unstable/httpapi"
import { SchemaErrorMiddleware } from "./middleware/schema-error"
import { MessageGroup } from "./groups/message"
import { ModelGroup } from "./groups/model"
import { ProviderGroup } from "./groups/provider"
import { makeSessionGroup } from "./groups/session"
import { makePermissionGroup } from "./groups/permission"
import { makeFileSystemGroup } from "./groups/fs"
import { VcsGroup } from "./groups/vcs"
import { CommandGroup } from "./groups/command"
import { McpGroup } from "./groups/mcp"
import { LspGroup } from "./groups/lsp"
import { FormatterGroup } from "./groups/formatter"
import { SkillGroup } from "./groups/skill"
import { BehaviorGroup } from "./groups/behavior"
import { EventGroup, makeEventGroup } from "./groups/event"
import type { Definition } from "@orchestra/schema/event"
import { AgentGroup } from "./groups/agent"
import { HealthGroup } from "./groups/health"
import { ActivityGroup } from "./groups/activity"
import { InstallationGroup } from "./groups/installation"
import { PtyGroup } from "./groups/pty"
import { makeQuestionGroup } from "./groups/question"
import { ReferenceGroup } from "./groups/reference"
import { Authorization } from "./middleware/authorization"
import { LocationGroup } from "./groups/location"
import { IntegrationGroup } from "./groups/integration"
import { CredentialGroup } from "./groups/credential"
import { ProjectCopyGroup } from "./groups/project-copy"
import { ProjectGroup } from "./groups/project"
import { LeanGroup } from "./groups/lean"
import { RagStudioGroup } from "./groups/rag-studio"
import { AtlasGroup } from "./groups/atlas"
import { ConfigGroup } from "./groups/config"
import { TrustGroup } from "./groups/trust"
import { BoardGroup } from "./groups/board"
import { RelayDocumentGroup, RelayPublishGroup } from "./groups/relay-document"
import { RelayHookGroup } from "./groups/relay-hook"
import { RelayRunGroup } from "./groups/relay-run"
import { GuardrailGroup } from "./groups/guardrail"
import { InboxGroup } from "./groups/inbox"
import { MeetingGroup } from "./groups/meeting"
import { PullRequestGroup } from "./groups/pull-request"
import { ScheduleGroup } from "./groups/schedule"
import { makeResearchArtifactGroup } from "./groups/research-artifact"
import { ActionsBindingGroup } from "./groups/actions-binding"
import { ActionsOperationGroup } from "./groups/actions-operation"
import { ActionsWorkflowGroup } from "./groups/actions-workflow"
import { ActionsRunGroup } from "./groups/actions-run"
import { ActionsJobGroup } from "./groups/actions-job"
import { ActionsPipelineGroup } from "./groups/actions-pipeline"
import { ActionsResourceGroup } from "./groups/actions-resource"
import { ActionsSourceGroup } from "./groups/actions-source"
import { ActionsTransferGroup } from "./groups/actions-transfer"
import { makeCapabilityOperatorGroup } from "./groups/capability-operator"
import { makeCapabilityConnectionsGroup } from "./groups/capability-connections"
import { CapabilityContentGroup, makeCapabilityArtifactsGroup } from "./groups/capability-artifacts"
import { makeCapabilitySchedulesGroup } from "./groups/capability-schedules"
````


### R008 — Client contract: complete import block

S120-009; linhas 1–3; bytes [0,204); SHA do recorte `eaeb46d954064de76f831febb8e34e496a5a7ff5e18d9a77619728647ffeaab1`.

````typescript
import { makeDefaultApi } from "@orchestra/protocol/api"
import { InvalidRequestError, SessionNotFoundError } from "@orchestra/protocol/errors"
import { HttpApiMiddleware } from "effect/unstable/httpapi"
````


### R009 — Client contract: complete groupNames and endpointNames maps

S120-009; linhas 26–125; bytes [953,4662); SHA do recorte `5afd52d0be88169f485ca89ed347d02e23985d27eb610db2be8043542da38f46`.

````typescript
export const groupNames = {
  "server.health": "health",
  "server.activity": "activity",
  "server.installation": "installation",
  "server.location": "location",
  "server.agent": "agents",
  "server.session": "sessions",
  "server.research": "research",
  "server.message": "messages",
  "server.model": "models",
  "server.provider": "providers",
  "server.integration": "integrations",
  "server.credential": "credentials",
  "server.permission": "permissions",
  "server.fs": "files",
  "server.vcs": "vcs",
  "server.command": "commands",
  "server.mcp": "mcp",
  "server.skill": "skills",
  "server.behavior": "behaviors",
  "server.event": "events",
  "server.pty": "ptys",
  "server.question": "questions",
  "server.reference": "references",
  "server.projectCopy": "projectCopies",
  "server.project": "projects",
  "server.lean": "lean",
  "server.ragStudio": "ragStudio",
  "server.atlas": "atlas",
  "server.config": "config",
  "server.trust": "server.trust",
  "server.relay.document": "relayDocuments",
  "server.relay.publish": "relayPublish",
  "server.relay.hook": "relayHooks",
  "server.relay.run": "relayRuns",
  "server.pullRequest": "pullRequests",
  "server.guardrail": "guardrail",
  "server.meeting": "meeting",
  "server.schedule": "schedules",
  "server.actionsBinding": "actionsBindings",
  "server.actionsOperation": "actionsOperations",
  "server.actionsWorkflow": "actionsWorkflows",
  "server.actionsRun": "actionsRuns",
  "server.actionsJob": "actionsJobs",
  "server.actionsPipeline": "actionsPipelines",
  "server.actionsResource": "actionsResources",
  "server.actionsTransfer": "actionsTransfers",
  "server.actionsSource": "actionsSource",
  "server.lsp": "server.lsp",
  "server.formatter": "server.formatter",
  "server.board": "server.board",
  "server.capability.operator": "operator",
  "server.capability.connections": "connections",
  "server.capability.artifacts": "artifacts",
  "server.capability.schedules": "capabilitySchedules",
  "server.inbox": "server.inbox",
} as const

export const endpointNames = {
  "capability.connection.connect": "connect",
  "capability.target.get": "getTarget",
  "capability.binding.list": "bindings",
  "capability.connection.targets": "targets",
  "capability.target.create": "createTarget",
  "capability.target.retarget": "retargetTarget",
  "capability.target.remove": "removeTarget",
  "capability.binding.put": "bind",
  "capability.binding.remove": "unbind",
  "agent.file.get": "getFile",
  "agent.file.update": "updateFile",
  "session.messages": "list",
  "integration.connect.key": "connectKey",
  "integration.connect.oauth": "connectOauth",
  "integration.oauth.status": "oauthStatus",
  "integration.oauth.complete": "oauthComplete",
  "integration.oauth.cancel": "oauthCancel",
  "integration.attempt.status": "attemptStatus",
  "integration.attempt.complete": "attemptComplete",
  "integration.attempt.cancel": "attemptCancel",
  "integration.disconnect": "disconnect",
  "provider.claudeCode.account": "claudeCodeAccount",
  "provider.claudeCode.login": "claudeCodeLogin",
  "provider.claudeCode.loginCode": "claudeCodeLoginCode",
  "mcp.config": "config",
  "mcp.tools": "tools",
  "mcp.resource.catalog": "resources",
  "mcp.auth.start": "authStart",
  "mcp.auth.callback": "authCallback",
  "mcp.auth.remove": "authRemove",
  "permission.request.list": "listRequests",
  "permission.saved.list": "listSaved",
  "permission.saved.remove": "removeSaved",
  "question.request.list": "listRequests",
  "relay.document.export": "definition",
  "relay.scope.list": "listScopes",
  "relay.scope.create": "createScope",
  "relay.scope.update": "updateScope",
  "relay.scope.remove": "removeScope",
} as const

````


### R010 — Client build: complete import block

S120-010; linhas 1–6; bytes [0,303); SHA do recorte `16b6ae4d28b4928506c7d30a7f12864ced44a983bdbf22498b21c78c0f2f6390`.

````typescript
import { NodeFileSystem } from "@effect/platform-node"
import { compile, emitEffectImported, emitPromise, write } from "@orchestra/httpapi-codegen"
import { ClientApi, endpointNames, groupNames, omitEndpoints } from "../src/contract"
import { Effect } from "effect"
import { fileURLToPath } from "url"

````


### R011 — Server: complete handler imports and composition

S120-011; linhas 1–114; bytes [0,4354); SHA do recorte `0557a3b734153d853e8da2c1a95a6d3cd416bdaad73871746db3ca3cd73a4317`.

````typescript
import { Layer } from "effect"
import { MessageHandler } from "./handlers/message"
import { ModelHandler } from "./handlers/model"
import { ProviderHandler } from "./handlers/provider"
import { SessionHandler } from "./handlers/session"
import { PermissionHandler } from "./handlers/permission"
import { FileSystemHandler } from "./handlers/fs"
import { VcsHandler } from "./handlers/vcs"
import { CommandHandler } from "./handlers/command"
import { McpHandler } from "./handlers/mcp"
import { LspHandler } from "./handlers/lsp"
import { FormatterHandler } from "./handlers/formatter"
import { SkillHandler } from "./handlers/skill"
import { BehaviorHandler } from "./handlers/behavior"
import { EventHandler } from "./handlers/event"
import { AgentHandler } from "./handlers/agent"
import { HealthHandler } from "./handlers/health"
import { ActivityHandler } from "./handlers/activity"
import { InstallationHandler } from "./handlers/installation"
import { PtyHandler } from "./handlers/pty"
import { QuestionHandler } from "./handlers/question"
import { ReferenceHandler } from "./handlers/reference"
import { LocationHandler } from "./handlers/location"
import { IntegrationHandler } from "./handlers/integration"
import { CredentialHandler } from "./handlers/credential"
import { ProjectCopyHandler } from "./handlers/project-copy"
import { ProjectHandler } from "./handlers/project"
import { LeanHandler } from "./handlers/lean"
import { RagStudioHandler } from "./handlers/rag-studio"
import { AtlasHandler } from "./handlers/atlas"
import { ConfigHandler } from "./handlers/config"
import { TrustHandler } from "./handlers/trust"
import { BoardHandler } from "./handlers/board"
import { RelayDocumentHandler, RelayPublishHandler } from "./handlers/relay-document"
import { RelayHookHandler } from "./handlers/relay-hook"
import { RelayRunHandler } from "./handlers/relay-run"
import { GuardrailHandler } from "./handlers/guardrail"
import { InboxHandler } from "./handlers/inbox"
import { MeetingHandler } from "./handlers/meeting"
import { PullRequestHandler } from "./handlers/pull-request"
import { ScheduleHandler } from "./handlers/schedule"
import { ResearchArtifactHandler } from "./handlers/research-artifact"
import { ActionsBindingHandler } from "./handlers/actions-binding"
import { ActionsOperationHandler } from "./handlers/actions-operation"
import { ActionsWorkflowHandler } from "./handlers/actions-workflow"
import { ActionsRunHandler } from "./handlers/actions-run"
import { ActionsJobHandler } from "./handlers/actions-job"
import { ActionsPipelineHandler } from "./handlers/actions-pipeline"
import { ActionsResourceHandler } from "./handlers/actions-resource"
import { ActionsSourceHandler } from "./handlers/actions-source"
import { ActionsTransferHandler } from "./handlers/actions-transfer"
import { CapabilityOperatorHandler } from "./handlers/capability-operator"
import { CapabilityConnectionsHandler } from "./handlers/capability-connections"
import { CapabilityArtifactsHandler, CapabilityContentHandler } from "./handlers/capability-artifacts"
import { CapabilitySchedulesHandler } from "./handlers/capability-schedules"

export const handlers = Layer.mergeAll(
  HealthHandler,
  ActivityHandler,
  InstallationHandler,
  LocationHandler,
  AgentHandler,
  SessionHandler,
  MessageHandler,
  ModelHandler,
  ProviderHandler,
  IntegrationHandler,
  CredentialHandler,
  PermissionHandler,
  FileSystemHandler,
  VcsHandler,
  CommandHandler,
  McpHandler,
  LspHandler,
  FormatterHandler,
  SkillHandler,
  BehaviorHandler,
  EventHandler,
  PtyHandler,
  QuestionHandler,
  ReferenceHandler,
  ProjectCopyHandler,
  ProjectHandler,
  LeanHandler,
  RagStudioHandler,
  AtlasHandler,
  ConfigHandler,
  TrustHandler,
  BoardHandler,
  RelayDocumentHandler,
  RelayPublishHandler,
  RelayHookHandler,
  RelayRunHandler,
  PullRequestHandler,
  GuardrailHandler,
  MeetingHandler,
  InboxHandler,
  ScheduleHandler,
  ResearchArtifactHandler,
  ActionsBindingHandler,
  ActionsOperationHandler,
  ActionsWorkflowHandler,
  ActionsRunHandler,
  ActionsJobHandler,
  ActionsPipelineHandler,
  ActionsResourceHandler,
  ActionsSourceHandler,
  ActionsTransferHandler,
  CapabilityOperatorHandler,
  CapabilityConnectionsHandler,
  CapabilityArtifactsHandler,
  CapabilitySchedulesHandler,
  CapabilityContentHandler,
)
````


### R012 — server: complete exports delta

Diff completo entre S120-012 bytes [187,1380) / linhas 8–30 e S120-013 bytes [187,1496) / linhas 8–32. SHA do diff `60b6b0a02ad65801b5e77abeb84c5d0053bede7ae25e464e8d93569882af2882`.

Complete unified diff of the complete exports value between the two pins. All changes to that value are represented; unchanged exports are not separately recopied.

````diff
--- S120-012:X012
+++ S120-013:X013
@@ -1,4 +1,5 @@
 {
+    "./activity-private-channel": "./src/activity-private-channel.ts",
     "./api": "./src/api.ts",
     "./auth": "./src/auth.ts",
     "./capability-content-ticket": "./src/capability-content-ticket.ts",
@@ -13,6 +14,7 @@
     "./middleware/capability-authorization": "./src/middleware/capability-authorization.ts",
     "./middleware/schema-error": "./src/middleware/schema-error.ts",
     "./middleware/session-location": "./src/middleware/session-location.ts",
+    "./node-server": "./src/node-server.ts",
     "./operator": "./src/operator.ts",
     "./principal": "./src/principal.ts",
     "./routes": "./src/routes.ts",
````


### R013 — schema: complete exports delta

Diff completo entre S120-014 bytes [163,5160) / linhas 7–117 e S120-015 bytes [163,6518) / linhas 7–143. SHA do diff `9d66ade7e4f9ece929c724706105f62444e29e406d10243ad8a40621aa980a35`.

Complete unified diff of the complete exports value between the two pins. All changes to that value are represented; unchanged exports are not separately recopied.

````diff
--- S120-014:X014
+++ S120-015:X015
@@ -1,4 +1,15 @@
 {
+    "./activity-monitor": "./src/activity-monitor.ts",
+    "./activity-freeze": "./src/activity-freeze.ts",
+    "./activity-empty": "./src/activity-empty.ts",
+    "./activity-arm": "./src/activity-arm.ts",
+    "./activity-apply": "./src/activity-apply.ts",
+    "./activity-restore": "./src/activity-restore.ts",
+    "./activity-move": "./src/activity-move.ts",
+    "./activity-stop": "./src/activity-stop.ts",
+    "./activity-attestation": "./src/activity-attestation.ts",
+    "./activity-private-channel": "./src/activity-private-channel.ts",
+    "./activity-stop-query": "./src/activity-stop-query.ts",
     ".": "./src/index.ts",
     "./actions": "./src/actions.ts",
     "./actions/command": "./src/actions/command.ts",
@@ -10,11 +21,14 @@
     "./agent": "./src/agent.ts",
     "./agent-file": "./src/agent-file.ts",
     "./atlas-knowledge": "./src/atlas-knowledge.ts",
+    "./atlas-query": "./src/atlas-query.ts",
+    "./atlas-read": "./src/atlas-read.ts",
     "./atlas-review": "./src/atlas-review.ts",
     "./atlas-screen": "./src/atlas-screen.ts",
     "./atlas-setup": "./src/atlas-setup.ts",
     "./behavior": "./src/behavior.ts",
     "./board": "./src/board.ts",
+    "./board-execution": "./src/board-execution.ts",
     "./board-queue": "./src/board-queue.ts",
     "./capability": "./src/capability.ts",
     "./catalog": "./src/catalog.ts",
@@ -30,6 +44,7 @@
     "./file-diff": "./src/file-diff.ts",
     "./filesystem": "./src/filesystem.ts",
     "./filesystem-watcher": "./src/filesystem-watcher.ts",
+    "./formatter": "./src/formatter.ts",
     "./hook-glob": "./src/hook-glob.ts",
     "./hook-match": "./src/hook-match.ts",
     "./ide-event": "./src/ide-event.ts",
@@ -47,9 +62,12 @@
     "./lsp-event": "./src/lsp-event.ts",
     "./maestro-context": "./src/maestro-context.ts",
     "./maestro-event": "./src/maestro-event.ts",
+    "./maestro-review": "./src/maestro-review.ts",
+    "./maestro-tool-result": "./src/maestro-tool-result.ts",
     "./mcp": "./src/mcp.ts",
     "./mcp-event": "./src/mcp-event.ts",
     "./model": "./src/model.ts",
+    "./model-execution": "./src/model-execution.ts",
     "./models-dev": "./src/models-dev.ts",
     "./permission": "./src/permission.ts",
     "./permission-saved": "./src/permission-saved.ts",
@@ -64,6 +82,7 @@
     "./provider": "./src/provider.ts",
     "./pty": "./src/pty.ts",
     "./pty-ticket": "./src/pty-ticket.ts",
+    "./inbox": "./src/inbox.ts",
     "./guardrail": "./src/guardrail.ts",
     "./meeting": "./src/meeting.ts",
     "./pull-request": "./src/pull-request.ts",
@@ -80,10 +99,12 @@
     "./research": "./src/research.ts",
     "./research-event": "./src/research-event.ts",
     "./revert": "./src/revert.ts",
+    "./review-precision-event": "./src/review-precision-event.ts",
     "./scheduled-task": "./src/scheduled-task.ts",
     "./schema": "./src/schema.ts",
     "./server-event": "./src/server-event.ts",
     "./session": "./src/session.ts",
+    "./session-recovery": "./src/session-recovery.ts",
     "./session-compaction-event": "./src/session-compaction-event.ts",
     "./session-delivery": "./src/session-delivery.ts",
     "./session-event": "./src/session-event.ts",
@@ -107,5 +128,10 @@
     "./capability-management": "./src/capability-management.ts",
     "./capability-schedule-management": "./src/capability-schedule-management.ts",
     "./capability-setup": "./src/capability-setup.ts",
-    "./lsp": "./src/lsp.ts"
+    "./lsp": "./src/lsp.ts",
+    "./atlas-workspace": "./src/atlas-workspace.ts",
+    "./atlas-host": "./src/atlas-host.ts",
+    "./atlas-impact": "./src/atlas-impact.ts",
+    "./atlas-narrative": "./src/atlas-narrative.ts",
+    "./atlas-screen-map": "./src/atlas-screen-map.ts"
   }
\ No newline at end of file
````


### R014 — protocol: complete exports delta

Diff completo entre S120-016 bytes [165,3357) / linhas 7–64 e S120-017 bytes [165,3569) / linhas 7–68. SHA do diff `537a9773fc3b4bd1ac1399303ee02cb7112a37bc24337cb76f07037e6f68e956`.

Complete unified diff of the complete exports value between the two pins. All changes to that value are represented; unchanged exports are not separately recopied.

````diff
--- S120-016:X016
+++ S120-017:X017
@@ -1,4 +1,5 @@
 {
+    "./groups/activity": "./src/groups/activity.ts",
     "./api": "./src/api.ts",
     "./errors": "./src/errors.ts",
     "./groups/actions-binding": "./src/groups/actions-binding.ts",
@@ -18,6 +19,7 @@
     "./groups/command": "./src/groups/command.ts",
     "./groups/credential": "./src/groups/credential.ts",
     "./groups/event": "./src/groups/event.ts",
+    "./groups/formatter": "./src/groups/formatter.ts",
     "./groups/fs": "./src/groups/fs.ts",
     "./groups/health": "./src/groups/health.ts",
     "./groups/installation": "./src/groups/installation.ts",
@@ -35,7 +37,9 @@
     "./groups/project-copy": "./src/groups/project-copy.ts",
     "./groups/provider": "./src/groups/provider.ts",
     "./groups/pty": "./src/groups/pty.ts",
+    "./groups/rag-studio": "./src/groups/rag-studio.ts",
     "./groups/guardrail": "./src/groups/guardrail.ts",
+    "./groups/inbox": "./src/groups/inbox.ts",
     "./groups/meeting": "./src/groups/meeting.ts",
     "./groups/pull-request": "./src/groups/pull-request.ts",
     "./groups/question": "./src/groups/question.ts",
````


### R015 — Historical canonical Schema model (V2 identifiers)

S120-019; linhas 1–106; bytes [0,3005); SHA do recorte `cd7717a4699cb24ce617f66352e77981281d0ff1af2b0f52dac8bbfd6d150e84`.

Historical product pin only; not relabelled as current authority.

````typescript
export * as Model from "./model"

import { Schema } from "effect"
import { optional } from "./schema"
import { Provider } from "./provider"
import { statics } from "./schema"

export const ID = Schema.String.pipe(Schema.brand("ModelV2.ID"))
export type ID = typeof ID.Type

export const VariantID = Schema.String.pipe(Schema.brand("VariantID"))
export type VariantID = typeof VariantID.Type

export const Ref = Schema.Struct({
  id: ID,
  providerID: Provider.ID,
  variant: VariantID.pipe(optional),
}).annotate({ identifier: "Model.Ref" })
export interface Ref extends Schema.Schema.Type<typeof Ref> {}

export const Family = Schema.String.pipe(Schema.brand("Family"))
export type Family = typeof Family.Type

export interface Capabilities extends Schema.Schema.Type<typeof Capabilities> {}
export const Capabilities = Schema.Struct({
  tools: Schema.Boolean,
  input: Schema.Array(Schema.String),
  output: Schema.Array(Schema.String),
}).annotate({ identifier: "Model.Capabilities" })

export interface Cost extends Schema.Schema.Type<typeof Cost> {}
export const Cost = Schema.Struct({
  tier: Schema.Struct({
    type: Schema.Literal("context"),
    size: Schema.Int,
  }).pipe(optional),
  input: Schema.Finite,
  output: Schema.Finite,
  cache: Schema.Struct({
    read: Schema.Finite,
    write: Schema.Finite,
  }),
}).annotate({ identifier: "Model.Cost" })

export const Api = Schema.Union([
  Schema.Struct({
    id: ID,
    ...Provider.AISDK.fields,
  }),
  Schema.Struct({
    id: ID,
    ...Provider.Native.fields,
  }),
])
  .pipe(Schema.toTaggedUnion("type"))
  .annotate({ identifier: "Model.Api" })
export type Api = typeof Api.Type

export interface Info extends Schema.Schema.Type<typeof Info> {}
export const Info = Schema.Struct({
  id: ID,
  providerID: Provider.ID,
  family: Family.pipe(optional),
  name: Schema.String,
  api: Api,
  capabilities: Capabilities,
  request: Schema.Struct({
    ...Provider.Request.fields,
    variant: Schema.String.pipe(optional),
  }),
  variants: Schema.Struct({
    id: VariantID,
    ...Provider.Request.fields,
  }).pipe(Schema.Array),
  time: Schema.Struct({
    released: Schema.Finite,
  }),
  cost: Schema.Array(Cost),
  status: Schema.Literals(["alpha", "beta", "deprecated", "active"]),
  enabled: Schema.Boolean,
  limit: Schema.Struct({
    context: Schema.Int,
    input: Schema.Int.pipe(optional),
    output: Schema.Int,
  }),
})
  .annotate({ identifier: "ModelV2.Info" })
  .pipe(
    statics((schema) => ({
      empty: (providerID: Provider.ID, modelID: ID) =>
        schema.make({
          id: modelID,
          providerID,
          name: modelID,
          api: { id: modelID, type: "native", settings: {} },
          capabilities: { tools: false, input: [], output: [] },
          request: { headers: {}, body: {} },
          variants: [],
          time: { released: 0 },
          cost: [],
          status: "active",
          enabled: true,
          limit: { context: 0, output: 0 },
        }),
    })),
  )
````


### R016 — Canonical production DateTimeUtcFromMillis codec (complete module)

S120-020; linhas 1–30; bytes [0,1234); SHA do recorte `a7cdac1ae9d21d9d71a3783a730ca29bc8fbe769d01479a19101a81eec2bb447`.

````typescript
import { DateTime, Option, Schema, SchemaGetter } from "effect"

export const PositiveInt = Schema.Int.check(Schema.isGreaterThan(0))
export const NonNegativeInt = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))

export const RelativePath = Schema.String.pipe(Schema.brand("RelativePath"))
export type RelativePath = typeof RelativePath.Type

export const AbsolutePath = Schema.String.pipe(Schema.brand("AbsolutePath"))
export type AbsolutePath = typeof AbsolutePath.Type

export const optional = <S extends Schema.Top>(schema: S) =>
  Schema.optionalKey(schema).pipe(
    Schema.decodeTo(Schema.optional(Schema.toType(schema)), {
      decode: SchemaGetter.passthrough({ strict: false }),
      encode: SchemaGetter.transformOptional(Option.filter((value) => value !== undefined)),
    }),
  )

export const statics =
  <S extends object, M extends Record<string, unknown>>(methods: (schema: S) => M) =>
  (schema: S): S & M =>
    Object.assign(schema, methods(schema))

export const DateTimeUtcFromMillis = Schema.Finite.pipe(
  Schema.decodeTo(Schema.DateTimeUtc, {
    decode: SchemaGetter.transform((value) => DateTime.makeUnsafe(value)),
    encode: SchemaGetter.transform((value) => DateTime.toEpochMillis(value)),
  }),
)
````


### R017 — Canonical production Session.Info using DateTimeUtcFromMillis (complete module)

S120-021; linhas 1–53; bytes [0,1672); SHA do recorte `79fb348dc00ce9e06fc01fb595df8c05730bb3cbdd604b55c7b57e6d8321cdfa`.

The historical Session source has identical bytes, blob and SHA at the old pin (S120-018); this one literal body supplies the unchanged old annotation and the current temporal field.

````typescript
export * as Session from "./session"

import { Schema } from "effect"
import { Agent } from "./agent"
import { Location } from "./location"
import { Model } from "./model"
import { Project } from "./project"
import { DateTimeUtcFromMillis, optional, RelativePath } from "./schema"
import { SessionEvent } from "./session-event"
import { SessionID } from "./session-id"
import { Revert } from "./revert"
import { SessionSubagentModels } from "./session-subagent-models"

export const ID = SessionID
export type ID = SessionID

export const Event = SessionEvent

export interface Info extends Schema.Schema.Type<typeof Info> {}
export const Info = Schema.Struct({
  id: ID,
  parentID: ID.pipe(optional),
  projectID: Project.ID,
  agent: Agent.ID.pipe(optional),
  model: Model.Ref.pipe(optional),
  subagentModels: SessionSubagentModels.Policy.pipe(optional),
  cost: Schema.Finite,
  tokens: Schema.Struct({
    input: Schema.Finite,
    output: Schema.Finite,
    reasoning: Schema.Finite,
    cache: Schema.Struct({
      read: Schema.Finite,
      write: Schema.Finite,
    }),
  }),
  time: Schema.Struct({
    created: DateTimeUtcFromMillis,
    updated: DateTimeUtcFromMillis,
    archived: DateTimeUtcFromMillis.pipe(optional),
  }),
  title: Schema.String,
  location: Location.Ref,
  subpath: RelativePath.pipe(optional),
  revert: Revert.State.pipe(optional),
}).annotate({ identifier: "SessionV2.Info" })

export const ListAnchor = Schema.Struct({
  id: ID,
  time: Schema.Finite,
  direction: Schema.Literals(["previous", "next"]),
}).annotate({ identifier: "Session.ListAnchor" })
export interface ListAnchor extends Schema.Schema.Type<typeof ListAnchor> {}
````


### R018 — Protocol session: complete import block

S120-023; linhas 1–27; bytes [0,1377); SHA do recorte `30252599a5a19d134ee385955abc413cfa60d6bc11107442ccffd17253a8ec6b`.

````typescript
import { SessionMessage } from "@orchestra/schema/session-message"
import { SessionInput } from "@orchestra/schema/session-input"
import { SessionRecovery } from "@orchestra/schema/session-recovery"
import { SessionSubagentModels } from "@orchestra/schema/session-subagent-models"
import { Permission } from "@orchestra/schema/permission"
import { PromptInput } from "@orchestra/schema/prompt-input"
import { Session } from "@orchestra/schema/session"
import { Project } from "@orchestra/schema/project"
import { AbsolutePath, NonNegativeInt, PositiveInt, RelativePath, statics } from "@orchestra/schema/schema"
import { Workspace } from "@orchestra/schema/workspace"
import { Context, Effect, Encoding, Result, Schema, SchemaGetter, Struct } from "effect"
import { HttpApiEndpoint, HttpApiGroup, HttpApiMiddleware, HttpApiSchema, OpenApi } from "effect/unstable/httpapi"
import {
  ConflictError,
  InvalidCursorError,
  InvalidRequestError,
  MessageNotFoundError,
  ServiceUnavailableError,
  SessionNotFoundError,
  UnknownError,
} from "../errors"
import { Agent } from "@orchestra/schema/agent"
import { Model } from "@orchestra/schema/model"
import { Location } from "@orchestra/schema/location"
import { Revert } from "@orchestra/schema/revert"
import { SessionEvent } from "@orchestra/schema/session-event"
import { SessionTodo } from "@orchestra/schema/session-todo"
````


### R019 — Protocol session: group function signature and group identity

S120-023; linhas 135–136; bytes [5323,5481); SHA do recorte `0bdf9ce8d2ad76b6d642bcd58230b2e90355e747b617bb90d8c21bd0274b2649`.

````typescript
export const makeSessionGroup = <I extends HttpApiMiddleware.AnyId, S>(sessionLocationMiddleware: Context.Key<I, S>) =>
  HttpApiGroup.make("server.session")
````


### R020 — Protocol session: complete sessions.get success schema, middleware and annotations

S120-023; linhas 187–201; bytes [7417,7908); SHA do recorte `3af14d138a4a3241302a03c0db73e5341a6031746feb68d425cbc4f6d3c8ef1c`.

````typescript
    .add(
      HttpApiEndpoint.get("session.get", "/api/session/:sessionID", {
        params: { sessionID: Session.ID },
        success: Schema.Struct({ data: Session.Info }),
        error: SessionNotFoundError,
      })
        .middleware(sessionLocationMiddleware)
        .annotateMerge(
          OpenApi.annotations({
            identifier: "v2.session.get",
            summary: "Get session",
            description: "Retrieve a session by ID.",
          }),
        ),
    )
````


### R021 — Effect generated client: original ClientApi import and RawClient type

S120-024; linhas 1–22; bytes [0,1008); SHA do recorte `b4ffee823abac22db724b8cab3cc30118c54f29a4e97cdc28d920a7d600385ca`.

````typescript
// Generated by @orchestra/httpapi-codegen. Do not edit.
import { Effect, Stream } from "effect"
import { HttpClient, HttpClientRequest } from "effect/unstable/http"
import { HttpApiClient } from "effect/unstable/httpapi"
import { ClientApi } from "../contract"
import { mapClientError } from "./client-error"
import { adaptGroup4 } from "./research"
import { adaptGroup6 } from "./models"
import { adaptGroup27 } from "./atlas"
import { adaptGroup35 } from "./schedules"
import { adaptGroup36 } from "./actionsBindings"
import { adaptGroup37 } from "./actionsOperations"
import { adaptGroup38 } from "./actionsWorkflows"
import { adaptGroup39 } from "./actionsRuns"
import { adaptGroup40 } from "./actionsJobs"
import { adaptGroup41 } from "./actionsPipelines"
import { adaptGroup42 } from "./actionsResources"
import { adaptGroup43 } from "./actionsSource"
import { adaptGroup44 } from "./actionsTransfers"
import { adaptGroup54 } from "./activity"

type RawClient = HttpApiClient.ForApi<typeof ClientApi>
````


### R022 — Effect generated client: complete sessions.get adapter

S120-024; linhas 161–168; bytes [8041,8457); SHA do recorte `f542130cd0f74ebc5a6d8664022a73a9a2a2abc9c8e0ee33139fd4599a881b89`.

````typescript
type Endpoint3_3Request = Parameters<RawClient["server.session"]["session.get"]>[0]
type Endpoint3_3Input = { readonly sessionID: Endpoint3_3Request["params"]["sessionID"] }
const Endpoint3_3 = (raw: RawClient["server.session"]) => (input: Endpoint3_3Input) =>
  raw["session.get"]({ params: { sessionID: input["sessionID"] } }).pipe(
    Effect.mapError(mapClientError),
    Effect.map((value) => value.data),
  )

````


### R023 — Effect generated client: complete session method map

S120-024; linhas 566–606; bytes [27789,29012); SHA do recorte `4187b8fb844b6d77eb452b6d3011bc62db385e24ca37c5e8e891dd81b1bed01b`.

````typescript
const adaptGroup3 = (raw: RawClient["server.session"]) => ({
  list: Endpoint3_0(raw),
  create: Endpoint3_1(raw),
  active: Endpoint3_2(raw),
  get: Endpoint3_3(raw),
  recovery: Endpoint3_4(raw),
  reconcileRecovery: Endpoint3_5(raw),
  archive: Endpoint3_6(raw),
  rename: Endpoint3_7(raw),
  remove: Endpoint3_8(raw),
  getSubagentModels: Endpoint3_9(raw),
  setSubagentModels: Endpoint3_10(raw),
  getPermission: Endpoint3_11(raw),
  setPermission: Endpoint3_12(raw),
  switchAgent: Endpoint3_13(raw),
  switchModel: Endpoint3_14(raw),
  prompt: Endpoint3_15(raw),
  command: Endpoint3_16(raw),
  compact: Endpoint3_17(raw),
  fork: Endpoint3_18(raw),
  move: Endpoint3_19(raw),
  shell: Endpoint3_20(raw),
  skill: Endpoint3_21(raw),
  synthetic: Endpoint3_22(raw),
  generate: Endpoint3_23(raw),
  todo: Endpoint3_24(raw),
  wait: Endpoint3_25(raw),
  diff: Endpoint3_26(raw),
  stage: Endpoint3_27(raw),
  clear: Endpoint3_28(raw),
  commit: Endpoint3_29(raw),
  context: Endpoint3_30(raw),
  background: Endpoint3_31(raw),
  history: Endpoint3_32(raw),
  events: Endpoint3_33(raw),
  interrupt: Endpoint3_34(raw),
  message: Endpoint3_35(raw),
  processes: Endpoint3_36(raw),
  processStop: Endpoint3_37(raw),
})

````


### R024 — Generated Effect adaptClient: declaration and sessions mapping

S120-024; linhas 3707–3711; bytes [186597,186826); SHA do recorte `775fdece065dee2a1bd026790e178a09b0df1910c436b95c683160022a44724c`.

Exact map prefix through the sessions member. The remaining map members are unrelated to this codec linkage and are not recopied.

````typescript
const adaptClient = (raw: RawClient) => ({
  health: adaptGroup0(raw["server.health"]),
  location: adaptGroup1(raw["server.location"]),
  agents: adaptGroup2(raw["server.agent"]),
  sessions: adaptGroup3(raw["server.session"]),
````


### R025 — Effect entrypoint: complete generated adapter wiring

S120-025; linhas 1–25; bytes [0,1527); SHA do recorte `f6ed241fc9935c76389d65738bba5cbd348000cf8e58cdc4b5c08936b62da318`.

````typescript
// TODO: Keep additional network capabilities inside Schema and Protocol as the client grows; /effect must never import
// Core or Server. Preserve these datatype exports so internal model reorganizations do not require caller migrations.
export * from "./generated-effect/index"
export { Agent } from "@orchestra/schema/agent"
export { Command } from "@orchestra/schema/command"
export { Credential } from "@orchestra/schema/credential"
export { FileSystem } from "@orchestra/schema/filesystem"
export { Integration } from "@orchestra/schema/integration"
export { Location } from "@orchestra/schema/location"
export { Model } from "@orchestra/schema/model"
export { Permission } from "@orchestra/schema/permission"
export { PermissionSaved } from "@orchestra/schema/permission-saved"
export { Project } from "@orchestra/schema/project"
export { ProjectCopy } from "@orchestra/schema/project-copy"
export { Provider } from "@orchestra/schema/provider"
export { Pty } from "@orchestra/schema/pty"
export { Question } from "@orchestra/schema/question"
export { Reference } from "@orchestra/schema/reference"
export { AbsolutePath, RelativePath } from "@orchestra/schema/schema"
export { Session } from "@orchestra/schema/session"
export { SessionInput } from "@orchestra/schema/session-input"
export { SessionMessage } from "@orchestra/schema/session-message"
export { Skill } from "@orchestra/schema/skill"
export { Prompt } from "@orchestra/schema/prompt"
export type { OrchestraEvent } from "@orchestra/protocol/groups/event"
````


### R026 — Transfer imports and StreamingRequestInit type

S120-026; linhas 1–8; bytes [0,410); SHA do recorte `dae6baa0982c68407239ec3af29e5a52df9c8375c69fc2f388e8956638f3ed25`.

````typescript
import type { Actions } from "@orchestra/schema/actions"
import type { ClientOptions, RequestOptions } from "./generated/client"
import { ActionsTransferError, actionsTransferResponseError } from "./actions-transfer-error"

export { ActionsTransferError } from "./actions-transfer-error"

type Location = { directory?: string; workspace?: string }
type StreamingRequestInit = RequestInit & { duplex?: "half" }
````


### R027 — Complete upload property including probe and both UnsupportedStreaming branches

S120-026; linhas 69–135; bytes [2843,5755); SHA do recorte `ee5c14032d1974786d4bb4ad5a1303945204dbe64735137dd6655f174649d58c`.

This is the complete upload property inside makeActionsTransfer. Its shared request function and URL preparation were delivered in block C.

````typescript
    upload: async (
      input: {
        binding: Actions.BindingRef
        operationID: Actions.OperationID
        filename: string
        body: ReadableStream<Uint8Array> | Blob
        location?: Location
      },
      requestOptions?: RequestOptions,
    ): Promise<Response> => {
      try {
        requireRecord(input, ["binding", "operationID", "filename", "body", "location"], "upload")
        // The admitted payload and request configuration are owned before the capability await.
        const captured = {
          ...input,
          binding: input.binding && { ...input.binding },
          location: input.location && { ...input.location },
        }
        requireText(captured.operationID, "operationID")
        if (!captured.operationID.startsWith("aop_")) invalid("Invalid operationID")
        requireText(captured.filename, "filename")
        if (
          /[/\\:\u0000-\u001f\u007f-\u009f]/.test(captured.filename) ||
          captured.filename === "." ||
          captured.filename === ".."
        )
          invalid("filename must be a basename without control characters")
        if (!(captured.body instanceof Blob) && !(captured.body instanceof ReadableStream))
          invalid("body must be a Blob or ReadableStream")
        const prepared = prepareTransfer(
          options,
          captured.binding,
          captured.location,
          { operationID: captured.operationID, filename: captured.filename },
          captured.body,
          requestOptions,
        )
        if (captured.body instanceof ReadableStream) {
          if (captured.body.locked) invalid("Upload stream is locked")
          let duplexRead = false
          const probe: StreamingRequestInit = {
            method: "POST",
            body: captured.body,
            get duplex(): "half" {
              duplexRead = true
              return "half"
            },
          }
          const supported = await Promise.resolve()
            .then(() => new Request(prepared.url, probe))
            .catch((cause: unknown) => {
              throw new ActionsTransferError("Transport", { code: "UnsupportedStreaming", cause })
            })
          // Browsers must read duplex and must not coerce a stream to text. Bun's constructor
          // need not read duplex here; Bun's streaming fetch is covered by the real HTTP fixture.
          if (supported.headers.has("content-type") || (!duplexRead && typeof Reflect.get(globalThis, "Bun") === "undefined"))
            throw new ActionsTransferError("Transport", {
              code: "UnsupportedStreaming",
              cause: new Error("fetch request streaming is unavailable; supply a Blob"),
            })
        }
        return request(prepared)
      } catch (cause) {
        if (cause instanceof ActionsTransferError) throw cause
        throw new ActionsTransferError("Transport", { cause })
      }
    },
````


### R028 — Complete response-to-transfer-error translation

S120-027; linhas 38–50; bytes [1282,2110); SHA do recorte `ecfe88a6be6f2c8cf28df3c0295fb46dd4c77b34606d06a06ebf29692e8debdb`.

````typescript
export async function actionsTransferResponseError(response: Response): Promise<never> {
  const details = { status: response.status, retryAfter: retryAfter(response.headers.get("retry-after")) }
  const captured = await capture(response).catch((cause: unknown) => {
    throw new ActionsTransferError("Transport", { ...details, cause })
  })
  if (captured.truncated) throw new ActionsTransferError("MalformedResponse", { ...details, truncated: true })
  if (!/^application\/(?:json|[\w.+-]+\+json)(?:\s*;|$)/i.test(response.headers.get("content-type") ?? ""))
    throw new ActionsTransferError("UnexpectedStatus", details)
  const data = parse(captured.bytes)
  if (!isErrorData(data)) throw new ActionsTransferError("MalformedResponse", details)
  throw new ActionsTransferError("UnexpectedStatus", { ...details, data })
}

````


### R029 — Complete parse, ErrorData acceptance and retryAfter helpers

S120-027; linhas 76–136; bytes [3117,5266); SHA do recorte `829d3dab127af950b3c13275d376e063fe20d627f5f5d66801c702ff20f94141`.

Constructor preservation of outcome/retry and the bounded capture function remain the exact already received excerpts. These helpers preserve the parsed unknown outcome; no new outcome schema is invented.

````typescript
function parse(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
  } catch {
    return undefined
  }
}

function isErrorData(value: unknown): value is Actions.ErrorData & { outcome?: unknown } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false
  if (
    !("kind" in value) ||
    typeof value.kind !== "string" ||
    !("message" in value) ||
    typeof value.message !== "string"
  )
    return false
  const kinds: ReadonlyArray<Actions.ErrorKind> = [
    "binding_missing",
    "binding_stale",
    "host_mismatch",
    "cli_missing",
    "not_authenticated",
    "permission_denied",
    "capability_unavailable",
    "not_found",
    "invalid_input",
    "source_conflict",
    "source_unresolved",
    "rate_limited",
    "metadata_truncated",
    "transport_failed",
    "transfer_failed",
    "outcome_unknown",
    "operation_missing",
    "operation_expired",
    "operation_reused",
    "intent_conflict",
    "maintenance_required",
  ]
  return (
    kinds.some((kind) => kind === value.kind) &&
    (!("bindingID" in value) || (typeof value.bindingID === "string" && value.bindingID.startsWith("ab_"))) &&
    (!("operationID" in value) || (typeof value.operationID === "string" && value.operationID.startsWith("aop_"))) &&
    (!("resourceID" in value) || typeof value.resourceID === "string") &&
    (!("provider" in value) || value.provider === "github" || value.provider === "gitlab") &&
    (!("disposition" in value) ||
      value.disposition === "definitely_unsent" ||
      value.disposition === "definitely_rejected" ||
      value.disposition === "unknown") &&
    (!("retryAfter" in value) ||
      (typeof value.retryAfter === "number" && Number.isFinite(value.retryAfter) && value.retryAfter >= 0))
  )
}

function retryAfter(value: string | null) {
  if (value === null) return undefined
  if (/^\d+(?:\.\d+)?$/.test(value)) return Number.isFinite(Number(value)) ? Number(value) : undefined
  const date = Date.parse(value)
  return Number.isFinite(date) ? Math.max(0, (date - Date.now()) / 1_000) : undefined
}
````


### R030 — Server transfer: complete read/upload handlers and binding resolution

S120-029; linhas 1–29; bytes [0,1569); SHA do recorte `70967706399cdd72146b42663469427bc5789dc85208ef18bfd17c0983a10771`.

````typescript
import { Actions } from "@orchestra/core/actions"
import { Effect } from "effect"
import { HttpServerResponse } from "effect/unstable/http"
import { HttpApiBuilder } from "effect/unstable/httpapi"
import { Api } from "../api"
import { apiError, bindingRef, result } from "./actions-common"

export const ActionsTransferHandler = HttpApiBuilder.group(Api, "server.actionsTransfer", (handlers) => Effect.succeed(
  handlers
    .handle("actions.transfer.info", (ctx) => result(Effect.gen(function* () {
      const actions = yield* Actions.Service
      return yield* actions.transferInfo(bindingRef(ctx), {
        kind: ctx.query.kind, id: ctx.query.id, runID: ctx.query.runID, attempt: ctx.query.attempt, path: ctx.query.path,
      })
    })))
    .handleRaw("actions.transfer.read", (ctx) => Effect.gen(function* () {
      const actions = yield* Actions.Service
      const binding = bindingRef(ctx)
      const target = { kind: ctx.query.kind, id: ctx.query.id, runID: ctx.query.runID, attempt: ctx.query.attempt, path: ctx.query.path }
      const info = yield* actions.transferInfo(binding, target).pipe(Effect.mapError(apiError))
      return HttpServerResponse.stream(actions.transfer(binding, target), {
        contentType: info.contentType,
        headers: { "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(info.filename)}`,
          "x-content-type-options": "nosniff",
          "content-security-policy": "sandbox",
          ...(info.size === undefined ? {} : { "content-length": String(info.size) }) },
      })
    })),
))
````


### R031 — Complete compile signature, options, reflection, omission/requiredForClient guard and contract assembly

S120-030; linhas 75–214; bytes [2626,9060); SHA do recorte `955eb3bccf8820faac91e6e0964c0b7187bd2b1330d28224e746168f424be4f9`.

````typescript
export function compile<Id extends string, Groups extends HttpApiGroup.Any>(
  api: HttpApi.HttpApi<Id, Groups>,
  options?: {
    readonly groupNames?: Readonly<Record<string, string>>
    readonly endpointNames?: Readonly<Record<string, string>>
    readonly omitEndpoints?: ReadonlySet<string>
  },
): Contract {
  const endpoints: Array<Endpoint> = []
  const portable = new Map<SchemaAST.AST, boolean>()

  HttpApi.reflect(api, {
    onGroup() {},
    onEndpoint({ endpoint, errors, group, middleware }) {
      if (options?.omitEndpoints?.has(endpoint.name)) return
      const groupName = options?.groupNames?.[group.identifier] ?? group.identifier
      const name = `${groupName}.${endpoint.name}`
      const required = Array.from(middleware).find((item) => item.requiredForClient)
      if (required !== undefined) {
        throw new GenerationError({ reason: `Client middleware requires adapter: ${required.key}` })
      }

      const successSchemas = Array.from(endpoint.success)
      if (successSchemas.length === 0) successSchemas.push(HttpApiSchema.NoContent)
      if (successSchemas.length > 1) throw new GenerationError({ reason: `Multiple success schemas: ${name}` })

      const params = normalizeTransport(endpoint.params, "params", endpoint, name)
      const query = normalizeTransport(endpoint.query, "query", endpoint, name)
      const headers = normalizeTransport(endpoint.headers, "headers", endpoint, name)
      const sourcePayloads = Array.from(endpoint.payload.values()).flatMap(({ schemas }) => schemas)
      if (sourcePayloads.length > 1) {
        throw new GenerationError({ reason: `Multiple payload schemas: ${name}` })
      }
      const payloads = sourcePayloads.map((schema) => normalizeTransport(schema, "payload", endpoint, name)!)
      const success = normalizeTransport(successSchemas[0], "success", endpoint, name)!
      const errorSchemas = Array.from(errors).flatMap(([status, schemas]) =>
        schemas.map((schema) => ({ status, ...normalizeTransport(schema, "error", endpoint, name)! })),
      )
      const inputs = [
        ...inputFields(params?.schema, "params", name),
        ...inputFields(query?.schema, "query", name),
        ...inputFields(headers?.schema, "headers", name),
        ...payloads.flatMap((item) => inputFields(item.schema, "payload", name)),
      ]
      const names = new Set<string>()
      for (const field of inputs) {
        if (names.has(field.name)) throw new GenerationError({ reason: `Input field collision: ${field.name}` })
        names.add(field.name)
      }

      const schemaPaths: Array<readonly [string, Schema.Top]> = [
        ...(params === undefined ? [] : [[`${name}.params`, params.schema] as const]),
        ...(query === undefined ? [] : [[`${name}.query`, query.schema] as const]),
        ...(headers === undefined ? [] : [[`${name}.headers`, headers.schema] as const]),
        ...payloads.map((item) => [`${name}.payload`, item.schema] as const),
        ...responseSchemas(success.schema, `${name}.success`),
        ...errorSchemas.map((item) => [`${name}.error.${item.status}`, item.schema] as const),
      ]
      const effectPortable =
        [params, query, headers, ...payloads, success, ...errorSchemas].every(
          (item) => item?.effectPortable !== false,
        ) && streamEffectPortable(success.schema)
      if (effectPortable) {
        for (const [path, schema] of schemaPaths) assertPortable(schema, path, portable)
      }

      endpoints.push({
        group: groupName,
        sourceGroup: group.identifier,
        topLevel: group.topLevel,
        endpoint,
        params: params?.schema,
        query: query?.schema,
        headers: headers?.schema,
        payloads: payloads.map((item) => item.schema),
        input: inputs,
        unwrapData: isDataEnvelope(success.schema),
        binary: resolveHttpApiEncoding(success.schema.ast)?._tag === "Uint8Array",
        successes: [success.schema],
        errors: errorSchemas.map((item) => ({ status: item.status, schema: item.schema })),
        effectPortable,
        operation: {
          group: groupName,
          name: options?.endpointNames?.[endpoint.name] ?? clientEndpointName(endpoint.name),
          input: inputs.map(({ name, source }) => ({ name, source })),
          inputMode: inputs.length === 0 ? "none" : inputs.every((field) => field.optional) ? "optional" : "required",
          success: isStreamSchema(success.schema)
            ? "stream"
            : HttpApiSchema.isNoContent(success.schema.ast)
              ? "void"
              : "value",
          errors: [
            ...new Set([
              ...errorSchemas.flatMap((item) => {
                const identifier = SchemaAST.resolveIdentifier(item.schema.ast)
                return identifier === undefined ? [] : [identifier]
              }),
              "ClientError",
            ]),
          ],
        },
      })
    },
  })

  const modules = new Set(["client", "client-error", "index", "request", "errors", "types"])
  const groups = Array.from(
    Map.groupBy(endpoints, (endpoint) => endpoint.group),
    ([identifier, endpoints], index) => {
      if (new Set(endpoints.map((endpoint) => endpoint.sourceGroup)).size > 1) {
        throw new GenerationError({ reason: `Client group name collision: ${identifier}` })
      }
      const base = /^[A-Za-z0-9_-]+$/.test(identifier) ? identifier : `group-${index}`
      const module = uniqueModule(base, index, modules)
      modules.add(module.toLowerCase())
      modules.add(`${module}-types`.toLowerCase())
      return { identifier, sourceIdentifier: endpoints[0].sourceGroup, module, endpoints }
    },
  )
  const publicNames = new Set<string>()
  for (const group of groups) {
    const endpointNames = new Set<string>()
    for (const endpoint of group.endpoints) {
      if (endpointNames.has(endpoint.operation.name)) {
        throw new GenerationError({
          reason: `Client endpoint name collision: ${group.identifier}.${endpoint.operation.name}`,
        })
      }
      endpointNames.add(endpoint.operation.name)
    }
    const names = group.endpoints[0]?.topLevel ? group.endpoints.map((item) => item.operation.name) : [group.identifier]
    for (const name of names) {
      if (publicNames.has(name)) throw new GenerationError({ reason: `Client name collision: ${name}` })
      publicNames.add(name)
    }
  }
  return {
    groups,
  }
}
````


### R032 — Compiler: complete Promise type renderer and unwrap output decision

S120-030; linhas 376–451; bytes [15837,19350); SHA do recorte `b00fb6eed7222830122f2a4be097d210716f0a0dcacbc4349b389239d13d4ea9`.

````typescript
function renderPromiseTypes(
  groups: ReadonlyArray<Group>,
  outputTypes?: Readonly<Record<string, { readonly name: string; readonly import: string }>>,
) {
  const types = new Map<SchemaAST.AST, string>()
  const typeOf = (schema: Schema.Top, decoded = false) => {
    const projected = decoded ? Schema.toType(schema) : Schema.toEncoded(schema)
    const cached = types.get(projected.ast)
    if (cached !== undefined) return cached
    const type = structuralType(projected)
    types.set(projected.ast, type)
    return type
  }
  const errors = errorSymbols(
    groups.flatMap((group) =>
      group.endpoints.flatMap((endpoint) =>
        endpoint.errors.flatMap((error) => {
          const tagged = declaredErrorFields(error.schema)
          return tagged === undefined ? [] : [tagged]
        }),
      ),
    ),
  )
  const errorTypes = Array.from(errors, ([identifier, error]) => {
    const fields = error.fields
      .map(([name, schema, optional]) => `readonly ${JSON.stringify(name)}${optional ? "?" : ""}: ${typeOf(schema)}`)
      .join("; ")
    return `export type ${identifier} = { readonly ${JSON.stringify(error.key)}: ${JSON.stringify(error.tag)}; ${fields} }\nexport const is${identifier} = (value: unknown): value is ${identifier} => typeof value === "object" && value !== null && ${JSON.stringify(error.key)} in value && value[${JSON.stringify(error.key)}] === ${JSON.stringify(error.tag)}`
  })
  const operations = groups
    .flatMap((group) =>
      group.endpoints.flatMap((endpoint) => {
        const prefix = promiseTypePrefix(group.identifier, endpoint.operation.name)
        const schemas = {
          params: endpoint.params,
          query: endpoint.query,
          headers: endpoint.headers,
          payload: endpoint.payloads[0],
        }
        const input = endpoint.input
          .map((field) => {
            const schema = schemas[field.source]
            if (schema === undefined)
              throw new GenerationError({ reason: `Missing input schema: ${prefix}.${field.name}` })
            return `readonly ${JSON.stringify(field.name)}${field.optional ? "?" : ""}: (${typeOf(schema, field.source === "query")})[${JSON.stringify(field.name)}]`
          })
          .join("; ")
        const successSchema = endpoint.successes[0]
        const success =
          outputTypes?.[`${group.identifier}.${endpoint.operation.name}`]?.name ??
          typeOf(
            isStreamSchema(successSchema) && successSchema._tag === "StreamSse"
              ? successSchema.sseMode === "data"
                ? streamEncodedDataSchema(successSchema)
                : successSchema.events
              : successSchema,
          )
        return [
          ...(endpoint.operation.inputMode === "none" ? [] : [`export type ${prefix}Input = { ${input} }`]),
          `export type ${prefix}Output = ${endpoint.unwrapData ? `(${success})["data"]` : success}`,
        ]
      }),
    )
    .join("\n\n")
  const json = Array.from(types.values()).some((type) => type.includes("JsonValue"))
    ? "export type JsonValue = null | boolean | number | string | ReadonlyArray<JsonValue> | { readonly [key: string]: JsonValue }"
    : ""
  const imports = [...new Set(Object.values(outputTypes ?? {}).map((override) => override.import))]
  assertErrorSymbols(
    errors.keys(),
    [...imports, json, operations].filter(Boolean).join("\n\n"),
    errorTypes.join("\n\n"),
  )
  return [...imports, json, ...errorTypes, operations].filter(Boolean).join("\n\n")
}

````


### R033 — Promise emitter: complete per-endpoint emission callback through unwrap

S120-030; linhas 452–499; bytes [19350,22450); SHA do recorte `e12adaef798234ae6e54a7344c142300058a821a7085ae61f4a74abe135c0a18`.

Complete method-emission callback. Later group splitting and the large transport template are outside this slice; SSE has its own exact substring below.

````typescript
function renderPromiseClient(
  groups: ReadonlyArray<Group>,
  splitGroups?: ReadonlySet<string>,
  splitFiles: Array<{ path: string; content: string }> = [],
) {
  const imports = groups
    .filter((group) => !splitGroups?.has(group.identifier))
    .flatMap((group) =>
      group.endpoints.flatMap((endpoint) => {
        const prefix = promiseTypePrefix(group.identifier, endpoint.operation.name)
        return [...(endpoint.operation.inputMode === "none" ? [] : [`${prefix}Input`]), `${prefix}Output`]
      }),
    )
  const fields = groups.map((group) => {
    const methods = group.endpoints.map((endpoint) => {
      const prefix = promiseTypePrefix(group.identifier, endpoint.operation.name)
      const argument =
        endpoint.operation.inputMode === "none"
          ? "requestOptions?: RequestOptions"
          : `input${endpoint.operation.inputMode === "optional" ? "?" : ""}: ${prefix}Input, requestOptions?: RequestOptions`
      const path = promisePath(endpoint.endpoint.path, endpoint.input)
      const access = (name: string) =>
        `input${endpoint.operation.inputMode === "optional" ? "?." : ""}[${JSON.stringify(name)}]`
      const part = (source: InputField["source"]) => {
        const inputs = endpoint.input.filter((field) => field.source === source)
        return inputs.length === 0
          ? undefined
          : `{ ${inputs.map((field) => `${JSON.stringify(field.name)}: ${access(field.name)}`).join(", ")} }`
      }
      const parts = [
        endpoint.query === undefined ? undefined : `query: ${part("query")}`,
        endpoint.headers === undefined ? undefined : `headers: ${part("headers")}`,
        endpoint.payloads.length === 0 ? undefined : `body: ${part("payload") ?? "{}"}`,
      ].filter((value): value is string => value !== undefined)
      const declaredStatuses = [...new Set(endpoint.errors.map((error) => error.status))]
      const descriptor = `{ method: ${JSON.stringify(endpoint.endpoint.method)}, path: ${path}${parts.length === 0 ? "" : `, ${parts.join(", ")}`}, successStatus: ${resolveHttpApiStatus(endpoint.successes[0].ast) ?? 200}, declaredStatuses: [${declaredStatuses.join(", ")}], empty: ${endpoint.operation.success === "void"}${endpoint.binary ? ", binary: true" : ""} }`
      if (endpoint.operation.success === "stream") {
        const success = endpoint.successes[0]
        if (!isStreamSchema(success) || success._tag !== "StreamSse" || success.sseMode !== "data") {
          throw new GenerationError({
            reason: `Promise stream emission is not implemented: ${group.identifier}.${endpoint.endpoint.name}`,
          })
        }
        return `${JSON.stringify(endpoint.operation.name)}: (${argument}): AsyncIterable<${prefix}Output> => sse<${prefix}Output>(${descriptor}, requestOptions)`
      }
      const unwrap = endpoint.unwrapData ? ".then((value) => value.data)" : ""
      return `${JSON.stringify(endpoint.operation.name)}: (${argument}) => request<${endpoint.unwrapData ? `{ readonly data: ${prefix}Output }` : `${prefix}Output`}>(${descriptor}, requestOptions)${unwrap}`
    })
````


### R034 — Compiler: complete structuralType recursion/reference rejection

S120-030; linhas 531–560; bytes [30219,31541); SHA do recorte `641cb478e6ad32f01a3c9aa618fd9e99a624b1ce8f9163ba492ecbc68d28b0f5`.

````typescript
function structuralType(schema: Schema.Top) {
  const document = SchemaRepresentation.toCodeDocument(SchemaRepresentation.fromASTs([schema.ast]))
  if (
    document.artifacts.some(
      (artifact) =>
        artifact._tag !== "Import" || artifact.importDeclaration !== 'import type * as Brand from "effect/Brand"',
    ) ||
    Object.keys(document.references.recursives).length > 0
  ) {
    throw new GenerationError({ reason: "Referenced Promise types are not implemented" })
  }
  const references = new Map(
    document.references.nonRecursives.map((reference) => [reference.$ref, reference.code.Type]),
  )
  const expand = (type: string, seen = new Set<string>()): string => {
    for (const [reference, value] of references) {
      const pattern = `(?<![A-Za-z0-9_$.'"])${reference.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9_$.'"])`
      if (!new RegExp(pattern).test(type)) continue
      if (seen.has(reference)) {
        throw new GenerationError({ reason: `Recursive Promise types are not implemented: ${reference}` })
      }
      type = type.replace(new RegExp(pattern, "g"), `(${expand(value, new Set([...seen, reference]))})`)
    }
    return type
  }
  return expand(document.codes[0].Type)
    .replaceAll(/ & Brand\.Brand<"[^"]+">/g, "")
    .replaceAll("Schema.Json", "JsonValue")
}

````


### R035 — Imported Effect: signature, complete adapter methods map, raw call and unwrap expression

S120-031; linhas 1–47; bytes [0,2955); SHA do recorte `819bc187fdee7a66384937ecd0ee13df80e0fc4c6c5fb4bdea96e38399ea72b8`.

Complete adapter construction map inside renderImportedEffectFiles; subsequent file/template assembly is already identified by the Client build authority and is not recopied.

````typescript
import { renderEffectMake, renderInputField } from "./effect-headers"
import { GenerationError } from "./error-symbol"
import type { Group, Output } from "./index"

export function renderImportedEffectFiles(
  groups: ReadonlyArray<Group>,
  options:
    | { readonly module: string; readonly api: string }
    | { readonly module: string; readonly group: string }
    | { readonly module: string; readonly endpoints: Readonly<Record<string, string>> },
  splitGroups?: ReadonlySet<string>,
): Output["files"] {
  if (splitGroups?.size && !("api" in options)) {
    throw new GenerationError({ reason: "Split Effect groups require an imported API" })
  }
  const adapters = groups.map((group, groupIndex) => {
    const rawGroup = group.endpoints[0]?.topLevel ? "RawClient" : `RawClient[${JSON.stringify(group.sourceIdentifier)}]`
    const methods = group.endpoints.map((item, endpointIndex) => {
      const prefix = `Endpoint${groupIndex}_${endpointIndex}`
      const request = (["params", "query", "headers", "payload"] as const)
        .flatMap((source) => {
          const fields = item.input.filter((field) => field.source === source)
          // The raw client encodes declared queries and payloads even when they have no fields.
          const declared =
            source === "query" ? item.query !== undefined : source === "payload" && item.payloads.length > 0
          if (fields.length === 0 && !declared) return []
          return [
            `${source}: { ${fields.map((field) => renderInputField(field, item.operation.inputMode)).join(", ")} }`,
          ]
        })
        .join(", ")
      const input = item.input
        .map(
          (field) =>
            `readonly ${JSON.stringify(field.name)}${field.optional ? "?" : ""}: ${prefix}Request[${JSON.stringify(field.source)}][${JSON.stringify(field.name)}]`,
        )
        .join("; ")
      const argument =
        item.operation.inputMode === "none"
          ? ""
          : `input${item.operation.inputMode === "optional" ? "?" : ""}: ${prefix}Input`
      const rawCall = `raw[${JSON.stringify(item.endpoint.name)}]({ ${request} })`
      const mapped = `${rawCall}.pipe(Effect.mapError(mapClientError)${item.unwrapData ? ", Effect.map((value) => value.data)" : ""})`
      return `${item.operation.inputMode === "none" ? "" : `type ${prefix}Request = Parameters<${rawGroup}[${JSON.stringify(item.endpoint.name)}]>[0]\ntype ${prefix}Input = { ${input} }\n`}const ${prefix} = (raw: ${rawGroup}) => (${argument}) => ${item.operation.success === "stream" ? `Stream.unwrap(${rawCall}.pipe(Effect.mapError(mapClientError), Effect.map((stream) => stream.pipe(Stream.mapError(mapClientError)))))` : mapped}`
    })
    return `${methods.join("\n\n")}\n\nconst adaptGroup${groupIndex} = (raw: ${rawGroup}) => ({ ${group.endpoints.map((item, endpointIndex) => `${JSON.stringify(item.operation.name)}: Endpoint${groupIndex}_${endpointIndex}(raw)`).join(", ")} })`
  })
````


### R036 — Portable Effect emitter: function and endpoint-map context

S120-030; linhas 991–1003; bytes [50023,50428); SHA do recorte `afc50e5ae8b11b6954ecdfe41313f25487b6c189bda2a9120220174fca7f689b`.

````typescript
function renderGroup(group: Group, groupIndex: number) {
  const slots: Array<Slot> = []
  const adapters: Array<string> = []
  const endpointSources = group.endpoints.map((operation, endpointIndex) => {
    const {
      endpoint,
      errors,
      headers: endpointHeaders,
      params: endpointParams,
      payloads: endpointPayloads,
      query: endpointQuery,
      successes,
    } = operation
````


### R037 — Portable Effect emitter: complete raw-call/unwrap/adapters branch and endpoint return

S120-030; linhas 1047–1057; bytes [52733,54105); SHA do recorte `9b5defc3b36af882822932538f127138a3ab93d6205de03a3d83358ec61cb738`.

Exact second Effect unwrap call site. This is not a claim that the Client build uses the portable emitter; its imported mode is established by the earlier build block D.

````typescript
    const declared = [...errorSlots, ...(success.streamError === undefined ? [] : [success.streamError])]
    const declaredSchema =
      declared.length === 0 ? "Schema.Never" : `Schema.Union([${declared.map((slot) => slot.name).join(", ")}])`
    const rawCall = `raw[${JSON.stringify(endpoint.name)}]({ ${request} })`
    const mapped = `${rawCall}.pipe(Effect.mapError(map${prefix}Error)${operation.unwrapData ? ", Effect.map((value) => value.data)" : ""})`
    const inputDeclaration = operation.operation.inputMode === "none" ? "" : `type ${prefix}Input = { ${inputType} }\n`
    adapters.push(
      `${inputDeclaration}const ${prefix}DeclaredError = ${declaredSchema}\nconst map${prefix}Error = (error: unknown) => HttpClientError.isHttpClientError(error) || Schema.isSchemaError(error) || Sse.Retry.is(error) ? new ClientError({ cause: error }) : Schema.is(${prefix}DeclaredError)(error) ? error : new ClientError({ cause: error })\nconst ${prefix} = (raw: RawGroup) => (${argument}) => ${operation.operation.success === "stream" ? `Stream.unwrap(${rawCall}.pipe(Effect.mapError(map${prefix}Error), Effect.map((stream) => stream.pipe(Stream.mapError(map${prefix}Error)))))` : mapped}`,
    )
    return `HttpApiEndpoint.make(${JSON.stringify(endpoint.method)})(${JSON.stringify(endpoint.name)}, ${JSON.stringify(endpoint.path)}, { ${options.join(", ")} })`
  })
````


### R038 — Current generated SSE: complete parser function

S120-033; linhas 650–708; bytes [18429,20730); SHA do recorte `8854d8aae202797ebe1fc2a868ef50e5c807f1b951d50cbf7dd69a890706ab56`.

````typescript
  const sse = <A>(descriptor: RequestDescriptor, requestOptions?: RequestOptions): AsyncIterable<A> => ({
    async *[Symbol.asyncIterator]() {
      const response = await execute(descriptor, requestOptions)
      if (response.status !== descriptor.successStatus) await responseError(response, descriptor)
      if (!isContentType(response, "text/event-stream")) {
        try {
          await response.body?.cancel()
        } catch {
          /* Cancellation may race a closed response; keep the request outcome. */
        }
        throw new ClientError("UnsupportedContentType")
      }
      if (response.body === null) throw new ClientError("MalformedResponse")
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ""
      try {
        while (true) {
          let next
          try {
            next = await reader.read()
          } catch (cause) {
            throw new ClientError("Transport", { cause })
          }
          buffer += decoder.decode(next.value, { stream: !next.done })
          const trailingCarriageReturn = !next.done && buffer.endsWith("\r")
          if (trailingCarriageReturn) buffer = buffer.slice(0, -1)
          buffer = buffer.replaceAll("\r\n", "\n").replaceAll("\r", "\n")
          if (trailingCarriageReturn) buffer += "\r"
          if (next.done && buffer !== "") buffer += "\n\n"
          let boundary = buffer.indexOf("\n\n")
          while (boundary >= 0) {
            const block = buffer.slice(0, boundary)
            buffer = buffer.slice(boundary + 2)
            const data = block
              .split("\n")
              .flatMap((line) => (line.startsWith("data:") ? [line.slice(5).trimStart()] : []))
              .join("\n")
            if (data !== "") {
              try {
                yield JSON.parse(data) as A
              } catch (cause) {
                throw new ClientError("MalformedResponse", { cause })
              }
            }
            boundary = buffer.indexOf("\n\n")
          }
          if (next.done) return
        }
      } finally {
        try {
          await reader.cancel()
        } catch {
          /* Cancellation may race a closed response; keep the request outcome. */
        }
        reader.releaseLock()
      }
    },
  })
````


### R039 — Generated SSE complete function delta

Diff completo entre S120-034 bytes [16322,18523) / linhas 601–656 e S120-033 bytes [18429,20730) / linhas 650–708. SHA do diff `d7e810c2c20d1f08a7c6b486a03eab2e748d2c5e42748aba600152ff40aa9824`.

````diff
--- S120-034:X046
+++ S120-033:X047
@@ -5,7 +5,9 @@
       if (!isContentType(response, "text/event-stream")) {
         try {
           await response.body?.cancel()
-        } catch {}
+        } catch {
+          /* Cancellation may race a closed response; keep the request outcome. */
+        }
         throw new ClientError("UnsupportedContentType")
       }
       if (response.body === null) throw new ClientError("MalformedResponse")
@@ -21,7 +23,6 @@
             throw new ClientError("Transport", { cause })
           }
           buffer += decoder.decode(next.value, { stream: !next.done })
-          if (buffer.length > 1_048_576) throw new ClientError("MalformedResponse")
           const trailingCarriageReturn = !next.done && buffer.endsWith("\r")
           if (trailingCarriageReturn) buffer = buffer.slice(0, -1)
           buffer = buffer.replaceAll("\r\n", "\n").replaceAll("\r", "\n")
@@ -49,7 +50,9 @@
       } finally {
         try {
           await reader.cancel()
-        } catch {}
+        } catch {
+          /* Cancellation may race a closed response; keep the request outcome. */
+        }
         reader.releaseLock()
       }
     },
````


### R040 — Raw escaped SSE template substring delta (single source line; escapes not decoded)

Diff completo entre S120-035 bytes [26152,28411) / linhas 520–520 e S120-030 bytes [26308,28630) / linhas 520–520. SHA do diff `0756e3094f8359f366488ea0a4694868a74d8e7f25527e07cff3eb61c85efdb3`.

Both removed/added lines are the complete raw SSE template substrings X048/X049. Their literal backslash escapes stay encoded. No decoding or code generation was performed; these are partial source-line substrings, not generated files.

````diff
--- S120-035:X048
+++ S120-030:X049
@@ -1 +1 @@
-  const sse = <A>(descriptor: RequestDescriptor, requestOptions?: RequestOptions): AsyncIterable<A> => ({\n    async *[Symbol.asyncIterator]() {\n      const response = await execute(descriptor, requestOptions)\n      if (response.status !== descriptor.successStatus) await responseError(response, descriptor)\n      if (!isContentType(response, "text/event-stream")) {\n        try {\n          await response.body?.cancel()\n        } catch {}\n        throw new ClientError("UnsupportedContentType")\n      }\n      if (response.body === null) throw new ClientError("MalformedResponse")\n      const reader = response.body.getReader()\n      const decoder = new TextDecoder()\n      let buffer = ""\n      try {\n        while (true) {\n          let next: ReadableStreamReadResult<Uint8Array>\n          try {\n            next = await reader.read()\n          } catch (cause) {\n            throw new ClientError("Transport", { cause })\n          }\n          buffer += decoder.decode(next.value, { stream: !next.done })\n          if (buffer.length > 1_048_576) throw new ClientError("MalformedResponse")\n          const trailingCarriageReturn = !next.done && buffer.endsWith("\\r")\n          if (trailingCarriageReturn) buffer = buffer.slice(0, -1)\n          buffer = buffer.replaceAll("\\r\\n", "\\n").replaceAll("\\r", "\\n")\n          if (trailingCarriageReturn) buffer += "\\r"\n          if (next.done && buffer !== "") buffer += "\\n\\n"\n          let boundary = buffer.indexOf("\\n\\n")\n          while (boundary >= 0) {\n            const block = buffer.slice(0, boundary)\n            buffer = buffer.slice(boundary + 2)\n            const data = block.split("\\n").flatMap((line) => line.startsWith("data:") ? [line.slice(5).trimStart()] : []).join("\\n")\n            if (data !== "") {\n              try {\n                yield JSON.parse(data) as A\n              } catch (cause) {\n                throw new ClientError("MalformedResponse", { cause })\n              }\n            }\n            boundary = buffer.indexOf("\\n\\n")\n          }\n          if (next.done) return\n        }\n      } finally {\n        try {\n          await reader.cancel()\n        } catch {}\n        reader.releaseLock()\n      }\n    },\n  })
\ No newline at end of file
+  const sse = <A>(descriptor: RequestDescriptor, requestOptions?: RequestOptions): AsyncIterable<A> => ({\n    async *[Symbol.asyncIterator]() {\n      const response = await execute(descriptor, requestOptions)\n      if (response.status !== descriptor.successStatus) await responseError(response, descriptor)\n      if (!isContentType(response, "text/event-stream")) {\n        try {\n          await response.body?.cancel()\n        } catch { /* Cancellation may race a closed response; keep the request outcome. */ }\n        throw new ClientError("UnsupportedContentType")\n      }\n      if (response.body === null) throw new ClientError("MalformedResponse")\n      const reader = response.body.getReader()\n      const decoder = new TextDecoder()\n      let buffer = ""\n      try {\n        while (true) {\n          let next: ReadableStreamReadResult<Uint8Array>\n          try {\n            next = await reader.read()\n          } catch (cause) {\n            throw new ClientError("Transport", { cause })\n          }\n          buffer += decoder.decode(next.value, { stream: !next.done })\n          const trailingCarriageReturn = !next.done && buffer.endsWith("\\r")\n          if (trailingCarriageReturn) buffer = buffer.slice(0, -1)\n          buffer = buffer.replaceAll("\\r\\n", "\\n").replaceAll("\\r", "\\n")\n          if (trailingCarriageReturn) buffer += "\\r"\n          if (next.done && buffer !== "") buffer += "\\n\\n"\n          let boundary = buffer.indexOf("\\n\\n")\n          while (boundary >= 0) {\n            const block = buffer.slice(0, boundary)\n            buffer = buffer.slice(boundary + 2)\n            const data = block.split("\\n").flatMap((line) => line.startsWith("data:") ? [line.slice(5).trimStart()] : []).join("\\n")\n            if (data !== "") {\n              try {\n                yield JSON.parse(data) as A\n              } catch (cause) {\n                throw new ClientError("MalformedResponse", { cause })\n              }\n            }\n            boundary = buffer.indexOf("\\n\\n")\n          }\n          if (next.done) return\n        }\n      } finally {\n        try {\n          await reader.cancel()\n        } catch { /* Cancellation may race a closed response; keep the request outcome. */ }\n        reader.releaseLock()\n      }\n    },\n  })
\ No newline at end of file
````


### R041 — Generation Manifest schema and exact manifestName

S120-030; linhas 72–73; bytes [2512,2625); SHA do recorte `160eff20eaa70d450c22b04e8587ba697e7d153b385646e1c4dd41a866c1cf05`.

````typescript
const Manifest = Schema.fromJsonString(Schema.Array(Schema.String))
const manifestName = ".httpapi-codegen.json"
````


### R042 — promise: complete historical generation manifest

S120-036; linhas 1–42; bytes [0,1086); SHA do recorte `8c3b0fc3a95aed8ba5a2efe2033addb2e753444a15bc4b308f5deb618096b243`.

````json
[
  "actionsBindings-types.ts",
  "actionsBindings.ts",
  "actionsJobs-types-part-1.ts",
  "actionsJobs-types-part-2.ts",
  "actionsJobs-types.ts",
  "actionsJobs.ts",
  "actionsOperations-types-part-1.ts",
  "actionsOperations-types-part-2.ts",
  "actionsOperations-types.ts",
  "actionsOperations.ts",
  "actionsPipelines-types.ts",
  "actionsPipelines.ts",
  "actionsResources-types-part-1.ts",
  "actionsResources-types-part-2.ts",
  "actionsResources-types.ts",
  "actionsResources.ts",
  "actionsRuns-types-part-1.ts",
  "actionsRuns-types-part-2.ts",
  "actionsRuns-types-part-3.ts",
  "actionsRuns-types-part-4.ts",
  "actionsRuns-types.ts",
  "actionsRuns.ts",
  "actionsSource-types.ts",
  "actionsSource.ts",
  "actionsTransfers-types.ts",
  "actionsTransfers.ts",
  "actionsWorkflows-types-part-1.ts",
  "actionsWorkflows-types-part-2.ts",
  "actionsWorkflows-types.ts",
  "actionsWorkflows.ts",
  "client-error.ts",
  "client.ts",
  "errors.ts",
  "index.ts",
  "request.ts",
  "research-types.ts",
  "research.ts",
  "schedules-types.ts",
  "schedules.ts",
  "types.ts"
]
````


### R043 — promise: complete current generation manifest

S120-037; linhas 1–57; bytes [0,1445); SHA do recorte `f76d26c34fbc7f0341c4f40f9d7ce983e320721740d384877c81d0e3a1366a07`.

````json
[
  "actionsBindings-types.ts",
  "actionsBindings.ts",
  "actionsJobs-types-part-1.ts",
  "actionsJobs-types-part-2.ts",
  "actionsJobs-types.ts",
  "actionsJobs.ts",
  "actionsOperations-types-part-1.ts",
  "actionsOperations-types-part-2.ts",
  "actionsOperations-types.ts",
  "actionsOperations.ts",
  "actionsPipelines-types.ts",
  "actionsPipelines.ts",
  "actionsResources-types-part-1.ts",
  "actionsResources-types-part-2.ts",
  "actionsResources-types.ts",
  "actionsResources.ts",
  "actionsRuns-types-part-1.ts",
  "actionsRuns-types-part-2.ts",
  "actionsRuns-types-part-3.ts",
  "actionsRuns-types-part-4.ts",
  "actionsRuns-types.ts",
  "actionsRuns.ts",
  "actionsSource-types.ts",
  "actionsSource.ts",
  "actionsTransfers-types.ts",
  "actionsTransfers.ts",
  "actionsWorkflows-types-part-1.ts",
  "actionsWorkflows-types-part-2.ts",
  "actionsWorkflows-types.ts",
  "actionsWorkflows.ts",
  "activity-types-part-1.ts",
  "activity-types-part-2.ts",
  "activity-types.ts",
  "activity.ts",
  "atlas-types-part-1.ts",
  "atlas-types-part-2.ts",
  "atlas-types-part-3.ts",
  "atlas-types-part-4.ts",
  "atlas-types-part-5.ts",
  "atlas-types-part-6.ts",
  "atlas-types-part-7.ts",
  "atlas-types.ts",
  "atlas.ts",
  "client-error.ts",
  "client.ts",
  "errors.ts",
  "index.ts",
  "models-types.ts",
  "models.ts",
  "request.ts",
  "research-types.ts",
  "research.ts",
  "schedules-types.ts",
  "schedules.ts",
  "types.ts"
]
````


### R044 — effect: complete historical generation manifest

S120-038; linhas 1–16; bytes [0,300); SHA do recorte `4e839ccacb669ba2392da1a5173c08c6636c0b64f86f8faa79b0051969bd7285`.

````json
[
  "actionsBindings.ts",
  "actionsJobs.ts",
  "actionsOperations.ts",
  "actionsPipelines.ts",
  "actionsResources.ts",
  "actionsRuns.ts",
  "actionsSource.ts",
  "actionsTransfers.ts",
  "actionsWorkflows.ts",
  "client-error.ts",
  "client.ts",
  "index.ts",
  "research.ts",
  "schedules.ts"
]
````


### R045 — effect: complete current generation manifest

S120-039; linhas 1–19; bytes [0,346); SHA do recorte `295e1aafa18f26d118427a95df3d4c3898c8c6f167ee4ac929c3e80f83297182`.

````json
[
  "actionsBindings.ts",
  "actionsJobs.ts",
  "actionsOperations.ts",
  "actionsPipelines.ts",
  "actionsResources.ts",
  "actionsRuns.ts",
  "actionsSource.ts",
  "actionsTransfers.ts",
  "actionsWorkflows.ts",
  "activity.ts",
  "atlas.ts",
  "client-error.ts",
  "client.ts",
  "index.ts",
  "models.ts",
  "research.ts",
  "schedules.ts"
]
````


### R046 — promise: literal complete manifest delta

Diff completo entre S120-036 bytes [0,1086) / linhas 1–42 e S120-037 bytes [0,1445) / linhas 1–57. SHA do diff `a86bf31db23dd02465eab669a28da211d333e79594d5b104cd6d5bcf2dedb7d3`.

````diff
--- S120-036:X050
+++ S120-037:X051
@@ -29,10 +29,25 @@
   "actionsWorkflows-types-part-2.ts",
   "actionsWorkflows-types.ts",
   "actionsWorkflows.ts",
+  "activity-types-part-1.ts",
+  "activity-types-part-2.ts",
+  "activity-types.ts",
+  "activity.ts",
+  "atlas-types-part-1.ts",
+  "atlas-types-part-2.ts",
+  "atlas-types-part-3.ts",
+  "atlas-types-part-4.ts",
+  "atlas-types-part-5.ts",
+  "atlas-types-part-6.ts",
+  "atlas-types-part-7.ts",
+  "atlas-types.ts",
+  "atlas.ts",
   "client-error.ts",
   "client.ts",
   "errors.ts",
   "index.ts",
+  "models-types.ts",
+  "models.ts",
   "request.ts",
   "research-types.ts",
   "research.ts",
````


### R047 — effect: literal complete manifest delta

Diff completo entre S120-038 bytes [0,300) / linhas 1–16 e S120-039 bytes [0,346) / linhas 1–19. SHA do diff `ec86b592882d38791b74af55df2faad9a347dddfa0a6aea413b327e8d83391dd`.

````diff
--- S120-038:X052
+++ S120-039:X053
@@ -8,9 +8,12 @@
   "actionsSource.ts",
   "actionsTransfers.ts",
   "actionsWorkflows.ts",
+  "activity.ts",
+  "atlas.ts",
   "client-error.ts",
   "client.ts",
   "index.ts",
+  "models.ts",
   "research.ts",
   "schedules.ts"
 ]
````


### R048 — Declared SDK import boundary tests (full file; NOT_RUN)

S120-047; linhas 1–53; bytes [0,1906); SHA do recorte `63a01bae854c4bf01c5a88e5230179268c59e3adad4d66bda0b56c51eb6804a4`.

Source declaration only. No command, subprocess or test in this excerpt was executed by the custodian.

````typescript
import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { join, resolve, sep } from "node:path"

const directory = resolve(import.meta.dir, "..")
const client = resolve(import.meta.dir, "../../client")
const core = resolve(import.meta.dir, "../../core")
const server = resolve(import.meta.dir, "../../server")

test("bundles the client and in-memory host", async () => {
  const inputs = await bundleInputs()

  expect(within(inputs, client).length).toBeGreaterThan(0)
  expect(within(inputs, core).length).toBeGreaterThan(0)
  expect(within(inputs, server).length).toBeGreaterThan(0)
})

async function bundleInputs() {
  const temporary = await mkdtemp(join(import.meta.dir, ".import-boundary-"))
  const entrypoint = join(temporary, "index.ts")
  const metafile = join(temporary, "meta.json")
  try {
    await Bun.write(entrypoint, 'export * from "@orchestra/sdk-next"')
    const child = Bun.spawn(
      [
        process.execPath,
        "build",
        entrypoint,
        "--target=bun",
        "--format=esm",
        "--packages=bundle",
        `--metafile=${metafile}`,
        `--outdir=${join(temporary, "out")}`,
      ],
      { cwd: directory, stdout: "pipe", stderr: "pipe" },
    )
    const [exitCode, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ])
    if (exitCode !== 0) throw new Error(stdout + stderr)
    const metadata = await Bun.file(metafile).json()
    return Object.keys(metadata.inputs).map((input) => resolve(directory, input))
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}

function within(inputs: ReadonlyArray<string>, directory: string) {
  const prefix = directory.endsWith(sep) ? directory : directory + sep
  return inputs.filter((input) => input === directory || input.startsWith(prefix))
}
````


### R049 — Declared shared schema/contract identity tests (full file; NOT_RUN)

S120-048; linhas 1–58; bytes [0,3077); SHA do recorte `122799d92aee38fdf9a64316bcf31861df53fcf9d484cdda1566f0c559a151b9`.

Source declaration only. No command, subprocess or test in this excerpt was executed by the custodian.

````typescript
import { expect, test } from "bun:test"
import { Schema } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { Location as CoreLocation } from "@orchestra/core/location"
import { ModelV2 } from "@orchestra/core/model"
import { SessionV2 } from "@orchestra/core/session"
import { SessionInput as CoreSessionInput } from "@orchestra/core/session/input"
import { SessionMessage as CoreSessionMessage } from "@orchestra/core/session/message"
import { Prompt as CorePrompt } from "@orchestra/core/session/prompt"
import { Agent } from "@orchestra/schema/agent"
import { Location } from "@orchestra/schema/location"
import { Model } from "@orchestra/schema/model"
import { Project } from "@orchestra/schema/project"
import { Provider } from "@orchestra/schema/provider"
import { Prompt } from "@orchestra/schema/prompt"
import { Session } from "@orchestra/schema/session"
import { SessionInput } from "@orchestra/schema/session-input"
import { SessionMessage } from "@orchestra/schema/session-message"
import { Workspace } from "@orchestra/schema/workspace"
import { Api } from "@orchestra/server/api"
import { compile, emitPromise } from "@orchestra/httpapi-codegen"
import { ClientApi, endpointNames, groupNames, omitEndpoints } from "@orchestra/client/contract"

test("Core and Server reuse the authoritative Schema and Protocol values", () => {
  expect(AgentV2.ID).toBe(Agent.ID)
  expect(CoreLocation.Ref).toBe(Location.Ref)
  expect(ModelV2.Ref).toBe(Model.Ref)
  expect(SessionV2.Info).toBe(Session.Info)
  expect(CoreSessionInput.Admitted).toBe(SessionInput.Admitted)
  expect(CoreSessionMessage.Message).toBe(SessionMessage.Message)
  expect(CorePrompt).toBe(Prompt)
  expect(Api.groups["server.session"].identifier).toBe("server.session")
  expect(Object.keys(ClientApi.groups)).toEqual(Object.keys(Api.groups))
  expect(Session.ID.create()).toStartWith("ses_")
  expect<string>(Project.ID.global).toBe("global")
  expect<string>(Provider.ID.anthropic).toBe("anthropic")
  expect(Workspace.ID.create()).toStartWith("wrk_")
})

test("client and Server contracts generate identically", () => {
  const server = compile(Api, { groupNames, endpointNames, omitEndpoints })
  const client = compile(ClientApi, { groupNames, endpointNames, omitEndpoints })

  expect(emitPromise(client)).toEqual(emitPromise(server))
})

test("shared DTO schemas construct and decode plain objects", () => {
  const made = Prompt.make({ text: "hello" })
  const decoded = Schema.decodeUnknownSync(Prompt)({ text: "hello" })
  const content = Schema.decodeUnknownSync(SessionMessage.AssistantText)({ type: "text", id: "part_1", text: "hi" })

  expect(Object.getPrototypeOf(made)).toBe(Object.prototype)
  expect(Object.getPrototypeOf(decoded)).toBe(Object.prototype)
  expect(Object.getPrototypeOf(content)).toBe(Object.prototype)
  expect(Prompt.ast.annotations?.identifier).toBe("Prompt")
  expect(SessionMessage.AssistantText.ast.annotations?.identifier).toBe("Session.Message.Assistant.Text")
  expect(CoreSessionMessage.AssistantText).toBe(SessionMessage.AssistantText)
})
````


### R050 — Declared type-conformance test (full file including assertions; NOT_RUN)

S120-049; linhas 1–83; bytes [0,5579); SHA do recorte `86191cde20c21a05d00e6f429ba4e702a7972b91b38b5ba8b58f6db94e1a49f1`.

Source declaration only. No command, subprocess or test in this excerpt was executed by the custodian.

````typescript
import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { compile, emitPromise } from "@orchestra/httpapi-codegen"
import { ClientApi, endpointNames, groupNames, omitEndpoints } from "../src/contract"

test("named Session and Atlas outputs preserve the endpoint's encoded types", async () => {
  const root = fileURLToPath(new URL("../", import.meta.url))
  const dir = await mkdtemp(join(root, "test/.type-conformance-"))
  const contract = compile(ClientApi, { groupNames, endpointNames, omitEndpoints })
  const structural = emitPromise({
    groups: contract.groups
      .filter((group) => ["sessions", "atlas"].includes(group.identifier))
      .map((group) => ({
        ...group,
        endpoints: group.endpoints.filter((endpoint) =>
          ["events", "history", "workspaceImpact"].includes(endpoint.operation.name),
        ),
      })),
  }).files.find((file) => file.path === "types.ts")
  expect(structural).toBeDefined()
  if (!structural) throw new Error("Missing structural endpoint types")

  try {
    await Bun.write(join(dir, "structural.ts"), structural.content)
    await Bun.write(join(dir, "tsconfig.json"), JSON.stringify({ extends: "../../tsconfig.json", include: ["*.ts"] }))
    await Bun.write(
      join(dir, "proof.ts"),
      `import type { SessionsEventsOutput, SessionsHistoryOutput, AtlasWorkspaceImpactOutput } from "../../src/generated/types"
import type { SessionEventEncoded } from "../../src/wire"
type Assert<T extends true> = T
type StructuralEvents = import("./structural").SessionsEventsOutput
type StructuralHistory = import("./structural").SessionsHistoryOutput
type StructuralImpact = import("./structural").AtlasWorkspaceImpactOutput
export type ImpactForward = Assert<[AtlasWorkspaceImpactOutput] extends [StructuralImpact] ? true : false>
export type ImpactBackward = Assert<[StructuralImpact] extends [AtlasWorkspaceImpactOutput] ? true : false>
type ImpactReport = Extract<AtlasWorkspaceImpactOutput["data"], { readonly state: "ok" }>
export type ImpactReportPresent = Assert<[ImpactReport] extends [never] ? false : true>
type OrientationKind = NonNullable<ImpactReport["orientations"]>[number]["kind"]
type DeliveryOperation = NonNullable<ImpactReport["deliveries"]>[number]["operationId"]
export type ImpactOrientation = Assert<OrientationKind extends "own-pack" | "memory-record" ? true : false>
export type ImpactOrientationKinds = Assert<"own-pack" | "memory-record" extends OrientationKind ? true : false>
export type ImpactReceipt = Assert<DeliveryOperation extends string ? true : false>
export type ImpactReceiptId = Assert<string extends DeliveryOperation ? true : false>
export type EventsForward = Assert<[SessionsEventsOutput] extends [StructuralEvents] ? true : false>
export type EventsBackward = Assert<[StructuralEvents] extends [SessionsEventsOutput] ? true : false>
export type EventsCanonical = Assert<[SessionsEventsOutput] extends [SessionEventEncoded] ? true : false>
export type HistoryForward = Assert<[SessionsHistoryOutput] extends [StructuralHistory] ? true : false>
export type HistoryBackward = Assert<[StructuralHistory] extends [SessionsHistoryOutput] ? true : false>
type EventStep = Extract<SessionsEventsOutput, { readonly type: "session.next.step.ended" }>["data"]
type HistoryStep = Extract<SessionsHistoryOutput["data"][number], { readonly type: "session.next.step.ended" }>["data"]
type Tool = Extract<SessionsHistoryOutput["data"][number], { readonly type: "session.next.tool.success" }>["data"]
export type EventTimestamp = Assert<EventStep["timestamp"] extends number ? true : false>
export type HistoryTimestamp = Assert<HistoryStep["timestamp"] extends number ? true : false>
export type EventUsageOptional = Assert<{} extends Pick<EventStep, "usageKnown"> ? true : false>
export type HistoryUsageOptional = Assert<{} extends Pick<HistoryStep, "usageKnown"> ? true : false>
export type EventUsageBoolean = Assert<Exclude<EventStep["usageKnown"], undefined> extends boolean ? true : false>
export type HistoryUsageBoolean = Assert<Exclude<HistoryStep["usageKnown"], undefined> extends boolean ? true : false>
export type EventTokens = Assert<EventStep["tokens"]["cache"]["read"] extends number ? true : false>
export type HistoryTokens = Assert<HistoryStep["tokens"]["cache"]["write"] extends number ? true : false>
export type HistoryNull = Assert<null extends Tool["structured"][string] ? true : false>
// @ts-expect-error Wire timestamps are numeric, not decoded DateTime or strings.
export type RejectTimestamp = Assert<string extends EventStep["timestamp"] ? true : false>
// @ts-expect-error Historical wire timestamps are numeric.
export type RejectHistoryTimestamp = Assert<string extends HistoryStep["timestamp"] ? true : false>
// @ts-expect-error usageKnown is boolean when present.
export type RejectUsage = Assert<string extends EventStep["usageKnown"] ? true : false>
// @ts-expect-error JSON history excludes non-JSON functions.
export type RejectFunction = Assert<(() => void) extends Tool["structured"][string] ? true : false>
`,
    )
    const result = Bun.spawn(["bun", "typecheck", "--project", join(dir, "tsconfig.json")], {
      cwd: root,
      stdout: "pipe",
      stderr: "pipe",
    })
    const output = await Promise.all([new Response(result.stdout).text(), new Response(result.stderr).text()])
    expect(await result.exited, output.join("\n")).toBe(0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}, 30_000)
````


### R051 — Declared Session busy conflict Effect test (complete final test; NOT_RUN)

S120-050; linhas 252–274; bytes [9985,11037); SHA do recorte `d570358edbe9386d94cfe3d09addc77ed5bae90efde2a056128b537efeb116aa`.

````typescript
test.each(["stage", "clear", "commit"] as const)(
  "sessions.%s decodes the declared Effect busy conflict",
  async (operation) => {
    const declared = { _tag: "ConflictError", message: "Session is busy", resource: "session" }
    const httpClient = HttpClient.make((request) =>
      Effect.succeed(HttpClientResponse.fromWeb(request, Response.json(declared, { status: 409 }))),
    )
    const error = await Effect.gen(function* () {
      const client = yield* Orchestra.make({ baseUrl: "http://localhost:3000" })
      const sessionID = Session.ID.make("ses_test")
      if (operation === "stage")
        return yield* client.sessions
          .stage({
            sessionID,
            messageID: SessionMessage.ID.make("msg_test"),
          })
          .pipe(Effect.flip)
      return yield* client.sessions[operation]({ sessionID }).pipe(Effect.flip)
    }).pipe(Effect.provideService(HttpClient.HttpClient, httpClient), Effect.runPromise)
    expect(error).toBeInstanceOf(ConflictError)
    expect(error).toMatchObject(declared)
  },
)
````


### R052 — Promise test imports

S120-051; linhas 1–12; bytes [0,337); SHA do recorte `73a2b5f345b355a164d982a7c6c55aabcc706d8875c2f069e159f4ec9c042488`.

````typescript
import { expect, test } from "bun:test"
import { ClientApi, groupNames, omitEndpoints } from "../src/contract"
import {
  isConflictError,
  isInvalidRequestError,
  isResearchArtifactNotFoundError,
  isServiceUnavailableError,
  isSessionNotFoundError,
  isUnauthorizedError,
  Orchestra,
  type ResearchArtifactOutput,
} from "../src"
````


### R053 — Declared complete SSE large-frame, EOF, cancellation, lock-release and malformed-data tests; NOT_RUN

S120-051; linhas 255–365; bytes [8867,13105); SHA do recorte `c2ca7a21affa2ae5a725ec50c53b555a2c08903c9840a73573b1e2c9089e0e6e`.

````typescript
test("events.subscribe delivers large valid frames across chunks and at EOF", async () => {
  const first = { id: "evt_ok", type: "server.connected", data: {} }
  const large = ["evt_large", "evt_eof"].map((id) => ({
    id,
    type: "session.next.synthetic",
    data: {
      timestamp: 1_717_171_717_000,
      sessionID: "ses_test",
      messageID: `msg_${id}`,
      text: "é🌍".repeat(400_000),
    },
  }))
  const final = new TextEncoder().encode(`data: ${JSON.stringify(large[1])}`)
  const chunks = [
    new TextEncoder().encode(`data: ${JSON.stringify(first)}\r\n\r\ndata: ${JSON.stringify(large[0])}\r\n\r\n`),
    final.subarray(0, final.length - 7),
    final.subarray(final.length - 7),
  ]
  const stream = new ReadableStream({
    pull(controller) {
      const chunk = chunks.shift()
      if (chunk) return controller.enqueue(chunk)
      controller.close()
    },
  })
  const client = Orchestra.make({
    baseUrl: "http://localhost:3000",
    fetch: async () => new Response(stream, { headers: { "content-type": "text/event-stream" } }),
  })
  const iterator = client.events.subscribe()[Symbol.asyncIterator]()
  expect(await iterator.next()).toEqual({ done: false, value: first })
  expect(await iterator.next()).toEqual({ done: false, value: large[0] })
  expect(await iterator.next()).toEqual({ done: false, value: large[1] })
  expect(await iterator.next()).toEqual({ done: true, value: undefined })
  expect(stream.locked).toBe(false)
})

test("events.subscribe ignores a non-data remainder at real EOF", async () => {
  const first = { id: "evt_ok", type: "server.connected", data: {} }
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(first)}\n\n` + "x".repeat(1_048_577)))
      controller.close()
    },
  })
  const client = Orchestra.make({
    baseUrl: "http://localhost:3000",
    fetch: async () => new Response(stream, { headers: { "content-type": "text/event-stream" } }),
  })
  const events = []
  for await (const event of client.events.subscribe()) events.push(event)
  expect(events).toEqual([first])
  expect(stream.locked).toBe(false)
})

for (const malformed of [false, true]) {
  test(`events.subscribe cancels its reader and releases its lock on ${malformed ? "malformed JSON" : "consumer return"}`, async () => {
    const cancellations: unknown[] = []
    const first = { id: "evt_ok", type: "server.connected", data: {} }
    // Leave the source open so cancellation must reach the actual underlying stream.
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(`data: ${malformed ? "{not-json}" : JSON.stringify(first)}\n\n`))
      },
      cancel(reason) {
        cancellations.push(reason)
      },
    })
    const client = Orchestra.make({
      baseUrl: "http://localhost:3000",
      fetch: async () => new Response(stream, { headers: { "content-type": "text/event-stream" } }),
    })
    const iterator = client.events.subscribe()[Symbol.asyncIterator]()
    if (malformed) {
      expect(await iterator.next().catch((error: unknown) => error)).toMatchObject({
        name: "ClientError", reason: "MalformedResponse",
      })
    }
    if (!malformed) {
      expect(await iterator.next()).toEqual({ done: false, value: first })
      expect(iterator.return).toBeDefined()
      await iterator.return?.()
    }
    expect(cancellations).toHaveLength(1)
    expect(stream.locked).toBe(false)
    const reader = stream.getReader()
    expect(await reader.read()).toEqual({ done: true, value: undefined })
    reader.releaseLock()
  })
}

test("events.subscribe terminates on malformed Promise SSE data", async () => {
  const client = Orchestra.make({
    baseUrl: "http://localhost:3000",
    fetch: async () => new Response("data: {not-json}\n\n", { headers: { "content-type": "text/event-stream" } }),
  })

  const next = client.events.subscribe()[Symbol.asyncIterator]().next()
  expect(
    await next.then(
      () => {
        throw new Error("Expected promise to reject")
      },
      (error: unknown) => error,
    ),
  ).toMatchObject({
    name: "ClientError",
    reason: "MalformedResponse",
  })
})

````


### R054 — Imports supporting the declared busy-conflict Effect test

S120-050; linhas 1–5; bytes [0,332); SHA do recorte `f3d35497d381583d3d586582eba5916c17bf531d1bfb28550ebb498794257f0c`.

````typescript
import { expect, test } from "bun:test"
import { DateTime, Effect, Stream } from "effect"
import { HttpClient, HttpClientResponse } from "effect/unstable/http"
import { ConflictError } from "@orchestra/protocol/errors"
import { AbsolutePath, Agent, Location, Model, Orchestra, Prompt, Session, SessionMessage } from "../src/effect"
````


### R055 — Historical reading-classification: exact limitation note

S120-055; linhas 4–4; bytes [126,269); SHA do recorte `7ee25840fe96cb93011c2775cf21b277715504b12e7942146ce0b44122136575`.

JSON value slice; exact source bytes, not reserialized JSON.

````json
"Read status is source inspection, never execution or semantic acceptance. Literal indexing does not claim every implementation body was read."
````


### R056 — Historical source manifest record: docs/architecture/phase-plans/70-90-briefs/EXP-PROTOCOL.md

S120-053; linhas 16–25; bytes [696,1367); SHA do recorte `4831384720d5e2daccb5d16e60a430068916f718850ce5bbff445e1d0e1f642a`.

Original contiguous object slice; no parse/re-serialization of displayed record.

````json
    {
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
      "path": "docs/architecture/phase-plans/70-90-briefs/EXP-PROTOCOL.md",
      "git_blob_sha": "ec98f67b2646c04b3c71e0bef28f5fc121a0fe43",
      "sha256": "a8b24da0ea4c35e85a72da05899d2f73b788ee0557a570f2754de8704db0d52e",
      "byte_length": 4259,
      "capture_path": "sources/docs/architecture/phase-plans/70-90-briefs/EXP-PROTOCOL.md",
      "capture_method": "GitHub connector fetch_file base64, decoded unchanged",
      "display_url": "https://github.com/gustavomhss/hugr-orchestra/blob/1cde2ff7a71bcf7aecb5d030917b577165135d38/docs/architecture/phase-plans/70-90-briefs/EXP-PROTOCOL.md"
    }
````


### R057 — Historical source manifest record: docs/architecture/phase-plans/70-90-briefs/EXP-SCHEMA.md

S120-053; linhas 26–35; bytes [1369,2034); SHA do recorte `8a79a4803012f54ac6838a6b530f025dc6ffecf0c10f02dd773a4f9995f5643f`.

Original contiguous object slice; no parse/re-serialization of displayed record.

````json
    {
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
      "path": "docs/architecture/phase-plans/70-90-briefs/EXP-SCHEMA.md",
      "git_blob_sha": "0723a992ae4efdeec7c236c34c98d3348943fabe",
      "sha256": "be6cc13b66cf15b792850aef0a3c073f452d29a92b5404a37b196c556575a30f",
      "byte_length": 4217,
      "capture_path": "sources/docs/architecture/phase-plans/70-90-briefs/EXP-SCHEMA.md",
      "capture_method": "GitHub connector fetch_file base64, decoded unchanged",
      "display_url": "https://github.com/gustavomhss/hugr-orchestra/blob/1cde2ff7a71bcf7aecb5d030917b577165135d38/docs/architecture/phase-plans/70-90-briefs/EXP-SCHEMA.md"
    }
````


### R058 — Historical source manifest record: docs/architecture/phase-plans/70-90-briefs/EXP-SERVER.md

S120-053; linhas 36–45; bytes [2036,2701); SHA do recorte `25d09a3af557675ca1261bd732fa8604b155a860fa98844b36936e12d60b337f`.

Original contiguous object slice; no parse/re-serialization of displayed record.

````json
    {
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
      "path": "docs/architecture/phase-plans/70-90-briefs/EXP-SERVER.md",
      "git_blob_sha": "85b089a295aaaff6c0df459d7c0eb50b63b04465",
      "sha256": "c71baa9e20d0e0c137206f7c7f76fd9dca0e1b0c0b92a782c0bd29d7b50b7195",
      "byte_length": 4217,
      "capture_path": "sources/docs/architecture/phase-plans/70-90-briefs/EXP-SERVER.md",
      "capture_method": "GitHub connector fetch_file base64, decoded unchanged",
      "display_url": "https://github.com/gustavomhss/hugr-orchestra/blob/1cde2ff7a71bcf7aecb5d030917b577165135d38/docs/architecture/phase-plans/70-90-briefs/EXP-SERVER.md"
    }
````


### R059 — Historical source manifest record: docs/architecture/phase-plans/70-90-briefs/RN-SDK.md

S120-053; linhas 46–55; bytes [2703,3356); SHA do recorte `e9bd72f5a0a75f7867e811e6c491283eee3604df0725c41884cc7a5590539e8d`.

Original contiguous object slice; no parse/re-serialization of displayed record.

````json
    {
      "commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
      "path": "docs/architecture/phase-plans/70-90-briefs/RN-SDK.md",
      "git_blob_sha": "debd73947ef46953ef83a743f7568d3b7e36d5e0",
      "sha256": "87c154f22a75842a8ef39db898485e329ca0256b042810479e82bfdcf0700278",
      "byte_length": 4933,
      "capture_path": "sources/docs/architecture/phase-plans/70-90-briefs/RN-SDK.md",
      "capture_method": "GitHub connector fetch_file base64, decoded unchanged",
      "display_url": "https://github.com/gustavomhss/hugr-orchestra/blob/1cde2ff7a71bcf7aecb5d030917b577165135d38/docs/architecture/phase-plans/70-90-briefs/RN-SDK.md"
    }
````


### R060 — Historical literal surface-index record: packages/client/src/contract.ts — complete imports array only

S120-054; linhas 69–82; bytes [2243,2647); SHA do recorte `944047e9c4e66f2e063aa9d116bf1d08cfb7de8c63c8f081cd9b775fc7917b82`.

Literal JSON array from this one historical source record, not a reconstructed source file or a transitive dependency graph. Source path/blob fields are supplied alongside below.

Registro histórico selecionado: `packages/client/src/contract.ts`, blob `1dccaeb657cc106b7a8cba93f5f5c34a8faf8680`, SHA `8820de1b93f260f2bf28e1db464b0ec378925e9baad4dd2e106db106c1b6e3f3`.

````json
[
        {
          "line": 1,
          "text": "import { makeDefaultApi } from \"@orchestra/protocol/api\""
        },
        {
          "line": 2,
          "text": "import { InvalidRequestError, SessionNotFoundError } from \"@orchestra/protocol/errors\""
        },
        {
          "line": 3,
          "text": "import { HttpApiMiddleware } from \"effect/unstable/httpapi\""
        }
      ]
````


### R061 — Historical literal surface-index record: packages/protocol/src/api.ts — complete imports array only

S120-054; linhas 436–665; bytes [13032,19909); SHA do recorte `2e423974e5206e411a4871424f5339568878598cab3f6cd1e042023975141634`.

Literal JSON array from this one historical source record, not a reconstructed source file or a transitive dependency graph. Source path/blob fields are supplied alongside below.

Registro histórico selecionado: `packages/protocol/src/api.ts`, blob `40b5b5bd266b8a9bd3893f74d5429bf535dc01d7`, SHA `9c15c2fa2c9fed1a636eca8f1a23ed00330a409b80514f548bef742fb38aa752`.

````json
[
        {
          "line": 1,
          "text": "import { Context } from \"effect\""
        },
        {
          "line": 2,
          "text": "import { HttpApi, HttpApiGroup, HttpApiMiddleware, OpenApi } from \"effect/unstable/httpapi\""
        },
        {
          "line": 3,
          "text": "import { SchemaErrorMiddleware } from \"./middleware/schema-error\""
        },
        {
          "line": 4,
          "text": "import { MessageGroup } from \"./groups/message\""
        },
        {
          "line": 5,
          "text": "import { ModelGroup } from \"./groups/model\""
        },
        {
          "line": 6,
          "text": "import { ProviderGroup } from \"./groups/provider\""
        },
        {
          "line": 7,
          "text": "import { makeSessionGroup } from \"./groups/session\""
        },
        {
          "line": 8,
          "text": "import { makePermissionGroup } from \"./groups/permission\""
        },
        {
          "line": 9,
          "text": "import { makeFileSystemGroup } from \"./groups/fs\""
        },
        {
          "line": 10,
          "text": "import { VcsGroup } from \"./groups/vcs\""
        },
        {
          "line": 11,
          "text": "import { CommandGroup } from \"./groups/command\""
        },
        {
          "line": 12,
          "text": "import { McpGroup } from \"./groups/mcp\""
        },
        {
          "line": 13,
          "text": "import { LspGroup } from \"./groups/lsp\""
        },
        {
          "line": 14,
          "text": "import { FormatterGroup } from \"./groups/formatter\""
        },
        {
          "line": 15,
          "text": "import { SkillGroup } from \"./groups/skill\""
        },
        {
          "line": 16,
          "text": "import { BehaviorGroup } from \"./groups/behavior\""
        },
        {
          "line": 17,
          "text": "import { EventGroup, makeEventGroup } from \"./groups/event\""
        },
        {
          "line": 18,
          "text": "import type { Definition } from \"@orchestra/schema/event\""
        },
        {
          "line": 19,
          "text": "import { AgentGroup } from \"./groups/agent\""
        },
        {
          "line": 20,
          "text": "import { HealthGroup } from \"./groups/health\""
        },
        {
          "line": 21,
          "text": "import { InstallationGroup } from \"./groups/installation\""
        },
        {
          "line": 22,
          "text": "import { PtyGroup } from \"./groups/pty\""
        },
        {
          "line": 23,
          "text": "import { makeQuestionGroup } from \"./groups/question\""
        },
        {
          "line": 24,
          "text": "import { ReferenceGroup } from \"./groups/reference\""
        },
        {
          "line": 25,
          "text": "import { Authorization } from \"./middleware/authorization\""
        },
        {
          "line": 26,
          "text": "import { LocationGroup } from \"./groups/location\""
        },
        {
          "line": 27,
          "text": "import { IntegrationGroup } from \"./groups/integration\""
        },
        {
          "line": 28,
          "text": "import { CredentialGroup } from \"./groups/credential\""
        },
        {
          "line": 29,
          "text": "import { ProjectCopyGroup } from \"./groups/project-copy\""
        },
        {
          "line": 30,
          "text": "import { ProjectGroup } from \"./groups/project\""
        },
        {
          "line": 31,
          "text": "import { LeanGroup } from \"./groups/lean\""
        },
        {
          "line": 32,
          "text": "import { RagStudioGroup } from \"./groups/rag-studio\""
        },
        {
          "line": 33,
          "text": "import { AtlasGroup } from \"./groups/atlas\""
        },
        {
          "line": 34,
          "text": "import { ConfigGroup } from \"./groups/config\""
        },
        {
          "line": 35,
          "text": "import { TrustGroup } from \"./groups/trust\""
        },
        {
          "line": 36,
          "text": "import { BoardGroup } from \"./groups/board\""
        },
        {
          "line": 37,
          "text": "import { RelayDocumentGroup, RelayPublishGroup } from \"./groups/relay-document\""
        },
        {
          "line": 38,
          "text": "import { RelayHookGroup } from \"./groups/relay-hook\""
        },
        {
          "line": 39,
          "text": "import { RelayRunGroup } from \"./groups/relay-run\""
        },
        {
          "line": 40,
          "text": "import { GuardrailGroup } from \"./groups/guardrail\""
        },
        {
          "line": 41,
          "text": "import { MeetingGroup } from \"./groups/meeting\""
        },
        {
          "line": 42,
          "text": "import { PullRequestGroup } from \"./groups/pull-request\""
        },
        {
          "line": 43,
          "text": "import { ScheduleGroup } from \"./groups/schedule\""
        },
        {
          "line": 44,
          "text": "import { makeResearchArtifactGroup } from \"./groups/research-artifact\""
        },
        {
          "line": 45,
          "text": "import { ActionsBindingGroup } from \"./groups/actions-binding\""
        },
        {
          "line": 46,
          "text": "import { ActionsOperationGroup } from \"./groups/actions-operation\""
        },
        {
          "line": 47,
          "text": "import { ActionsWorkflowGroup } from \"./groups/actions-workflow\""
        },
        {
          "line": 48,
          "text": "import { ActionsRunGroup } from \"./groups/actions-run\""
        },
        {
          "line": 49,
          "text": "import { ActionsJobGroup } from \"./groups/actions-job\""
        },
        {
          "line": 50,
          "text": "import { ActionsPipelineGroup } from \"./groups/actions-pipeline\""
        },
        {
          "line": 51,
          "text": "import { ActionsResourceGroup } from \"./groups/actions-resource\""
        },
        {
          "line": 52,
          "text": "import { ActionsSourceGroup } from \"./groups/actions-source\""
        },
        {
          "line": 53,
          "text": "import { ActionsTransferGroup } from \"./groups/actions-transfer\""
        },
        {
          "line": 54,
          "text": "import { makeCapabilityOperatorGroup } from \"./groups/capability-operator\""
        },
        {
          "line": 55,
          "text": "import { makeCapabilityConnectionsGroup } from \"./groups/capability-connections\""
        },
        {
          "line": 56,
          "text": "import { CapabilityContentGroup, makeCapabilityArtifactsGroup } from \"./groups/capability-artifacts\""
        },
        {
          "line": 57,
          "text": "import { makeCapabilitySchedulesGroup } from \"./groups/capability-schedules\""
        }
      ]
````


## H-READS — Registros históricos delimitados de leitura

As células de texto abaixo são membros literais individuais do arquivo de classificação, sem reconstruí-los como um novo objeto JSON. Cada faixa começa na aspa inicial do membro: a indentação anterior não está incluída no conteúdo ou no offset declarado. O status histórico é fonte inspecionada, nunca execução ou aceitação semântica. Os quatro planning cards têm seus registros completos de source-manifest acima.

| Fonte | Linha; bytes | Linha literal |
|---|---|---|
| S120-055 | 7; [336,426) | `"docs/architecture/phase-plans/70-90-briefs/EXP-PROTOCOL.md": "captured_full_source_read",` |
| S120-055 | 8; [431,519) | `"docs/architecture/phase-plans/70-90-briefs/EXP-SCHEMA.md": "captured_full_source_read",` |
| S120-055 | 9; [524,612) | `"docs/architecture/phase-plans/70-90-briefs/EXP-SERVER.md": "captured_full_source_read",` |
| S120-055 | 10; [617,701) | `"docs/architecture/phase-plans/70-90-briefs/RN-SDK.md": "captured_full_source_read",` |
| S120-055 | 12; [768,828) | `"packages/client/package.json": "captured_full_source_read",` |
| S120-055 | 13; [833,896) | `"packages/client/script/build.ts": "captured_full_source_read",` |
| S120-055 | 15; [983,1054) | `"packages/client/src/actions-transfer.ts": "captured_full_source_read",` |
| S120-055 | 16; [1059,1122) | `"packages/client/src/contract.ts": "captured_full_source_read",` |
| S120-055 | 18; [1193,1283) | `"packages/client/src/generated-effect/.httpapi-codegen.json": "captured_full_source_read",` |
| S120-055 | 19; [1288,1372) | `"packages/client/src/generated-effect/client-error.ts": "captured_full_source_read",` |
| S120-055 | 20; [1377,1467) | `"packages/client/src/generated-effect/client.ts": "captured_representative_sections_read",` |
| S120-055 | 21; [1472,1555) | `"packages/client/src/generated/.httpapi-codegen.json": "captured_full_source_read",` |
| S120-055 | 22; [1560,1637) | `"packages/client/src/generated/client-error.ts": "captured_full_source_read",` |
| S120-055 | 23; [1642,1725) | `"packages/client/src/generated/client.ts": "captured_representative_sections_read",` |
| S120-055 | 24; [1730,1806) | `"packages/client/src/generated/errors.ts": "captured_not_semantically_read",` |
| S120-055 | 25; [1811,1883) | `"packages/client/src/generated/request.ts": "captured_full_source_read",` |
| S120-055 | 26; [1888,1963) | `"packages/client/src/generated/types.ts": "captured_not_semantically_read",` |
| S120-055 | 35; [2517,2577) | `"packages/protocol/src/api.ts": "captured_full_source_read",` |
| S120-055 | 290; [22970,23035) | `"tooling/httpapi-codegen/README.md": "captured_full_source_read",` |
| S120-055 | 291; [23040,23108) | `"tooling/httpapi-codegen/package.json": "captured_full_source_read",` |
| S120-055 | 292; [23113,23190) | `"tooling/httpapi-codegen/src/effect-headers.ts": "captured_full_source_read",` |
| S120-055 | 293; [23195,23270) | `"tooling/httpapi-codegen/src/error-symbol.ts": "captured_full_source_read",` |
| S120-055 | 294; [23275,23353) | `"tooling/httpapi-codegen/src/imported-effect.ts": "captured_full_source_read",` |
| S120-055 | 295; [23358,23426) | `"tooling/httpapi-codegen/src/index.ts": "captured_full_source_read",` |
| S120-055 | 296; [23431,23499) | `"tooling/httpapi-codegen/src/layout.ts": "captured_full_source_read"` |

As quatro colunas seguintes são recortes de membros literais separados de `coverage.json`; cada célula fornece a linha de origem e a linha textual. O caminho à esquerda identifica o registro; a tabela é uma seleção de células, não afirma ser um bloco JSON contíguo. Todos os registros selecionados declaram `semantic_acceptance: unjudged` e `execution_evidence: none`, mostrados literalmente nas respectivas células.

| Caminho do registro | depth | source_read_status | semantic_acceptance | execution_evidence |
|---|---|---|---|---|
| `docs/architecture/phase-plans/70-90-briefs/EXP-PROTOCOL.md` | S120-052:106 [3521,3547) `"depth": "L1_full_source",` | S120-052:109 [3702,3752) `"source_read_status": "captured_full_source_read",` | S120-052:115 [3908,3942) `"semantic_acceptance": "unjudged",` | S120-052:116 [3949,3978) `"execution_evidence": "none",` |
| `docs/architecture/phase-plans/70-90-briefs/EXP-SCHEMA.md` | S120-052:130 [4579,4605) `"depth": "L1_full_source",` | S120-052:133 [4760,4810) `"source_read_status": "captured_full_source_read",` | S120-052:139 [4966,5000) `"semantic_acceptance": "unjudged",` | S120-052:140 [5007,5036) `"execution_evidence": "none",` |
| `docs/architecture/phase-plans/70-90-briefs/EXP-SERVER.md` | S120-052:154 [5635,5661) `"depth": "L1_full_source",` | S120-052:157 [5816,5866) `"source_read_status": "captured_full_source_read",` | S120-052:163 [6022,6056) `"semantic_acceptance": "unjudged",` | S120-052:164 [6063,6092) `"execution_evidence": "none",` |
| `docs/architecture/phase-plans/70-90-briefs/RN-SDK.md` | S120-052:178 [6687,6713) `"depth": "L1_full_source",` | S120-052:181 [6868,6918) `"source_read_status": "captured_full_source_read",` | S120-052:187 [7074,7108) `"semantic_acceptance": "unjudged",` | S120-052:188 [7115,7144) `"execution_evidence": "none",` |
| `packages/client/package.json` | S120-052:242 [9342,9368) `"depth": "L1_full_source",` | S120-052:245 [9523,9573) `"source_read_status": "captured_full_source_read",` | S120-052:251 [9729,9763) `"semantic_acceptance": "unjudged",` | S120-052:252 [9770,9799) `"execution_evidence": "none",` |
| `packages/client/script/build.ts` | S120-052:266 [10334,10360) `"depth": "L1_full_source",` | S120-052:269 [10515,10565) `"source_read_status": "captured_full_source_read",` | S120-052:275 [10720,10754) `"semantic_acceptance": "unjudged",` | S120-052:276 [10761,10790) `"execution_evidence": "none",` |
| `packages/client/src/actions-transfer.ts` | S120-052:314 [12358,12384) `"depth": "L1_full_source",` | S120-052:317 [12539,12589) `"source_read_status": "captured_full_source_read",` | S120-052:323 [12752,12786) `"semantic_acceptance": "unjudged",` | S120-052:324 [12793,12822) `"execution_evidence": "none",` |
| `packages/client/src/contract.ts` | S120-052:338 [13364,13390) `"depth": "L1_full_source",` | S120-052:341 [13545,13595) `"source_read_status": "captured_full_source_read",` | S120-052:347 [13758,13792) `"semantic_acceptance": "unjudged",` | S120-052:348 [13799,13828) `"execution_evidence": "none",` |
| `packages/client/src/generated-effect/.httpapi-codegen.json` | S120-052:386 [15395,15421) `"depth": "L1_full_source",` | S120-052:389 [15576,15626) `"source_read_status": "captured_full_source_read",` | S120-052:395 [15789,15823) `"semantic_acceptance": "unjudged",` | S120-052:396 [15830,15859) `"execution_evidence": "none",` |
| `packages/client/src/generated-effect/client-error.ts` | S120-052:652 [26733,26759) `"depth": "L1_full_source",` | S120-052:655 [26914,26964) `"source_read_status": "captured_full_source_read",` | S120-052:661 [27127,27161) `"semantic_acceptance": "unjudged",` | S120-052:662 [27168,27197) `"execution_evidence": "none",` |
| `packages/client/src/generated-effect/client.ts` | S120-052:684 [28111,28147) `"depth": "L1_representative_source",` | S120-052:687 [28367,28429) `"source_read_status": "captured_representative_sections_read",` | S120-052:693 [28592,28626) `"semantic_acceptance": "unjudged",` | S120-052:694 [28633,28662) `"execution_evidence": "none",` |
| `packages/client/src/generated/.httpapi-codegen.json` | S120-052:794 [32876,32902) `"depth": "L1_full_source",` | S120-052:797 [33057,33107) `"source_read_status": "captured_full_source_read",` | S120-052:803 [33270,33304) `"semantic_acceptance": "unjudged",` | S120-052:804 [33311,33340) `"execution_evidence": "none",` |
| `packages/client/src/generated/client-error.ts` | S120-052:1606 [67219,67245) `"depth": "L1_full_source",` | S120-052:1609 [67400,67450) `"source_read_status": "captured_full_source_read",` | S120-052:1615 [67613,67647) `"semantic_acceptance": "unjudged",` | S120-052:1616 [67654,67683) `"execution_evidence": "none",` |
| `packages/client/src/generated/client.ts` | S120-052:1638 [68577,68613) `"depth": "L1_representative_source",` | S120-052:1641 [68833,68895) `"source_read_status": "captured_representative_sections_read",` | S120-052:1647 [69058,69092) `"semantic_acceptance": "unjudged",` | S120-052:1648 [69099,69128) `"execution_evidence": "none",` |
| `packages/client/src/generated/errors.ts` | S120-052:1670 [70015,70040) `"depth": "captured_only",` | S120-052:1673 [70237,70292) `"source_read_status": "captured_not_semantically_read",` | S120-052:1679 [70455,70489) `"semantic_acceptance": "unjudged",` | S120-052:1680 [70496,70525) `"execution_evidence": "none",` |
| `packages/client/src/generated/request.ts` | S120-052:1728 [72493,72519) `"depth": "L1_full_source",` | S120-052:1731 [72674,72724) `"source_read_status": "captured_full_source_read",` | S120-052:1737 [72887,72921) `"semantic_acceptance": "unjudged",` | S120-052:1738 [72928,72957) `"execution_evidence": "none",` |
| `packages/client/src/generated/types.ts` | S120-052:1864 [78202,78227) `"depth": "captured_only",` | S120-052:1867 [78424,78479) `"source_read_status": "captured_not_semantically_read",` | S120-052:1873 [78642,78676) `"semantic_acceptance": "unjudged",` | S120-052:1874 [78683,78712) `"execution_evidence": "none",` |
| `packages/protocol/src/api.ts` | S120-052:2192 [92111,92137) `"depth": "L1_full_source",` | S120-052:2195 [92292,92342) `"source_read_status": "captured_full_source_read",` | S120-052:2201 [92498,92532) `"semantic_acceptance": "unjudged",` | S120-052:2202 [92539,92568) `"execution_evidence": "none",` |
| `tooling/httpapi-codegen/README.md` | S120-052:9550 [428117,428143) `"depth": "L1_full_source",` | S120-052:9553 [428298,428348) `"source_read_status": "captured_full_source_read",` | S120-052:9559 [428503,428537) `"semantic_acceptance": "unjudged",` | S120-052:9560 [428544,428573) `"execution_evidence": "none",` |
| `tooling/httpapi-codegen/package.json` | S120-052:9590 [429794,429820) `"depth": "L1_full_source",` | S120-052:9593 [429975,430025) `"source_read_status": "captured_full_source_read",` | S120-052:9599 [430180,430214) `"semantic_acceptance": "unjudged",` | S120-052:9600 [430221,430250) `"execution_evidence": "none",` |
| `tooling/httpapi-codegen/src/effect-headers.ts` | S120-052:9614 [430803,430829) `"depth": "L1_full_source",` | S120-052:9617 [430984,431034) `"source_read_status": "captured_full_source_read",` | S120-052:9623 [431189,431223) `"semantic_acceptance": "unjudged",` | S120-052:9624 [431230,431259) `"execution_evidence": "none",` |
| `tooling/httpapi-codegen/src/error-symbol.ts` | S120-052:9638 [431819,431845) `"depth": "L1_full_source",` | S120-052:9641 [432000,432050) `"source_read_status": "captured_full_source_read",` | S120-052:9647 [432205,432239) `"semantic_acceptance": "unjudged",` | S120-052:9648 [432246,432275) `"execution_evidence": "none",` |
| `tooling/httpapi-codegen/src/imported-effect.ts` | S120-052:9662 [432836,432862) `"depth": "L1_full_source",` | S120-052:9665 [433017,433067) `"source_read_status": "captured_full_source_read",` | S120-052:9671 [433222,433256) `"semantic_acceptance": "unjudged",` | S120-052:9672 [433263,433292) `"execution_evidence": "none",` |
| `tooling/httpapi-codegen/src/index.ts` | S120-052:9686 [433847,433873) `"depth": "L1_full_source",` | S120-052:9689 [434028,434078) `"source_read_status": "captured_full_source_read",` | S120-052:9695 [434233,434267) `"semantic_acceptance": "unjudged",` | S120-052:9696 [434274,434303) `"execution_evidence": "none",` |
| `tooling/httpapi-codegen/src/layout.ts` | S120-052:9710 [434849,434875) `"depth": "L1_full_source",` | S120-052:9713 [435030,435080) `"source_read_status": "captured_full_source_read",` | S120-052:9719 [435235,435269) `"semantic_acceptance": "unjudged",` | S120-052:9720 [435276,435305) `"execution_evidence": "none",` |

## I-IDENTITY — Identidades históricas e atuais

| Objeto | Histórico | Atual | Comparação documental |
|---|---|---|---|
| `tooling/httpapi-codegen/src/layout.ts` | S120-040 | S120-041 | bytes completos iguais: `true` |
| `tooling/httpapi-codegen/src/error-symbol.ts` | S120-042 | S120-043 | bytes completos iguais: `true` |
| `packages/client/src/actions-transfer.ts` | S120-044 | S120-026 | bytes completos iguais: `true` |
| `generated/types.ts` | S120-045 | — | 462732 bytes; tamanho não determina aplicabilidade atual do observer |
| `generated/types.ts` | — | S120-046 | 485537 bytes; tamanho não determina aplicabilidade atual do observer |

## O-69 — Projeção completa das 69 identidades existentes

Esta é uma **projeção**, não um recorte literal de JSON: seleciona `key`, `effect.raw_group` e `effect.raw_operation` de todos os 69 registros de `/operations/new_operations` do recibo S120-056. Não cria identidades, não reconta operações e não prova equivalência de comportamento. As chaves públicas correspondem ao par Promise/Effect do recibo; hashes/fontes/faixas completos continuam preservados no superset.

| public-key | raw-group | raw-operation |
|---|---|---|
| `activity.disk` | `server.activity` | `activity.disk` |
| `activity.docker` | `server.activity` | `activity.docker` |
| `activity.externalCaches` | `server.activity` | `activity.externalCaches` |
| `activity.inspect` | `server.activity` | `activity.inspect` |
| `activity.plan` | `server.activity` | `activity.plan` |
| `activity.proveWorktreeUse` | `server.activity` | `activity.proveWorktreeUse` |
| `activity.readDisk` | `server.activity` | `activity.readDisk` |
| `activity.readDocker` | `server.activity` | `activity.readDocker` |
| `activity.readExternalCache` | `server.activity` | `activity.readExternalCache` |
| `activity.readWorktree` | `server.activity` | `activity.readWorktree` |
| `activity.snapshot` | `server.activity` | `activity.snapshot` |
| `activity.worktrees` | `server.activity` | `activity.worktrees` |
| `atlas.genesisKnowledge` | `server.atlas` | `atlas.genesisKnowledge` |
| `atlas.workspaceActivity` | `server.atlas` | `atlas.workspaceActivity` |
| `atlas.workspaceExecute` | `server.atlas` | `atlas.workspaceExecute` |
| `atlas.workspaceImpact` | `server.atlas` | `atlas.workspaceImpact` |
| `atlas.workspaceLabel` | `server.atlas` | `atlas.workspaceLabel` |
| `atlas.workspaceList` | `server.atlas` | `atlas.workspaceList` |
| `atlas.workspaceOperation` | `server.atlas` | `atlas.workspaceOperation` |
| `atlas.workspacePrepare` | `server.atlas` | `atlas.workspacePrepare` |
| `atlas.workspaceQuery` | `server.atlas` | `atlas.workspaceQuery` |
| `atlas.workspaceQueryPlan` | `server.atlas` | `atlas.workspaceQueryPlan` |
| `atlas.workspaceRead` | `server.atlas` | `atlas.workspaceRead` |
| `atlas.workspaceSave` | `server.atlas` | `atlas.workspaceSave` |
| `models.execution` | `server.model` | `model.execution` |
| `server.board.create` | `server.board` | `board.create` |
| `server.board.execution` | `server.board` | `board.execution` |
| `server.inbox.accounts` | `server.inbox` | `inbox.accounts` |
| `server.inbox.addFeed` | `server.inbox` | `inbox.addFeed` |
| `server.inbox.archive` | `server.inbox` | `inbox.archive` |
| `server.inbox.calendarConfiguration` | `server.inbox` | `inbox.calendarConfiguration` |
| `server.inbox.calendarConfigure` | `server.inbox` | `inbox.calendarConfigure` |
| `server.inbox.calendarDiscover` | `server.inbox` | `inbox.calendarDiscover` |
| `server.inbox.communicationConfiguration` | `server.inbox` | `inbox.communicationConfiguration` |
| `server.inbox.communicationConfigure` | `server.inbox` | `inbox.communicationConfigure` |
| `server.inbox.communicationDiscover` | `server.inbox` | `inbox.communicationDiscover` |
| `server.inbox.connect` | `server.inbox` | `inbox.connect` |
| `server.inbox.disconnectAccount` | `server.inbox` | `inbox.disconnectAccount` |
| `server.inbox.door` | `server.inbox` | `inbox.door` |
| `server.inbox.draft` | `server.inbox` | `inbox.draft` |
| `server.inbox.feeds` | `server.inbox` | `inbox.feeds` |
| `server.inbox.githubConfigure` | `server.inbox` | `inbox.githubConfigure` |
| `server.inbox.githubPreferences` | `server.inbox` | `inbox.githubPreferences` |
| `server.inbox.gitlabConfiguration` | `server.inbox` | `inbox.gitlabConfiguration` |
| `server.inbox.gitlabConfigure` | `server.inbox` | `inbox.gitlabConfigure` |
| `server.inbox.handoff` | `server.inbox` | `inbox.handoff` |
| `server.inbox.list` | `server.inbox` | `inbox.list` |
| `server.inbox.notificationConfiguration` | `server.inbox` | `inbox.notificationConfiguration` |
| `server.inbox.notificationConfigure` | `server.inbox` | `inbox.notificationConfigure` |
| `server.inbox.originDraft` | `server.inbox` | `inbox.originDraft` |
| `server.inbox.read` | `server.inbox` | `inbox.read` |
| `server.inbox.remind` | `server.inbox` | `inbox.remind` |
| `server.inbox.removeFeed` | `server.inbox` | `inbox.removeFeed` |
| `server.inbox.send` | `server.inbox` | `inbox.send` |
| `server.inbox.slackCancel` | `server.inbox` | `inbox.slackCancel` |
| `server.inbox.slackDisconnect` | `server.inbox` | `inbox.slackDisconnect` |
| `server.inbox.slackDiscover` | `server.inbox` | `inbox.slackDiscover` |
| `server.inbox.slackScope` | `server.inbox` | `inbox.slackScope` |
| `server.inbox.slackSelect` | `server.inbox` | `inbox.slackSelect` |
| `server.inbox.slackStart` | `server.inbox` | `inbox.slackStart` |
| `server.inbox.slackStatus` | `server.inbox` | `inbox.slackStatus` |
| `server.inbox.slackSync` | `server.inbox` | `inbox.slackSync` |
| `server.inbox.syncFeed` | `server.inbox` | `inbox.syncFeed` |
| `server.inbox.syncWork` | `server.inbox` | `inbox.syncWork` |
| `server.inbox.upsert` | `server.inbox` | `inbox.upsert` |
| `sessions.reconcileRecovery` | `server.session` | `session.reconcileRecovery` |
| `sessions.recovery` | `server.session` | `session.recovery` |
| `skills.catalog` | `server.skill` | `skill.catalog` |
| `skills.get` | `server.skill` | `skill.get` |

## I-ADDITIONAL — Inputs adicionais obrigatórios para futuro binding

As 59 referências originais ficam intactas e na mesma ordem. Estas adições são explícitas e obrigatórias para futuro binding nativo, ainda não realizado; suas identidades completas estão na tabela de fontes. Os 12 inputs de tipos abaixo vêm das identidades já existentes em `population.types.current_supporting_sources` e `source_inputs` do recibo 118, sem reimprimir seus corpos nem refazer 497/22/131/0. As seis fontes adicionais de operações do Client também permanecem ligadas ao recibo.

| Artefato | Fonte adicional atual | Estado |
|---|---|---|
| `s1.api.boundaries` | S120-001 — `packages/sdk-next/src/orchestra.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.boundaries` | S120-002 — `packages/sdk-next/src/operator-transport.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.boundaries` | S120-003 — `packages/server/src/routes.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.boundaries` | S120-004 — `packages/server/src/auth.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.boundaries` | S120-005 — `packages/server/src/middleware/authorization.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.boundaries` | S120-006 — `packages/server/src/middleware/capability-authorization.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.client-projection` | S120-008 — `packages/protocol/src/api.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.codegen` | S120-009 — `packages/client/src/contract.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.client-projection` | S120-010 — `packages/client/script/build.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.client-projection` | S120-020 — `packages/schema/src/schema.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.client-projection` | S120-021 — `packages/schema/src/session.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.boundaries` | S120-022 — `packages/schema/src/model.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.client-projection` | S120-022 — `packages/schema/src/model.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.client-projection` | S120-023 — `packages/protocol/src/groups/session.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.codegen` | S120-024 — `packages/client/src/generated-effect/client.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.codegen` | S120-033 — `packages/client/src/generated/client.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.codegen` | S120-049 — `packages/client/test/type-conformance.test.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.client-projection` | S120-057 — `packages/client/src/generated/activity.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.client-projection` | S120-058 — `packages/client/src/generated-effect/activity.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.client-projection` | S120-059 — `packages/client/src/generated/atlas.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.client-projection` | S120-060 — `packages/client/src/generated-effect/atlas.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.client-projection` | S120-061 — `packages/client/src/generated/models.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.client-projection` | S120-062 — `packages/client/src/generated-effect/models.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.codegen` | S120-063 — `packages/client/src/generated/models-types.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.codegen` | S120-064 — `packages/client/src/generated/atlas-types.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.codegen` | S120-065 — `packages/client/src/generated/atlas-types-part-1.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.codegen` | S120-066 — `packages/client/src/generated/atlas-types-part-2.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.codegen` | S120-067 — `packages/client/src/generated/atlas-types-part-3.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.codegen` | S120-068 — `packages/client/src/generated/atlas-types-part-4.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.codegen` | S120-069 — `packages/client/src/generated/atlas-types-part-5.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.codegen` | S120-070 — `packages/client/src/generated/atlas-types-part-6.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.codegen` | S120-071 — `packages/client/src/generated/atlas-types-part-7.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.codegen` | S120-072 — `packages/client/src/generated/activity-types.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.codegen` | S120-073 — `packages/client/src/generated/activity-types-part-1.ts` | obrigatório; não bound; admissão pendente |
| `s1.api.codegen` | S120-074 — `packages/client/src/generated/activity-types-part-2.ts` | obrigatório; não bound; admissão pendente |

## Disposição solicitada nesta reapresentação

Emitir parecer efetivo sobre os três corpos vinculados acima, usando os 21 critérios já recebidos e mantendo quaisquer limites ou findings ainda não resolvidos. Relacionar cada E01–E05/E1–E6 ao material novo pertinente; não tomar os nomes de seção ou o estado preparado como aprovação. Os dois pareceres originais permanecem preservados e não são reescritos. Não se solicita teste, navegação, leitura de arquivo, consumo, geração, ativação ou novo oracle.

