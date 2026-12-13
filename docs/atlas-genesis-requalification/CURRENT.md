# Genesis — estado atual da campanha

## Retomada de g1 — 13 de dezembro de 2026

**A admissão nativa do candidato de dez artefatos passou. Core, LocalContracts e IntegratedImpact (L3) receberam as duas aprovações documentais da dupla desta retomada. A manutenção revelou duas incompatibilidades; o runtime sucessor passou nas regressões afetadas, e o candidato com cobertura completa de inputs ainda precisa de preparação e avaliação reais.**

O candidato é `34c4fad02cbe1ef7204581499572709c08979a81999cd71f58e54a659d0242a1`, generation `8dfb79557367ed1483742c1978156b989e8f463bf79f550212ef195173a885a5`, manifest `57417a6e2365cad187659c5eb5bb3611288db871d832b7a2db771ae7fe0ca4a0`. Fonte C `96f273df8a5896e6aef0343b60d5a424ba5e2f66` e runtime R `34da8aa2aa2685324894aa3f8c52cfcf6d525b12` continuam identificados separadamente do commit do transporte e dos controles.

### O que foi concluído nesta retomada

- **Admissão isolada:** [run 49061440384](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49061440384), commit `3bc24bbfa8b604abc5378c9714a6825ecf5c0266`. Shape, truth, authz e ratify passaram; houve emissão real. A ratificação nominal de `/root` ficou restrita a essa operação e vinculada às duas decisões originais de `/root/genesis_parallel_j1` e `/root/genesis_parallel_j2`. Não se atribui autoria dessas decisões à dupla nova.
- **Core documental:** `s1.core.session-admission`, `s1.core.session-execution` e `s1.core.persistence` passaram com `/root/resume_j1` e `/root/resume_j2`, nos corpos exatos recuperados.
- **LocalContracts documental:** `s1.subslice04.local-contracts`, 10.476 bytes, SHA-256 `2a22bc098b7c35d32e65ac4201af06877be273c2a092e71635e1526fe489a618`, passou com a mesma dupla. A liberação foi usada para construir o L3, agora aceito documentalmente. Nenhum PASS documental é apresentado como binding ou consumidor real.
- **Preservação:** nenhum dos 4.111 arquivos da entrada original foi alterado ou removido. O estado emitido, todos os ledgers e os resultados desta execução foram arquivados por identidade; os 61 acessos históricos/corretivos anteriores não foram repetidos.

O [release dos quatro corpos](parallel-maintenance-s1/resume-1324/reviews/release.json) vincula os [quatro pareceres completos](parallel-maintenance-s1/resume-1324/reviews/) e a autorização explícita do usuário para leitura direta dos pacotes públicos. Os documentos continuam históricos com deltas atuais delimitados. CC-2, consumo real, bindings próprios, camadas superiores e aceite global não foram encerrados por esses PASS.

### Avanço seguinte preservado

- **IntegratedImpact (L3):** corpo de 20.908 bytes, SHA-256 `a2b26dedb72045d63640535da24ad71438b44fd475079e902c6ddb1a7ca7756d`, aceito pelos dois revisores. O pedido original de J2 sobre `check:generated` permanece arquivado, seguido do suporte estático exato e dos dois complementos finais. Nenhuma execução de geração foi inferida. [Release de L3](parallel-maintenance-s1/resume-1324/reviews/l3-release.json).
- **Maintenance (L4 documental):** produção liberada pelas sete dependências exatas aceitas; pacote e revisão independentes ainda em andamento.
- **Runtime sucessor:** commit `6bbb5dfb61d003b88ae5414a37605b442e95ece9`, [run 49065186221](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49065186221), build e tipos passaram; 96 testes passaram, zero falhas/skips. Identidade do runtime igual antes/depois dos testes. Qualificação limitada aos arquivos e regressões afetados: não é prova de manutenção do candidato real.
- **Correções do runtime:** diagnóstico precoce de membership sem bindings completos e leitura V2 da closure requerida, preservando admissão integral e validações compartilhadas globais. Não houve afrouxamento do rebuild ou alteração de critérios.
- **Novo transporte prospectivo:** `a675681135ea2a4e399fa1486a4da013927215af84509f77a9fcc36b31605ef9`, 1.490.891 bytes. Acrescenta 1.595 bindings por entry, com os dez corpos e resultados preservados. A seleção Git exata de C confirmou 631 arquivos em 22 diretórios. Novo caso README prevê três receitas e nenhuma receita adicional de Domains se o resultado completo for igual. O caso anterior continua falho.
- **Tentativas do runtime preservadas:** primeiro workflow não iniciou jobs; segunda tentativa teve 94 PASS e dois timeouts de cinco segundos. A terceira usou timeout explícito de harness, sem alterar asserts, produto, deadlines de consumidores ou budgets, e completou os 96 testes.

