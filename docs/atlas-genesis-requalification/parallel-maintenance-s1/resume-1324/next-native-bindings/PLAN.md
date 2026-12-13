# Próximo pacote nativo: D11, D12 e D13

## Decisão técnica

O menor pacote conjunto contém **16 entradas**: as dez entradas do pacote Domains/membership já preparado e **seis corpos documentalmente aprovados** — Core SessionAdmission, SessionExecution e Persistence; LocalContracts L2; IntegratedImpact L3; Maintenance L4. A próxima ação é construir um transporte novo com esses bytes exatos e produzir **um V1 real novo e um V2 real novo em CI**, antes de solicitar dois bindings para esse novo candidato. Esta pasta contém planejamento e conferência de material público; nenhuma preparação, admissão, consulta, teste ou CI novo foi executado.

O recorte auditado é o HEAD `6516843f0e53c18f2eef169c2317c95e597aedb4`, fonte C `96f273df8a5896e6aef0343b60d5a424ba5e2f66` e runtime R2 `6bbb5dfb61d003b88ae5414a37605b442e95ece9`. O encerramento de D10 e dos 61 acessos anteriores é uma informação de coordenação recebida de ROOT; não foi reaberto nem reavaliado aqui. ROOT informou posteriormente o checkpoint D10 `8412ef658d6aea42665df02182f3b033039bc2d4`.

## Casos e tamanho mínimo

| Caso original | Alvo | Fechamento de build, incluindo o alvo | Corpo do alvo | Limite original |
|---|---|---:|---:|---|
| S1-04-D11 | `s1.subslice04.local-contracts` | 11 entradas | 10.476 bytes | 2 index / 3 reads / 30.000 bytes |
| S1-04-D12 | `s1.subslice04.integrated-impact` | 15 entradas | 20.908 bytes | 2 index / 3 reads / 30.000 bytes |
| S1-04-D13 | `s1.subslice04.maintenance` | 16 entradas | 15.964 bytes | 2 index / 3 reads / 30.000 bytes |

As perguntas são as da projeção pública original fornecida por ROOT, sem expected/oracle. Cada corpo alvo cabe isoladamente em 30.000 bytes; isso não presume a escolha do consumidor, a suficiência de sua resposta ou uma leitura futura bem-sucedida. D13 é um caso de uso direto do documento Maintenance; sua denominação não autoriza executar novamente os controles de manutenção.

O novo plano deve declarar somente `S1-04-D11`, `S1-04-D12` e `S1-04-D13`, cada um em modo `routine`, com os tetos existentes de 2/3/30000. O plano original de dez entradas permanece byte-exato. Não incluir D10 nem os consumidores MAINT nessa nova autorização de consumo. O campo de manutenção do plano novo pode preservar as referências históricas como contexto e declarar zero operações solicitadas; não copiar a antiga lista de operações como uma solicitação nova. O parser exige um objeto nesse campo, mas não exige a execução de manutenção para preparar ou ler esses três casos.

## Fechamento exato de dependências

As dez entradas já existentes são Boundaries, ClientProjection, Codegen, SchemaContracts, SDKComposition, ServerEdge, SessionContract, StreamContract, SurfaceDisposition e Domains. Dentro delas, Domains depende de ServerEdge, StreamContract e SDKComposition; as outras nove não possuem predecessores de build.

| Entrada adicionada | Predecessores de build exatos |
|---|---|
| Core SessionAdmission | nenhum |
| Core SessionExecution | nenhum |
| Core Persistence | nenhum |
| LocalContracts | as dez entradas existentes |
| IntegratedImpact | LocalContracts, Boundaries, SchemaContracts, SessionContract, ClientProjection, Codegen e os três Core |
| Maintenance | IntegratedImpact, LocalContracts, Boundaries, Codegen e os três Core |

Todas as relações de navegação declaradas nos seis registros também terminam nessas 16 entradas. O manifesto anexo preserva essas listas separadas: uma relação de navegação não se transforma em dependência de build. Nenhum corpo LLM, Plugin, Codemode, outro Core ou outra síntese é exigido por esse fechamento. Referências textuais a esses mecanismos não criam um predecessor adicional.

