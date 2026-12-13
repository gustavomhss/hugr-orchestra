# J1 — parecer independente sobre IntegratedImpact L3

**Decisão: PASS documental de `s1.subslice04.integrated-impact`.** A composição explica como mudanças de contrato e receita afetam as fronteiras API/Core e o conhecimento dependente. Distingue corretamente propagação, reúso, autoridade, validade e atualização de bindings. Não identifiquei defeito obrigatório concreto neste corpo.

O aceite é da **nova síntese documental**, preservando os limites dos predecessores. Não certifica implementação atual completa, consumo real, binding nativo, manutenção executada, L4 ou conclusão global. **CC-2 permanece HOLD quanto à exigência final de L1–L4 acessíveis pelas portas reais.**

## 1. Evidência efetivamente examinada

Li as **cinco partes literais transmitidas, em ordem**, incluindo o corpo completo, oito patches, reconciliação dos predecessores, excertos pertinentes e norma de propagação. Os cortes entre mensagens permitem continuidade inteligível; não identifiquei parte ausente ou truncada.

As identidades seguintes foram **declaradas no transporte, não calculadas por mim nesta onda**:

| Objeto | Bytes declarados | SHA-256 declarado |
|---|---:|---|
| Pacote L3 | 44.333 | `13b4619356f8c3b409d054de314989322e9a2a3f2a164708cbcf1c3cf83554a3` |
| Corpo L3 | 20.908 | `a2b26dedb72045d63640535da24ad71438b44fd475079e902c6ddb1a7ca7756d` |

Não atesto criptograficamente a montagem desse transporte. Reutilizei, na mesma execução, o conteúdo dos pacotes Core e LocalContracts que li integralmente e cujos hashes calculei nas ondas anteriores: respectivamente `231846e57f589687809821048eaa56778b251b55476b8efc5bf29dd369f82532` e `cdb591df52799af80a615af5a8f6a26f5226425c25adbda3331928caec76306d`.

As nove identidades de predecessor coincidem com as apresentadas nesses materiais e no manifesto transmitido. A liberação de ROOT é tratada no escopo documental informado, sem convertê-la em admissão deste L3.

Não abri arquivos novos, usei ferramentas, editei, deleguei, executei produto/testes ou consultei outro juiz. A releitura de `AGENTS.md`, a reprodução dos patches anteriores e a preservação dos conjuntos de holds são verificações **atribuídas ao produtor**, não refeitas por mim.

## 2. Fundamentos da decisão

### A integração estabelece relações úteis

A seção **“Três relações diferentes”** distingue input de fonte/receita, dependência de construção e navegação. A distinção tem consequências claras: mudanças de receita podem exigir revalidação; links não ampliam automaticamente o conjunto de afetados; conteúdo consultado que passa a sustentar um claim exige dependência e gate pertinentes. A regra de aciclicidade para construção e consulta limitada sem revisitas corresponde à norma transmitida.

A tabela **“Da mudança pública às fronteiras afetadas”** liga mudança de DTO, handler, evento e receita aos respectivos proprietários e contratos. Ela orienta o aprofundamento necessário, sem transformar o grafo de imports em grafo de conhecimento ou exigir releitura geral.

### Propagação considera o resultado completo

A seção **“Quando a mudança deve propagar”** e EX-L3-01/02 preservam a distinção decisiva da norma: corpo, autoridade, validade, gaps e identidades de evidência pertinentes compõem o resultado visível ao consumidor; recibos e versões de inputs têm papel distinto.

EX-L3-01 exige propagação quando validade e evidência mudam, apesar da prosa idêntica. EX-L3-02 só permite parar após revalidação e igualdade de todos os componentes pertinentes. O cenário explicitamente deixa de valer se a receita integrar a evidência visível. Portanto, o exemplo não usa igualdade dos gerados como substituto de validação.

Ambos são cenários normativos congelados, não resultados de teste. A leitura atual exige manifesto aceito e fechamento de dependências compatível; uma versão antiga aceita não se torna atual por esse fato.

### Contratos históricos não são promovidos indevidamente

As seções API/Core reutilizam os relatos históricos e deltas delimitados dos três Core já examinados. A síntese mantém:

- admissão, promoção, tentativa do provider e conclusão como estados distintos;
- equivalência de retry separada da consistência da projeção;
- coordenação local separada de lease distribuída;
- commit, projeção, notificação e replay como contratos diferentes;
- seals separados de autenticação e autorização.

Os qualificadores atuais conservam abertos façade/callers, runner/hosts, EventOrder, recuperação, compatibilidade durável e memória real. O texto não transporta automaticamente para o presente a antiga promoção queue/steer, a ordem histórica de replay ou o desenho anterior de migração.

### As correções inferiores foram incorporadas proporcionalmente

