# Pedido finito — Native16 / isolated-evaluation-admission

**Destinatários futuros, após congelamento de ROOT:** `/root/resume_j1` e `/root/resume_j2`, cada qual independente e sem acesso à opinião do par. Este é o pedido a ser preservado para a revisão; sua autoria não constitui despacho nem decisão.

## Objeto exato

Avaliar o candidato nativo **`18ab46b7da9f805ad56bed36996b82e51436e40cb67530318b263034cd78e300`**, associado ao V1 **`3fc0dda8a72c47c062437f4d88d19562f40ef8f4d24eabf97d3dfbec9599c031`**, plano **`785faf7c71f6a7e46e5fc270097517cec40c22e73bbf8c1fed8f7ed17ca8335c`** e conjunto de obrigações **`3ee3cc53a207a6e471179a33b27bd14b154b6090092d717f2a315ae33bc8bc4a`**. A fonte é C `96f273df8a5896e6aef0343b60d5a424ba5e2f66` e o runtime é R2 `6bbb5dfb61d003b88ae5414a37605b442e95ece9`.

Vincule expressamente sua resposta ao SHA256 do `manifest.json` congelado que ROOT fornecer, ao **entry-map SHA256 `782a6a9cb8e7573e53494ee407e4eb7370f935aa4fa336ae6d1bd41baaaccbe8`** e ao **criteria-mapping SHA256 `e05ac63d6daf8b594dedcf2bbb471cd587d8b565620af413ebb5b2b5910ef2fb`**. O mapa contém as tuplas exatas `key / contract / result / inputs` para transcrição decisória. `inputs` significa o `inputs_id` nativo; todas as versões capturadas e dependências continuam disponíveis, sem filtragem, no JSON V2 integral.

O pedido abrange **16 linhas × os mesmos quatro critérios = 64 decisões suas**. A dupla fornecerá 128 células reais, se e quando concluir a análise. Nada nesta montagem preenche verdict, escolhe resultado, transforma limite em N/A ou transfere a autoridade de julgamento a ROOT. O formato é `response-format.json`; a especificação de transcrição está em `response-instructions.md`.

## Critérios fixos e material

Os IDs e definições literais estão em `normative/evaluation-plan-payload/normative/evaluation-admission-criteria-v1.json` e em `criteria-mapping.json`:

- `ADMIT-EXACT-TRANSFORM`
- `ADMIT-SOURCE-BINDINGS`
- `ADMIT-SEMANTIC-SCOPE`
- `ADMIT-ISOLATED-PLAN`

Aplique os quatro a cada uma das 16 entradas. Inspecione os corpos completos e seus metadados/receitas, as identidades e versões observadas, build versus navigation, applicability/limits e referências semânticas próprias. `entry-map.json` fornece ponteiros exatos para os JSONs integrais e arquivos selecionados. A qualificação, stdout e recibos públicos documentam o prepare real. As comparações locais deste pacote são verificações de dados, sem autoridade semântica.

O material permitido é **somente** o conjunto de arquivos públicos enumerados no manifesto e o próprio manifesto. A autorização persistente de leitura direta permite ler e calcular hashes/parsear metadados como dados. Não execute scripts, produto, imports ou testes; não edite o pacote; não abra custódia, payload de oracle, parecer do par, referências externas ou arquivos não enumerados. Referências em JSON são proveniência, não ampliação do allowlist. Registre o que efetivamente leu e qualquer recuperação de truncamento.

## Pontos de escopo que devem permanecer explícitos

