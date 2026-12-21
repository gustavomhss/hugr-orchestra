# C3 native — recibo final de qualificação

**PASS técnico:** 3 testes executados e aprovados, 0 falhas, 0 skip, 0 flaky, 0 retry. Uma tentativa por caso.

- Run: https://github.com/gustavomhss/hugr-orchestra/actions/runs/47462559780 (attempt 1, push).
- Teste 145491388548: success, concluído em 2026-12-05T01:49:48Z.
- Cleanup 145495564487: success, concluído em 2026-12-05T01:49:58Z.
- Produto 55e204e7d6107d675be3dc1f7ddd941f99bcd167; snapshot 5150c98cd3353cbaa5aba9522f83a5bd60d9c53f.
- Checkout real e runtime conferem. O snapshot acrescenta somente .ci-run.json ao produto.
- Ubuntu 24.04, Chromium, bundle production, um worker.

## Arquivos preservados

Artifact 15907882645, playwright-ubuntu-24.04-1; ZIP integral c3-native-15907882645.zip com 24.645.119 bytes.
SHA-256 b198b65e30220ce3da756c4169133593ae51e2806f2727195b2e1c62bf56572f: igual ao digest do GitHub, ao upload registrado no log e ao ZIP baixado.
160 arquivos extraídos como dados após validação de caminhos e symlinks. Nenhum código de artefato foi executado.
Logs completos com hashes em log-integrity.json; runtime, selection e stability mantidos no artifact.
18 PNGs originais indexados por nome, caminho, hash e dimensões em original-png-index.json. A imagem stimulus-candidate é explicitamente mascarada.

## Resultados conferidos

1. C01: zero declarações de finalidade na origem; Finalidade não registrada e Investigar na fonte permanecem visíveis. Fonte atual lida sem inventar finalidade.
2. A cadeia de implementação de Responsabilidades registra CURRENT_SOURCE_BINDINGS_OBSERVED, renderer ownership-document.tsx e adapter model.ts. Os seis arquivos têm hash conferido contra recibo e bytes independentes: quatro no frozen C3 e dois obtidos do snapshot exato por GitHub MCP.
3. Ownership: escrita materialized no corpus isolado e recuperação do histórico em outro navegador e após reinício controlado. Bytes e metadados são preservados na recuperação.
4. Troca de projeto: a recusa nativa tardia preparation-unavailable preserva navegação/preparação do projeto selecionado; zero execute no segundo projeto e nenhum arquivo gerado por essa resposta.
5. Limpeza nativa completed; store original e fontes rastreadas preservados; somente a projeção nova removida.

## Limites

T1/T2 individuais continuam NOT_VERIFIABLE: não há tempos ou sucesso individual inferidos a partir da automação. O requisito de 4/5 agentes e 240 segundos não foi declarado atendido.
Vínculos de implementação correspondem aos bytes atuais do projeto, sem atestar revisão histórica ou bundle em execução.
As capturas desta lane não possuem auditoria geométrica inicial separada. A verificação visual dos perfis segue sendo uma leitura das imagens.
Omni binaries, nonce e modo suite foram observados; nenhum veredito separado de controle positivo é atribuído.
As falhas anteriores C1 finding e C2 UI continuam preservadas.

## Originais prioritários

- /workspace/scratch/aad0c8c8c61c/atlas-usability-notes/agent-findings-fix/qualification/c3-native/artifact/packages/app-shell/e2e/test-results/orchestra-atlas-native-fin-2f09f-paration-production-channel-chromium/atlas-t2-section-ownership-binding.png
- /workspace/scratch/aad0c8c8c61c/atlas-usability-notes/agent-findings-fix/qualification/c3-native/artifact/packages/app-shell/e2e/test-results/orchestra-atlas-native-fin-2f09f-paration-production-channel-chromium/atlas-t2-section-ownership-chain.png
- /workspace/scratch/aad0c8c8c61c/atlas-usability-notes/agent-findings-fix/qualification/c3-native/artifact/packages/app-shell/e2e/test-results/orchestra-atlas-native-fin-2f09f-paration-production-channel-chromium/atlas-t2-ownership-implementation-source.png
- /workspace/scratch/aad0c8c8c61c/atlas-usability-notes/agent-findings-fix/qualification/c3-native/artifact/packages/app-shell/e2e/test-results/orchestra-atlas-native-fin-2f09f-paration-production-channel-chromium/atlas-t1-c01-purpose-fallback.png
- /workspace/scratch/aad0c8c8c61c/atlas-usability-notes/agent-findings-fix/qualification/c3-native/artifact/packages/app-shell/e2e/test-results/orchestra-atlas-ownership--dbec9-ewriting-production-channel-chromium/atlas-own-native-reviewed-preview.png
- /workspace/scratch/aad0c8c8c61c/atlas-usability-notes/agent-findings-fix/qualification/c3-native/artifact/packages/app-shell/e2e/test-results/orchestra-atlas-ownership--dbec9-ewriting-production-channel-chromium/atlas-own-native-files-materialized.png
- /workspace/scratch/aad0c8c8c61c/atlas-usability-notes/agent-findings-fix/qualification/c3-native/artifact/packages/app-shell/e2e/test-results/orchestra-atlas-ownership--dbec9-ewriting-production-channel-chromium/atlas-own-native-activity-receipt.png
- /workspace/scratch/aad0c8c8c61c/atlas-usability-notes/agent-findings-fix/qualification/c3-native/artifact/packages/app-shell/e2e/test-results/orchestra-atlas-ownership--dbec9-ewriting-production-channel-chromium/atlas-own-native-confirmed-discard-explained.png
- /workspace/scratch/aad0c8c8c61c/atlas-usability-notes/agent-findings-fix/qualification/c3-native/artifact/packages/app-shell/e2e/test-results/orchestra-atlas-ownership--dbec9-ewriting-production-channel-chromium/atlas-own-native-restarted-host-historical-recovery.png
- /workspace/scratch/aad0c8c8c61c/atlas-usability-notes/agent-findings-fix/qualification/c3-native/artifact/packages/app-shell/e2e/test-results/orchestra-atlas-native-pro-6c714--refusal-production-channel-chromium/atlas-native-project-switch-selected-project-after-late-response.png
