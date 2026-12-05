# Revisão final C6 pelos mesmos cinco perfis

Você está retomando seu perfil original. Esta é uma revisão estática e informada das correções, não uma nova primeira impressão ou uma sessão de usabilidade cronometrada. Faça uma avaliação independente; não presuma fechamento por causa de testes verdes.

## Fontes e escopo

Workspace: `/workspace/scratch/aad0c8c8c61c`.

Notas: `atlas-usability-notes/agent-findings-fix`.

Fonte final: `168e818b7be9ce0ecef67f03d2bfde4b3f498956` (C6), árvore `5becbddbed0fcb0fc1527e2fbf898f375cd2e4f6`.

- Seu relatório original: `atlas-review-gallery/reviews/Pxx.json` e `.md`.
- Seu parecer C3, preservado: `atlas-usability-notes/agent-findings-fix/final-review/profiles/Pxx.json` e `.md`.
- Matriz original: `atlas-usability-notes/agent-findings-fix/matrix.json`.
- Protocolo final: `atlas-usability-notes/agent-findings-fix/final-review-protocol-c6.json`.
- Galeria final: `atlas-reviewed-gallery-final/manifest.json`; PNGs originais em `atlas-reviewed-gallery-final/screens/Rxx.png`.
- Evidência funcional: `qualification/c6-ui` e `qualification/c6-native` nas notas. Unidade e tipos: `qualification/c6-unit` e `qualification/c6-types`.
- Paletas e coletor foram executados em C5 e reaproveitados somente para os bytes idênticos; prova: `c6-palette-reuse.json`. Não descreva como nova execução C6.

A galeria conserva R01–R87 por estado, agora com PNGs C6; R88 é a prévia positiva móvel, R89 o resultado vazio ainda incerto e R90 o resultado vazio reconciliado da mesma operação. Não use os PNGs C3/C5 como se fossem C6. Não houve rodada de cinco pareceres C5.

## Trabalho

1. Releia seus achados originais e seu parecer C3. Reavalie todos os seus IDs, mantendo severidade e vínculo aos grupos originais.
2. Abra efetivamente as imagens finais pertinentes com a ferramenta de visualização. Registre exatamente os IDs abertos e confira os hashes contra o manifesto. Não alegue ter visto imagens apenas lidas como metadados.
3. Leia os recibos e registros de interação necessários para alegações funcionais. Os screenshots, isoladamente, não comprovam cópia, teclado, ausência de POST, recuperação, preservação de identidade ou bytes de fonte.
4. Classifique cada achado como `RESOLVED_IN_SAMPLE`, `PARTIALLY_RESOLVED`, `RESIDUAL_OBSERVED` ou `NOT_VERIFIABLE_FROM_SAMPLE`. Explique a mudança observada, eventual resíduo e o limite da amostra. Não converta ausência de evidência em defeito provado. Não acrescente critérios novos para reabrir o escopo.
5. Grave **novos** `Pxx.json` e `Pxx.md` em `atlas-usability-notes/agent-findings-fix/final-review/c6-profiles/`. Não sobrescreva original ou C3. Inclua `profileId`, `agent`, `reviewMode`, `productSource`, caminhos e hashes dos relatórios anteriores, `openedImageIds`, `findings`, `summaryCounts`, evidências lidas e limites. Informe a root quando concluir e encerre para liberar vaga.

## Pontos de atenção desta revisão

- R45: prévia com zero arquivos deve mostrar zero e orientação, sem ação inicial de gravar. R42/R88: prévia positiva com projeto, quantidade, nomes, criar/substituir e destinos. R89/R90: operação existente pode ser reconciliada; zero caminhos confirmados não significa arquivos gravados.
- R09: verificar nomes no enquadramento real da relação e ler `map-geometry.json`. C6 preserva a identidade do conector durante mudança de geometria para não perder foco. Selecionar relação limpa a seleção de objeto; escopo, alvo e impacto continuam preservados.
- R68: primeira regra substantiva, medida antes de ajustes da captura. O caminho repetido do documento foi movido para Origem do documento; uma descrição autoral distinta permanece visível.
- R25: referência e origem de Memória, fonte legível, caminho completo e cópia por teclado nos registros. R75 registra o retorno à busca preservada; confira o título e a origem exatos de cada imagem no manifesto. A verificação específica de Memória é de pelo menos 14px. Não afirme mínimo universal: há override local de 13px para identidades abertas no host.
- R37/R41: origem editável identificável antes de comparar; revisão capturada e arquivo atual distintos. R39/R40/R57: informação útil antes dos IDs, identidades completas acessíveis.
- Entrada, confiança e inglês: explicações de responsabilidades, ponto de retomada e referências de código; limitações das fontes e regras selecionadas em linguagem clara. Conteúdo autoral preservado não é automaticamente erro de idioma.
- Recusa com código desconhecido: distinção entre ausência de tradução na interface e motivo original; orientação concreta antes da nova validação.

## Limites obrigatórios

- Não execute produto, testes, build, typecheck, gerador, navegador ou código/HTML dentro de artefatos. Apenas leitura local e análise dos dados; se precisar de GitHub, use somente o MCP de leitura. Sem Desktop Commander, mutação remota ou edição de produto. Não crie subagentes.
- Não se declare participante humano nem invente interação própria. Sucesso e tempo individual T1/T2 continuam `null`, estado `NOT_VERIFIABLE`. O critério anterior de 4/5 agentes por tarefa em até 240 segundos, objeto/evidência corretos e sem orientação não foi medido por esta revisão.
- CSS200% é ampliação por CSS, não zoom nativo, e não houve leitor de tela ou certificação WCAG completa. Não declare validação do Desktop instalado.
- Aceite visual do usuário permanece `USER_REJECTED / OPEN`; global `NOT_GRANTED`. C05 `CLOSED`; engenharia de desempenho `CLOSED / NOT_CERTIFIED`; meta de 2s `PENDING_ACCEPTANCE`. Nenhum release ou deploy.
- O histórico C5 de 50/57 permanece falho. Dois casos demonstraram perda real de foco; quatro falharam por expectativa errada de objeto após relação e um por disclosure antigo de Memória. O ajuste de helper de Impacto foi encontrado estaticamente, sem inventar uma oitava falha executada.

## Identidade dos perfis

| Perfil | Agente | Achados originais |
| --- | --- | --- |
| P01 — Negócio | `/root/atlas_profile_business` | P01-F01 a P01-F07 |
| P02 — Desenvolvedor | `/root/atlas_profile_developer` | P02-F01 a P02-F07 |
| P03 — Liderança técnica | `/root/atlas_profile_lead` | P03-F01 a P03-F06 |
| P04 — Acessibilidade | `/root/atlas_profile_accessibility` | P04-F01 a P04-F08 |
| P05 — Internacional | `/root/atlas_profile_international` | P05-F01 a P05-F08 |
