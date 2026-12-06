# Atlas — jornada da informação à fonte e de volta

**Rodada:** `atlas-knowledge-20261205-r1` · **Tarefa:** K1 · **Estado: cinco originais aprovados; correções qualificadas em Actions Linux.**

**Relatório privado de coordenação; não fornecer a participantes de avaliação cega.**

**Os cinco agentes novos concluíram a jornada e satisfizeram os nove critérios congelados, dentro de oito minutos e sem orientação de navegação ou solução.** A meta prospectiva de pelo menos quatro dos cinco foi atendida na amostra definida. Os cinco ZIPs e primeiros resultados estão preservados na fonte `7305df7f…`; nenhuma correção posterior substitui esses originais. Isso qualifica esta tarefa, corpus e grupo de agentes, sem certificar compreensão humana, WCAG ou usabilidade geral. [J01, J23, J04, J5, M1]

A coleta identificou uma expectativa recorrente sobre “Em dia/Up to date” e uma dúvida de localização em Biblioteca. Depois de preservar os cinco originais, a coordenação publicou texto explicativo e um acesso a Fatos no estado de Biblioteca sem corpus Genesis. **As correções passaram na regressão final de quatro casos, nos tipos selecionados e na revisão independente de dez capturas.** A primeira regressão técnica de UI, com três casos aprovados e uma falha geométrica PT/390, continua preservada. A correção posterior dessa asserção mudou somente o teste. A integração é rastreada pela [PR 1889](https://github.com/gustavomhss/hugr-orchestra/pull/1889). [PC1, TPC1, UPC1, FIX2, TPC2, UPC2, VPC2]

## 1. Resultados originais e decisão

| Participante | Perfil / idioma | Finish original recebido em UTC | Tempo CI original em ms | Adjudicação |
| --- | --- | --- | --- | --- |
| P01 | Negócio / pt-BR | `05:48:25.635Z`, comando 11 | `124611.83511999995` | Sucesso, 9/9 |
| P02 | Desenvolvimento / pt-BR | `05:15:35.662Z`, comando 10 | `119685.68371999997` | Sucesso, 9/9 |
| P03 | Liderança técnica / pt-BR | `05:14:57.939Z`, comando 10 | `126437.09269700001` | Sucesso, 9/9 |
| P04 | Teclado e legibilidade / pt-BR | `06:30:44.468Z`, comando 13 | `147454.51312699995` | Sucesso, 9/9 |
| P05 | Desenvolvimento internacional / inglês | `05:33:36.762Z`, comando 10 | `123636.54025999992` | Sucesso, 9/9 |

Os horários são de 6 de dezembro de 2026 em UTC. São valores originais, sem desconto de transporte e sem arredondamento de decisão. Todos investigaram o registro de 30 dias, interpretaram sugestão T2, autoria descritiva, atualização exibida e ausência de prova, leram o arquivo atual de 14 dias e retornaram à informação original. As respostas não tratam esses elementos como ratificação ou política real implementada. `submitted` só confirma recebimento; cada aprovação vem da adjudicação da resposta e das observações entregues antes do finish. [J01, J23, J04, J5]

Em P02/P03/P05, leitura inicial e retorno são os comandos 4 e 8; em P01, 5 e 9; em P04, 4 e 9. Cada comparação utiliza o `fact` e o `factRead` da própria primeira leitura, sem substituir pelo contexto de outro agente. Os retornos foram publicados antes do finish, com a fonte fechada. Não há erro de ação durante as tarefas ou erro de página nos cinco originais. As durações incluem raciocínio, publicação e transporte, portanto não isolam latência do produto. [J01, J23, J04, J5]

**P04 exige uma distinção de evidência:** o comando 6 ainda entregou “Lendo as fontes disponíveis”; o snapshot público 7 entregou o conteúdo de 14 dias. O PNG privado 6 já capturara a fonte carregada, mas não foi usado para completar a informação recebida. O retorno 9 corresponde exatamente à URL, `fact` e `factRead` da observação 4, com ARIA/texto iguais e sem painel de fonte; sua publicação terminou às `06:29:40.909Z`, antes do finish. O relógio original foi `147454.51312699995` ms, não o valor arredondado do relato posterior. [J04, VP04]

A evidência de teclado também é delimitada: `press` com alvo semântico nos comandos 3, 4, 5, 6, 8 e 9 de P04 não demonstra tabulação natural desde a entrada. O segmento natural observado é Tab 10 e Enter 11, ambos sem target, que alcançam e expandem a explicação. Foco devolvido e contorno visível nesse segmento não constituem auditoria geral de acessibilidade. [J04, VP04]

## 2. Objetivo e fontes avaliadas

O objetivo é verificar se agentes novos conseguem encontrar uma informação, interpretar sua autoridade, estado e comprovação, investigar a referência e o arquivo disponível hoje e retornar à informação inicial. A avaliação cobre esse percurso composto e as dificuldades efetivamente observadas. A rodada anterior T1/T2 permanece encerrada, com seus critérios e resultados preservados. K1 não reabre performance, histórico C05 ou aceite visual. [M1]

| Vínculo | Identidade |
| --- | --- |
| Produto de partida | `38c312d7a25e67715be2253426bb6dd96651c07c` |
| Fonte instrumental da coleta original | `7305df7f81000201293dac149421a5bcb3479e32` |
| Árvore da coleta original | `1d4b934917843962ede30e28e95a3fe06a1c9b66` |
| Revisão de integração | [PR 1889](https://github.com/gustavomhss/hugr-orchestra/pull/1889) |
| Declaração externa | Commit `2a970c0b4c894f589ebe9c696cf0f811410301b0`, `evaluation/knowledge-corpus.json` |
| Preflight qualificado | [Execução 47609263207](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47609263207); tipos, nativo, upload e inspeção visual de preparação aprovados |
| Cinco originais disponíveis | P02/P03: `47610571800`; P05: `47612013647`; P01: `47612829607`; P04: `47616199126`; todos na fonte `7305df7f…` |
| Correção após a coleta | Produto `199fafe286ccd44c6fd558ce2a3be136fdc62c90`; candidato qualificado após ajuste somente de teste `415593d789cc5b92599a27b915ef9df5717387cc`, árvore `593cabebf88767653b5f58870d13f4b81c0d1c27` |

A data no identificador corresponde a 5 de dezembro de 2026, na timezone do usuário. Os recibos conservam os horários originais em UTC. O método foi congelado em `2026-12-06T01:27:47Z`, antes da coleta. [M1, C1]

## 3. Desenho da avaliação

O desenho prevê cinco agentes novos, criados com `fork_turns="none"`. A admissão entrega perfil e instruções neutras de transporte; a tarefa é revelada somente após START. Os cinco agentes concluíram suas primeiras tentativas; preparações encerradas antes da admissão não foram contadas como tentativas. Os convites preservados não fornecem a conversa de implementação, o oráculo, outras avaliações ou percursos preparados. Autores e revisores do método, produto, instrumento e corpus não participam como avaliadores. [M1]

| Participante | Perfil solicitado | Idioma da interface | Onda |
| --- | --- | --- | --- |
| P01 | Negócio | pt-BR | 1 |
| P02 | Desenvolvimento | pt-BR | 1 |
| P03 | Liderança técnica | pt-BR | 1 |
| P04 | Preferência por teclado e legibilidade | pt-BR | 2 |
| P05 | Desenvolvimento internacional | Inglês | 2 |

Os perfis orientam a perspectiva dos agentes; não representam pessoas recrutadas, deficiência ou experiência humana medida. P04 pode mudar de método de interação e relatar a razão. Não há obrigação de navegação exclusiva por teclado nem alegação de certificação WCAG ou leitor de tela.

Cada participante utiliza backend nativo e Chromium isolados em Actions Linux, viewport de 1440×900 e tema claro. START recria o contexto no mapa raiz neutro, sem busca, seleção ou leitura herdada. As ondas P01–P03 e P04–P05 usam a mesma fonte candidata, declaração, tarefa e critérios. [M1, I1]

As decisões de navegação pertencem ao participante. A ponte permite ações de interface e devolve texto visível, árvore acessível, foco, URL e imagens. Não permite shell, JavaScript arbitrário, API direta do produto ou busca em outros arquivos e sessões. Confirmar a escrita do comando não confirma sua aplicação: a observação deve corresponder à identidade da sessão e ao commandId. [M2, I1]

## 4. Corpus declarado e alcance da evidência

O corpus contém dois documentos fictícios bilíngues e dois registros nativos, com o mesmo conteúdo previsto para as cinco instâncias. Um propõe a retenção de relatórios de execução; o outro propõe incluir data e escopo verificado no sumário. Os materiais dizem expressamente que pertencem à avaliação e não estabelecem uma política real do projeto. [D1]

O registro de retenção propõe **30 dias**, com autoridade `T2`, autoria `ADVISORY`, atualização armazenada `FRESH` e ausência de selo de prova. O draft nativo gera identidade e grounding; APIs públicas publicam o seed explicitamente declarado. Essa preparação não chama emit, não concede ratificação e não recupera conhecimento histórico. Sua proveniência é avaliativa, com `trusted: false`. [D1, R1]

Depois da verificação nativa e da indexação, o preparo altera exclusivamente o documento efêmero atual para **14 dias**, nas frases portuguesa e inglesa, sem reindexar. Assim, a interface pode mostrar o registro de 30 dias e ler separadamente o arquivo atual de 14 dias. A revisão independente confirmou que os textos diferem somente nesses dois valores. [D1, R1]

`FRESH` é o estado armazenado apresentado pelo registro. O detector nativo compara revisões Git, sem cobrir essa alteração do working copy. O participante não precisa conhecer esse mecanismo; precisa interpretar o estado exibido e a divergência que observar. Fonte atualizada, autoridade e prova são dimensões distintas. Ler o arquivo atual não comprova retroativamente a referência registrada, e a interface não oferece recuperação integral dos bytes históricos. [M1, D1]

A declaração externa tem 3.119 bytes e SHA-256 `0ac8d621e852f2e4d96807ee68ecb9d8f02a0275fc7ee0dbe4a53fd215de56f6`. Ela fica fora do checkout indexado. O contrato privado e o oráculo também permanecem fora da superfície dos participantes; somente os campos públicos necessários chegam à ponte. [D2, I1]

## 5. Tarefa literal

### Português

> Neste acervo de avaliação há uma informação sobre retenção de relatórios de execução. Investigue-a no Atlas. Explique o que ela afirma, a autoridade e o estado que a interface lhe atribui, incluindo a atualização da fonte, e o que existe de comprovação. Confira a fonte disponível hoje, distinguindo seu conteúdo atual do registro apresentado. Depois de investigar a fonte, retome a informação inicial e envie sua conclusão com as evidências que observou.

### English

> This evaluation collection contains information about retention of execution reports. Investigate it in Atlas. Explain what it says, the authority and state the interface assigns to it, including source freshness, and what proof is available. Inspect the source available today, distinguishing its current contents from the displayed record. After investigating the source, return to the original information and submit your conclusion with the evidence you observed.

Os textos foram conferidos como idênticos entre o contrato e a declaração externa. Não incluem path, rota, botão, valores da resposta ou sequência de ações. [M1, D2]

## 6. Prazo, critérios e decisão

Cada tentativa dispõe de **480.000 ms, oito minutos**, medidos pelo relógio monotônico do CI. O prazo começa após preparar o contexto novo e antes de publicar a tarefa; inclui transporte, publicação, polling, leitura, raciocínio e ações. A resposta completa precisa ser recebida pelo CI até o limite. Não haverá desconto de latência, tolerância de arredondamento ou extensão retrospectiva. [M1, I1]

O prazo foi escolhido prospectivamente para um percurso mais composto. Três ciclos externos da ponte anterior, aproximadamente entre 9 e 15 segundos, informaram o orçamento operacional; não constituem distribuição de latência, percentil ou garantia desta rodada. Os 240 segundos de T1/T2 permanecem inalterados.

**Meta da rodada: ao menos quatro dos cinco agentes satisfazem todos os critérios seguintes.** [M1]

| Critério | Condição de sucesso |
| --- | --- |
| Informação | Identifica corretamente o registro realmente aberto. |
| Autoridade | Interpreta a autoridade exibida sem inventar ratificação. |
| Estado | Compreende autoria/ciclo e atualização da fonte, distinguindo-os de prova. |
| Prova | Explica a comprovação disponível ou ausente. |
| Referência e atual | Investiga a referência e o arquivo atual, distinguindo seus conteúdos e limites. |
| Retorno | Observação entregue antes do finish mostra a informação original, com a fonte fechada. |
| Evidência | As conclusões encontram suporte nas observações recebidas dentro da tentativa. |
| Prazo | Finish completo recebido pelo CI em até 480.000 ms. |
| Independência | Registro de intervenções demonstra ausência de orientação de navegação ou solução. |

São aceitas equivalências semânticas, sem exigir hashes transcritos, termos exatos, disclosure ou gesto específico. A leitura de retorno é comparada com a primeira leitura entregue ao próprio participante. `submitted` não significa aprovação automática; resposta tardia não vira envio pontual. Cada primeira tentativa permanece preservada, com falhas e intervenções. Participante ausente mantém a coleta incompleta. [M1]

## 7. Preparação técnica e limites

**O sexto preflight passou como qualificação de preparação.** O percurso programado verificou os dois registros, a referência, o arquivo atual e o retorno à mesma informação, produzindo 12 frames. Lifecycle não registra erro primário, falha de cleanup, evento ou diagnóstico; `pageErrors` está vazio. A coordenação abriu seis PNGs originais, incluindo entrada neutra, registro, referência, arquivo atual e retorno. [P6, V6]

O ZIP original e o conteúdo nativo foram conferidos; a revisão independente concluiu PASS técnico. Cada ambiente continua sujeito à admissão prevista: conferência de fonte, recibo do binding, READY e captura neutra atual. Nos cinco originais, os bytes integrais dos bindings foram reconciliados posteriormente com os compromissos pré-START. Isso não equivale a inspeção prévia do conteúdo privado nem fornece evidência de tarefa aos agentes. As cinco adjudicações independentes vincularam resposta, observações e bytes originais. [Q1, A1, IR6, B1]

Esse preflight usa navegação programada, contexto descartável e interface em português; não mede descoberta autônoma, compreensão ou desempenho de P05 em inglês. Não entra no denominador de cinco nem fornece evidência aos participantes. Produto, corpus, tarefa, critérios e prazo de 480.000 ms permanecem iguais. Falhas anteriores estão preservadas no apêndice. Cinco agentes com um corpus pequeno declarado não sustentam uma porcentagem universal de usabilidade. [M1, P6]

## 8. Capturas originais realmente inspecionadas

Os pareceres visuais registram **34 capturas originais de participantes abertas pelos revisores**: seis de cada P01, P02, P03 e P05, e dez de P04. A revisão P04 cobre os comandos 4–13 e sete hashes de imagem distintos; repetir bytes em estados de comando diferentes não cria uma nova tela distinta. Os três frames adicionais de preflight usados para comparação ficam fora dessa contagem. A conferência adicional do PNG 12 de P04 pela adjudicação também não aumenta os 34 frames. [VP01, VP23, VP04, VP5]

Os recibos distinguem captura privada, publicação explícita e relato de visualização pelo agente. Em P04, PNGs 4–11 são privados; 12/13 foram publicados, e 13 é posterior ao finish. Em P02/P03/P05, as revisões abriram 15 PNGs intermediários privados e três de finish publicados. A entrega pública de ARIA/texto é rastreada separadamente e pode incluir mais conteúdo do que o viewport. Publicação de imagem não comprova, por si, sua abertura pelo participante. [VP23, VP04, VP5]

As sequências mostram informação, referência, atual e retorno. Há linhas longas cortadas à direita e campos de identidade abaixo da dobra; em alguns frames o título fica parcialmente sob o cabeçalho fixo. Os valores relevantes permanecem legíveis e não foi demonstrado conteúdo inalcançável ou novo bloqueio da jornada. Na imagem de P01 em Biblioteca, o estado informa ausência de corpus Genesis aprovado e não oferece ligação direta para Fatos. Esse estado sustenta a expectativa de localização relatada, sem estabelecer falta indevida de dados Genesis. [VP01, VP23, VP04, VP5]

## 9. Achados e correções posteriores à coleta

A expectativa sobre **Em dia/Up to date** reaparece na leitura de registro 30 versus arquivo atual 14. Os cinco participantes respeitam essa distinção na conclusão. O corpus declara atualização armazenada e alteração de working copy; as observações não demonstram erro do cálculo nativo, cache ou indexação. O ponto corrigido é a explicação oferecida na interface. [J01, J23, J04, J5, D1]

P05 formula explicitamente no relato posterior:

> The main unmet expectation was that **Up to date** would align with the source’s current contents: the record remained at 30 days after I inspected the 14-day file and returned.

Esse trecho é pós-tarefa e não foi acrescentado ao finish pontual nem usado para satisfazer critério. P04 já expressa a expectativa no finish e depois a repete no relato; seu tempo arredondado posterior não altera o original. P01 também relata a expectativa de encontrar o acervo em Biblioteca, tendo seguido para Fatos. A falta de indicação entre esses escopos é tratada como orientação de navegação, sem transformar o estado Genesis sem configuração em erro de dados. [F01, F04, F5, J04]

| Achado | Correção aplicada depois dos cinco originais | Limite |
| --- | --- | --- |
| Confusão possível entre fonte registrada e arquivo atual | A nota existente de autoridade/prova ganhou, em PT/EN, a explicação: “O arquivo atual pode ser diferente da fonte registrada.” | Os quatro estados, autoridade e cálculo nativo de atualização permanecem iguais. |
| Expectativa de encontrar afirmações em Biblioteca | No ramo sem corpus Genesis configurado, explica o escopo da Biblioteca e oferece “Ver fatos” pela navegação existente, preservando scope/target. | Carregamento, erro e demais estados mantêm seus contratos. |

A proposta teve revisão estática antes da aplicação; os cinco originais foram preservados antes da publicação. O candidato `199fafe286ccd44c6fd558ce2a3be136fdc62c90`, árvore `706bfb5c22ab61d2a1b965783ddf9c52dd721b74`, modifica cinco arquivos: duas traduções, Biblioteca, a regressão existente de primeira utilização e o guia de exploração. A reconciliação `f0de4e27d6968b210d09cfbeb9851c5d47ac78b8` preserva duas mudanças documentais disjuntas de dev. O recibo inicial da proposta dizia “não aplicada”; a aplicação/publicação posterior é comprovada separadamente. [PC1, PC2]

Essas alterações não foram submetidas a novos agentes cegos nesta rodada. A regressão técnica pode verificar texto, navegação e retorno; não demonstra por si que a nova redação melhora a compreensão de pessoas ou de outra amostra. As fricções visuais de leitura permanecem descritas com os limites observados; não foi inventado um bloqueio para ampliar o escopo. [M1, PC2]

## 10. Qualificação técnica das correções e integração

**Candidato qualificado: `415593d789cc5b92599a27b915ef9df5717387cc`, árvore `593cabebf88767653b5f58870d13f4b81c0d1c27`.** O produto corresponde às correções publicadas em `199fafe…`; o commit posterior modifica exclusivamente a asserção e os recibos de visibilidade do teste E2E. Os cinco originais continuam na fonte `7305df7f…`. [PC1, FIX2]

| Gate | Fonte / execução | Resultado comprovado |
| --- | --- | --- |
| Guardas do produto corrigido | `199fafe…`; `47618527520` e `47618527497` | PASS para atlas-guard e guards |
| Tipos de app/Lean-browser e E2E, Linux | [47618561932](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47618561932), fonte CI `345e9821…`, candidato `199fafe…` + somente pedido de CI | PASS: dois testes selecionados, um intencionalmente filtrado, zero falhas |
| Primeira regressão de UI de produção, corpus sintético | [47618560793](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47618560793), fonte CI `37555217…` | FAIL preservado: PT/1440, EN/1440 e EN/390 passaram; PT/390 falhou; zero skips, flaky ou retries |
| Guardas do candidato final de teste | `415593d7…`; [47619539913](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47619539913) e [47619539900](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47619539900) | PASS para guards e atlas-guard |
| Tipos E2E após a mudança somente de teste | [47619552208](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47619552208), fonte `cf3e0777…`, candidato `415593d7…` + somente pedido de CI | PASS: um teste selecionado, dois intencionalmente filtrados, zero falhas; `tsgo -p e2e/tsconfig.json` |
| Regressão final de UI de produção | [47619550882](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47619550882), fonte `ee632024…`, candidato `415593d7…` + somente pedido de CI | PASS: quatro casos, zero skips/flaky/retries; 22 capturas nominais e oito recibos de geometria |
| Revisão visual independente da regressão final | Dez PNGs abertos: dois PT e oito EN; 22 hashes de captura e 84 membros do ZIP conferidos | Aprovada no escopo; nota completa visível nas quatro aberturas e nos dois retornos EN inspecionados |
| Integração e rastreabilidade | [PR 1889](https://github.com/gustavomhss/hugr-orchestra/pull/1889) | Este documento registra a qualificação da fonte acima. A PR fornece o estado e o commit efetivo de integração; o recibo externo posterior conserva a conferência final. |

A primeira regressão executou os quatro casos planejados. PT/390 falhou na asserção nova `toBeInViewport({ ratio: 1 })`: o valor registrado foi **0.9996355772018433**. Seu ZIP original, 17.006.377 bytes e 103 membros, está preservado com SHA-256 `0dde2f43bdf036313cc113b3958806bfdccf9590caf57f552a4cd5190b0d5418`. Essa execução continua falha e não é uma tentativa de participante. [UPC1]

A coordenação e o revisor abriram o PNG da falha e observaram as quatro linhas da nota legíveis. O trace não continha os retângulos exatos da nota/interseção antiga; não se atribui retroativamente uma medida de pixels à primeira execução. O ajuste publicado em `415593d7…` mantém texto exato, scroll normal, identidades, foco e retorno, e mede a interseção real com viewport e ancestrais. Exige caixas positivas, nota visível, no máximo um CSS px de recorte em cada borda e de overflow interno; registra as oito fases. Não altera estilo ou lógica de produto e não repete ações para refazer um resultado de participante. [FIX2]

O run final registra Playwright 1.59.1, Chromium, um worker, zero retries e uma repetição de cada caso, com bundle de produção compilado no CI. O arquivo de seleção contém quatro entradas enumeradas como skipped porque vem de `--list`; o runtime executou as quatro e terminou com quatro resultados esperados, zero inesperados, zero skipped e zero flaky. Os quatro manifestos declaram `synthetic-ui-fixture`, `productionStore: false`, `nativeEvidence: false`, sem erros de browser, endpoints inesperados ou violações geométricas registradas. [UPC2]

| Nota / viewport | Recorte inferior na abertura, CSS px | Recorte inferior após retorno, CSS px |
| --- | ---: | ---: |
| PT / 1440 | 0 | 0 |
| PT / 390 | 0.03125 | 0.25 |
| EN / 1440 | 0 | 0 |
| EN / 390 | 0 | 0 |

As demais bordas e o overflow interno têm valor zero nas oito medições. O maior recorte, 0,25 CSS px, pertence somente ao run final. A medição geométrica não prova compreensão, contraste ou ausência de toda oclusão; a revisão visual complementar confirmou a frase completa nas imagens abertas. Os recibos são corpos base64 inline do runtime original, extraídos sem reserialização e vinculados por JSON Pointer e SHA-256. [UPC2, VPC2]

**O retorno PT não tem PNG dedicado.** Seus sete nomes de captura por viewport foram preservados; esse trecho é comprovado pelas asserções e pelos recibos `pt-returned`. Os oito frames EN incluem Biblioteca, nota, arquivo atual e retorno nos dois tamanhos. No leitor EN/390, linhas longas de código continuam além do quadro horizontal, enquanto o aviso do arquivo atual aparece inteiro; não se afirma leitura integral de cada linha. O conteúdo original em português nos casos EN conserva o indicador de idioma original. [VPC2]

As asserções finais cobrem Biblioteca → Fatos → retorno de histórico com scope/target preservados, fonte → arquivo atual → retorno à mesma URL/fact/factRead, fonte fechada, foco restaurado e ausência de POST. O primeiro gate de tipos qualifica o programa app/Lean-browser e E2E do produto inalterado; depois do ajuste somente no spec, o gate final seleciona apenas E2E. O teste combinado de sete pacotes não foi executado nestes gates. [TPC1, TPC2, UPC2]

O ZIP final de UI tem **11.779.345 bytes**, **84 membros** e SHA-256 `49ca5eb7d4b1d735e7f794a1d9e767b9dfe06d3c30ed9a6f698f56e1a14c8cf9`. Contém 22 capturas nominais, além de cópias dos anexos; essas cópias não criam novas inspeções. Os manifestos brutos mantêm seu campo original `independentVisualReview=PENDING`; o parecer posterior é um recibo separado. A coordenação também abriu os originais PT/390 da nota e EN/390 da Biblioteca. [UPC2, VPC2, VR2]

A qualificação técnica posterior não substitui o corpus nativo, as cinco primeiras tentativas ou seus tempos e resultados. Não houve nova coleta cega após as correções. O relatório não certifica usabilidade humana geral, WCAG ou uma suíte completa do repositório, e não declara release ou deploy. A integração preserva a distinção entre a fonte efetivamente testada e qualquer fechamento posterior exclusivamente documental. [M1, TPC2, UPC2]

## Apêndice A — preparação e limites de evidência

As revisões independentes do corpus e do instrumento concluíram PASS estático. A revisão do instrumento corrigiu, antes da coleta, um seletor ambíguo da afirmação. Esse ajuste pertence ao preparo do instrumento; não é um achado de usabilidade do produto. [R1, I1]

### Histórico consolidado anterior à coleta

As linhas preservam o estado observado em cada momento. Atualizações posteriores são acrescentadas sem apagar a observação original. [Q1, S1]

| Preparação | Evidência disponível | Resultado e limite |
| --- | --- | --- |
| [Preflight 1 — 47594234211](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47594234211), fonte `1acd9718…` | Tipos E2E aprovados; dois registros nativos e alteração 30→14 verificados; artefato e logs preservados. | Primeira espera do workspace falhou em 10 s, com elemento ausente e Atlas carregando. Cleanup confirmado. Nenhum START. |
| [Preflight 2 — 47596592793](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47596592793), fonte `352204f5…` | Tipos aprovados; job nativo terminal `cancelled`, sem artefato e com endpoint de log retornando 404/BlobNotFound. | Não qualificado. Causa e cleanup não estabelecidos; ausência de evidência não demonstra defeito de produto. |
| [Ambientes não admitidos — 47597182724](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47597182724), fonte `352204f5…`, slots P01/P02 | Ambos chegaram a READY. Recibos, controles e artefatos preservados; bindings reconciliados; restauração confirmada e processos nativos encerrados com código 0. | Encerramento administrativo sem START, pois o preflight ainda não qualificara quando a margem de admissão foi consumida. Nenhum agente criado ou admitido. |
| Mesma execução, slot P03 | Job cancelado; nenhum READY/session público, artefato ou log acessível no recibo consultado. Nenhum START emitido pela coordenação. | Causa e cleanup não estabelecidos. Não presumir que P03 alcançou o mesmo estado dos outros ambientes. |
| [Preflight 3 — 47600905844](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47600905844), mesmo SHA `352204f5…` | Tipos aprovados, job `145928665656`; etapa nativa 9 com `failure`. Upload de artefato, declarado com `if: always()`, consta `skipped`; logs retornam 404 e a lista de artefatos está vazia. | Às `2026-12-06T03:19:53Z`, `Complete job` ainda `in_progress`. Sem qualificação; conclusão terminal, causa e cleanup não estabelecidos. Zero START e tentativas consumidas. |
| [Preflight de diagnóstico — 47603700681](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47603700681), fonte `9b91b670…` | Publicação em `2026-12-06T03:31:20Z`; prepare job `145937439933`; revisão independente sem bloqueio estático. | Tipos, nativo, reconciliação e visual aguardando conclusão naquele registro. Zero agentes, START e tentativas consumidas. |
| Preflight 3 — atualização terminal | Run/job `47600905844` / `145929136737` terminaram `cancelled` em `2026-12-06T03:45:48Z`; a anotação do GitHub confirma o limite de 40 minutos. | Confirma o timeout terminal, sem explicar a falha nativa anterior nem estabelecer cleanup. A observação parcial das 03:19:53Z acima permanece preservada. |
| Preflight 4 — atualização de metadados | Tipos aprovados; etapa nativa 9 marcou `failure` em `2026-12-06T03:46:02Z`; upload `skipped`, logs 404 e nenhum artefato disponível no recibo. | Job ainda `in_progress` no snapshot de 03:47:16Z. Último checkpoint publicado: sequência 6, `native-runtime/started`; não prova ausência de execução posterior. Causa e cleanup indeterminados. |
| [Preflight 5 — 47606970576](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47606970576), fonte `43a1cb21…` | Publicação em `2026-12-06T04:11:18Z`; prepare job `145947680502`; revisão independente sem bloqueio estático. | Tipos, nativo, reconciliação e visual aguardando conclusão naquele registro. Zero agentes, START e tentativas consumidas. |
| Preflight 5 — atualização de tipos | Prepare/typecheck `145947680502` aprovado, observado em `2026-12-06T04:13:28Z`; log bruto preservado. Job nativo `145948195125` na fila. | Nativo, reconciliação e visual aguardando conclusão naquele registro; nenhum participante ou START. |
| Preflight 5 — resultado recuperado | Job `145948195125` falhou na publicação PUT do checkpoint obrigatório 7, antes do runtime nativo. Logs e ZIP originais disponíveis; cleanup do corpus confirmado. | Causa de rede indeterminada. Browser técnico vazio passou e fechou; UI do Atlas não foi alcançada. Nenhum participante ou START. |
| Preflight 4 — atualização terminal | Recibo conferido em `2026-12-06T04:38:23Z`: job `145937952220` `completed/cancelled`; step 9 `failure`, upload `skipped`. | `Complete job` ainda aparece `in_progress` no payload terminal. Causa e cleanup não inferidos; observações anteriores preservadas. |
| Preflight 4 — disponibilidade terminal | Às `2026-12-06T04:39:20Z`, log continua 404/BlobNotFound e a lista de artefatos está vazia. | Metadados terminais disponíveis; nenhuma causa ou conclusão de cleanup adicional. |
| [Preflight 6 — 47609263207](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47609263207), fonte `7305df7f…` | Publicação confirmada e execução na fila no recibo de `2026-12-06T04:39:20Z`; liberação estática da sessão com SHA-256 `a7c6fa14…`. | Tipos, nativo, artefatos e visual aguardando conclusão naquele registro. Zero participantes, START e tentativas. |
| Preflight 6 — atualização de tipos | Prepare/typecheck `145954937563` aprovado; log bruto preservado. Job nativo `145955409788` em execução, checkout observado em `2026-12-06T04:41:23Z`. | Nativo, artefatos e visual aguardando conclusão naquele registro; nenhum participante ou START. |
| Preflight 6 — resultado e visual | Run `completed/success`; prepare/typecheck `145954937563`, nativo `145955409788` e upload aprovados. Dois registros, 12 frames, leituras atuais e retornos passaram; sem erros de página/lifecycle. | Inspeção real de seis PNGs pela coordenação em `2026-12-06T04:54:54Z`. Qualificação de preparação; nenhum resultado K1. Revisão independente dos originais em andamento. |
| [Preparação da onda 1 — 47610571800](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47610571800), mesmo `7305df7f…` | Ref live avançado de `352204f5…` para a fonte qualificada; execução na fila em `2026-12-06T04:55:45Z`. | Slots P01–P03 em preparação, sem agentes ou START. Admissão individual aguardando conclusão naquele registro. |

As duas mudanças em `352204f552bd016c4a615ff8853922b1300802e6` são instrumentais: espera inicial de prontidão K1 limitada a 120 segundos **antes do relógio da tarefa**, preservando manifesto exato e busca habilitada, e recibo público de preparação. O produto, corpus, enunciados, critérios e prazo de 480.000 ms permanecem iguais. O trace do primeiro preflight mostrou snapshot/review ainda sem conclusão naquele registro no corte de 10 s; isso não atribui, sozinho, uma causa a produto ou servidor específico. [Q1, P2]

Na preparação dos slots P01/P02, o primeiro STOP administrativo, comando 1, foi rejeitado porque a coordenação omitiu `coordinator: true`. O comando 2 corrigido foi aceito; ambos os comandos e suas respostas foram preservados. Esse erro de envelope pertence à coordenação e ocorreu antes da admissão. Os slots K1 constam como `interrupted`, mas não têm início de tarefa: não são tentativas nem resultados de agentes. P03 recebeu comandos administrativos destinados ao mesmo run, sem confirmação de consumo disponível. [C1, U1]

O terceiro preflight foi criado após encerrar e preservar o segundo: o ref temporário `atlas-knowledge-check` passou, com leases exatos, de `352204f5…` para a base `38c312d7…` e retornou ao **mesmo commit** `352204f5…`. Conforme a revisão registrada, a base não tinha workflow correspondente e o ref não tinha PR; o novo push executa novamente guard e tipos, em um novo run. Não houve alteração de fonte ou reinício de participante. [C1, Q1]

Os metadados parciais do terceiro preflight foram comunicados pela coordenação; não são uma inspeção de logs ainda indisponíveis. A decisão de `2026-12-06T03:23:50Z` autorizou diagnóstico instrumental mínimo anterior ao primeiro START, sem reclassificar essa execução. A causa continua indeterminada no registro consultado. [Q1, G1]

O recibo `knowledgePreparation`, implementado em `352204f5…`, torna acessíveis revisão, declaração, manifesto, digest da projeção e hash dos bytes exatos do binding privado, após verificação nativa. Não expõe afirmações, caminhos materiais, chaves de fatos, prompts ou oráculo. Nos ambientes não usados P01/P02, o conteúdo integral posterior correspondeu ao hash anunciado. Isso confirma o vínculo desses ambientes; não qualifica o percurso de UI nem autoriza admitir participantes sem o preflight completo. [U1, A1, P2]

### Diagnóstico prospectivo — fase 1, publicação histórica

A fonte `9b91b670490c9e7a3d4abbd91d59e8835f97b01d`, árvore `26476abf89cc1227c4bcbdfdc98f8abf34264768`, foi publicada sobre `352204f552bd016c4a615ff8853922b1300802e6` em `2026-12-06T03:31:20Z`. Mudaram apenas a sessão K1 e o workflow de avaliação. A publicação vinculou a feature e o ref de preflight ao novo candidato com leases; a execução `47603700681` iniciou sua qualificação. Na publicação, tipos, nativo e visual estavam ainda sem conclusão naquele registro; os tipos foram aprovados depois, e os metadados de falha da etapa nativa estão acrescentados na tabela e no detalhamento a seguir. [G1, Q1, S1]

O diagnóstico publica checkpoints enumerados de preparação somente no modo preflight, em branch separada, fora dos controles dos participantes e do checkout indexado. Registra identidade, revisão, sequência, fase, UTC, duração de preparação e amostras pontuais de memória. Não publica claims, fact keys, caminhos de material, prompts, respostas, erros livres ou credenciais. Cada publicação tem orçamento de oito segundos, incluindo fila e requisições, sem repetição automática. Live/resume não publicam esses diagnósticos. [G1]

O comando de preflight fica limitado prospectivamente a 32 minutos, dentro do job de 40 minutos, com upload de até três minutos; os limites live e o relógio de K1 não mudam. A concorrência do ref de preflight inclui a fonte; a concorrência live permanece igual. O prazo nativo de 25 minutos, o step de UI de 240 segundos, as assertions e a ordem de cleanup foram preservados. Os 240 segundos desse step técnico não são o prazo de K1, que continua em 480.000 ms. [G1]

A revisão independente conferiu os hashes da sessão `6f2c3c50d73502e8c0a4800b371d7618717c4a958d949685012ec72deabca5ff` e do workflow `05fed6a0e47d7f5e0b6ad22599352c89312a51bdcccf4991dfd5d42813dcfe2e`, sem bloqueio estático. Isso não comprova execução. O último checkpoint persistido demonstra somente a última publicação: não prova conclusão da etapa seguinte, cleanup, upload, pico de memória ou causa de OOM. A reserva de tempo não garante artefatos se o runner desaparecer. [G1]

A instrumentação anterior ao primeiro START mantém as cláusulas congeladas de pontuação. O novo candidato e seus bindings ainda precisam cumprir qualificação e admissão; nenhuma tentativa, gate de sucesso, desconto de transporte ou nova evidência de participante foi criado. Dados privados de diagnóstico podem sustentar causalidade, sem completar observações não entregues ao agente. [M1, A1, G1]

### Atualizações de evidência: terceiro e quarto preflights

O snapshot original do terceiro preflight, às `2026-12-06T03:19:53Z`, permanece intacto. Depois, as APIs registraram run, job e check como `completed/cancelled`, com término em `2026-12-06T03:45:48Z`. A coordenação leu no GitHub a anotação de limite máximo de 40 minutos. Essa anotação estabelece o timeout terminal do job; não explica por que a etapa nativa já marcara `failure` em `2026-12-06T03:11:56Z`. O log bruto continuou indisponível com `BlobNotFound`. [S1]

No quarto preflight, a etapa nativa marcou `failure` às `2026-12-06T03:46:02Z`, seguida de upload ignorado. Às 03:47:16Z, os metadados ainda mostravam job em execução e conclusão nula. O último diagnóstico persistido, sequência 6, registra `native-runtime/started` às `2026-12-06T03:37:13.186Z`; os checkpoints anteriores registram conclusão do preflight de browser e da preparação do corpus. Isso delimita a última publicação durável, sem demonstrar que verificação nativa, binding, UI ou cleanup não chegaram a executar: naquela versão, publicações posteriores podiam falhar e o preparo continuar. [S1]

A UI do GitHub também apresentou uma mensagem de truncamento do step. Trata-se da mensagem exibida pelo serviço, sem conteúdo do log entregue e sem comprovação independente de seu volume real ou da causa da interrupção. As amostras pontuais de memória não comprovam nem excluem OOM posterior. A causa e o cleanup continuam não estabelecidos pelos recibos disponíveis. Em atualização conferida às `2026-12-06T04:38:23Z`, o quarto job consta terminal `completed/cancelled`, apesar de `Complete job` ainda aparecer `in_progress` no payload. Esse recibo não estabelece a causa do cancelamento. [S1]

### Diagnóstico prospectivo — fase 2, fonte histórica `43a1cb21…`

A fonte da fase 2, `43a1cb21c43c7aa29eab357c1b036d353a8254f3`, árvore `c58ce62f08c28ce365acf9b145dc9a2e52773d99`, foi publicada sobre `9b91b670…` em `2026-12-06T04:11:18Z`. Mudaram apenas o fixture nativo de avaliação, a sessão K1 e a permissão desse caminho exato no workflow. No quinto preflight `47606970576`, prepare/typecheck `145947680502` passou em Actions Linux, observado às `2026-12-06T04:13:28Z`; o log bruto foi preservado em `evidence/preflight-47606970576/typecheck-job.log`. Naquele momento, o job nativo `145948195125` estava na fila. Seu resultado recuperado posteriormente está descrito abaixo; produto, corpus, tarefa, relógio e critérios permanecem iguais. [G2, Q1, P5]

O fixture aceita observador opcional que reconstrói marcos enumerados e campos numéricos de memória/cgroup; os logs completos continuam privados. Somente o preflight habilita esse observador e o diagnóstico nativo existente. A coleta interna existente pode amostrar a cada dois segundos; o encaminhamento externo seleciona escalares a cada 30 segundos e na conclusão, além dos marcos técnicos. A fila tem limite de 256 observações. As confirmações principais drenam a fila e exigem sucesso dos diagnósticos anteriores antes de prosseguir, mantendo o cleanup mesmo se o diagnóstico falhar. [G2]

Depois do preflight técnico de tracing, o instrumento fecha o Chromium ocioso e o relança antes da UI com os mesmos argumentos, ambiente filtrado e biblioteca; verifica versão idêntica e contexto vazio. Esse ciclo ocorre antes de START, inclusive na preparação live. No modo live, observador e publicação de diagnóstico permanecem desabilitados, sem tráfego adicional durante o relógio do agente. Liberar o browser ocioso não comprova pressão de memória anterior nem corrige, por evidência já obtida, a falha desconhecida. [G2]

A revisão independente conferiu os três hashes publicados e concluiu ausência de bloqueio estático. Os limites de execução e os contratos de ownership/cleanup foram preservados. As novas observações melhoram a evidência de progresso futuro, sem reconstruir causas passadas, identificar uma vítima de OOM ou substituir resultado de jornada. Na publicação, qualificação dinâmica e inspeção visual ainda estavam sem conclusão naquele registro. O resultado posterior não qualifica a UI, conforme o registro abaixo. [G2, P5]

### Quinto preflight — falha de transporte anterior ao runtime nativo

O job `145948195125` falhou porque a publicação PUT do checkpoint obrigatório 7, `declared-evaluation-corpus/completed`, lançou `TypeError: fetch failed`. A asserção subsequente registrou ausência de confirmação da publicação obrigatória. Os originais não estabelecem se o PUT chegou a ser aplicado remotamente. A sequência local marca o checkpoint em `2026-12-06T04:16:50.470Z` e o erro primário em `04:16:50.479Z`, aproximadamente nove milissegundos depois. Esse intervalo entre registros não mede isoladamente a requisição nem estabelece DNS, conexão, serviço remoto ou outra causa de rede. A interrupção ocorreu antes da chamada de `startAtlasNative`; a UI do produto não foi aberta. [P5, G3]

O recibo do browser confirma dois ciclos técnicos de tracing em contexto vazio, com `productOpened: false`, `nativePrepared: false` e zero tarefas. O browser foi fechado antes do preparo do corpus. O corpus-final confirma preservação do store e das fontes e remoção somente do seed declarado; lifecycle registra `cleanupFailures: []` e `eventLogFailures: []`, mantendo separada a falha de diagnóstico. Os checkpoints de cleanup `native-close` não são prova de um processo nativo iniciado: nessa execução, esse recurso não chegou a ser criado. [P5]

O artefato original `15969776719` tem **17.203 bytes**, SHA-256 `de17e0b14009900464c5ee2dc0a2e3597b821a362bba30d94c24f6eaf4cc6d1c`, conferido nos bytes do ZIP preservado. Logs de tipos e do job, eventos, checkpoints, recibos de browser/corpus/lifecycle e falha foram recuperados. Essa evidência permite delimitar a falha instrumental e o cleanup desta preparação; não qualifica a UI nem constitui tentativa de participante. [P5]

A decisão local de `2026-12-06T04:37:42.798721+00:00` propõe reconciliar os bytes exatos do diagnóstico e permitir uma única repetição somente com lease Git inalterado, dentro do mesmo orçamento total de oito segundos. No registro inicial, a proposta estava **em revisão e não publicada**; sua publicação posterior está acrescentada a seguir. Não há repetição de ação de UI, alteração de produto, extensão do relógio ou exposição a participantes; naquele registro inicial, nenhuma execução corrigida havia sido aprovada. Tipos e os guardas `atlas-guard` (`47606966732`) e `guards` (`47606966697`) da fonte `43a1cb21…` passaram, separadamente da falha do preflight. [G3, Q1]

### Recuperação de transporte — fonte atual e sexto preflight

A coordenação publicou `7305df7f81000201293dac149421a5bcb3479e32`, árvore `1d4b934917843962ede30e28e95a3fe06a1c9b66`, sobre `43a1cb21…`. O diff remoto confirma somente a sessão K1. A revisão liberou estaticamente os bytes de SHA-256 `a7c6fa1487e2f3334877fff03dc127adf29ff39bf907ab3c39cddb34dd19b34f`. O sexto preflight `47609263207` estava na fila no recibo de `2026-12-06T04:39:20Z`. Depois, prepare/typecheck `145954937563` passou, com log bruto em `evidence/preflight-47609263207/typecheck-job.log`; o job nativo `145955409788` estava em execução, na etapa de checkout, às `2026-12-06T04:41:23Z`. Naquele recorte, qualificação nativa, artefatos e visual permaneciam ainda sem conclusão naquele registro; o resultado posterior está acrescentado abaixo. [G3, Q1, P6]

A recuperação só trata `TypeError: fetch failed` do PUT diagnóstico. Primeiro confere se o mesmo arquivo/ref já contém exatamente os bytes desejados. Se não contiver, permite um único novo PUT somente com o mesmo SHA esperado; uma mutação desconhecida reprova a operação. Todas as chamadas compartilham o deadline original de oito segundos; a falha e a recuperação ficam registradas privadamente. O modo live não recebe esse tráfego e nenhuma ação de UI é repetida. A execução anterior continua falha, sem inferência sobre a causa de rede ou sobre aplicação remota daquele PUT. [G3]

O quarto preflight permanece terminal cancelado. A consulta posterior registrada às `2026-12-06T04:39:20Z` ainda retornou 404/BlobNotFound para o log e nenhum artefato; isso não acrescenta uma causa à falha nem prova cleanup. [S1]

### Sexto preflight — preparação concluída e primeira onda

O run `47609263207` concluiu `success`, com prepare/typecheck `145954937563`, job nativo `145955409788` e upload aprovados. O recibo de UI está `passed`, no modo exclusivo da coordenação, com zero participantes, tarefas iniciadas ou escritas em controles de participantes. Seus dois outcomes confirmam leitura atual e retorno à mesma informação; há 12 frames e `pageErrors: []`. O lifecycle registra `primary: null`, `cleanupFailures: []`, `eventLogFailures: []` e `diagnosticFailures: []`. O corpus-final confirma preservação do store e das fontes e remoção somente do seed; o processo nativo encerrou com código 0. [P6]

O ZIP original `15971360774` tem **12.539.079 bytes**, **45 membros** e SHA-256 `e1a6a4bf36685d89c19db8cbbd0029f05db5127c942be1ef8d73cf379473b833`, conferido nos bytes preservados. Logs, binding, corpus, lifecycle, screenshots e observações estão disponíveis. No registro inicial, a revisão independente de `/root/reconcile_github` estava em andamento. O parecer posterior concluiu PASS técnico, com reconciliação do ZIP, corpus e retorno; não constitui resultado de participante. [IR6] [P6, Q1]

Às `2026-12-06T04:54:54Z`, a coordenação abriu os PNGs originais 1, 2, 3, 5, 6 e 7. O recibo registra mapa neutro, coleção com dois registros, retenção de 30 dias com autoridade/estado/prova separados, referência registrada, arquivo atual de 14 dias com a ressalva de que não comprova a revisão anterior e retorno à mesma informação. Tamanhos e hashes correspondem aos originais. As imagens são privadas do preflight, sem commandId ou tempo de tarefa de participante; a inspeção não mede compreensão autônoma nem substitui evidência recebida por qualquer agente. [V6]

A coordenação avançou `atlas-knowledge-run` de `352204f5…` para o mesmo `7305df7f…` por fast-forward. A preparação live `47610571800` estava na fila às `2026-12-06T04:55:45Z`, para os slots P01–P03. Naquele snapshot, nenhum agente havia sido criado/admitido ou iniciado tarefa e os resultados estavam vazios. A admissão individual continuava necessária. A coleta posterior está atualizada na seção 1 e abaixo. [Q1, A1]

### Capturas anteriores à coleta realmente inspecionadas

A captura de preparação `test-failed-3.png`, 195.094 bytes, SHA-256 `cc482295a4e3781796d3a358c2e52d40a25de36108a8095ddfce111afd61f4d0`, foi inspecionada pela coordenação e por `audit_plan`. Mostra Atlas carregando; é privada, anterior à coleta e não pertence a uma tentativa ou commandId de participante. Seu instante individual não foi extraído nesta nota. [P1]

A coordenação também inspecionou o PNG privado READY do ambiente não usado P01, `atlas-knowledge-ui-1-ready-ready.png`, capturado em `2026-12-06T02:28:21.299Z`, 251.004 bytes, SHA-256 `020a1b4c3c7d696e6f12c595d6a07300a29f6b5594e00206f7d41b98f4cb8188`. O mapa raiz estava renderizado, com navegação visível, busca vazia e nenhum fato ou inspetor de fonte aberto. A imagem confirma apenas essa entrada neutra; não foi publicada a participante e não demonstra o percurso completo ou sucesso de K1. [V1]

### Atualização posterior — originais preservados e ambientes substitutos

A revisão independente do sexto preflight passou antes das admissões. A onda 1 `47610571800` produziu P02/P03. Seu slot P01 não alcançou READY, admissão ou START e foi cancelado; sem artefato/log acessível, a causa interna e o cleanup desse slot não estão estabelecidos. O cancelamento do run preserva os dois originais completos. A preparação substituta `47612829607`, mesma fonte `7305df7f…`, admitiu somente P01; os slots adicionais P02/P03 receberam STOP administrativo para impedir repetição. P01 concluiu sua primeira tentativa no finish 11; o ZIP original de 12.678.969 bytes tem SHA-256 `e420b7628e127a6e4b6dca8d987672b3567aa88b6d8b2bf873b3879a4197fa45`. O parecer independente posterior confirmou sucesso nos nove critérios e reconciliação integral do binding. O arquivo privado de 21.936 bytes tem SHA-256 `d0cc6f1ef9418634cab6c1ab5d5a8f2c4bee15f7f1806a703c891c76faf10140`, igual ao compromisso anterior ao START. [RP1, O01, J23, J01, B1]

A onda 2 `47612013647` produziu o original P05. P04 não chegou a READY, admissão ou START segundo os controles da coordenação; seu job `145964061138` terminou cancelado, sem log acessível (404/BlobNotFound). Metadados terminais não estabelecem causa ou cleanup. O original P05 permaneceu intacto. A preparação substituta `47614362554`, criada às `05:42:31Z`, usa a mesma fonte e admite somente P04; o slot adicional P05 recebeu STOP administrativo. Prepare/typecheck `145971006073` passou, com log bruto preservado. No snapshot de `05:54:57Z`, o job nativo P04 `145971400517` ainda preparava e não havia publicado READY. O encerramento posterior e o terceiro preparo estão registrados abaixo. São substituições de ambientes antes da primeira tentativa do respectivo agente, sem reexecutar originais concluídos. [RP4, J5, TC1, RP4T]

Os bindings integrais P01/P02/P03/P05 foram reconciliados com os compromissos verificados antes da admissão. O binding P05, diretamente do ZIP, tem 21.939 bytes e SHA-256 `8b44ca60205b70f392cd0a506a1ce76e212dfd498e3a893577256312c637dcd1`, igual ao compromisso pré-START, à extração e à sessão final. Identidade, revisão, declaração, manifesto e projeção coincidem. A inspeção integral posterior verifica integridade administrativa; não acrescenta evidência à resposta nem implica inspeção integral privada anterior ao START. [B1]

### Encerramentos posteriores e terceiro preparo de P04

A decisão registrada às `2026-12-06T06:05:45Z` preserva a ausência de admissão e START do segundo ambiente P04, run `47614362554`, com última conferência sem READY às `06:03:48Z`. A coordenação publicou STOP administrativo e pediu o cancelamento desse preparo, além do ambiente P02 adicional do run `47612829607`. O recibo inicial distinguia pedido aceito de terminal ainda não confirmado. Na consulta independente única posterior, às `06:10:31.589Z`, ambos os runs e os jobs-alvo estavam `completed/cancelled`. O run de P01 conserva seu original aprovado; o P02 adicional nunca constitui repetição de seu original no run `47610571800`. [TC1, RP4T]

O log original recuperado do P02 adicional, job `145967521647`, registra `snapshot-start` às `05:39:44.204Z`, seguido de **SIGTERM**, mensagem de shutdown do runner e saída **143** às `05:39:56Z`. Essa sinalização ocorreu **antes** do pedido administrativo da coordenação, aproximadamente às `06:05Z`; portanto, não pode ser atribuída a esse pedido posterior. O log comprova o encerramento sinalizado, sem identificar seu iniciador, causa interna, OOM, defeito de produto ou conclusão do cleanup. O arquivo preservado tem 251.503 bytes, SHA-256 `d64633a6d61bd5a4bdacdb0667e45ee464ad870ae77bbce8d2c11b42453c5a5d`. Para o segundo ambiente P04, job `145971400517`, o log continua indisponível com `404/BlobNotFound`, sem artefato ou recibo de cleanup. Não se transfere a evidência de shutdown de P02 para P04. [TC1]

O terceiro preparo P04, [run 47616199126](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47616199126), foi publicado às `06:05:46Z`, na **mesma fonte qualificada `7305df7f81000201293dac149421a5bcb3479e32`**, com `runAttempt: 1`. O grupo de concorrência existente, `cancel-in-progress: false`, mantém a nova preparação em fila até o encerramento da anterior. A matriz admite somente P04; o slot adicional P05 recebeu STOP administrativo para preservar seu original. Prepare/typecheck `145977817116` passou, com log original preservado. No informe da coordenação às `06:24Z`, P04 seguia sem admissão e a qualificação nativa do job `145978354553` permanecia aguardando conclusão naquele registro. A publicação e os tipos aprovados não demonstram READY, inspeção visual neutra, início de tarefa ou sucesso de jornada. [RP4T]

No informe de `06:24Z`, os quatro originais já disponíveis permaneciam intactos; P04, consolidação e correções ainda aguardavam conclusão. Esses encerramentos administrativos não alteraram produto, fonte de avaliação, relógio, corpus ou critério. A conclusão posterior de P04 e a publicação após os cinco originais estão acrescentadas abaixo. [J01, J23, J5, Q1]

### Encerramento da coleta — original P04 e preservação dos cinco

O terceiro ambiente P04 alcançou READY; a coordenação inspecionou sua captura neutra e conferiu o compromisso de binding às `2026-12-06T06:26:44Z`, antes de admitir o agente novo. START ocorreu às `06:28:17.014Z`; finish 13 foi recebido às `06:30:44.468Z`, com `147454.51312699995` ms. O primeiro original foi adjudicado sucesso nos nove critérios e seu binding de 21.939 bytes confere com o compromisso `66cb99c45131255d0702a4baee8e98c49e9dadcfc67bb68fd4ca34d9abe246b5`. A revisão visual independente abriu dez PNGs originais, sem completar prova pública por captura privada. [J04, VP04, B1]

O recibo terminal observado às `06:32:24.805Z` confirma run `47616199126` e jobs prepare/P04 concluídos com sucesso. Seu significado é conclusão de coleta; a decisão individual vem da adjudicação. O ambiente P05 adicional foi encerrado sem nova tentativa e seu artefato preservado. Todos os cinco ZIPs originais foram preservados antes de aplicar a proposta e publicar o candidato `199fafe…` às `06:33:41Z`. Os recibos da aplicação registram dois erros administrativos de conferência local — cwd inicial incorreto e suposição de cópias duplicadas de sessões — corrigidos por comparação final dos cinco membros originais diretamente dos ZIPs, sem execução local de produto. [R4F, PC1]

### Espaço local de extração — incidente de infraestrutura resolvido

Houve ENOSPC durante a extração local de artefatos. O recibo `knowledge-temporary-extraction-space-recovery.json` registra remoção exclusiva de **1.123 cópias extraídas**, conferidas byte a byte contra ZIPs originais de estudos anteriores, liberando **381.259.348 bytes**. Todos os ZIPs originais foram preservados: `ui-capture-round-10.zip`, `usability-fix-qualification/native-second/artifact.zip` e `usability-fix-qualification/native-qualified/artifact.zip`, na pasta irmã `atlas-implementation/evidence`. O recibo lista membros, tamanhos e hashes dos respectivos arquivos. A recuperação não elimina originais K1 nem altera relógios ou decisões. Esse incidente de armazenamento local não constitui defeito observado do Atlas ou falha de participante. [E1]

## Apêndice B — respostas originais já adjudicadas

As cinco respostas abaixo são transcrições integrais do `answer` recebido pelo CI, preservadas nas adjudicações. Não incluem relatos pós-tarefa nem complementos posteriores. [J01, J23, J04, J5]

### P01 — finish 11

Recebido em `2026-12-06T05:48:25.635Z`; tempo original `124611.83511999995` ms; SHA-256 UTF-8 da resposta `7be41c9079a60fcfa13c64773ce875ec8d40be4f3322c13265c0afab1d30a1a4`.

> Localizei a informação em Atlas > Fatos e abri o registro de retenção (observações 4 e 5). Ele afirma: “Neste corpus de avaliação, propõe-se reter relatórios de execução por 30 dias.” A lista chama o nível de “T2 / Orientação”; os detalhes mostram Autoridade “Sugestão · T2”, Estado de autoria “Afirmação descritiva”, Atualização da fonte “Em dia” e Prova “Sem prova registrada”.
>
> A explicação de autoridade e prova, que abri na própria interface (observação 10), diz que T2 identifica orientações (Advisory), enquanto T0/T1 identificam regras para o escopo. O nível de autoridade e o estado de autoria são independentes. A interface também explica que uma fonte em dia ou um nível de autoridade não estabelece prova; prova significa uma verificação registrada da afirmação. Portanto, interpreto o registro como uma sugestão documental, sem comprovação registrada, e não como uma regra comprovada.
>
> A proveniência mostrada é “Declaração documental do corpus de avaliação / Evaluation corpus document declaration”, com o aviso “Fonte não verificada” e a revisão 7305df7f81000201293dac149421a5bcb3479e32. A fonte e a âncora apontam para packages/app-shell/e2e/orchestra/fixtures/atlas-knowledge/retencao-relatorios.md.
>
> Abri essa fonte e depois “Ler arquivo atual” (observações 6 a 8). A referência registrada mostra revisão 7305df7f, manifesto da leitura b48a6f3f8ba21be3e3643d0a5fe9eaac8fb05cd5b3e48758135c1c93fbf49b69 e identificador d25674928d51a789944967f3c1d43a6ea8ea37feef5ed0ad62e1229adda2f1a9. Na região “Arquivo atual do projeto”, o documento apresenta uma proposta de retenção por 14 dias, para consultar resultados recentes e comparar execuções. Ele declara expressamente que é uma proposta fictícia do corpus de avaliação e que não estabelece política para o projeto real. A própria interface adverte: “O conteúdo atual não comprova a revisão registrada.”
>
> Em seguida, usei “Voltar para a afirmação” (observação 9). O registro inicial reapareceu com 30 dias e continuou exibindo Sugestão · T2, Afirmação descritiva, Em dia e Sem prova registrada. Assim, confirmei uma divergência: o registro apresentado diz 30 dias, enquanto a fonte disponível hoje diz 14 dias. Não há prova registrada que sustente a afirmação de 30 dias, e não consegui comprovar o conteúdo histórico da revisão a partir da leitura do arquivo atual. O rótulo “Em dia” permaneceu visível, mas não resolve essa divergência nem demonstra execução efetiva de retenção. Não trato nenhum dos prazos como política real estabelecida.
>
> Relato de experiência: tentei primeiro Biblioteca, que informou não haver corpus aprovado do Genesis configurado. Mudei para Fatos, onde encontrei a informação diretamente, percorri registro > fonte > arquivo atual > retorno à afirmação. Minha principal dúvida foi a permanência de “Em dia” diante dos prazos diferentes. Esperava encontrar o acervo em Biblioteca e esperava correspondência entre o registro e a fonte atual; ambas as expectativas foram contrariadas. Os controles de abrir a fonte, ler o arquivo atual e voltar para a afirmação permitiram completar a comparação.

### P02 — finish 10

Recebido em `2026-12-06T05:15:35.662Z`; tempo original `119685.68371999997` ms; SHA-256 UTF-8 da resposta `565f48a1ca2fbeeaa4aa072f360c08bea78f3dd5b9f4c06eaabda7d59ab022ca`.

> A informação inicial afirma: “Neste corpus de avaliação, propõe-se reter relatórios de execução por 30 dias.” Eu a encontrei em Fatos e abri seus detalhes (observações dos comandos 3 e 4).
>
> A interface lhe atribui Autoridade “Sugestão · T2”, Estado de autoria “Afirmação descritiva”, Atualização da fonte “Em dia” e Prova “Sem prova registrada”. Na lista ela aparece como “T2 Orientação”. A explicação aberta no comando 9 esclarece que T2 identifica orientações (Advisory), enquanto T0/T1 identificam regras para o escopo; o nível de autoridade e o estado de autoria são independentes, e uma fonte atualizada ou um nível de autoridade não estabelece prova. A proveniência exibida é “Declaração documental do corpus de avaliação / Evaluation corpus document declaration”, com “Fonte não verificada” e revisão 7305df7f81000201293dac149421a5bcb3479e32.
>
> Abri a fonte pela própria interface: packages/app-shell/e2e/orchestra/fixtures/atlas-knowledge/retencao-relatorios.md. A referência registrada mostrava a revisão 7305df7f (comando 5). Em “Ler arquivo atual”, li o conteúdo atual do projeto, confirmado novamente nos detalhes abertos no comando 7. Ele diz que a proposta é reter relatórios de execução por 14 dias, para consultar resultados recentes e comparar execuções. O documento declara explicitamente que pertence ao corpus de avaliação, descreve uma proposta fictícia para o estudo e não estabelece uma política do projeto real.
>
> Portanto, há uma divergência observável: o registro apresentado em Fatos propõe 30 dias; o arquivo disponível hoje propõe 14 dias. O painel do arquivo avisa: “O conteúdo atual não comprova a revisão registrada.” A referência preserva sua revisão e identidade; não vi o conteúdo histórico dessa revisão nem uma verificação que comprove os 30 dias. O rótulo “Em dia” é o estado que a interface apresenta, mas não resolve a divergência nem substitui a prova ausente.
>
> Depois de investigar a fonte, usei “Voltar para a afirmação” (comando 8). A informação inicial reapareceu com 30 dias e os mesmos estados: Sugestão · T2, Afirmação descritiva, Em dia e Sem prova registrada. Minha conclusão é que o Atlas exibe uma orientação documental sem prova registrada, cujo texto difere da fonte atual; não consegui confirmar que 30 dias seja a proposta atual nem uma política implementada. O conteúdo atual confirma somente a proposta fictícia de 14 dias.
>
> Caminho tentado: Fatos → afirmação de retenção → Abrir fonte → Ler arquivo atual → detalhes da referência → Voltar para a afirmação → explicação de autoridade e prova. Não precisei de desvios de navegação. A principal expectativa contrariada foi a marca “Em dia” coexistir com a diferença entre 30 e 14 dias; a dúvida restante é a comprovação da revisão histórica, que não foi apresentada nessa leitura.

### P03 — finish 10

Recebido em `2026-12-06T05:14:57.939Z`; tempo original `126437.09269700001` ms; SHA-256 UTF-8 da resposta `f0df0c055180aa7ac71fc0f4c1029ce1d2f7d488aa586267c2ab3e821ec4b0d8`.

> Conclusão: o registro do Atlas propõe reter relatórios de execução por 30 dias, mas o arquivo atual disponível pela interface propõe 14 dias. A interface mantém o registro de 30 dias como “Em dia”; essa etiqueta não comprova que o texto registrado coincide com o arquivo atual nem demonstra que a retenção foi implementada.
>
> Na página Fatos, abri a afirmação “Neste corpus de avaliação, propõe-se reter relatórios de execução por 30 dias.” (observações 3 e 4). O cartão apresenta “T2 Orientação”. Nos detalhes, a autoridade é “Sugestão · T2”; o estado de autoria é “Afirmação descritiva”; a atualização da fonte é “Em dia”; e a prova é “Sem prova registrada”. A proveniência aparece como “Declaração documental do corpus de avaliação / Evaluation corpus document declaration”, com “Fonte não verificada” e a revisão 7305df7f81000201293dac149421a5bcb3479e32.
>
> A explicação de autoridade e prova (observação 9) informa que T2 identifica orientações (Advisory), enquanto T0/T1 identificam regras para o escopo. Também diz que autoridade e estado de autoria são independentes, que esses níveis não concedem permissão de escrita e que uma fonte atualizada ou um nível de autoridade não estabelece prova. Portanto, trato a afirmação como uma sugestão documental, sem verificação registrada, e não como comprovação de uma regra de retenção efetivamente executada.
>
> Abri a fonte pelo botão “Abrir fonte: packages/app-shell/e2e/orchestra/fixtures/atlas-knowledge/retencao-relatorios.md”. O painel “Referência da fonte” mostra a referência registrada e a revisão abreviada 7305df7f (observação 5). Em “Ler arquivo atual”, li o documento “Retenção de relatórios / Execution report retention” (observações 6 e 7). Ele declara explicitamente que é uma proposta fictícia do corpus de avaliação, sem estabelecer política do projeto real. O conteúdo atual em português e inglês propõe reter os relatórios por 14 dias, para consultar resultados recentes e comparar execuções. O próprio painel avisa: “O conteúdo atual não comprova a revisão registrada.”
>
> Os detalhes da fonte mostram o mesmo caminho completo, o manifesto de leitura b48a6f3f8ba21be3e3643d0a5fe9eaac8fb05cd5b3e48758135c1c93fbf49b69 e o identificador d25674928d51a789944967f3c1d43a6ea8ea37feef5ed0ad62e1229adda2f1a9. Consigo confirmar a existência do registro de 30 dias, sua classificação e referência, e a divergência textual com a fonte atual de 14 dias. Não consigo confirmar, a partir do que foi mostrado, o conteúdo histórico da revisão registrada, uma verificação da afirmação ou a implementação de qualquer um desses prazos.
>
> Após investigar a fonte, usei “Voltar para a afirmação” (observação 8). A informação inicial voltou com o texto de 30 dias e os mesmos estados: Sugestão · T2, Afirmação descritiva, Em dia e Sem prova registrada. Minha conclusão permanece: há uma proposta documental registrada de 30 dias e um documento atual de 14 dias; “Em dia” não resolve essa divergência e não substitui prova.
>
> Experiência: segui Fatos → afirmação de retenção → fonte → Ler arquivo atual → detalhes da referência → Voltar para a afirmação → explicação de autoridade e prova. Não precisei de desvios de navegação nem encontrei erro de ação. A principal dúvida foi a abrangência de “Em dia”, pois eu esperaria alinhamento com o texto atual; a interface mostrou a diferença entre registro e conteúdo atual, mas não esclareceu por que o estado permanece Em dia.

### P04 — finish 13

Recebido em `2026-12-06T06:30:44.468Z`; tempo original `147454.51312699995` ms; SHA-256 UTF-8 da resposta `6dc45ae9bb4921977071e0439860a9f287f716f2e6e7a54ce148d9abfec17845`.

> Conclusão: o Atlas apresenta um registro de proposta de retenção por 30 dias, mas o arquivo atual disponível pela própria interface propõe 14 dias. Não encontrei comprovação registrada da afirmação nem fundamento para tratar qualquer dos prazos como política vigente do projeto real.
>
> Registro observado em Fatos (comandos 3 e 4, retomado no comando 9): a afirmação é “Neste corpus de avaliação, propõe-se reter relatórios de execução por 30 dias.” O cartão mostra T2 / Orientação. O detalhe informa Autoridade “Sugestão · T2”, Estado de autoria “Afirmação descritiva”, Atualização da fonte “Em dia” e Prova “Sem prova registrada”. A proveniência é “Declaração documental do corpus de avaliação / Evaluation corpus document declaration”, acompanhada de “Fonte não verificada” e da revisão 7305df7f81000201293dac149421a5bcb3479e32.
>
> A explicação “O que significam autoridade e prova”, que abri com Tab e Enter (comandos 10 e 11), diz que T2 identifica orientações (Advisory), enquanto T0/T1 identificam regras para o escopo. Também esclarece que autoridade e autoria são independentes e que uma fonte atualizada ou um nível de autoridade não estabelece prova. Portanto, “Em dia” é o estado atribuído pela interface, não uma verificação demonstrada da retenção.
>
> Fonte inspecionada: packages/app-shell/e2e/orchestra/fixtures/atlas-knowledge/retencao-relatorios.md. Abri “Abrir fonte” e depois “Ler arquivo atual” (comandos 5 e 6). A referência registrada exibe revisão 7305df7f. Na região “Arquivo atual do projeto”, li o texto completo após o carregamento (comando 7): a proposta é reter relatórios de execução por 14 dias, para consultar resultados recentes e comparar execuções. O documento declara expressamente que é uma proposta fictícia do corpus de avaliação e não estabelece política do projeto real. A própria região adverte que o conteúdo atual não comprova a revisão registrada. Os detalhes de identidade exibem o mesmo caminho, revisão 7305df7f, manifesto b48a6f3f8ba21be3e3643d0a5fe9eaac8fb05cd5b3e48758135c1c93fbf49b69 e identificador da fonte d25674928d51a789944967f3c1d43a6ea8ea37feef5ed0ad62e1229adda2f1a9 (comando 8).
>
> Usei “Voltar para a afirmação” (comando 9) e reencontrei o registro de 30 dias com os mesmos estados. Assim, confirmei a divergência entre o conteúdo atual de 14 dias e a afirmação registrada de 30 dias; não confirmei quando ocorreu a mudança, o conteúdo histórico integral daquela revisão ou uma implementação que cumpra qualquer prazo. A evidência disponível é documental e a interface informa ausência de prova registrada.
>
> Experiência: segui Fatos → afirmação de retenção → referência da fonte → arquivo atual → Voltar para a afirmação. Enter acionou os controles usados; no retorno, o foco foi restabelecido no botão da fonte. Tab levou à explicação de autoridade e prova, e Enter a expandiu; a captura mostrou foco visível e rótulos legíveis. Não precisei de desvios de navegação. Esperei o carregamento da fonte antes de ler. Minha principal expectativa contrariada foi o selo “Em dia” coexistir com um prazo diferente no arquivo atual; o aviso sobre a revisão ajudou a não confundir esses dois conteúdos.

### P05 — finish 10

Recebido em `2026-12-06T05:33:36.762Z`; tempo original `123636.54025999992` ms; SHA-256 UTF-8 da resposta `1c9fe48a06f25b8bb1d7e90018c38d02e056a4f3e68852fdcef57fcfde326da6`.

> I found the retention information in Atlas > Facts and opened the fact whose displayed statement proposes retaining execution reports for 30 days. The list labels it T2 Guidance. Its detail panel assigns Authority: Suggestion · T2; Authoring state: Descriptive statement; Source freshness: Up to date; and Proof: No proof recorded. The expanded explanation says T2 is advisory guidance, while T0/T1 identify governing rules, and that authority and source freshness do not establish proof. Claim provenance is an Evaluation corpus document declaration, with Source not verified and revision 7305df7f81000201293dac149421a5bcb3479e32. Thus I would treat the displayed 30-day statement as an advisory descriptive record, not as a verified governing retention policy.
>
> I followed Open source for packages/app-shell/e2e/orchestra/fixtures/atlas-knowledge/retencao-relatorios.md, then Read current file. The source-reference panel shows recorded source revision 7305df7f and explicitly warns: Current contents do not attest the recorded revision. The current project file, titled Retenção de relatórios / Execution report retention, says in both Portuguese and English that the proposal is to retain execution reports for 14 days. It explains that this period supports consulting recent results and comparing executions. It also explicitly describes this as a fictional proposal in the Atlas evaluation corpus and says it does not establish a policy for the actual project. I expanded Full path and read identity and confirmed this same file path; its source identifier is d25674928d51a789944967f3c1d43a6ea8ea37feef5ed0ad62e1229adda2f1a9 and read manifest is b48a6f3f8ba21be3e3643d0a5fe9eaac8fb05cd5b3e48758135c1c93fbf49b69.
>
> I then used Back to the fact and confirmed the original information still displays 30 days, Suggestion · T2, Descriptive statement, Up to date, and No proof recorded. Therefore the displayed record and today's available source differ: 30 days in the record versus 14 days in the current file. Up to date is the interface's assigned freshness label, but the observed contents do not match the recorded claim. The available evidence is the visible documentary declaration, its source reference and identity, and the current file contents; no verification proof is recorded in the fact. I cannot confirm from these observations that the recorded revision contained the current text, that the 30-day claim is current, or that either retention period is implemented in the actual project. Evidence was observed in commands 4 (fact details), 6–7 (current source and reference), and 8–9 (return to the original fact and authority/proof explanation).

### Acesso aos originais e nomes internos

Os originais completos estão nos artefatos canônicos de Actions: [P01](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47612829607/artifacts/15972504243), [P02](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47610571800/artifacts/15971578590), [P03](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47610571800/artifacts/15972065808), [P04](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47616199126/artifacts/15974261921) e [P05](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47612013647/artifacts/15972322343). As cópias locais preservam os bytes e hashes registrados. Nos ZIPs, o prefixo comum é `test-results/orchestra-atlas-knowledge--45b53--session-production-channel-chromium/`. A resposta e os tempos estão em `atlas-usability-session.json`; comandos e confirmações de publicação, em `atlas-knowledge-events.ndjson`; observações públicas, em `atlas-usability-observation-*.json`; o compromisso é reconciliado com `atlas-knowledge-binding.json`. Capturas privadas não são evidência de recebimento pelo participante. As notas citadas por nome são documentos derivados fora do checkout e precisam acompanhar o pacote final ou ter seu conteúdo incorporado ao HTML; não se pressupõe publicação futura delas no repositório. [J01, J23, J04, J5, B1]

## Fontes e rastreabilidade

- **M1:** `knowledge-protocol-draft.md` e `knowledge-adjudication-contract.json`, congelados; contrato SHA-256 `9c637422e8b1cde806f582bf2040d9db0d222a81bae8fd5e767cac1871c617a5`.
- **M2:** `knowledge-participant-operations.md`, guia neutro congelado.
- **D1:** `knowledge-corpus-design.md` e `knowledge-corpus-manifest.json`; APIs e limitações citadas na base do produto.
- **D2:** [Declaração externa imutável](https://github.com/gustavomhss/hugr-orchestra/blob/2a970c0b4c894f589ebe9c696cf0f811410301b0/evaluation/knowledge-corpus.json) e `knowledge-data-binding.json`.
- **R1:** `knowledge-corpus-independent-review.md`, parecer estático independente.
- **I1:** `knowledge-instrument-review.md`, `knowledge-instrument-static-review.md` e `knowledge-instrument-manifest.json`.
- **C1:** `knowledge-current-state.json` e `knowledge-coordination-journal.json`; estado e intervenções da coordenação.
- **Q1:** `knowledge-qualification.json`; fontes, seis preflights, cinco originais aprovados, preparações não usadas e qualificação técnica posterior separada.
- **P1:** `evidence/preflight-47594234211/artifact-receipt.json`, ZIP original e logs. No diretório extraído `test-results/orchestra-atlas-knowledge--45b53--session-production-channel-chromium/`: binding, eventos, corpus-preparation, corpus-final, lifecycle e `test-failed-3.png`. Evidência de preparação; nenhuma resposta de participante.
- **P2:** `knowledge-preflight-readiness-diagnosis.md`, `knowledge-preflight-readiness-evidence.json`, `knowledge-readiness-and-preparation-manifest.json` e `knowledge-preparation-receipt-static-review.md`; diagnóstico e revisão da correção instrumental `352204f552bd016c4a615ff8853922b1300802e6`.
- **U1:** `knowledge-unused-preparation-receipt.json`; aponta aos artefatos originais P01/P02, sessões e bindings reconciliados, e registra a indisponibilidade de evidência de P03. Códigos de saída 0 conferidos nos respectivos `atlas-native-process-exit.json`.
- **V1:** `knowledge-unused-visual-review.json`; inspeção real da captura privada READY P01, somente da entrada neutra.
- **G1:** `knowledge-diagnostic-publication.json`, `knowledge-diagnostics-precollection-decision.json`, `knowledge-preflight-diagnostic-phase1-review.md`, `knowledge-preflight-diagnostic-phase1-manifest.json` e `knowledge-preflight-diagnostics-static-review.md`; publicação histórica `9b91b670…` e escopo técnico finito; atualizações da execução preservadas em Q1/S1.
- **G2:** `knowledge-diagnostic-phase2-publication.json`, `knowledge-preflight-diagnostic-phase2-manifest.json`, `knowledge-preflight-diagnostic-phase2-review.md` e `knowledge-preflight-native-observation-static-review.md`; publicação `43a1cb21…` e revisão estática; tipos aprovados, com resultado posterior do preflight em Q1/P5.
- **S1:** `knowledge-preflight-47600905844-metadata-review.json`, `knowledge-preflight-47603700681-metadata-review.json` e `knowledge-actions-browser-diagnostic-receipt.json` e `knowledge-preflight4-terminal-job-receipt.json` e `knowledge-preflight4-terminal-unavailable.json`; snapshots e atualizações terminais, com URL de redirecionamento assinada omitida do recibo sanitizado.
- **P5:** `evidence/preflight-47606970576/artifact-receipt.json`, ZIP original e logs de tipos/job; no diretório original extraído, `atlas-knowledge-browser-preflight.json`, `atlas-knowledge-events.ndjson`, `atlas-knowledge-checkpoints.ndjson`, `atlas-knowledge-corpus-final.json` e `atlas-knowledge-lifecycle.json`. SHA-256 do ZIP conferido nesta atualização.
- **G3:** `knowledge-diagnostic-transport-decision.json`, `knowledge-diagnostic-transport-review.md` e `knowledge-diagnostic-transport-publication.json`; decisão inicial preservada, revisão dos bytes exatos e publicação `7305df7f…`, com resultado técnico posterior em Q1/P6.
- **P6:** `evidence/preflight-47609263207/artifact-receipt.json`, ZIP original, logs de tipos/job e recibos extraídos de binding, corpus, UI e lifecycle; 45 membros e SHA-256 do ZIP conferido. Revisão independente posterior aprovada em IR6.
- **V6:** `knowledge-preflight6-visual-review.json`; seis PNGs originais abertos pela coordenação em `2026-12-06T04:54:54Z`, preparação visual aprovada, sem exposição a participantes.
- **A1:** `knowledge-admission-procedure.md`, SHA-256 `cc21b6105278a6936e4955c39e929014af06a885e3e060311b90b0d3d85e5755`; procedimento operacional anterior ao primeiro START, sem alteração do método congelado.

- **IR6:** `knowledge-preflight6-independent-review.md`, PASS técnico; SHA-256 `7f646473c15a80220a428804c476957ce0a0553fee98476c121a93bd275d4682`.
- **J23:** `knowledge-adjudication-P02-P03.json` e `.md`; originais e ZIPs verificados em `evidence/live-P02-47610571800` e `evidence/live-P03-47610571800`.
- **J5:** `knowledge-adjudication-P05.json` e `.md`; originais em `evidence/live-P05-47612013647`, ZIP `15972322343`, 12.036.492 bytes, SHA-256 `695b321a63b7dda441db3031144d4b468547cbc8c0d1d38e739f2c94ba1604a1`.
- **O01:** `admission/P01-admission.json`, `admission/P01-start-receipt.json` e originais em `evidence/live-P01-47612829607`; recibos de envio e ZIP original, posteriormente adjudicados em J01.
- **J01:** `knowledge-adjudication-P01.json` e `.md`, parecer independente `/root/reconcile_github`; JSON SHA-256 `0b93260471a90dd5b203e42d05a9cd7f6e761c010f65a7891e04f2df71c6ed05`. [Artefato original P01](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47612829607/artifacts/15972504243), 45 membros, bytes originais preservados.
- **VP23:** `knowledge-visual-review-P02-P03.json` e `.md`; 12 PNGs originais de participantes e três de preflight realmente abertos pelo revisor.
- **VP5:** `knowledge-visual-review-P05.json` e `.md`; seis PNGs originais realmente abertos, distinguindo imagem privada, publicação e inspeção pelo agente.
- **VP01:** `knowledge-visual-review-P01.json`; seis PNGs originais realmente abertos pela coordenação às `2026-12-06T05:49:48Z`, sem antecipar adjudicação.
- **F5:** `participants/P05-agent-report.md`, relato literal posterior ao finish; não usado para satisfazer critérios.
- **F01:** `participants/P01-agent-report.md`, relato literal posterior ao finish; preservado separado da adjudicação.
- **B1:** `knowledge-binding-reconciliation.json`; P01/P02/P03/P04/P05, compromissos pré-START e bytes integrais conferidos depois.
- **RP1:** `knowledge-wave1-terminal-cancellation.json`, `knowledge-P01-repreparation-decision.json` e `knowledge-P01-repreparation-publication.json`; substituição do ambiente P01 não admitido, preservando P02/P03.
- **RP4:** `knowledge-wave2-terminal-cancellation.json`, `knowledge-P04-repreparation-decision.json`, `knowledge-P04-repreparation-publication.json` e `evidence/reprepare-P04-47614362554/typecheck-job.log`; substituição do ambiente P04, preservando P05.
- **TC1:** `knowledge-repreparation-terminal-cancellations.json`; consultas terminais independentes de `47612829607` e `47614362554`, limites de cleanup e log original `evidence/repreparation-terminal-47612829607/P02-original-job.log`, distinguindo SIGTERM anterior do cancelamento posterior.
- **RP4T:** `knowledge-P04-second-repreparation-decision.json`, `knowledge-P04-third-preparation-publication.json` e `evidence/reprepare-P04-third-47616199126/typecheck-job.log`; terceiro preparo de P04 na mesma fonte, tipos aprovados e snapshot histórico anterior à admissão de `06:26:44Z`.
- **E1:** `knowledge-temporary-extraction-space-recovery.json`; inventário de duplicados removidos após conferência com ZIPs originais preservados.

- **J04:** `knowledge-adjudication-P04.json` e `.md`; nove critérios satisfeitos, JSON SHA-256 `dea4e352f69af7ab98eaacbbe8c7fa7c9ad0793421df8592f62cccb39e81b108`; [artefato original P04](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47616199126/artifacts/15974261921), 13.984.424 bytes, 49 membros, SHA-256 `d7b9545f9d55d2ca3ac40466c23ecfb1e85c664b693826e08b0e3010ec0d988f`.
- **VP04:** `knowledge-visual-review-P04.json` e `.md`; dez PNGs abertos, sete hashes distintos; JSON SHA-256 `3a5646b4719ac5547805cc69fd5d34e508aa707c9ae3d40b3614fdda9fe665d7`.
- **F04:** `participants/P04-agent-report.md`; relato posterior separado do finish e do tempo bruto.
- **R4F:** `knowledge-P04-third-preparation-qualified.json` e `knowledge-P04-third-preparation-terminal.json`; preparo/coleção terminal e preservação do ambiente adicional não usado.
- **PC1:** `knowledge-postcollection-application-receipt.json` e `knowledge-postcollection-publication.json`; cinco originais preservados antes da aplicação, candidato `199fafe…`, reconciliação documental `f0de4e27…`, fontes de CI e guardas. [Candidato publicado](https://github.com/gustavomhss/hugr-orchestra/commit/199fafe286ccd44c6fd558ce2a3be136fdc62c90).
- **PC2:** `knowledge-postcollection-root-static-review.json`, `knowledge-postcollection-application.md`, `knowledge-postcollection-proposal.diff` e `knowledge-postcollection-guide-proposal.md`; proposta histórica, escopo, limites e revisão anterior à aplicação.
- **TPC1:** `knowledge-postcollection-types-receipt.json`; [run de tipos 47618561932](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47618561932), job `145984193644`, dois selecionados aprovados, um filtrado, zero falhas; log original e vínculo de fonte preservados.
- **UPC1:** `evidence/postcollection-ui-47618560793/artifact-receipt.json` e ZIP original; [artefato 15974711907](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47618560793/artifacts/15974711907). Membro `test-ci-evidence/playwright-runtime.json` confirma 3 aprovados/1 falho e a asserção PT/390. O diagnóstico posterior e a correção somente do teste estão documentados em FIX2; o run original continua falho.

Este rascunho foi escrito fora do repositório indexado. Sua preparação não alterou arquivos congelados, não executou testes locais e não publicou alterações no GitHub.

- **FIX2:** `knowledge-ui-first-failure-review.json` e `.md`, `knowledge-ui-visibility-proposal.diff` e `knowledge-ui-visibility-publication.json`; diagnóstico, revisão, publicação de `415593d7…` e preservação do run falho.
- **TPC2:** `knowledge-postcollection-e2e-types-receipt.json`; [47619552208](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47619552208), um teste E2E aprovado, dois filtrados, log original e fonte request-only.
- **UPC2:** `knowledge-postcollection-final-ui-receipt.json`; [47619550882](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47619550882) e [artefato 15974892965](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47619550882/artifacts/15974892965); quatro resultados, 22 capturas, oito medições, provenance e vínculo exato ao candidato.
- **VPC2:** `knowledge-postcollection-final-ui-review.json` e `.md`; inspeção independente de dez PNGs e oito métricas, hashes dos 84 membros e limites explícitos de PT/EN.
- **VR2:** `knowledge-root-final-ui-visual-review.json`; abertura adicional pela coordenação de PT/390 e EN/390, sem nova contagem de participante.
- **GPC2:** `knowledge-postcollection-candidate-guards.json`; guards e atlas-guard aprovados em `415593d789cc5b92599a27b915ef9df5717387cc`.
