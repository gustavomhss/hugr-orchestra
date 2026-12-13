# Parecer independente J2 — Integrated Impact L3

**Decisão: REQUEST_EVIDENCE**, com um pedido documental estreito. A integração está substancialmente consistente com os predecessores examinados, mas falta suporte identificável para uma afirmação concreta sobre o comportamento de `check:generated`. Não identifico, neste momento, falsidade demonstrada nem necessidade de execução para resolver a pendência.

Este parecer não altera os PASS documentais anteriores de Core e LocalContracts. **Ainda não concedo PASS ao novo L3.**

## 1. Material efetivamente recebido

Li as **cinco partes literais**, na ordem indicada, incluindo:

- Corpo completo de `s1.subslice04.integrated-impact`.
- Lista dos nove predecessores e respectivos escopos.
- Oito patches novos sobre o preparado 110.
- Disposição das mudanças dos predecessores e excertos API.
- Norma pública §3, limites preservados e estado operacional atribuído a ROOT.

Não identifiquei parte faltante ou truncamento nas junções. **Não atesto os bytes do transporte nem calculei hashes nesta onda.** As identidades abaixo são as declaradas pelo remetente:

| Objeto | Bytes declarados | SHA-256 declarado |
|---|---:|---|
| Pacote L3 | 44.333 | `13b4619356f8c3b409d054de314989322e9a2a3f2a164708cbcf1c3cf83554a3` |
| Corpo L3 | 20.908 | `a2b26dedb72045d63640535da24ad71438b44fd475079e902c6ddb1a7ca7756d` |

Reutilizei o conteúdo dos pacotes Core e LocalContracts efetivamente lidos nas ondas anteriores, com as identidades já calculadas e registradas nos respectivos pareceres. Não abri arquivos novos, não executei ferramentas, produto ou testes e não consultei oracle, outro juiz ou resultados privados.

Mantive C, R e protocolo conforme declarados. O run `49061440384` e os estados M0/M1/M5 são informação atribuída a ROOT, sem verificação operacional minha.

## 2. Pendência obrigatória para concluir o julgamento

### J2-L3-E1 — suporte de `check:generated`

**Localização:** corpo L3, seção “Da mudança pública às fronteiras afetadas”, parágrafo sobre Promise/Effect e regeneração.

**Afirmação:** “`check:generated` executa geração e diff”.

Os materiais examinados sustentam a obrigação de executar `bun run generate` em `packages/client`, a proibição de editar gerados manualmente e a distinção entre geração, freshness e testes. Contudo, **os trechos entregues não apresentam a definição ou o relato inferior exato que estabelece o comportamento de `check:generated`**. Essa afirmação acrescenta uma orientação operacional específica ao fluxo de manutenção; não decorre apenas da regra geral de regeneração.

**Evidência pedida:** fornecer um trecho público literal do predecessor exato `s1.api.codegen`, SHA-256 `88db9579af94374261366439d059533119ac9f03bcb122f1a1e0164f7a87f743`, que sustente esse comando e comportamento, com sua localização e enquadramento temporal. Se a afirmação depender de uma definição de receita, basta o trecho pertinente e seu vínculo ao L1, no pin correspondente à frase.

**Não peço execução, logs, CI, leitura integral de outro subsistema ou nova qualificação de runtime.** Se não houver suporte para a afirmação, o sucessor deve retirá-la ou corrigi-la, preservando o original e a identidade da correção.

Essa é a única pendência obrigatória identificada para este gate.

## 3. Fundamentação sobre o restante da composição

### Relações e propagação

A distinção entre input de fonte/receita, dependência de construção e navegação é clara e útil. O texto não transforma o grafo de imports em grafo de conhecimento nem todos os links em dependências que propagam invalidação.

A regra de parada considera o resultado validado visível ao consumidor — corpo, autoridade, validade, gaps e evidência pertinente — e separa esse resultado de versões de input e recibos. Isso corresponde à norma §3 transcrita.

**EX-L3-01** demonstra adequadamente a necessidade de propagação quando a validade e o gap mudam, apesar de prosa idêntica. **EX-L3-02** delimita a parada a uma revalidação que conserva todos os componentes relevantes, incluindo a ressalva de que uma receita incorporada à evidência visível pode impedir a parada. Ambos permanecem cenários normativos, sem aparência de teste executado.

### Integração API/Core

Os contratos históricos de admissão, retry, promoção, execução local e persistência são coerentes com os corpos Core já examinados. A composição distingue recibo de admissão, mensagem visível e tentativa do provider; diferencia replay owner de ownership de execução; e preserva as limitações de seals e de `persist:false`.

