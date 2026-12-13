# Parecer complementar J2 — encerramento do L4 R1

**Decisão final: PASS documental** para `s1.subslice04.maintenance`, corpo de **15.964 bytes**, SHA-256 declarado `05ea1ceb9843d7892c76255cb268728d5e042a18f5209b75a3796a9e01226537`.

**J2-L4-E1 e J2-L4-E2 estão resolvidos separadamente pelo suplemento 01.** O corpo e os critérios permanecem inalterados. Não resta achado obrigatório contra este L4 no gate documental.

O **REQUEST_EVIDENCE original permanece preservado** como registro da avaliação anterior. Este complemento registra a decisão posterior à apresentação dos suportes faltantes.

## 1. Material efetivamente examinado

Li o suplemento literal recebido por mensagem, identificado por ROOT como:

| Objeto | Bytes declarados | SHA-256 declarado |
|---|---:|---|
| Suplemento L4 01 | 10.682 | `93d435bb6828fafe11ca12f5f1ab8194332852c9971565e7d85877f5372fa4a2` |
| Pacote L4 original, inalterado | 43.892 | `aa94fb2acfc0e53064bfb2777d538557033e42ed0d07625b9faf44ae7205003f` |

Examinei os tipos, assinaturas, vínculos de composição, guardas de seleção/limite e os 22 pares de IDs/limites públicos transcritos.

**Não calculei hashes nem atesto o transporte ou as capturas.** A conferência das 44 fatias literais, as identidades dos arquivos e a recuperação do contrato são verificações atribuídas a ROOT. Não utilizei ferramentas, abri arquivos, executei produto ou consultei oracle ou outro juiz.

## 2. Disposição de J2-L4-E1 — RESOLVIDO

O suplemento fornece o contrato estático necessário para sustentar as instruções de consulta do §1.

**Localizações recebidas:** `knowledge/src/ownership/types.ts` — `OwnershipNeed` e `OwnershipQuery`; `adapter-io/src/ownership-access.ts` — métodos `read` e `index`; composição em `compose-runtime.ts`/`compose.ts`; guardas em `knowledge/src/ownership/read.ts`.

Os trechos estabelecem:

- `index(scope: string, need: OwnershipNeed)`.
- `read(query: OwnershipQuery)`, com `scope`, `key` ou `need` e `maxBytes`.
- Seleção por **exatamente um** entre `key` e `need`, com recusa de ambos presentes ou ambos ausentes.
- `maxBytes` como inteiro seguro positivo e comparação entre o escopo solicitado e o manifesto.
- Excesso de tamanho tratado como **HOLD**, sem retorno parcial no trecho apresentado.
- Composição do objeto `ownership` pelo runtime, seguida da aplicação das restrições de avaliação.

Isso sustenta a forma de consulta prescrita pelo L4. A declaração não demonstra disponibilidade de política, store, projeção ou manifesto para o candidato — precisamente as precondições que o procedimento mantém abertas.

O suporte distingue corretamente R do sucessor S: assinaturas e guardas apresentados permanecem iguais, enquanto mudanças internas são explicitadas. **Não infiro igualdade integral das implementações, adoção do sucessor ou sucesso do leitor real.**

A orientação do L4 sobre eventual truncamento continua sendo uma precaução condicional; não a interpreto como descrição de um retorno parcial produzido pelo guarda de `maxBytes`.

## 3. Disposição de J2-L4-E2 — RESOLVIDO

Os fragmentos do contrato público identificado pelo SHA-256 `7dcc9df0003b99722b18538fab1e45adb3ac60e6697397677200feddce40909e` fornecem os IDs e limites pedidos.

Comparei os agrupamentos do L4 com os 22 pares recebidos. Eles correspondem:

| Casos | Index | Reads | Bytes de corpos |
|---|---:|---:|---:|
| O3, P1, V1, F1, A1, M1 e M2 | 2 | 6 | 80.000 |
| D01–D09 e D11–D13 | 2 | 3 | 30.000 |
| D10 | 2 | 3 | 100.000 |
| O1 | 1 | 2 | 24.000 |
| O2 | 2 | 4 | 60.000 |

