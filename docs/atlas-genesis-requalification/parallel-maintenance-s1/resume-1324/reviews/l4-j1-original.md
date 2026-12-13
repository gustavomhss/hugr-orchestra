# J1 — parecer independente sobre Maintenance L4 R1

**Decisão: PASS documental de `s1.subslice04.maintenance`.** O procedimento transforma o conhecimento inferior em orientações claras de consulta, localização de autoridade, mudança, verificação, propagação e diagnóstico. As instruções preservam os limites da evidência e não apresentam a liberação dos inferiores como aceite automático desta composição.

Não identifiquei defeito obrigatório concreto no corpo. **CC-2 permanece HOLD quanto ao fechamento final L1–L4 pelas portas reais**, assim como binding, consumo, manutenção executada, publicação e aceite global.

## 1. Material efetivamente examinado

Li as **cinco mensagens literais em ordem**, incluindo o corpo completo, os oito patches, a reconciliação dos sete predecessores, o complemento Codegen, os comandos normativos e os holds/gaps adicionais. Os cortes entre mensagens mantêm continuidade inteligível; não identifiquei texto ausente ou truncado.

| Objeto | Bytes declarados | SHA-256 declarado |
|---|---:|---|
| Pacote L4 | 43.892 | `aa94fb2acfc0e53064bfb2777d538557033e42ed0d07625b9faf44ae7205003f` |
| Corpo L4 | 15.964 | `05ea1ceb9843d7892c76255cb268728d5e042a18f5209b75a3796a9e01226537` |

**Essas identidades e a conferência da concatenação são atribuídas a ROOT; não as calculei nesta onda.** Reutilizei o conteúdo dos Core e LocalContracts anteriormente lidos integralmente, além do L3 e de seu complemento público já examinados.

Não usei ferramentas, abri arquivos, executei produto/testes, editei, deleguei ou consultei outro juiz. Também não atesto individualmente as 27 referências cuja conferência foi informada por ROOT.

A composição mantém sete dependências declaradas: L3, LocalContracts, Boundaries, Codegen e os três Core. As identidades correspondem às versões apresentadas nas ondas anteriores. Seus releases têm o alcance documental informado; não comprovam disponibilidade ou qualificação operacional deste L4.

## 2. Fundamentação da decisão

### Consulta proporcional, sem presumir disponibilidade

O §1 oferece um percurso utilizável: delimitar pergunta e candidato, selecionar por `need` ou chave, consultar a entrada real, limitar bytes e aprofundar apenas quando necessário. Diferencia miss, truncamento e indisponibilidade de política/store/projeção.

Os tetos são apresentados como contratos por caso, sem reset ou generalização para limites universais do runtime. O procedimento exige registrar consultas, versões e bytes; não afirma que essas chamadas tenham ocorrido.

A opção de procurar um corpo menor não dispensa conhecimento obrigatório: se o necessário continuar ausente, a decisão é HOLD. O hold específico do gerado de 485.537 bytes proíbe expressamente split, truncamento ou substituição de fonte para contorná-lo. A leitura atual também exige manifesto e fechamento de dependências compatíveis.

Julgo essa orientação como procedimento documental; não certifico nesta onda a implementação ou disponibilidade atual das portas citadas.

### Autoridade e mudanças estão vinculadas aos contratos corretos

O §2 mantém os proprietários de Schema, Protocol, Server, Client, SDK e geração. Distingue navegação de dependência de construção e não transforma uma referência em autorização.

A regra de optional/defaults corresponde à evidência inferior já examinada. O §3 também qualifica corretamente a aplicação do contrato histórico de prompt: identidade/retry, projeção e controle de wake orientam a verificação, mas não dispensam a prova de callers e regressões ainda targeted. Isso evita usar o aceite documental Core como garantia integral do comportamento atual.

### Os comandos de manutenção possuem suporte literal

Os passos de geração e `check:generated` são sustentados pelo complemento Codegen e pelos scripts transcritos. A definição de `check:generated` executa geração e, condicionada ao seu sucesso, verifica diferenças nos dois diretórios.

A orientação sobre testes em Actions, escopo por mudança, cadência da suíte, typecheck no pacote e guards corresponde aos excertos normativos apresentados. O documento exige registrar o que efetivamente rodou, falhou ou falta. Não converte existência de script, leitura de testes ou build local em prova de freshness, CI ou compatibilidade.

### Propagação e diagnóstico conservam os limites

O §4 preserva a comparação de corpo, autoridade, validade, gaps e evidência pertinente. Resultado alterado propaga; mudanças exclusivamente de recibo/input atualizam bindings auditáveis quando a identidade canônica validada permanece igual. Impacto incompleto resulta em HOLD, não em lista vazia de afetados.

