# Inventário de Ownership, v1

O inventário é uma partição estrutural do Git, **não** um catálogo ratificado. O ID é o caminho relativo à raiz, inclusive `.` para arquivos soltos. Cada unidade ocupa uma linha do JSON, com membros exatos e ordenados, não hashes. Alterações de conteúdo sem mudança de fronteira ou relações não exigem reescrita. A revisão e os denominadores pertencem ao relatório de cada execução. Não se deve usar o arquivo versionado sem compará-lo ao regenerado para a árvore atual.

## Gerar e verificar

A partir da raiz, em Actions Linux com checkout completo do commit e histórico da base, use um diretório temporário novo. Obtenha BASE do evento GitHub de confiança. Nunca simule a base pela árvore de HEAD quando a anterior estiver ausente.

```bash
set -euo pipefail
dir=$(mktemp -d)
head=$(git rev-parse HEAD)
base=$(git rev-parse --verify --end-of-options "${BASE}^{commit}")
git ls-tree -rz "$base" > "$dir/before"
git ls-tree -rz "$head" > "$dir/after"
args=(--base "$base" --head "$head" --tree "$dir/after" --before-tree "$dir/before")
if git cat-file -e "$base:docs/atlas-ownership/inventory.json"; then
  git show "$base:docs/atlas-ownership/inventory.json" > "$dir/prior"
  args+=(--before-inventory "$dir/prior")
fi
node modules/atlas/scripts/own-inventory.mjs "${args[@]}" --check --worklist "$dir/structural.json"
```

Use `--write` no lugar de `--check` em checkout de preparação da entrega. Revise, versione e repita a verificação no novo commit. O relatório descreve o commit **antes** da escrita. Saída 1 significa divergência em verificação, 2 erro de entrada ou I/O, 0 operação concluída. O destino do relatório precisa ser novo. A verificação de integridade dos blobs lidos pressupõe checkout Linux sem conversões. Os arquivos ls-tree e os SHAs são entradas confiáveis do workflow, não anexos de usuário.

## Fronteiras e exceções

- Prevalece o manifesto mais próximo (package.json, Cargo.toml, go.mod ou pyproject.toml), exceto amostras de teste/documentação. O pacote Atlas e2e é real. Abaixo de apps, modules, packages, native e tooling uma subárvore sem manifesto ainda entra; seats, adaptadores e Maestro têm divisão adicional. Outras superfícies, inclusive diretórios novos, entram por raiz. Sessão do Core (AGENTS.md), guards, harness Atlas e workflows têm fronteira própria. A hierarquia não duplica membros. Skills manuais e prompts executáveis entram como insumos, não como ratificação. Exemplos isolados de Markdown em docs não criam unidades.
- `exclusions` mapeia exatamente cada caminho a um código da política em `own-inventory-core.mjs#exclusion`. Decisão proposta pelo gerador nesta revisão, sem ratificação humana presumida. `non-regular`: links e gitlinks sem blob regular; `state`: registros de execução Atlas; `own-output`: inventário, snapshots e skills produzidas, evitando autorreferência; `territory-control`: catálogo de territórios host/módulo validado separadamente, não membro nem autoâncora; `generated`: projeções Client, Atlas boundary e workspace-paths; `vendor`: dependências externas; `fixture`: dados de teste inclusive golden Relay e mock da especificação Atlas UI, preservados geradores do golden e build-fixture; `reference`: documentos não executáveis de docs/specs, avisos e textos da raiz. Código operacional em docs e scripts de execução de specs entram. A exclusão não proíbe que um documento seja uma testemunha auxiliar do snapshot.
- Relações são parciais: referências declaradas em manifests Node e dependências Cargo simples, fronteira da sessão e recuperação Desktop via serviço CLI. Nomes repetidos geram impacto conservador em todos os candidatos; não há inferência de proprietário. O histórico, quando disponível, preserva relações perdidas. Sem inventário anterior só as relações atuais são conhecidas. `evidence` orienta revisão; não converte texto em fato. Campos nulos e fatos vazios significam que o inventário independente não atesta autoridade, não que o store foi inspecionado.
- O relatório inclui adições e baixas de IDs e caminhos (rename = baixa + adição), alterações, dependentes transitivos e IDs vivos afetados. Compara conjuntos exatos do catálogo e snapshot da raiz; filhos de drill precisam de cadeia e âncora válida e não contam como cobertura. `unanchored` inclui hash divergente ou caminho sem âncora da unidade. `orphaned` indica âncoras já ausentes da árvore. O relatório estrutural **não** é a fila D24 do reparador. Cruzar com o guard D25 e a exportação D21 antes de publicar. Utilidade segue desconhecida até provar conteúdo, autorização, frescor e leitura nativa. Sem store não fabricar donos nem preencher recibos.
