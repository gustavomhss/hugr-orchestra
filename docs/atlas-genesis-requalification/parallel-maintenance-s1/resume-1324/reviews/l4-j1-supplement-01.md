## J1 — complemento independente ao parecer L4

**Mantenho o PASS documental** de `s1.subslice04.maintenance` para o corpo inalterado acrescido do suplemento 01. Não identifiquei achado obrigatório novo.

O corpo permanece com SHA-256 declarado `05ea1ceb9843d7892c76255cb268728d5e042a18f5209b75a3796a9e01226537`. Li integralmente o suplemento transmitido, identificado por ROOT como **10.682 bytes**, SHA-256 `93d435bb6828fafe11ca12f5f1ab8194332852c9971565e7d85877f5372fa4a2`. Não calculei esses hashes nem atesto a recuperação dos arquivos ou as fatias conferidas por ROOT.

### 1. Suporte das portas de consulta

Os excertos sustentam estaticamente as orientações do §1:

- `maintenance`, `component` e `flow` pertencem a `OwnershipNeed`.
- `index` recebe `scope` e `need`; `read` recebe `OwnershipQuery`.
- A validação exige **exatamente um seletor entre `key` e `need`** e `maxBytes` inteiro seguro positivo.
- A composição expõe `ownership: createOwnershipAccess(...)` e passa pelo controle de avaliação.
- No ramo apresentado, conteúdo acima de `maxBytes` produz **HOLD**, sem devolver fragmento parcial.

Esse último ponto não contradiz a orientação do L4 sobre conteúdo truncado: ela não afirma que `ownership.read` devolva fragmentos. Seu tratamento de conteúdo incompleto continua subordinado à regra de não considerar evidência parcial como suficiente e aplicar HOLD quando faltar o necessário.

A comparação R→S preserva as assinaturas mostradas, mas contém mudanças internas de seleção e fechamento requerido. Portanto, o suplemento sustenta a forma da porta e os guardas apresentados, **sem provar igualdade integral de comportamento entre versões**, disponibilidade da composição, política, store, projeção ou manifesto do candidato.

### 2. Suporte dos limites públicos

Confrontei os grupos de IDs e limites transcritos com o procedimento. Eles correspondem aos valores do L4:

| Casos | Index / reads / bytes de corpos |
|---|---|
| O3, P1, V1, F1, A1, M1, M2 | 2 / 6 / 80.000 |
| D01–D09 e D11–D13 | 2 / 3 / 30.000 |
| D10 | 2 / 3 / 100.000 |
| O1 | 1 / 2 / 24.000 |
| O2 | 2 / 4 / 60.000 |

O suporte permanece limitado aos **contratos congelados dos casos**. Não demonstra consumo observado, cumprimento dos tetos ou novos limites universais do runtime.

### 3. Disposição dos 21 critérios e limites

A matriz do meu parecer **Maintenance L4 R1 permanece inalterada: 20 critérios com PASS local e CC-2 com HOLD final**. O suplemento acrescenta suporte específico sobretudo a GO-A3, QS-1, QS-4 e QS-6, sem alterar o alcance do aceite.

Não houve consulta Atlas, manutenção, geração, teste ou validação operacional por mim. Binding, leitores reais, consumidores, publicação e demais holds permanecem abertos. M0/M1 antigos e M5 conservam seus estados.

**Decisão final para corpo + suplemento: PASS documental.** Nenhuma correção obrigatória ou solicitação adicional de evidência para este gate.
