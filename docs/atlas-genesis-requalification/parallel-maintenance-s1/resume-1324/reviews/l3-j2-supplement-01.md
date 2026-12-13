# Parecer complementar J2 — encerramento do L3

**Decisão: PASS documental** para `s1.subslice04.integrated-impact`, corpo de **20.908 bytes**, SHA-256 declarado `a2b26dedb72045d63640535da24ad71438b44fd475079e902c6ddb1a7ca7756d`.

**J2-L3-E1 está resolvido.** O complemento fornece exatamente o suporte estático solicitado. O corpo permanece inalterado e nenhum critério foi reduzido.

O **REQUEST_EVIDENCE original permanece como registro da avaliação anterior**. Este parecer registra seu encerramento posterior, após a entrega da evidência faltante.

## 1. Evidência nova efetivamente examinada

Li o complemento literal encaminhado por ROOT, sem abrir arquivos ou executar ferramentas. Examinei:

- A identificação temporal de `s1.api.codegen`, distinguindo o pin histórico do baseline C.
- O parágrafo da seção **“Regeneration authority”**, que atribui a `packages/client/package.json` a definição de `generate` e de `check:generated`.
- Os dois valores literais de `scripts` de `package.json` no baseline C.
- A ressalva de que execução, sucesso, freshness e consumidores não foram demonstrados.

As identidades do predecessor, de `package.json` e do complemento são **conferências atribuídas a ROOT**, não hashes calculados por mim. Não atesto o transporte ou a recuperação.

### Resolução de J2-L3-E1

O predecessor exato `s1.api.codegen`, identificado pelo SHA-256 `88db9579af94374261366439d059533119ac9f03bcb122f1a1e0164f7a87f743`, declara que `check:generated` combina geração com verificação de diff dos dois diretórios de gerados.

A corroboração fornecida mostra a configuração:

```json
"generate": "bun run script/build.ts",
"check:generated": "bun run generate && git diff --exit-code -- src/generated src/generated-effect"
```

Isso sustenta a afirmação do L3 de que **o comando configurado executa geração e diff**, dentro do enquadramento estático do documento. A fonte identificada é [packages/client/package.json no baseline C](https://github.com/gustavomhss/hugr-orchestra/blob/96f273df8a5896e6aef0343b60d5a424ba5e2f66/packages/client/package.json); examinei seu trecho encaminhado, sem abrir o endereço.

O `pending` no cabeçalho preservado do L1 registra seu estado de produção. Não o interpreto como revogação dos vínculos posteriores informados, nem como aceite operacional. O suporte recebido encerra a lacuna documental sem provar que qualquer comando tenha sido executado com sucesso.

## 2. Decisão consolidada

O L3 integra adequadamente:

- As fronteiras de Schema, Protocol, Server, Client, SDK e geração.
- As diferenças entre input, dependência de construção e navegação.
- A propagação baseada no resultado validado visível ao consumidor.
- Os contratos históricos API/Core e seus deltas atuais delimitados.
- O handoff proporcional e a necessidade de complemento inferior para novos claims.

Os exemplos EX-L3-01 e EX-L3-02 aplicam a norma de propagação sem se apresentar como testes executados. A composição conserva os holds de fachada, runner, PTY, persistência, recuperação, gerados e consumidores.

Com J2-L3-E1 resolvido, **não resta achado obrigatório contra este corpo no gate documental L3**.

## 3. Matriz final dos 21 critérios

**PASS local** significa suficiência documental desta unidade. **HOLD superior** preserva exigências que este parecer não encerra.

| Critério | Decisão final | Fundamento |
|---|---|---|
| **GO-A1** | PASS local | Mapa integrado explica contratos, responsáveis, impactos e manutenção. |
| **GO-A2** | PASS local | Construção cumulativa sobre nove predecessores identificados. |
| **GO-A3** | PASS local | Consulta proporcional e aprofundamento orientado por necessidade. |
| **GO-A4** | PASS local | Regra de propagação e exemplos distinguem resultado canônico e recibos. |
| **GO-A5** | PASS local | Histórico, baseline, autoridade documental, binding e leitura atual permanecem separados. |
| **GO-A6** | PASS local | Reúso e patches delimitados; conferência mecânica separada da interpretação. |
| **GO-A7** | PASS local | Não introduz plataforma, store ou protocolo paralelo. |
| **QS-1** | **PASS local** | J2-L3-E1 encerrado pelo trecho exato do L1 e pela configuração de `package.json`. |
| **QS-2** | PASS local | Impacto e handoff acionáveis, com limites explícitos. |
| **QS-3** | PASS local | Alterações restritas à reconciliação necessária da composição. |
| **QS-4** | PASS local | Fronteiras arquiteturais, geração oficial e optional/defaults preservados. |
| **QS-5** | **PASS local** | Suporte estático agora suficiente; nenhuma execução inferida. |
| **QS-6** | PASS local | Escopo finito, reúso dos inferiores e lacunas reportadas honestamente. |
| **CC-1** | PASS local | Unidade e dependências reconciliadas, sem alegação de censo completo. |
| **CC-2** | **HOLD superior** | L4, consumidores, portas reais e cadeia completa ainda exigem seus próprios gates. |
| **CC-3** | PASS local | Relações, comportamento, decisões e impactos explicados substantivamente. |
| **CC-7** | PASS local | Gerados, compatibilidade, orientação e obrigações históricas têm disposição explícita. |
| **GO-I1** | PASS local | Histórico e preparado preservados; pedido de evidência e encerramento permanecem distintos. |
| **GO-I2** | PASS local | Intenção, observação histórica, delta atual e lacunas continuam distinguíveis. |
| **GO-I7** | PASS local | Material importado tratado como dado; sem execução ou oracle. |
| **GO-I8** | PASS local | Aceite semântico delimitado, sem conclusão operacional baseada em hashes. |

## 4. Obrigações e sugestões remanescentes

**Achados obrigatórios deste julgamento: nenhum aberto.**

Permanecem os requisitos de L4, manifesto aceito para leitura atual, binding real, geração/freshness, consumidores, manutenção, compatibilidade operacional e conclusão global. Os estados informados de M0/M1 e M5 não foram alterados por esta avaliação. O PASS documental não certifica os caminhos atuais ainda incompletamente examinados.

A sugestão de esclarecer os rótulos históricos **O1/O2** continua opcional. Não lhes atribuí prova adicional; os contratos substantivos correspondentes já estão sustentados pelos corpos Core examinados.

**Encerramento J2:** conteúdo documental exato do L3 aceito, preservados todos os limites acima.
