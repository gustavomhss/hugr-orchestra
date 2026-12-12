No escopo **`orchestra.s1`**, a divisão documentada é: **Schema e Protocol possuem os contratos; Core fornece serviços de aplicação e Server implementa a camada de atendimento; SDK Next compõe Client, Core e Server. O Client não pode importar Core nem Server em runtime.** Essa conclusão se limita às declarações e observações estáticas servidas nesta avaliação isolada. [Fontes: `s1.api.boundaries`, **call-001**; `s1.api.sdk-composition`, **call-002**.]

### Responsabilidade de cada pacote

| Responsabilidade | Pacote responsável | O que a evidência permite afirmar |
|---|---|---|
| Contratos de dados compartilhados | **`@orchestra/schema`** | Possui os schemas e DTOs compartilhados. A orientação de manutenção exige dados públicos compatíveis com navegador, identidade canônica dos schemas e efeitos de runtime pertencentes ao domínio. A existência de um schema não atribui a Schema a implementação de um serviço. **[call-001 — `s1.api.boundaries`]** |
| Contratos da API e transporte | **`@orchestra/protocol`** | Declara grupos `HttpApi`, erros e tags de middleware de transporte, usando Schema e Effect. A definição da API inspecionada não exige um serviço concreto de Core. **[call-001 — `s1.api.boundaries`]** |
| Serviços de aplicação | **Core** | Fornece os serviços que a composição do SDK conecta às rotas de Server. O material lido não demonstra a implementação interna completa de cada serviço. **[call-002 — `s1.api.sdk-composition`]** |
| Implementação do atendimento da API | **`@orchestra/server`** | Fornece handlers e middlewares de runtime, além das tags concretas usadas na composição da API. Depende, entre outros pacotes, de Core, Protocol e Schema. **[call-001 — `s1.api.boundaries`]** |
| Projeções para consumo da API | **`@orchestra/client`** | Depende de Schema e Protocol e oferece projeções Promise e Effect, com diferenças de decodificação e requisitos de runtime. **[call-001 — `s1.api.boundaries`]** |
| Composição integrada | **`@orchestra/sdk-next`** | Pode compor Client, Core e Server. O construtor observado conecta rotas de Server a serviços de Core e fornece um transporte local usado pelo Client. Essa composição reutiliza Server; a observação estática não comprova uma execução bem-sucedida. **[call-001 — `s1.api.boundaries`; call-002 — `s1.api.sdk-composition`]** |

A separação aparece também no ponto de montagem do contrato: Protocol expõe `makeDefaultApi` com identidades de middleware fornecidas pelo chamador; Client constrói `ClientApi` com tags locais; Server fornece as tags concretas correspondentes. Isso permite compartilhar a definição da API preservando as responsabilidades de implementação. **[call-001 — `s1.api.boundaries`]**

### Imports proibidos no Client

A proibição atribuída ao **`AGENTS.md` raiz** é especificamente de **imports de runtime de Core ou Server pelo Client**:

- `@orchestra/client` → **`@orchestra/core`**: proibido em runtime.
- `@orchestra/client` → **`@orchestra/server`**: proibido em runtime.

A composição desses pacotes é permitida em **SDK Next**. Os manifestos e imports dos pontos de entrada inspecionados sustentam essa separação no recorte observado. **[call-001 — `s1.api.boundaries`]**

### Limites da conclusão e registro da consulta

As respostas vieram com **`evaluation.phase: "evaluation"`**, dentro de uma **avaliação isolada**. A autoridade documental registra **`PAIRED_DOCUMENTARY_PASS_21_CRITERIA_ONLY`**, enquanto a proveniência mantém **`NOT_BOUND_NOT_ADMITTED`**. Esses rótulos não demonstram ativação em produção, aprovação de todos os demais critérios ou execução do produto.

A evidência é suficiente para responder à divisão de responsabilidades e à proibição declarada. **Faltam o grafo transitivo completo de imports e resultados efetivos de testes de fronteira, typecheck, build ou bundler para afirmar que a restrição está integralmente cumprida no produto.** Os recibos registram `product_tests: "NOT_RUN"`. Não foi realizada alteração de código, execução de serviços ou mudança de política; a resposta descreve a arquitetura documentada. **[call-001; call-002]**

Usei somente **`collaboration.send_message`** para solicitar as duas leituras a `/root` e **`collaboration.wait_agent`** para aguardar as respostas. Recebi os corpos e recibos em partes literais pelo transportador, com encerramento explícito `FIM`. Em **call-002**, o transportador declarou um erro de transcrição na primeira parte — duplicação de `b/` em um caminho de evidência — e reenviou a parte completa corrigida. Considerei essa substituição, as demais partes e o recibo recebido. Foram **2 leituras, nenhuma consulta de índice e 11.015 bytes de corpos**, conforme o recibo final.