O complemento confirma a correspondência documental dos limites, **sem redefinir o orçamento**. Esses números permanecem tetos dos casos congelados; não são medições de consumo nem limites universais do runtime.

Nenhuma pergunta reservada ou resposta esperada foi necessária para encerrar a pendência.

## 4. Matriz consolidada dos 21 critérios

**PASS local** significa suficiência documental desta unidade. **HOLD superior** preserva obrigações não encerradas por este parecer.

| Critério | Decisão final | Fundamento |
|---|---|---|
| **GO-A1** | PASS local | Procedimento cobre consulta, autoridade, mudança, verificação, propagação e diagnóstico. |
| **GO-A2** | PASS local | Construção cumulativa sobre sete inferiores identificados e liberados no escopo informado. |
| **GO-A3** | **PASS local** | E1/E2 sustentam portas, seletores e limites para consulta proporcional. |
| **GO-A4** | PASS local | Resultado canônico, reúso de independentes e HOLD de impacto incompleto preservados. |
| **GO-A5** | PASS local | Aceite documental, manifesto atual, binding e operação permanecem separados. |
| **GO-A6** | PASS local | Reúso e patches delimitados; preservação mecânica não substitui interpretação. |
| **GO-A7** | PASS local | Utiliza portas e comandos existentes, sem plataforma, store ou CLI paralelo. |
| **QS-1** | **PASS local** | Suplemento resolve o suporte das instruções e números do §1. |
| **QS-2** | **PASS local** | Consulta, manutenção e diagnóstico têm orientação acionável com limites explícitos. |
| **QS-3** | PASS local | Alterações restritas à reconciliação necessária e às normas herdadas. |
| **QS-4** | PASS local | Fronteiras, tipos canônicos, geração oficial e gates normativos preservados. |
| **QS-5** | **PASS local** | Suporte estático suficiente; nenhuma execução ou freshness inferida. |
| **QS-6** | **PASS local** | Tetos confirmados, sem reset; reúso e métricas desconhecidas tratados honestamente. |
| **CC-1** | PASS local | Unidade, sete dependências e disposições locais reconciliadas. |
| **CC-2** | **HOLD superior** | Portas reais, consumidores, manutenção e fechamento completo continuam exigindo seus gates. |
| **CC-3** | PASS local | Relações, decisões e consequências API/Core explicadas substantivamente. |
| **CC-7** | PASS local | Gerados, compatibilidade, histórico e obrigações pendentes têm disposição explícita. |
| **GO-I1** | PASS local | Histórico, candidato, pedido de evidência e encerramento permanecem registros distintos. |
| **GO-I2** | PASS local | Norma, contrato histórico, delta atual e operação continuam distinguíveis. |
| **GO-I7** | PASS local | Material público tratado como dado; nenhuma execução, oracle ou consulta a outro parecer. |
| **GO-I8** | PASS local | Julgamento semântico delimitado, sem aceite operacional por hashes ou estrutura. |

## 5. Obrigações e sugestões remanescentes

**Achados obrigatórios locais: nenhum aberto.**

Permanecem os holds de fonte parcial, observer/binding, geração/freshness, durabilidade, replay, migração, recuperação, segurança, browser, consumidores e manutenção. O contexto dos 96 testes de regressão não transforma a manutenção do candidato em PASS. M0/M1 antigos e M5 mantêm seus estados.

Como melhoria opcional, o procedimento pode explicitar futuramente “exatamente um seletor” e “inteiro seguro positivo”, além de apresentar os tetos em tabela. O suporte recebido permite compreender essas restrições; essa alteração editorial não é condição do aceite atual.

**Encerramento J2:** conteúdo documental exato do L4 R1 aceito, com E1/E2 resolvidos e todos os limites operacionais e superiores preservados.