O §5 fornece encaminhamentos úteis sem prometer recuperação global, execução única ou exclusão distribuída. Seu enquadramento histórico e os deltas atuais permanecem explícitos. Diante de efeito ambíguo, conserva evidência e hold; metadados de ferramentas ocultas não são tratados como recuperação de outputs.

## 3. Matriz dos 21 critérios

**PASS local** refere-se à qualidade documental exigível deste L4. Não representa conclusão das obrigações operacionais ou globais.

| Critério | Decisão | Evidência e motivo |
|---|---|---|
| **GO-A1** | PASS local | §§1–5 cobrem consulta, autoridade, mudança, verificação, impacto e diagnóstico com consequências práticas. |
| **GO-A2** | PASS local | Sete inferiores exatos sustentam a síntese; seus releases não substituem o julgamento desta composição. |
| **GO-A3** | PASS local | Consulta por necessidade/chave, saldo por caso, aprofundamento limitado e tratamento de miss/truncamento no §1. |
| **GO-A4** | PASS local | §4 propaga mudanças do resultado completo, preserva independentes válidos e mantém HOLD quando o impacto está incompleto. |
| **GO-A5** | PASS local | Manifesto, inputs, autoridade, leitura atual, binding e publicação permanecem distintos nos §§1 e 4. |
| **GO-A6** | PASS local | Reúso delimitado do preparado e inferiores; patches explícitos sem nova descoberta geral. |
| **GO-A7** | PASS local | Usa portas e comandos existentes apresentados no contrato; não inventa CLI, ator, store ou plataforma. |
| **QS-1** | PASS local | Histórico, baseline, deltas e limitações targeted são identificados; suporte Codegen e normativo está transcrito. |
| **QS-2** | PASS local | Procedimento indica ação, responsável, motivo de HOLD e encerramento com provas e pendências. |
| **QS-3** | PASS local | Mudanças limitadas à autoridade, norma herdada e qualificação das instruções; nenhum mecanismo produtivo novo. |
| **QS-4** | PASS local | Arquitetura, tipos canônicos, geração oficial, testes, typecheck e guards respeitam a evidência normativa. |
| **QS-5** | PASS local | Comandos e orientação estática não são apresentados como execução; resultado pertence ao candidato e à operação. |
| **QS-6** | PASS local | Reúso, consulta proporcional, tetos totais por caso e métricas não expostas como UNKNOWN preservam economia honesta. |
| **CC-1** | PASS local | Unidade, sete dependências, diferenças e lacunas têm disposição explícita; nenhum novo censo completo é alegado. |
| **CC-2** | **HOLD final** | L4 documental não comprova acesso real, consumo, manutenção nem fechamento integral de L1–L4. |
| **CC-3** | PASS local | Relações e decisões API/Core são explicadas substantivamente, com limites e consequências. |
| **CC-7** | PASS local | Gerados, orientação, histórico, compatibilidade, claims retirados e obrigações faltantes permanecem explícitos. |
| **GO-I1** | PASS local | Histórico, preparado e sucessor têm identidades separadas; patches e disposições posteriores não apagam registros anteriores. |
| **GO-I2** | PASS local | Norma, comportamento histórico, delta atual e operação comprovada permanecem diferenciados. |
| **GO-I7** | PASS local | Fonte importada permanece dado; não há operação governada, acesso reservado ou autorização operacional inventada. |
| **GO-I8** | PASS local | Hashes, liberações inferiores e testes isolados não são usados como substitutos de suficiência semântica ou aceite global. |

## 4. Achados obrigatórios e limites preservados

**Nenhum achado obrigatório para corrigir este corpo no gate documental.** Não emito `FIX-FIRST` nem solicitação adicional de evidência para esta decisão.

Continuam abertos os holds de Session/runner/PTY, observer e binding integral, geração/freshness, paridade, compatibilidade durável, migração/backup, segurança, browser e consumidores. O pacote explicita um hold e quatro gaps adicionais de L4, distinguindo a liberação documental posterior das limitações operacionais contidas nos mesmos registros. A preservação integral dos 102 holds e 40 gaps é uma verificação atribuída, não refeita por mim.

A informação contextual de **96 regressões aprovadas** refere-se ao escopo afetado informado por ROOT. Não comprova manutenção do candidato real nem altera esta avaliação documental. **M0/M1 antigos e M5 mantêm seus estados; nenhum recebe PASS aqui.**

## 5. Sugestão opcional

Um localizador explícito dos registros históricos **O1/O2** facilitaria o aprofundamento a partir da tabela de diagnóstico. Isso não condiciona o aceite, pois as distinções de admissão/retry estão sustentadas pelos inferiores já examinados.

**Resultado: PASS documental do L4 identificado acima**, com CC-2 final e demais obrigações operacionais preservados.
