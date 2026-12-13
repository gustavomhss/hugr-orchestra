# Parecer independente J2 — Maintenance L4 R1

**Decisão: REQUEST_EVIDENCE.** O procedimento está substancialmente consistente com os inferiores examinados e preserva os limites operacionais. Faltam dois suportes documentais pontuais para concluir a avaliação das instruções de consulta: **o contrato das portas `ownership.index/read` e os limites públicos por caso**.

Não identifiquei falsidade demonstrada. Os pedidos abaixo não exigem execução, acesso ao oracle ou requalificação integral do runtime.

## 1. Material efetivamente examinado

Li as **cinco partes literais**, na ordem recebida, incluindo:

- Corpo completo de `s1.subslice04.maintenance`.
- Sete predecessores, releases atribuídos e reconciliação das diferenças.
- Oito patches novos sobre o preparado 113.
- Complemento de `check:generated`.
- Excertos normativos de `AGENTS.md`.
- Hold e quatro gaps adicionais, além da disposição dos limites herdados.

Não identifiquei falta de parte ou truncamento nas junções. Reutilizei os inferiores efetivamente examinados nas ondas anteriores, incluindo o L3 e seu complemento Codegen.

| Objeto | Bytes declarados | SHA-256 declarado |
|---|---:|---|
| Pacote L4 | 43.892 | `aa94fb2acfc0e53064bfb2777d538557033e42ed0d07625b9faf44ae7205003f` |
| Corpo L4 R1 | 15.964 | `05ea1ceb9843d7892c76255cb268728d5e042a18f5209b75a3796a9e01226537` |

Essas identidades e a conferência das 27 referências são **atestação atribuída a ROOT**. Não calculei hashes, abri arquivos ou usei ferramentas nesta onda.

O contexto dos 96 testes aprovados foi recebido fora do payload e não fundamenta aceite de manutenção do candidato. M0/M1 antigos e M5 conservam os estados informados.

## 2. Evidência obrigatória pedida

### J2-L4-E1 — contrato estático das portas de consulta

**Localização:** §1, “Consultar pouco, pela porta real”, nas instruções para usar `ownership.index` e `ownership.read`, com `scope`, seleção por `key` ou `need` e `maxBytes`.

O corpo fornece instruções concretas de invocação. Os inferiores examinados sustentam a necessidade de leitura governada, manifesto aceito, versões exatas e consulta limitada; **não apresentam a definição pertinente dessas portas e dos parâmetros usados pelo procedimento**.

A afirmação de que a porta pode estar indisponível trata uma precondição operacional. Ela não substitui o suporte documental da forma de consulta prescrita.

**Complemento mínimo:** trecho público do contrato ou da definição estática aplicável que identifique:

- `ownership.index` e o uso de `scope` para localizar as entradas pertinentes.
- `ownership.read`, seleção por `key` ou `need` e o parâmetro `maxBytes`.
- A identidade/revisão à qual essa orientação pertence.

Basta o trecho público correspondente, com localização e enquadramento temporal. **Não peço uma chamada real, resultado de consumidor ou demonstração de disponibilidade.**

### J2-L4-E2 — limites congelados dos casos públicos

**Localização:** §1, parágrafo que fixa os tetos de O3/P1/V1/F1/A1/M1/M2, D01–D13 e O1/O2.

O pacote identifica o contrato público por SHA-256 e afirma preservar seus limites. Entretanto, **não transcreve os campos pertinentes desse contrato que permitem conferir os números apresentados**. A identificação do contrato e a declaração de preservação não demonstram, por si, essa correspondência.

O limite D11 de **2 index / 3 reads / 30.000 bytes** já apareceu literalmente no pacote LocalContracts. O suporte entregue não permite completar a conferência dos demais agrupamentos.

**Complemento mínimo:** excerto público do contrato `7dcc9df0003b99722b18538fab1e45adb3ac60e6697397677200feddce40909e`, contendo somente os IDs e limites necessários para confirmar:

- O3/P1/V1/F1/A1/M1/M2: **2 / 6 / 80.000**.
- D01–D09 e D12–D13: **2 / 3 / 30.000**.
- D10: **2 / 3 / 100.000**.
- O1: **1 / 2 / 24.000**; O2: **2 / 4 / 60.000**.

Não são solicitadas respostas esperadas, conteúdo reservado ou alteração dos limites. A finalidade é verificar que o procedimento conserva o contrato congelado, sem redefini-lo.

## 3. Fundamentação sobre o restante do L4

### Autoridade e manutenção

O procedimento distingue fonte canônica, declaração HTTP, implementação/delegação, projeção Client e composição Server/SDK. A regra de optional/defaults foi incorporada fielmente, sem transformar orientação normativa em conformidade universal.

P05 melhora materialmente a aplicação do contrato histórico de prompt: mantém a distinção entre identidade de retry, projeção e wake, mas exige qualificação dos callers e regressões antes de uma alegação atual mais ampla.

