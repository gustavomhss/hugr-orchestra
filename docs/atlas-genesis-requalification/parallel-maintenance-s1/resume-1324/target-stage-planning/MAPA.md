# Etapa posterior aos controles: target, admissão e reabertura

**Conclusão estática:** o caminho nativo mínimo de R2 é restaurar a materialização completa do target ainda privado/CAS-only no caminho absoluto já vinculado ao candidato, inicializá-lo uma única vez e chamar `admit-target` com duas decisões novas e exatas. `finalizeEvaluationUpdate` não é pré-requisito dessa admissão. Depois, duas leituras por processos CLI sucessivos no mesmo host podem comprovar reabertura do estado e continuidade do orçamento. Isso ainda precisa ser executado e observado.

Este mapa não executa produto, não cria executor, não lê oracles nem pareceres atuais. O run `49072942680`/job `150950444556`, commit informado `d6cabe8`, é apenas informação de coordenação recebida de ROOT. Seu resultado e seus IDs de target não foram recebidos por esta análise. Os dois runs anteriores recusados antes de jobs permanecem preservados como tais.

## Pinos e alcance

| Elemento | Identidade congelada |
|---|---|
| R2 | `6bbb5dfb61d003b88ae5414a37605b442e95ece9` |
| Fingerprint do runtime | `b2366ad143c38d6dddd87f4d8ef16ecc71f7674a006116c65bced9923ff914b9` |
| Artifact do runtime | `16655876232`; ZIP SHA `20956b49b0f0f7d149509347c3232634a61ad61c9dc0d37c5fa82d95e9170d8e` |
| Invocador prospectivo | SHA `4ce70fc1875d3680c46fbde4af15b7645d7719f5233c9ba833825703fa03b445` |
| Plano de controles | SHA `d2b47fd235a54a8287aae33ca1f5afc64b3057fd4ed1ae134666d95ea0077251` |
| V2 baseline | `ea2bae7b52381668c42d1db0120418ba803891d711c51c44e11e088d077a2c44` |
| Plano baseline | `3d4067f58d7f995937d7f2f351012c054f79acbfd4360544ac3319de36448a7a` |
| Obrigações preservadas | `67a61fcb3816b1d8e75ba5c07def05b4db58ce2d90924ce66ddbb6f9520b0c4c` |
| Raiz target | `/tmp/genesis-membership-v2-1324cbe454b9/target` |
| Geração target alocada | `0e26bac9173d59ae55c4ff7a1ad922bffe1ba91640853210f7f514e0d0783427` |

A geração foi alocada pelo coordenador e não é candidate ID. A alocação existente não autoriza por si só a admissão do target. O plano e o candidato efetivos serão aqueles produzidos pelos controles, sem deduzir hashes nem reescrever prepared. O objeto `requirements-map.json` é documentação de planejamento, não um novo schema aceito pelo produto.

## 1. Evidência necessária antes da revisão

O invocador copia a materialização baseline para target sem estado ativo, copia somente seu CAS e aplica a alteração controlada de um LF ao README do SDK. Ele salva `target-update.json` e `target-prepared.json` somente quando `prepareEvaluationUpdate` retorna `prepared-evaluation-update`. A observação M6 verifica ausência de serving state; isoladamente, ela não prova que houve preparação.

A primeira entrada necessária é, portanto, o resultado real dos controles, acompanhado do arquivo de estado privado e de seus hashes: os dois outputs de target, o plano CAS que eles referenciam, o baseline manifest efetivamente admitido e todos os recibos M1/M6, incluindo falhas. O target deve preservar a materialização completa e os metadados requeridos pelas observações; transportar apenas CAS não reconstitui os inputs que `admit-target` verifica. O estado nativo da materialização, por sua vez, continua contendo somente CAS antes de `init-store`.