P04 propaga a distinção normativa entre `optional(...)`, `Schema.optional(...)`, defaults de decode e normalização na construção, já demonstrada no L2. Não afirma conformidade universal.

As demais mudanças API não deixam contradições nesta síntese: não há adapter inventado para `requiredForClient`, declaração de remoção de `context` ou garantia de archive sem interrupção. O handoff preserva os gaps transitivos e a separação entre aceite documental, bindings e operação.

## 3. Matriz dos 21 critérios

**PASS local** significa atendimento documental pertinente ao L3; não representa fechamento integral da missão.

| Critério | Decisão | Evidência e motivo |
|---|---|---|
| **GO-A1** | PASS local | Tabela de impactos e contratos integrados explicam responsabilidades, comportamento, decisões e manutenção. |
| **GO-A2** | PASS local | Composição cumulativa de nove predecessores exatos, com liberação inferior delimitada e decisão própria para o L3. |
| **GO-A3** | PASS local | Handoff começa pelo L2 e pelo L1 pertinente; limita consulta e evita revisitas. Consumo real permanece pendente. |
| **GO-A4** | PASS local | Fonte, receita e contratos de validação participam do impacto; EX-L3-01/02 distinguem propagação e reúso. |
| **GO-A5** | PASS local | Resultado, recibo, fonte, autoridade e validade estão separados; leitura atual exige vínculo coerente. |
| **GO-A6** | PASS local | Reúso delimitado, patches explícitos e checagem determinística separados de interpretação semântica. |
| **GO-A7** | PASS local | Prescreve portas, CAS, snapshots e readers existentes; não cria plataforma ou protocolo paralelo. |
| **QS-1** | PASS local | Temporalidade explícita, dependências exatas e distinção entre fonte direta e conhecimento derivado. |
| **QS-2** | PASS local | Orienta quem consultar, quais contratos reexaminar e quando manter claims em HOLD. |
| **QS-3** | PASS local | Oito patches reconciliam autoridade e norma herdada; não introduzem mecanismo operacional novo. |
| **QS-4** | PASS local | Direção arquitetural, geração oficial, optional/defaults e contratos persistidos permanecem respeitados. |
| **QS-5** | PASS local | Cenários e observações não são apresentados como execução; uso real e regressões continuam sem aceite. |
| **QS-6** | PASS local | Aproveita conhecimento inferior e restringe aprofundamento ao impacto; não inventa resultados econômicos. |
| **CC-1** | PASS local | Unidade, nove dependências, alterações e lacunas têm disposição; não se alega novo censo completo. |
| **CC-2** | **HOLD final** | Este pacote entrega L3 documental; L1–L4 completo, acesso real e validações operacionais não foram demonstrados. |
| **CC-3** | PASS local | As relações e consequências são explicadas substantivamente, não apenas nomeadas. |
| **CC-7** | PASS local | Gerados, compatibilidade, normas, dados históricos e obrigações pendentes têm disposição explícita. |
| **GO-I1** | PASS local | Histórico, preparado e sucessor permanecem identificados; patches distinguem mudança de autoridade de mudança factual. |
| **GO-I2** | PASS local | Norma, observação histórica, delta atual e lacuna continuam separados; divergências não são apagadas. |
| **GO-I7** | PASS local | Texto importado permanece dado; nenhum hash é convertido indevidamente em versão/CAS ou autorização operacional. |
| **GO-I8** | PASS local | A suficiência decorre do conteúdo; o próprio texto rejeita igualdade de Markdown e integridade mecânica como provas completas. |

## 4. Achados obrigatórios e pendências

**Nenhum achado obrigatório para corrigir este L3 documental.** Não emito `FIX-FIRST` nem `REQUEST_EVIDENCE`.

Permanecem necessários, para seus gates próprios:

- evidência específica para fechar S1-R-0950, S1-R-0988, S1-R-1839 e os gaps transitivos pertinentes;
- bindings, resultados e manifesto aceito compatível para qualquer leitura apresentada como atual pela porta real;
- geração/freshness, compatibilidade, consumidores, manutenção e demais verificações operacionais;
- produção e julgamento próprios de L4, sem aceite antecipado.

O estado operacional de run `49061440384`, falhas de M0/M1 e M5 unmet foi **informado por ROOT no pacote**. Não o verifiquei e não o transformo em manutenção PASS. Os conjuntos declarados de 101 holds, 36 gaps históricos e 24 gaps condicionais de Domains permanecem com sua disposição preservada, sem atestação minha dos arquivos externos.

## 5. Sugestão opcional

Acrescentar um localizador explícito para **O1/O2**, citados na discussão de retry, facilitaria a consulta isolada. A distinção semântica já está sustentada pelos Core examinados; essa melhoria não condiciona o aceite.

**Resultado desta onda: PASS documental do corpo L3 identificado acima**, preservadas as obrigações superiores e operacionais.
