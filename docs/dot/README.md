# Orchestra · retomada dos PRs antigos

**Comece aqui.** Esta branch (`dot-pr-handoff`) é um caderno de passagem. Para começar outra sessão, cole [o prompt](PROMPT.md) no Dot. Para executar, siga [o roteiro do #1802](1802.md). Para decidir o que vem depois, leia [a fila](FILA.md).

| Ponto de partida | Valor confirmado na preparação |
| --- | --- |
| Repositório | [gustavomhss/hugr-orchestra](https://github.com/gustavomhss/hugr-orchestra) · base `dev` |
| Último `dev` conferido | `b9a011982403cb26a54644efe75e5480f5324601` |
| Resultado desta passagem | Só documentos. Nenhuma alteração no runner, nenhum teste novo executado do #1802. |
| Próxima decisão | Uma leitura local ainda faz o Relay avaliar o trabalho antes de o agente poder escrever? |
| Limite | Board e Rivet têm trabalho ativo de outras sessões. Não assumir essas frentes. |

## Primeiros dois minutos

Na raiz do clone, leia `AGENTS.md` e as instruções aplicáveis aos caminhos de trabalho. Registre a saída resumida dos comandos abaixo. No clone original, `origin` e `fork` apontavam ao mesmo repositório. No Dot, confira antes de escolher o remoto. Os exemplos assumem que `origin` aponta para `gustavomhss/hugr-orchestra`.

```sh
git status --short --branch
git remote -v
git worktree list
gh repo view --json nameWithOwner,defaultBranchRef
gh pr view 1802 -R gustavomhss/hugr-orchestra --json state,isDraft,baseRefName,baseRefOid,headRefName,headRefOid,updatedAt,assignees,reviewRequests,files
gh pr list -R gustavomhss/hugr-orchestra --limit 100 --json number,title,baseRefName,headRefName,isDraft,updatedAt
```

Se as referências ainda existirem e o remoto estiver correto:

```sh
git fetch origin dev runner-runtime-base runner-tool-continuation dot-pr-handoff
git rev-parse origin/dev origin/runner-runtime-base origin/runner-tool-continuation
git diff --stat origin/runner-runtime-base...origin/runner-tool-continuation
git log --oneline b9a011982403cb26a54644efe75e5480f5324601..origin/dev -- packages/core/src/session/runner packages/core/src/relay-workflow-session.ts
```

Compare com as referências do roteiro. Em caso de divergência, use o GitHub atual, anote o delta e confira sobreposição com outras sessões. Se a consulta falhar, não trate a falha como ausência de PR ou de responsável. Se faltar acesso, diga qual leitura ficou bloqueada. Não peça tokens no chat.

## Organização

- Mantenha esta branch fora da integração de produto. Use um worktree novo baseado em `dev` para o diagnóstico. Depois de trocar de pasta, consulte o material com `git show origin/dot-pr-handoff:docs/dot/1802.md`.
- Preserve todas as branches antigas, stashes, arquivos pessoais e worktrees existentes. Não faça limpeza, rebase de histórico público, push forçado, nem reinicie o Orchestra ou o servidor. Nada de alterar sessões, arms, bancos ou casos reais para reproduzir a falha.
- O dono prefere português brasileiro direto: resultado, prova, bloqueio e próximo passo. As autorizações dadas para os merges anteriores já foram consumidas. Não transferir labels ou aprovações para outro diff.
- Não mexa em waivers, políticas do Rivet, gerados do client ou no gate godfile. Uma mudança de `HttpApi` público seria outro escopo e exigiria `bun run generate` em `packages/client`.

## Formato de passagem para a próxima rodada

```text
PR / base SHA / candidato SHA:
Hipótese e resultado observável:
Controle (link, casos executados, falhas relevantes):
Candidato (link, contagem, limites da prova):
Arquivos tocados e motivo:
Checks por SHA / revisão / pendências:
Próximo passo preciso / decisão necessária do dono:
```
