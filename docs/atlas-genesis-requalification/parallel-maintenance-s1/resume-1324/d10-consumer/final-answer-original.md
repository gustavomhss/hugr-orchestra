## O que declara o contrato do Relay

Segundo a seção **D14 — Relay workflow, hooks and external ledgers** do corpo `s1.subslice04.domains`, o Relay distingue **rascunhos editáveis, publicação imutável, vínculo de execução do workflow, exportação estrutural de hooks e integridade de ledgers**. Esse é o contrato local descrito pela resposta nativa; ele preserva limites explícitos sobre o que ainda exige evidência de implementação ou execução. Fonte: [stdout.json](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-ci-49082257085/response-02/stdout.json), seção D14, campos `bounded_claim` e `conditional_gap`.

O corpo declara especificamente:

- **Hooks:** os matchers contêm código compartilhado efetivo de correspondência. A forma estrutural de uma exportação, por si só, não valida as regras do grafo nem comprova instalação.
- **Protocol:** separa autoria, `check`, `trial` e auditoria externa.
- **Server:** recusa explicitamente o `check` público executável com **HTTP 403, exigindo Maestro**, e coordena os serviços de autoria e instalação do projeto.
- **Ledgers externos:** um ledger íntegro, mas autodeclarado por uma parte externa, permanece **pendente**. A integridade desse registro não o transforma em prova independente.

## O que permanece sem prova

A lacuna condicional de D14 mantém bloqueadas as afirmações que dependam de:

1. **Invariantes do compilador e do armazenamento.**
2. **Equivalência do matching.**
3. **Veracidade das assinaturas.**
4. **Aplicação efetiva dos hooks.**
5. **Execução e recuperação.**
6. **Atomicidade das atualizações entre arquivos, armazenamento e recibos.**

Portanto, a descrição da publicação como imutável, os vínculos e formatos declarados, a presença de código de matching e a coordenação local de serviços não encerram essas obrigações. O próprio texto também esclarece que campos de produto chamados `judge` ou `oracle` **não substituem o oracle desta tarefa**. Não consultei esse oracle.

## Limite desta resposta

A resposta sustenta uma leitura **L1, documental e delimitada** do domínio Relay. O corpo preserva observações históricas e explicita que o inventário de 24 domínios e 190 ocorrências não é um censo atual. Eu li o conteúdo entregue pelas portas públicas; não reli os arquivos-fonte relacionados nem executei o Relay. Assim, o **403** acima é um comportamento local relatado no contrato recebido, sem alegação de que eu o tenha testado em runtime.

Os metadados de avaliação recebidos não são usados aqui como prova de execução, publicação, ativação ou encerramento das lacunas.

## Rastreabilidade da consulta

Encerro sem novas consultas, pois a seção D14 responde diretamente à pergunta e explicita os limites necessários.

**Consumo registrado:** 1 chamada `index`, 1 chamada `read` e **43.669 bytes de corpo**, dentro dos tetos de 2 chamadas `index`, 3 chamadas `read` e 100.000 bytes.

Li integralmente estes quatro arquivos de entrega:

| Consulta | Stdout original | Recibo público |
|---|---|---|
| 1 — `index` | [stdout.json](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-ci-49082257085/response-01/stdout.json) | [receipt.json](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-ci-49082257085/response-01/receipt.json) |
| 2 — `read` | O `stdout.json` da consulta 2, vinculado acima | [receipt.json](sandbox:/workspace/scratch/1324cbe454b9/genesis-resume/d10-ci-49082257085/response-02/receipt.json) |

Uma apresentação de trecho do segundo stdout foi truncada; reli a faixa afetada em trechos menores antes de interpretar a resposta. **Não houve acesso a arquivos fora desses quatro**, nem acesso a rede, repositório, código-fonte, oracle reservado ou arquivos de pareceres citados nos metadados. Não alterei arquivos, não executei o produto e não consultei outros consumidores.

**Ressalva de rastreabilidade:** o enunciado inicial identifica o modo como `intermediate-direct-use`, enquanto ambos os recibos entregues registram `"mode": "deep"`. As entregas não explicam essa diferença; não presumo equivalência entre esses rótulos.