Uma ordem válida conserva as dez entradas existentes na ordem atual, insere os três Core e então L2, L3 e L4. Os hooks `component → LocalContracts`, `flow → IntegratedImpact` e `maintenance → Maintenance` reproduzem os alvos superiores do pacote histórico. Devem ser declarados explicitamente no transporte novo, preservando os demais roots atuais que ainda apontem para entradas presentes. Não há necessidade de importar os roots históricos de outras subslices nem seus corpos. O root `evidence → Core Persistence` pode ser preservado do pacote histórico se a montagem o declarar; não é necessário para os três fechamentos.

O requisito de um único pacote é do R2: `genesis-native-format.ts` verifica a presença tanto dos links de build quanto dos links de navegação, a ordenação dos predecessores e a alcançabilidade dos itens requeridos. Um `package_ref` externo é recusado com `native-external-build-dependency-unsupported`. Portanto, adicionar apenas os três corpos superiores e apontar para a admissão antiga não atende ao contrato nativo.

## Bytes aprovados e locadores

As seis identidades abaixo foram conferidas diretamente nos membros públicos dos ZIPs. O arquivo `body-and-dag-manifest.json` registra o nome integral de cada membro, SHA256, Git blob calculado, release documental e o local remoto do ZIP no HEAD auditado.

| Corpo | Bytes | SHA256 |
|---|---:|---|
| `s1.core.session-admission` | 6010 | `6105aa67108e80f7091ee71839ef6cb2f5dff024097f6deb8a2c0f04cb69cc6d` |
| `s1.core.session-execution` | 5963 | `7aa097d4de37d20d1361b9566ebddd0b3e1b124b5c539653c944e7b7dbf478c2` |
| `s1.core.persistence` | 7530 | `d16d4ac4136a9b64a1d42a340954cdf772c97c39a533800ee73527a7b9ae9e8d` |
| `s1.subslice04.local-contracts` | 10476 | `2a22bc098b7c35d32e65ac4201af06877be273c2a092e71635e1526fe489a618` |
| `s1.subslice04.integrated-impact` | 20908 | `a2b26dedb72045d63640535da24ad71438b44fd475079e902c6ddb1a7ca7756d` |
| `s1.subslice04.maintenance` | 15964 | `05ea1ceb9843d7892c76255cb268728d5e042a18f5209b75a3796a9e01226537` |

Core e L2 vêm de `checkpoint-02/parallel-domains-r2-pre-admission-evidence.zip`, SHA `c506ab29be3f99b81a61fb78f9d3f6a9a2becf2d77b0389085aba02e94a81739`. L3 vem de `resume-1324/l3-reviewed-public.zip`, SHA `84d019902734f7f4bdeca0dae03192a6084d3d691277ec94a50642907b23a990`. L4 vem de `resume-1324/l4-reviewed-public.zip`, SHA `f6ade0f2541536c07a21b7ee39cbb25751b8bd19c4a0e1a617cf7297d0be323b`. Os caminhos remotos têm o prefixo `docs/atlas-genesis-requalification/parallel-maintenance-s1/`.

As liberações são `resume-1324/reviews/release.json` (Core+L2), `l3-release.json` e `l4-release.json`, respectivamente SHA `4e50f100d0fd642fd08f87442a0c83253393b7f740c9ee9dc4ec7a323888de47`, `f91956485b2ca5fab780b11df4a62277f1cb21718178f50e6a5f99e323533855` e `f954bf88489fb258fcef2583423a6a0cb210ee89ce00e9bd9f763b9013d12858`. Elas liberam bytes e escopo documentais; não são decisões nativas para um candidato futuro. Preservar os pedidos, respostas e suplementos efetivos identificados pelas liberações, inclusive os pedidos iniciais de evidência de L3/L4 e sua resolução, sem promover os HOLD finais/campanha.

## Reuso do material CAS-only

A semente autorizável é o artefato privado original de **preparação**, `16657025966`, run `49067655665`, ZIP SHA `11a9d629a7494eb231ae98e0a09aa13c9c15269df4ade8c9b79fb44457e34271`; seu tar `prepared-unit-state.tar.gz` possui 16.887.305 bytes e SHA `7092e3d0f5a5c2e67925f4ccb8ad7691e22c4d35c88e49c5f0b5c542b7d030ba`. Esta análise não abriu esse artefato. A referência pública de exportação afirma source e baseline CAS-only, sem descriptor, policy, projection, budget ou target. O ZIP público `16656696936` / `membership-public-49067655665.zip`, SHA `129ee9a88d6b3b7c8ff6392cef51fc446a6dc12482a4297bd9ecdd10efe48667`, fornece o recibo e os prepared públicos conferidos aqui.

