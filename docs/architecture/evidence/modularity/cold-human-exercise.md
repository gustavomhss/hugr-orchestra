# 90-E — exercício de navegação com participante independente

**Estado: preparado; avaliação humana não realizada.**

Este roteiro prepara a verificação humana exigida por
[restructure-plan.md](../../restructure-plan.md), seção 90-E. Um resultado de agente
ou uma lista de verificações automatizadas não preenche essa exigência.

## Preparação

O responsável indica um commit exato e entrega ao participante esta solicitação e o
[README da raiz](../../../../README.md). O participante não deve ter trabalhado neste
corte nem recebido a localização do módulo. Registre a familiaridade prévia com o
repositório e toda ajuda recebida. Não leia a solução ou a revisão de outro participante
antes de registrar a própria navegação.

Use uma branch isolada a partir do commit indicado. Leituras e mudanças de fonte
seguem o fluxo GitHub autorizado da campanha; execução, imports de produto,
testes, geração, builds e typechecks ocorrem apenas em Linux GitHub Actions.

## Solicitação de manutenção

Encontre o módulo responsável por criar e remover cópias de projetos. Acrescente ao
README desse módulo um exemplo curto de consumo da API pública que cria uma cópia
a partir de um contexto Location já inicializado pelo produto. Use os tipos e inputs
reais. Explique quem fornece o serviço, a duração desse contexto e a diferença entre
encerrar o contexto e remover explicitamente a cópia.

A alteração deve ficar na documentação do módulo encontrado. Preserve comportamento,
schemas, imports públicos e composição existentes. Não crie uma segunda camada,
registro ou implementação, nem opere sobre dados de usuário.

Localize os checks declarados pelo módulo e execute-os pelo caminho Linux Actions
previsto no repositório. Registre os comandos, diretórios, seleção de casos, commit e
links das execuções efetivas. Não amplie para uma nova matriz completa.

## Registro do participante

Preencha depois da tentativa, mantendo falhas e dúvidas observadas.

| Campo | Observação real |
| --- | --- |
| Participante humano | Não informado |
| Data e familiaridade prévia | Não informado |
| Commit de partida | Não informado |
| Primeiro documento aberto | Não informado |
| Caminho de navegação e buscas usadas, em ordem | Não informado |
| Tempo até localizar o módulo e sua entrada pública | Não medido |
| Owner, README, entrada pública e dependências encontrados | Não informado |
| Ambiguidades, links incorretos ou caminhos concorrentes | Não avaliado |
| Ajuda recebida e em que momento | Não informado |
| Alteração realizada: commit/PR e arquivo | Não realizada |
| Comandos, diretórios e seleção dos checks | Não executados |
| Actions: links, SHAs e resultados observados | Não executados |
| O que ficou claro e o que dificultou a tarefa | Não avaliado |
| Avaliação humana da navegabilidade | Pendente |

## Aceitação e encaminhamento

O responsável revisa a alteração e os resultados vinculados aos SHAs reais. A
avaliação deve demonstrar localização do módulo, uma alteração limitada e execução
dos checks declarados. Ajuda que forneça a localização antes da descoberta deve ser
registrada e não pode ser apresentada como navegação independente.

Se a tentativa revelar um defeito, registre o local e um cenário reproduzível;
corrija-o no escopo correspondente e qualifique os inputs afetados antes do
congelamento final. Falha de infraestrutura, check não iniciado ou teste não executado
continua pendente. Este roteiro, por si só, não conclui 90-E.