Os deltas atuais não são usados para transportar indiscriminadamente o comportamento histórico ao baseline C. O texto mantém explícitas as comparações incompletas da fachada e do runner, a delegação ao host, as mudanças de coordenação e as lacunas de EventOrder, migração, recuperação e consumidores.

**Localizações:** “Contratos API/Core integrados na produção histórica” e suas três subseções; P06 e P08.

### Autoridade e handoff

Os patches reconciliam o release documental dos inferiores sem convertê-lo em binding nativo ou aceite deste L3. As chaves dos nove predecessores permanecem estáveis; a distinção entre seus estados é preservada.

A orientação de começar pelo L2 e abrir apenas o L1 pertinente atende à consulta proporcional. Os holds transitivos, os claims retirados e a exigência de complemento inferior antes de um novo claim continuam explícitos.

A preservação de 101 identidades de hold e 36 gaps históricos é **informação de preservação atribuída ao pacote**, não conferência minha de todos os registros originais.

## 4. Matriz dos 21 critérios

**PASS local** abaixo registra os aspectos documentalmente satisfeitos; não supera a decisão geral REQUEST_EVIDENCE. **HOLD superior** permanece fora do alcance de fechamento desta onda.

| Critério | Avaliação | Evidência ou pendência |
|---|---|---|
| **GO-A1** | PASS local | Mapa integrado relaciona mudança, contratos, responsáveis, consequências e manutenção. |
| **GO-A2** | PASS local | Nove predecessores identificados; composição cumulativa e releases delimitados. |
| **GO-A3** | PASS local | Consulta proporcional, navegação limitada e complemento inferior quando necessário. |
| **GO-A4** | PASS local | Regra de propagação e exemplos EX-L3-01/02 distinguem resultado canônico e recibos. |
| **GO-A5** | PASS local | Histórico, baseline, release documental, binding e leitura atual são separados. |
| **GO-A6** | PASS local | Reúso e patches delimitados; preservação mecânica não apresentada como julgamento semântico. |
| **GO-A7** | PASS local | Não propõe novo store, protocolo ou plataforma de publicação. |
| **QS-1** | **REQUEST_EVIDENCE** | J2-L3-E1: falta suporte localizado para `check:generated` executar geração e diff. |
| **QS-2** | PASS local | Fluxo de impacto e handoff acionáveis; pendência específica registrada separadamente. |
| **QS-3** | PASS local | Oito patches tratam autoridade e distinção normativa sem mecanismos novos. |
| **QS-4** | PASS local | Direção de dependências, autoria de gerados e optional/defaults preservados. |
| **QS-5** | **REQUEST_EVIDENCE** | Suporte estático de J2-L3-E1 necessário; nenhuma execução exigida para resolvê-lo. |
| **QS-6** | PASS local | Escopo finito, reúso de inferiores e limites econômicos/operacionais preservados. |
| **CC-1** | PASS local | Unidade e nove dependências reconciliadas; nenhum censo completo alegado. |
| **CC-2** | HOLD superior | L4, consumidores e portas reais não demonstrados nem aprovados. |
| **CC-3** | PASS local | Relações, comportamento, impacto e contratos explicados substantivamente. |
| **CC-7** | PASS local | Gerados, compatibilidade, orientação e obrigações históricas têm disposição explícita. |
| **GO-I1** | PASS local | Histórico e preparado preservados; sucessor e patches têm identidade própria. |
| **GO-I2** | PASS local | Intenção, observação histórica, deltas atuais e lacunas permanecem distintos. |
| **GO-I7** | PASS local | Fonte importada tratada como dado; nenhuma ação governada ou oracle utilizado. |
| **GO-I8** | PASS local | Hashes e estrutura não bastam para concluir suficiência, runtime ou aceite global. |

## 5. Sugestões opcionais e limites preservados

**Sugestão opcional:** esclarecer os rótulos históricos “O1/O2”. Não lhes atribuí força probatória adicional: a distinção substantiva de identidade/retry já encontra suporte nos corpos Core examinados. Expandir esses rótulos ajudaria a navegação, sem exigir acesso a material reservado.

Continuam abertos L4, leitura atual por manifesto aceito, binding real, geração/freshness, consumidores, manutenção e compatibilidade operacional. As falhas informadas de M0/M1 e o estado unmet de M5 não foram convertidos em PASS. Nenhuma obrigação superior ou final foi removida.

**Próximo passo deste julgamento:** receber somente o suporte público de J2-L3-E1, ou a correção correspondente do candidato, e concluir a avaliação com os mesmos critérios.