No futuro CI, materializar somente a semente CAS-only em raízes novas e disjuntas. Exigir o inventário e as ausências operacionais antes do overlay. Não restaurar os estados admitidos de D10, da rodada de manutenção ou do target; não copiar seus descriptors/ledgers para outro host. O CAS antigo pode ser conservado como dados; ele não concede autoridade à nova raiz.

O inventário público contém quatro das 21 fontes diretas dos três Core, já com bytes exatos de C. Faltam **17 arquivos, totalizando 236.255 bytes**. Todos estão recuperáveis no checkpoint público em `s1/core-next/source/current/<path>` e seus bytes foram conferidos contra o índice capturado. Eles ficam fora dos memberships das dez entradas atuais. `AGENTS.md`, única fonte direta declarada por L2/L3/L4, já está presente com SHA `f87f3c732f8aafec8d02501a5f11f050c07d33d350890fb12f69d8b288b830f9`.

O arquivo `source-materialization-diff.json` fornece os 21 locadores, hashes C, os 17 ausentes e a comparação com os memberships existentes. Também será necessário materializar seis corpos, receitas/pedidos/respostas de produção, reconciliações, gaps e evidências semânticas públicas exatas, e os documentos novos de plano/obrigações. Usar prefixos novos fora dos memberships registrados. Não preencher `source_refs` com os hashes históricos do template: os Core precisam das identidades C recuperadas; as identidades históricas permanecem em sua proveniência. A montagem dos registros nativos deve conservar os gaps e a distinção de autoridade dos pacotes aprovados.

R2 exige cobertura integral de cada `members:` por `file:` no `input_keys` correspondente. Os novos seis registros não precisam inventar memberships: os registros históricos desses seis têm somente arquivos diretos e seus predecessores de build. Preservar integralmente os memberships e seus inputs das dez entradas existentes. A igualdade futura de seus `result` e `inputs_id` deve ser demonstrada pelos outputs reais; é uma expectativa fundamentada no diff, não um resultado desta análise.

## Preparação, binding e revisão mínimos

1. Congelar o transporte de 16 entradas, suas 16 especificações nativas, a projeção pública dos três casos e os locadores exatos. Os registros históricos recuperados são templates de proveniência, não candidatos atuais. Os metadados documentais dos seis corpos ainda precisam ser transpostos para os campos exatos de `NativeArtifact`, sem acrescentar campos ao schema.
2. Em CI com R2 qualificado, produzir um novo V1 CAS-only na raiz source nova. O antigo V1 `9a2c302f…` não pode ser a origem de um V2 de 16 entradas: `prepareEvaluation` compara o SHA do transporte e a revisão de fonte entre V1 e V2 e recusa `evaluation-package-drift`.
3. Construir obrigações novas ligadas ao V1 realmente retornado, preservando os 51 IDs originais, os refs normativos e os refs de oracle somente sob custódia. Construir o plano finito com 16 entradas, pelo menos duas `semantic_refs` aplicáveis por entrada e só D11/D12/D13 em `routine`. Preservar R2 e seus snapshots de implementação. Produzir o novo V2 CAS-only na raiz baseline disjunta. Parar para revisão, sem admissão ou consultas automáticas.
4. Apresentar à mesma dupla os IDs reais de candidate/plan/obligations e os tuples por entrada `key/contract/result/inputs`. O binding nativo exige **duas decisões efetivas, cada uma cobrindo 16 × 4 = 64 células**: `ADMIT-EXACT-TRANSFORM`, `ADMIT-SOURCE-BINDINGS`, `ADMIT-SEMANTIC-SCOPE`, `ADMIT-ISOLATED-PLAN`. Reusar os pareceres documentais como evidência; não repetir sua produção nem inferir uma revisão semântica nova. Para as dez entradas preservadas, a igualdade efetiva de corpo/autoridade/gaps/inputs e refs permite uma análise por remissão. Para as seis adicionadas, revisar a transposição e o fechamento atuais. Todos os contratos de avaliação mudam com o novo plano/obrigações; nenhuma decisão antiga deve ser reetiquetada silenciosamente para o candidato novo. A redução do trabalho de revisão não elimina a cobertura exata do binding.
5. Depois das decisões reais, ROOT aloca uma geração nova para esses três casos e fornece policies e ratificação exatas. Uma admissão pode servir aos três consumidores finitos, com budgets separados por identidade de consumidor. O consumo adaptativo posterior permanece no mesmo host/store após a admissão; não é necessário um framework novo. Reaproveitar o protocolo de transporte de stdout+recibo já estabelecido, sem impor queries futuras. Encerrar e preservar os débitos e recibos, sem replay/reset de D10 ou dos 61 acessos anteriores.

