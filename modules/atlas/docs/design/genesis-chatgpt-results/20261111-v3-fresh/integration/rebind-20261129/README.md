# Genesis ROOT · novo binding da S4 e custódia da S5

**S4 fechada no Atlas isolado. União verificada nos cinco escopos. Aceite global segue bloqueado no G1.**

Dois pareceres independentes de Terra via OAuth aprovaram o binding exato dos 15 artefatos da S4 após a troca do driver para a versão usada pela S5. Os 15 resultados e os PASS semânticos originais foram preservados. As duas chamadas passaram pelo ledger, foram liquidadas e tiveram zero retries. Os pareceres originais deste delta usaram o campo `mandatory_findings` para enumerar verificações afirmativas e delimitar o escopo aprovado. Ambos dão PASS explícito nos 15 vínculos e 11 critérios do contrato de binding. [Aprovação do runtime](root-s4-binding/approval.json) · [Recibos das duas chamadas](new-s4-review-usage.json)

O Atlas publicou o novo manifesto pelo caminho governado e leu **15/15 corpos e 7/7 raízes**. Num controle isolado, restaurar o driver antigo fez a leitura atual da S4 recusar o input alterado. A leitura histórica continuou identificada como histórica, a S5 respondeu no manifesto já aprovado em um processo separado e a leitura atual da S4 voltou ao mesmo recibo assim que o driver correto foi reposto. As duas projeções permaneceram estáveis durante esse controle. [Publicação e readback](s4-rebound-readback.json)

A conferência da união usou os recibos e os manifestos publicados dos cinco escopos. Foram verificados **190 artefatos, 8.435 chaves de input observadas e zero conflitos de versão**, com dependências de build e navegação conferidas dentro dos escopos. As 13 respostas de leitura da S2 foram verificadas diretamente no ZIP original de Actions. Os **39 PASS locais de consumo** foram reaproveitados. A união ainda precisa de prova de rebuild e ativação no mesmo candidato, CI do candidato e aceite global nos gates restantes. [Conferência da união](union-check.json)

Recuperei **3/3 recibos originais da S5** no ledger e conferi os hashes das respostas originais. **0/3 puderam ser liquidados**. Um envio tem terminal `response.failed` por `context_length_exceeded` e registro de liberação do slot, com uso ausente. Dois envios receberam `HTTP 400 Bad Request`; os bytes preservados não contêm terminal confirmado nem usage. As três reservas foram preservadas no ledger. As lacunas históricas de S2/S3 continuam com as disposições originais. [Reconciliação por tentativa](s5-original-receipts.json)

Só houve chamadas novas para os dois pareceres da S4. A S5 teve zero reenvios e zero alterações no ledger. Sem merge, disparo de Actions ou ativação de produção.