O M1 prospectivo continua exigindo as três receitas diretas — Boundaries, SDK composition e Surface disposition — com Domains afetado, mas sem receita/avaliação semântica própria, e reutilização exata dos dez resultados. Isso é expectativa congelada, não resultado desta análise. R2 só reaproveita evidência semântica se o result ID inteiro permanecer idêntico; resultado diferente exige duas evidências novas, e o invocador não as inventa. Todos os contratos target passam a vincular o novo plano, mesmo quando o corpo/result ID é reutilizado. [Produção do target e contratos](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/evaluation-rebuild.ts#L182-L228).

## 2. Schemas e decisões realmente exigidos

| Objeto | Forma nativa decisiva |
|---|---|
| Update privado | `{kind:"prepared-evaluation-update", prepared, targetGeneration, affected, calls}`; não tem campo `schema` |
| Prepared recebido pela CLI | `{schema:"genesis-native-prepared/v2", candidate_id, candidate}`; usar `target-prepared.json` |
| Plano target | `schema:"genesis-evaluation-rebuild-plan/v1"`, mais consumers/modes/limits/maintenance/isolation herdados, `original_plan`, `baseline_candidate`, `baseline_manifest`, `target_generation`, `recipes`, `affected`, `calls`, `observations` |
| Binding | `schema:"genesis-evaluation-binding/v1"`, `purpose:"isolated-evaluation-admission"`, `candidate_id`, `reviewers`, `decisions` |
| Policy de avaliação | `schema:"ownership-evaluation-policy/v1"`, `root`, `evaluationPlan`, `obligationSet`, `evaluationCandidate`, `generation`, `scope`, `actor`, `operations`, `consumer` |

O binding tem exatamente duas identidades de revisor distintas e duas decisões PASS, com hashes de resposta distintos. Cada decisão contém somente `reviewer`, `decision_id`, `purpose`, `candidate_id`, `verdict`, `entries`, `request_ref`, `response_ref`. Seu `decision_id` é `sha256:<hash da resposta>`. Cada entrada contém `key`, `contract`, `result`, `inputs`, `criteria`, usando os IDs do **target real**; cada critério contém somente `id` e `verdict:"PASS"`.

Os quatro critérios continuam sendo `ADMIT-EXACT-TRANSFORM`, `ADMIT-SOURCE-BINDINGS`, `ADMIT-SEMANTIC-SCOPE` e `ADMIT-ISOLATED-PLAN`. Para dez entradas são quarenta células por revisor, oitenta no par. Não há requisito nativo de trocar as identidades do par, mas há requisito de decisões literais novas que cubram o novo candidato e seus contratos/inputs/resultados. O binding baseline não cobre automaticamente o target. As referências aceitas são `{payload_path,sha256}` ou `{commit,path,sha256}`; os bytes locais das quatro referências são verificados durante a admissão. [Binding](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/genesis-evaluation-binding.ts#L16-L52); [critérios](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/knowledge/src/ownership/evaluation.ts#L4-L6); [referências](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/genesis-native-format.ts#L59-L91).

A revisão também precisa ver o plano target efetivo e os recibos reais de transformação/linhagem. Referências normativas e de oracle podem ser preservadas como metadados; este mapa não requer abrir conteúdo reservado. A autorização de ROOT e as policies precisam apontar o target exato. Um recibo de ratificação da campanha é proveniência do controle externo, não um novo campo do schema nativo. Nenhuma aprovação do usuário adicional é inventada aqui.

## 3. Finalização privada e admissão são operações distintas

`finalizeEvaluationUpdate({store,target,binding,current,readReference})` valida candidate/runtime/plan/generation/observações/decisões, cria reviews, receipts, artifacts e manifest no CAS e retorna `{kind:"private-evaluation-candidate",prepared,manifest,context}` ou HOLD. Não cria policy, descriptor, projeção, publicação ou admissão. A CLI não oferece modo `finalize`. [API privada](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/evaluation-rebuild.ts#L231-L279); [CLI](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/scripts/genesis-evaluation.ts#L10-L47).

`admitEvaluationRebuildTarget` verifica o candidato e seu runtime, a linhagem contra baseline candidate/manifest no **próprio CAS do target**, metadados, inputs atuais, generation e ausência de projeção; então chama a admissão governada comum, que cria seu próprio grafo e faz `check`/`atlas-emit`. Não chama a API de finalização. O teste público nativo usa diretamente `prepareEvaluationUpdate → init-store → policies/binding → admitEvaluationRebuildTarget`. [Rota de admissão](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/genesis-evaluation.ts#L112-L186); [teste da rota](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/test/genesis-evaluation.test.ts#L277-L311).

Os manifests privados e admitidos não devem ser confundidos: as reviews de finalização têm proveniência `New private evaluation-rebuild binding only:`, enquanto a admissão escreve `New isolated admission only:`. Esses bytes produzem IDs diferentes. Se uma finalização privada for desejada como evidência adicional, seu manifest permanece privado; a leitura governada deve usar o `ownership` emitido pela resposta real de `admit-target`. O caminho mínimo dispensa essa operação intermediária.

## 4. Sequência mínima no próximo host CI

1. Receber e fixar o artifact real dos controles. Restaurar apenas o target completo, ainda CAS-only, na raiz absoluta já presente em seu candidate/plan, junto do R2 qualificado e dos arquivos de controle. Preservar baseline ativo e seus ledgers no artifact original; não reativá-los no host novo.
2. Conferir os bytes do target prepared/update, sua geração e as decisões exatas. `init-store <targetRoot> <target-prepared-file> <targetGeneration>` cria o descriptor real uma vez, com device/inode atuais e `flag:"wx"`. Antes disso, o estado nativo só pode conter `cas`. Instalar policies e referências aprovadas na ordem compatível com essa pré-condição.
3. Rodar uma única vez `admit-target <targetRoot> <target-prepared-file> <approval-relative-path>`. O actor deve coincidir com a policy; a autoridade de ratificação fica restrita ao subprocesso dessa admissão. Usar a policy de avaliação com `operations:["admit"]`, `consumer:null` e os IDs reais target. Não usar o modo `admit` comum, que faz a preparação original novamente.
4. Preservar stdout, stderr, exit e resposta nativa completa. Sucesso exige `kind:"evaluation-admission-attempt"`, candidate/generation reais, gates aprovados, `check.wouldEmit:true`, `emission.ok:true` e `emission.data.emitted:true`. As decisões do par por si só não são essa evidência. Extrair `ownership` e generation da resposta efetiva.
5. Depois da admissão bem-sucedida, instalar uma policy de leitura explícita para o mesmo candidato/geração/root/scope e executar as duas leituras abaixo, em processos novos no mesmo host e sem copiar/reinicializar o store.

A inicialização e o carregamento de policy verificam raiz, isolamento, device e inode. O `original_root` é validado como identidade/isolamento do plano; não é necessário restaurar sua antiga instância operacional. O baseline candidate e seu manifest são validados por CAS no target. Isso permite a primeira ativação legítima deste target no host novo, sem migrar um descriptor admitido. Depois dessa inicialização, o mesmo store fica no mesmo local durante admissão e leituras. [Inicialização](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/ownership-evaluation-policy.ts#L130-L145); [policy e identidade do host](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/ownership-evaluation-policy.ts#L28-L88); [linhagem](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/genesis-evaluation.ts#L112-L186).

## 5. Prova finita de leitura e reabertura

O target herda o consumidor já declarado `MAINT-TARGET`, modo `deep`, limites `2 index / 3 reads / 100000 bytes`. A policy de leitura pode ter `operations:["read"]` e `consumer:{"id":"MAINT-TARGET","mode":"deep"}`, conservando todos os demais IDs. Não é necessário introduzir consumidor ou índice novo.

A consulta mínima proposta para cada processo é:

```json
{"scope":"orchestra.s1","key":"s1.subslice04.domains","maxBytes":100000}
```

Omitir `historical` e exigir `historical:false` na resposta. Processo B abre o store após o processo de admissão ter terminado, lê e sai. Processo C inicia depois da saída de B e repete a consulta no mesmo store. O descriptor e a policy de leitura permanecem byte a byte iguais entre B e C. O ledger criado/cobrado pelo produto permanece no lugar; nenhuma edição, troca de nome, cópia de estado ativo ou reset é admitida.

Se o M1 real confirmar reutilização integral do resultado, o corpo Domains preservado tem 43.669 bytes e SHA `a44e914acf45e985405a8dbde74eddc62b39cd7f123d5445a4e3ff679fea10f4`. Duas leituras completas somam 87.338 bytes, dentro do teto. Os contadores esperados, condicionados a dois READY sem uso anterior desse consumidor no target, são `(index=0,read=1,bytes=43669)` e `(0,2,87338)`. Esses são números para comparar com recibos, nunca valores a gravar no ledger. Se o target real não confirmar os mesmos bytes, a previsão deve ser reavaliada antes de consumir orçamento.

Cada READY deve carregar os IDs reais de candidate/plan/obligations/generation/manifest, além de result/receipt, key/scope, body, knowledge e checked. Capturar PID/início/fim/argv/cwd/exit dos processos, identidade CI/host, device/inode, hash do descriptor/policy, hashes de stdout/stderr/body e conteúdo do ledger antes/depois. O nome do ledger deriva do `id` nativo de `{candidate,generation,consumer,mode}`; registrar o arquivo real, sem calcular um substituto com outra canonicalização. [Shape de leitura](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/knowledge/src/ownership/types.ts#L137-L165); [rótulo de avaliação](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/knowledge/src/ownership/types.ts#L80-L98); [cobrança persistida](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/evaluation-read-budget.ts#L13-L31).

O reader cobra a chamada antes de conhecer o resultado; HOLD ou falha pode consumir uma chamada. O corpo é cobrado ao retornar um resultado legível. Qualquer recusa deve preservar a cobrança real e encerrar a tentativa sem retry/reset automático. Não é preciso um terceiro probe de teto para demonstrar esta continuidade. [Ordem da cobrança](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/src/ownership-access.ts#L61-L72).

Essa evidência comprova persistência através de encerramento/reabertura de processos no mesmo host. Não comprova migração para outro host, recuperação de power loss/escrita interrompida, concorrência, todo AC07, desempenho de D10 ou PASS global. Os testes qualificados existentes exercitam reinício em processos para negação de aliases no baseline e admissão do target sintético, mas não substituem as duas leituras reais deste target. [Teste de processos](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/test/genesis-evaluation.test.ts#L229-L256); [teste target](https://github.com/gustavomhss/hugr-orchestra/blob/6bbb5dfb61d003b88ae5414a37605b442e95ece9/modules/atlas/packages/adapter-io/test/genesis-evaluation.test.ts#L277-L311).

## 6. Lacunas concretas e entrega posterior

| Lacuna | O que deve chegar/ser produzido |
|---|---|
| Resultado real dos controles | Recibos de sucesso/HOLD/falha, hashes dos artifacts e estado privado preservado |
| Identidade target | Prepared/update reais, candidate ID, plano CAS e baseline `ownership` efetivo |
| Decisões exatas target | Duas requests, duas responses e binding novo, com hashes e oitenta células reais |
| Autoridade desta etapa | Policies target/reader e proveniência específica da ratificação coordenada |
| Execução posterior | Admit-target real e duas leituras em processos novos, com descriptor e ledger persistidos |

A entrega final dessa etapa deve conservar estado target completo e outputs brutos em artifact privado; recibos públicos saem por allowlist. Nenhum resultado antigo é apagado ou reinterpretado, e M5 antigo permanece como foi registrado. Não foi criado executor nem alterado wrapper/plano/candidato/estado por este trabalho.