**Evidência:** §§2–3; P04/P05; inferiores Core, LocalContracts e L3 já examinados.

### Comandos e verificações

A pendência anterior de Codegen está resolvida e não é reaberta. O complemento literal sustenta `check:generated` como geração seguida de diff dos diretórios indicados.

Os trechos de `AGENTS.md` sustentam testes scoped em Actions, cadência da suíte por epic, typecheck no pacote e o comando de guards. O corpo mantém esses comandos como orientação estática, sem alegar execução ou sucesso.

**Evidência:** §3, passos 3–5; complemento Codegen; excertos de AGENTS; P06.

### Propagação e diagnóstico

§4 preserva a comparação do resultado validado visível ao consumidor, distinguindo corpo, autoridade, validade, gaps e evidência de versões de input e recibos. A reutilização de independentes válidos não é apresentada como prova de isolamento ou publicação já executados.

§5 oferece diagnósticos úteis sem certificar continuidade global de SSE, execução a partir de `Admitted`, exclusão distribuída ou efeitos externos exatamente uma vez. Os contratos históricos são enquadrados pelos deltas e holds atuais.

**Evidência:** §§4–5; EX-L3-01/02 do L3; P07/P08 e gaps preservados.

## 4. Matriz dos 21 critérios

**PASS local** registra os aspectos satisfeitos, sem superar a decisão geral REQUEST_EVIDENCE. **HOLD superior** preserva obrigações fora deste fechamento documental.

| Critério | Avaliação | Evidência ou pendência |
|---|---|---|
| **GO-A1** | PASS local | Procedimento cobre autoridade, mudança, verificação, propagação e diagnóstico. |
| **GO-A2** | PASS local | Sete inferiores identificados e composição cumulativa delimitada. |
| **GO-A3** | **REQUEST_EVIDENCE** | E1/E2: confirmar forma de consulta e saldo contratual por caso. |
| **GO-A4** | PASS local | §4 preserva resultado canônico, reúso e HOLD de impacto incompleto. |
| **GO-A5** | PASS local | Aceite documental, manifesto atual, binding e operação permanecem separados. |
| **GO-A6** | PASS local | Preparado e inferiores reutilizados; patches delimitados e preservação atribuída. |
| **GO-A7** | PASS local | Não propõe plataforma, store, ator ou CLI paralelo. |
| **QS-1** | **REQUEST_EVIDENCE** | Falta suporte localizado das instruções e números de §1. |
| **QS-2** | **REQUEST_EVIDENCE** | Confirmar o contrato das portas para concluir a acionabilidade da consulta. |
| **QS-3** | PASS local | Mudanças limitadas à autoridade, normas e aplicação dos limites inferiores. |
| **QS-4** | PASS local | Fronteiras, tipos canônicos, geração e gates normativos preservados. |
| **QS-5** | **REQUEST_EVIDENCE** | E1/E2 requerem suporte estático; nenhuma execução adicional é exigida. |
| **QS-6** | **REQUEST_EVIDENCE** | Reúso adequado; confirmar tetos congelados e ausência de redefinição numérica. |
| **CC-1** | PASS local | Unidade e sete dependências reconciliadas, sem censo atual completo alegado. |
| **CC-2** | HOLD superior | Documentação L4 não demonstra portas reais, consumo, manutenção ou cadeia completa. |
| **CC-3** | PASS local | Relações, decisões e consequências API/Core explicadas substantivamente. |
| **CC-7** | PASS local | Gerados, histórico, compatibilidade e obrigações pendentes têm disposição explícita. |
| **GO-I1** | PASS local | Histórico, preparado e patches preservados por identidades distintas. |
| **GO-I2** | PASS local | Norma, contrato histórico, delta e operação permanecem distinguíveis. |
| **GO-I7** | PASS local | Nenhuma execução, escrita governada, consulta a oracle ou outro juiz. |
| **GO-I8** | PASS local | Hashes e liberações inferiores não determinam automaticamente este julgamento. |

## 5. Limites e sugestões opcionais

**Pendências obrigatórias locais:** somente J2-L4-E1 e J2-L4-E2. Não solicito expansão funcional, novas métricas ou execução.

Continuam abertos os holds de fonte parcial, observer/binding, geração/freshness, durabilidade, migração, recuperação, segurança, browser, consumidores e manutenção. Os claims retirados permanecem retirados. Nenhum estado operacional foi promovido a PASS.

**Sugestão opcional:** apresentar os tetos por caso em tabela facilitaria a consulta. O formato não é condição de aceite; o suporte do contrato correspondente é o objeto de E2.

**Próximo passo:** receber os dois excertos públicos delimitados e concluir o julgamento do mesmo corpo, ou examinar uma correção identificada caso o suporte revele divergência.
