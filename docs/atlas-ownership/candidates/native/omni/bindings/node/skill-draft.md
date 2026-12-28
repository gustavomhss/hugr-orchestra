# Omni Node: manutenção do binding

## Estado e escopo

Rascunho privado para revisão, não oficial. Escopo: binding Node do Omni, no dev auditado. Não instalar, publicar ou ativar. Owner e tier não definidos. Esta versão não é prova de consumo pelo Maestro.

## Comportamento verificado

Ao revisar ordem e falhas de promessas, comece pelo executor do binding. Ele faz o primeiro poll do trabalho na thread JavaScript chamadora e retoma a execução pelos wakeups do executor. Se o objeto Settle for descartado antes de concluir, a promessa pendente é rejeitada. O resultado não diz quando I/O termina nem quando o sistema operacional recolhe um processo.

## Como trabalhar na unidade

1. Separe mudanças no agendamento do executor, no consumo da saída, no teardown e na tradução de erros. Uma prova de um caminho não qualifica os demais.
2. Para uma mudança no executor, compare o primeiro poll, a retomada e a rejeição por descarte com a fonte da revisão. Se o blob divergir, retire a afirmação do conjunto verificado até rever o delta.
3. Para I/O, teste separadamente uma saída entregue antes de um erro, a próxima leitura rejeitada, detach e EOF. Identifique qual leitura produziu cada evento.
4. Para teardown, trate sinal de conclusão, expiração do prazo e recolhimento observado pelo sistema operacional como resultados separados. Não deduza recolhimento do fato de o hook retornar.
5. Para erros, separe falha de inicialização, erro do trabalho e falha de construção do erro JavaScript. Registre o resultado de cada fronteira; não generalize a forma do erro para todos os casos.

## Limites e pendências

A evidência revisada disponível para filhos e drenagem, teardown, execução de run e mapeamento amplo de erros cita versões anteriores. Esses comportamentos ficam pendentes; os passos acima são orientações de revisão, não testes já executados ou fatos verificados. Colete provas específicas no dev exato para cada caminho antes de promover o texto. Não refaça Genesis em bloco.

## Papel consultivo, dependências e consumidores

Esta unidade liga operações assíncronas nativas ao ambiente JavaScript. A orientação de revisão não atribui autoridade nem substitui prova de runtime.

- Dependências no dev: primitivas de concorrência e futures de Rust, tipos N-API e módulo de erros interno (exec.rs:9–21, 35–72).
- Consumidores no dev: child.rs e run.rs invocam exec::promise; teardown.rs agenda trabalho com exec::spawn (child.rs:121–136, 299–367; run.rs:14–31; teardown.rs:53–82). São arestas estáticas, não reafirmações dos contratos defasados de cada consumidor.
- Armadilhas: retorno do hook não prova recolhimento pelo sistema operacional; uma amostra de saída não prova drenagem; um caminho de erro não prova todos os demais.

Dono e nível seguem sem ratificação. Este Markdown é uma adaptação editorial privada; reproduzir seus bytes não equivale a executar o materializador compilado nem a provar leitura nativa.