O binding usa `genesis-evaluation-binding/v1`, purpose `isolated-evaluation-admission`, candidate ID exato, dois reviewers distintos e duas respostas distintas. Cada `decision_id` é `sha256:<hash da resposta efetiva>`, com request/response refs de bytes conferidos. Os fields não podem ser preenchidos com expectativas, releases de coordenação ou votos fabricados.

## Pendências concretas e limite deste plano

Faltam a montagem e o freeze do transporte de 16 entradas, a emissão real de V1/V2/plan/obligations, as duas decisões nativas para os IDs retornados, e a alocação/policies/ratificação específicas. Depois disso faltam os três consumos e suas avaliações originais. Os seis corpos já têm liberação documental; não falta criar novos corpos para satisfazer o DAG. A recuperação das 17 fontes não depende de novo julgamento nem de acesso reservado: seus bytes públicos já estão identificados e conferidos.

Não há necessidade identificada de mudar R2, flexibilizar a cobertura de membership, reabrir D10, repetir manutenção, restaurar descriptor ativo, reler oracle ou acrescentar gate. A confirmação de autoridade e escopo do transporte novo pertence à revisão nativa existente; a classificação final da campanha permanece separada.

## Fontes decisivas

- [Formato nativo R2](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/genesis-native-format.ts): schemas exatos; links presentes; precedência, alcançabilidade e proibição de dependência externa.
- [Preparação nativa R2](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/genesis-native.ts): operação CAS-only, bytes das fontes/corpos, cobertura de membership e composição de `inputs_id` com resultados dos predecessores.
- [Preparação de avaliação R2](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/genesis-evaluation.ts): `prepareEvaluation`, schemas de 11 campos do plano e 7 das obrigações, isolamento, igualdade de transporte V1/V2, consumidores finitos e evidências semânticas.
- [Binding de avaliação R2](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/genesis-evaluation-binding.ts) e [quatro critérios](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/knowledge/src/ownership/evaluation.ts): identidade, proveniência e cobertura de todas as entradas.
- [Release Core/L2](https://github.com/gustavomhss/hugr-orchestra/blob/6516843f0e53c18f2eef169c2317c95e597aedb4/docs/atlas-genesis-requalification/parallel-maintenance-s1/resume-1324/reviews/release.json), [release L3](https://github.com/gustavomhss/hugr-orchestra/blob/6516843f0e53c18f2eef169c2317c95e597aedb4/docs/atlas-genesis-requalification/parallel-maintenance-s1/resume-1324/reviews/l3-release.json), [release L4](https://github.com/gustavomhss/hugr-orchestra/blob/6516843f0e53c18f2eef169c2317c95e597aedb4/docs/atlas-genesis-requalification/parallel-maintenance-s1/resume-1324/reviews/l4-release.json): liberações documentais e limites preservados.
- [Pacote histórico final o7](https://github.com/gustavomhss/hugr-orchestra/blob/6ebae221780d84218c9c3490207b31d4d4d9c745/modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/native-package-final-o7.json), Git blob `fc633d72050be6a6868efe83670409a4eb5ecb3e`: projeção dos seis registros, roots e DAG históricos, reconciliados com os metadados documentais atuais. Nenhum payload de oracle foi lido.

As cópias públicas e os manifestos locais guardam hashes para tornar essas referências verificáveis sem reler opiniões da dupla D10. Este plano encerra a tarefa de inspeção; não é executor, binding, voto ou atestado de preparação.