- O CI 49124961305 executou **dois prepares** com o controle `0dd01ae25da759e78821c066042197ea3dd8ec1d`; ainda há **zero admit e zero index/read**, generation `NOT_ASSIGNED`. O checkpoint de publicação `9a82e038920c948a331ae62b305e3b4553091511` é recibo, não execução adicional.
- Dez entradas históricas preservadas e seis corpos documentalmente liberados continuam sujeitos a este binding exato. As liberações históricas são evidência delimitada; nenhuma foi herdada como nova decisão ADMIT.
- **L4:** o `producer_response_ref` transporta o corpo de 15.964 bytes SHA256 `05ea1ceb9843d7892c76255cb268728d5e042a18f5209b75a3796a9e01226537`, explicitamente nomeado em `recipe.output`. A transposição para esse artefato está documentada; não se apresenta o corpo como chat transcript ou recibo de telemetria do provedor.
- O plano futuro usa a mesma host física após a inicialização, generation e manifesto nativos durante D11–D13; três arquivos de políticas de leitura imutáveis, selecionados sequencialmente com `os.replace` apenas após finish anterior e ausência confirmada de grupos CLI vivos. Ledgers anteriores ficam intactos; não há reset.
- D11, D12 e D13 são os casos originais, com contextos novos, rotina **2 index / 3 read / 30.000 bytes por caso**, no máximo **15 queries nativas + 3 finish**. Nenhuma consulta é predeterminada. Não há replay D10 ou manutenção, promoção automática ou execução local.
- A evidência de isolamento inclui executor/protocolo/templates finais exatos. **33 nulls de config e 128 nulls de critérios** são campos ainda não preenchidos, sem autorização de execução. ROOT forneceu agora geração prospectiva e quatro políticas concretas; ainda deve preservar respostas reais, compor binding/config final, vincular os handles novos à config e ratificar. Nenhuma política foi aplicada.
- Os 51 critérios originais, fontes normativas e referências de oracle seguem intactos; seus payloads reservados não estão disponíveis neste pacote. Nenhuma admissão eventual constitui consumo bem-sucedido, manutenção corrigida, aceite operacional/global, CC-2 completo ou produção ativada. A narrativa histórica de holds não é reescrita.

## Seleção prospectiva concreta submetida a ADMIT-ISOLATED-PLAN

Aplique esse critério às 16 entradas considerando **exatamente** o mapa `execution-allocation-map.json`, SHA256 `470f72a95e81232bd9c1658fcea8a9a6fa0a12ded4eaa229a2d2b6eac1dd6e4d`, geração ROOT **`32f8c4bc7b299cfe4b64c0a9fa446a6ce64c9e2b096dbf1ba7011339fc75e2a4`** e o protocolo `prospective-executor/protocol.json`, SHA256 `c6012f194749546d44628f1ef5fdab6a27692ee43b4042e9225b74f7d8bf137d`. Os seis arquivos sob `coordination/execution-allocation/` são cópias literais.

| Arquivo | Bytes | SHA256 |
|---|---:|---|
| `generation-allocation.json` | 742 | `f3b234145d1b8b6d5882546597d25d1dfb97b1ed31cc33bc908643a3dca94396` |
| `generation-allocation-provenance.json` | 2577 | `9490cad3be92dee5f83eb5c1dde1c27c9ea8050430c89ca5406e34f76175a988` |
| `evaluation-policy.json` | 560 | `e3c591046b4c02fb22968e0c58fc1088b870018e80a431052f6345ba03bf7246` |
| `read-policy-S1-04-D11.json` | 618 | `226462de827cd5584caff0259ee5cb26dee60089c090aef0eb3199fde2d06375` |
| `read-policy-S1-04-D12.json` | 618 | `75f896a1dc887f4f259c2e7fe9ee3bc4c10fb00132dbed3a3149c29dd0b91e0b` |
| `read-policy-S1-04-D13.json` | 618 | `ab26030ccf6f9b57891ba2fac6fdafe555b62a815ed708b7fe8dd57954a704c1` |

Essa seleção adiciona metadados prospectivos e hashes concretos ao exame de isolamento; não altera candidato, plano nativo, executor ou templates congelados. As três políticas de leitura são fontes imutáveis para as trocas sequenciais descritas no protocolo. A vinculação dos handles novos na configuração, a ratificação final e a operação nativa continuam pendentes. O CI observado conserva generation NOT_ASSIGNED.

## Evidência ausente e retorno

Se um ponto exigir suporte ausente, formule pedido estreito: **key + critério + fato/trecho faltante + arquivo/pointer ou classe de evidência pública mínima necessária**. Não complete a lacuna com uma suposição, não abra um caminho fora do manifesto e não solicite payload do outro juiz/oracle. Uma evidência adicional terá identidade preservada antes de ser incorporada.

Retorne sua própria identidade, manifesto/entry-map/criteria-mapping exatos, as **16 linhas com quatro decisões efetivas cada**, fundamentação/achados por célula quando necessários, material lido, limitações e eventuais pedidos delimitados. O template não é uma decisão pronta. ROOT transcreverá apenas as decisões efetivas de sua resposta original preservada, sem inventar células, preencher lacunas ou promover decisões documentais.