### Resultado real da manutenção

| Controle | Resultado observado | Limite |
| --- | --- | --- |
| M0 | Leitura baseline passou; preparação de reúso recusada | `ownership-input-changed`, `membership-version-did-not-change` para `EXP-CORE.md` |
| M1 | Preparação da alteração isolada recusada antes das receitas | Mesma incompatibilidade entre inputs seletivos e cobertura exigida pelo rebuild; zero chamadas de receita |
| M2 | Omissão real de dependência recusada | `ownership-dependency-changed`, zero receitas |
| M3 | Input do pedido do produtor omitido e recusado | `ownership-input-unavailable` / `undeclared-input`, zero receitas |
| M4 | Fonte tornada indisponível por link simbólico e recusada | `ownership-input-unavailable`, zero receitas |
| M5 | Expectativa original não atendida | O runtime valida o candidato inteiro antes da seleção; staging separado e histórico novamente compatível não substituem a prova de isolamento por escopo |
| M6 | Ausência de serving state no target confirmada | Apenas CAS foi criado. Não houve preparação bem-sucedida, finalização, admissão ou retomada durável do target |
| M7 | Escopo incorreto, CAS ausente, política de geração incompatível e projeções corrompidas foram recusados; checkpoint restaurado foi legível | O caso de política não é apresentado como manifesto inválido fabricado; não há experimento concorrente |

O [resumo bruto](parallel-maintenance-s1/resume-1324/maintenance-summary.json) conserva os 17 resultados e as falhas. A [reconciliação](parallel-maintenance-s1/resume-1324/current-run-reconciliation.json) registra **13 tentativas de leitura, 12 chamadas debitadas, 105.492 bytes de corpos e cinco tentativas de preparação**, sem chamadas de receita/modelo ou novos votos semânticos durante o invocador. As identidades do runtime antes/depois coincidem. A conclusão do CI é **failure**, por M0 e M1; não se declara manutenção aprovada.

Os recibos importados vinculam arquivos seletivos enquanto o rebuild exige a cobertura de todos os membros dos diretórios declarados. Resolver isso exige novo contrato/candidato ou uma correção explícita de runtime compatível com o contrato, com revisão e provas afetadas. Não filtrar artificialmente a listagem de membros, alterar o resultado original nem repetir o bootstrap zerando ledgers. O estado ativo arquivado não autoriza editar descriptor para reativação em outro host.

### Próximo trabalho

1. Terminar a produção e o julgamento documental de `s1.subslice04.maintenance` (L4); preservar separadamente os gates operacionais.
2. Com o runtime sucessor qualificado, preparar V1/V2 novos em raízes isoladas CAS-only, vincular obrigações e plano aos IDs efetivamente retornados, obter dois novos bindings exatos e ratificar/admitir. Executar os casos prospectivos sem apagar os resultados e budgets anteriores.
3. Completar a preparação/admissão/retomada do target, consumidores e controles restantes; depois concluir restante de S1, consolidação S2–S5 e integração. S5 continua sendo CLI, Omni, distribuição e infraestrutura.

O bloco 1 e a correção 02 do bloco 2 preservam seus alcances anteriores: dez PASS originais, três novos PASS corretivos e V1 com complemento aceito, sem alegar catorze PASS sob um único candidato novo. Os 190 corpos recuperados e 51 obrigações não são percentuais nem uma lista nova de trabalho.

Não há aceite global, ativação em produção, PR ou merge neste checkpoint. O guard de `97d7f501de3e98d62e56678092e20203ecca7230` passou: 78 regras, 1.258 paths, zero gates, 26 avisos e zero erros, sem waivers. [Recibo](parallel-maintenance-s1/resume-1324/guard-success-97d7.json). Esse resultado não é atribuído retroativamente ao runtime sucessor nem a checkpoints posteriores; a higiene final deve verificar o commit integrado pertinente. O [estado anterior completo](history/CURRENT-20261213-before-resume.md) preserva o fechamento anterior e todos os links de evidência.
