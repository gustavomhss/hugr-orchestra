# Auditoria dos seletores herdados do teste nativo

## Resultado e proveniência

Correção restrita a `packages/app-shell/e2e/orchestra/atlas-native-finding.spec.ts`, sobre a fonte `a7418fb05fbf338f3a7b8f5c0a41230b8a4e0abe`. Nenhum arquivo de produto foi alterado nesta rodada.

O gate Linux `47586195349`, job `145881675328`, chegou ao ambiente nativo pronto e falhou antes do novo bloco de continuidade. O checkout do runner era `b8e0dc7a17b5c8e9d7785ebcc27bc08a676db769`. Artefato original `15960719008`, ZIP SHA-256 `6a8292c6246bbdb1e821f99096e6f465a83bee459ef87b53c4e746d50039b000`.

Foram lidos o error-context, os receipts e o PNG original da falha em `evidence/usability-fix-qualification/native-second/packages/app-shell/e2e/test-results/orchestra-atlas-native-fin-2f09f-paration-production-channel-chromium/`. O PNG foi inspecionado visualmente: o título visível do repositório está no cabeçalho do mapa e a busca mostra “Buscar em hugr-orchestra”. O H1 legado dentro do Explorer continua no DOM, mas fica oculto no modo mapa; usar includeHidden não corresponderia ao controle visível.

## Ajustes concretos

| Ponto | Expectativa obsoleta | Contrato atual preservado |
|---|---|---|
| Escopo inicial | H1 acessível dentro de Explorer com title “.” | `.atw-map-scope > .atw-map-breadcrumb > summary` tem title “.”; seu H1 visível tem exatamente `snapshot.project`. URL e manifesto continuam conferidos. |
| Busca | “Encontrar dentro deste escopo” | Searchbox exato “Buscar em ${snapshot.project}”, como o rótulo atual e o projeto nativo. |
| Finalidade ausente → fonte | Botão “Investigar na fonte” | SourceLink “Abrir fonte: caminho”, dentro da seção Finalidade; tipo `code` e title do caminho exato também são exigidos. A lacuna de finalidade e os bytes nativos continuam obrigatórios. |
| Responsabilidades → implementação | Botão “Código desta seção” | Botão “Código desta tela do Atlas”. Os H2 “Código desta seção” da tela de destino não mudam. |
| Mapa → código da interface | Perspectiva screens diretamente no mapa | Mapa → Ferramentas aberto → link “Código da interface”; URLs `surface=map` e `surface=screens` e workspace visível são verificados. |

## Demais seletores revisados

A revisão conjunta com `reconcile_github` conferiu o restante do mesmo caso: cards e caminhos da busca, lacuna de finalidade, paginação, seleção do objeto, SourceLink e identidade de fonte, origem/unidade/escopo de Responsabilidades, máscaras de identidade fora do modo mapa, Por tela, detalhe do registro, Localizar no mapa, Fontes/Resumo, relações, paginação das relações e testemunhas nativas. Não foi identificado outro seletor obsoleto concreto nesses trechos.

Referências de implementação: `workspace.tsx`, `explorer-map.css`, `explorer.tsx`, `explorer-node-card.tsx`, `exploration-inspector.tsx`, `read-context.tsx`, `ownership-document.tsx`, `workspace-content.tsx`, `navigation.tsx`, `exploration-relations.tsx` e os respectivos catálogos pt-BR. O schema `AtlasSnapshot` define `project` como string; a expectativa de nome vem da resposta nativa, não de um nome de diretório presumido.

## Integridade e gate

O bloco “Preserve section reading and keyboard focus across its source panel, then refresh changed native bytes” permanece byte a byte idêntico ao aprovado; SHA-256 do bloco: `f37d1b60997ca1884014ec6858090674eb30f2ea098d659384c9a327cdad85b9`. Ele continua obrigatório e cobre ausência de releitura, preservação do nó de origem/disclosures/scroll, foco no título do arquivo atual, Escape, reabertura/Fechar e atualização legítima de bytes com restauração.

As chamadas de captura e seus nomes permanecem iguais. Requests, contagens, timeouts, retries, corpus e backend nativo não foram relaxados; nenhuma resposta foi interceptada. O teste continua selecionado no runner de produção existente.

Novo SHA-256 do spec: `3e36c13cfab38ea0a83b6c8e28b3132a9447c73a72a310d9105076385bd5b82c`.

Entregas: `usability-native-finding-selector-fix.diff` e `usability-native-finding-selector-fix-manifest.json`; diff e manifesto cumulativos da correção também foram atualizados. Validação desta rodada: leitura estática de código e artefato. Nenhum teste, build ou typecheck local; nova execução Linux pendente.

Guias oficiais consultados conforme e2e/AGENTS.md: [Best Practices](https://playwright.dev/docs/best-practices), [Auto-waiting](https://playwright.dev/docs/actionability), [Assertions](https://playwright.dev/docs/test-assertions), [Locators](https://playwright.dev/docs/locators); Network e Isolation já lidos para esta regressão.
