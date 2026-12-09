# Maestro — entendimento local L2: autoridade, aprovação e skills

H: `1cde2ff7a71bcf7aecb5d030917b577165135d38` (corpo, decisões e oracle históricos). P: comparação estática `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. Predecessores candidatos: `s3-l1-maestro` e `s3-l1-integrations`, ainda não admitidos. Oracle H: `oracles/L2-all.json`, L2-A1/A2. Contratos locais, não publicação Atlas. Afirmações H salvo P explícito. IDs S3-R remetem a notas 18–24. Sem nova aprovação ou execução.

## 1. Modelo mental mínimo

Maestro conduz e integra, não é executor central, implementador de produto ou autoaprovador. Autoridade nasce da composição e dos gates. P: board proposals e pedidos de movimento são declarados para seats não-review; movimento/atualização do plano permanece com Maestro. Lucy ganha descriptor de review; Archie pode rascunhar hook inativo, não publicar. Registro não prova grant efetivo.

A identidade H é `projectId + sessionId + memberId` (`ComposedActor`); IDs canônicos não são labels. Task lógica e child Session são relacionadas, não substitutas. P: a materialização adiciona marca nativa e superfícies por role; ancestry, disponibilidade e authority precisam ser comprovadas na composição real.

Há quatro camadas que precisam ser separadas em qualquer diagnóstico:

1. **Intenção e plano:** playbooks, guides e work package dizem o que se pretende fazer.
2. **Identidade e autorização:** actor, revisão, aprovação, reservation e permission snapshot dizem quem pode tentar.
3. **Execução:** Core cria/retoma a child Session e o execution host traduz turns e ferramentas.
4. **Aceite:** recibos, cold review, checks e decisão do owner dizem o que foi observado; nenhum deles é produzido apenas porque o plano existe.

## 2. Aprovação existente, mas prompt ou child mudou — caso L2-A1

Uma aprovação governada não é uma permissão genérica para “qualquer tarefa parecida”. O caminho permitido é:

1. O plano/contexto/policy/task atuais são materializados e hasheados. A apresentação ao owner deve ser a revisão exata, na mesma Session.
2. A resposta selecionada do owner deve ser genuína, ter `role=user`, pertencer à mesma Session e ser posterior à apresentação. Não pode existir qualquer mensagem intermediária com `role=user` (inclusive sintética) entre a apresentação e essa resposta. Resposta sintética, ambígua, anterior ou em outra Session não aprova; `reply-synthetic` e `reply-not-immediate` são recusas distintas.
3. A autorização preserva revisão, validação, contexto, policy e task hashes. Alterar o prompt, escopo, intent hash, seat ou permissão torna o binding incompatível.
4. Antes de criar o trabalho, o host compara o seat e a intenção pedidos com a autorização. Um mismatch deve recusar sem reservar outro child.
5. H: reservation write-once para child Session exata, permission snapshot e revalidação antes do primeiro turn. P: criação e reutilização verificam evidência atual de plano, validação, contexto e binding e delegam freshness. Ausência, invalidade ou desatualização não equivalem a aprovação; concorrência e enforcement global não exercitados.
6. Resume estrito só continua trabalho retido do mesmo projeto/member e filho direto esperado.

Portanto, se o prompt ou a child Session proposta mudou, o sistema não deve ampliar a autorização nem reaproveitar silenciosamente a approval. O resultado correto é HOLD/recusa com o mismatch; o operador volta à revisão/aprovação correspondente. Repetir o mesmo token ou renomear a ferramenta não muda o binding.

Nem toda Task é governada. P: preparação de review local solicitada pelo owner é separada de admissão governada. Card estruturado, resultado bloqueado ou indisponível não é receipt de admissão; allow rule ou descrição não substitui gates.

## 3. Novo companion UTF-8 em uma skill — caso L2-A2

O companion entra na árvore autoral declarada. P: gerador e descriptor usam a raiz comum `modules/specialists/<id>` (exemplo `modules/specialists/backend/skills/backend-implement/...`); locators V1 permanecem históricos.

- O membership da raiz e os bytes do novo arquivo tornam-se inputs. Nome precisa ser portável, arquivo regular, UTF-8 e sem symlink/escape.
- `SeatSkillContent` valida a árvore e o contrato de conteúdo. O grant é da root seat-scoped e cobre seus descendentes; adicionar companion não cria novo seat nem nova autoridade.
- H: gerador lê árvores declaradas e produz módulo virtual Bun/Node; não editar gerado. P: build adiciona checagem do catálogo de Lucy e casos de regressão para suas roots; packaged-skills expõe entrada de digest. Receita/teste autoral não prova build instalado.
- H: execução de fonte lê árvore; build compilado requer embed, membership e cache versionado por digest. P: recipe CLI acrescenta verificação de inputs congelados e novos artefatos; extração/cache e instalação real não exercitados.
- Uma orientação que precisa estar disponível ao seat em runtime deve estar na árvore embarcada. Uma skill de manutenção em `.orchestra/skills/` pode orientar contribuidores, mas não substitui o payload do seat.
- O owner da árvore mantém o texto. O owner do gerador/empacotamento mantém validação, virtual module e extração. Maestro coordena a mudança; não ganha implementação de produto ou autoaceite.

Links para Relay ou outros componentes são navegação até que o conteúdo desses resultados consuma realmente os bytes. Navegação não deve provocar rebuild/invalidação de um resultado Relay independente.

## 4. Decisões locais de manutenção

| Mudança | Fonte de verdade | Não fazer | Evidência mínima |
| --- | --- | --- | --- |
| Label de seat | config `agent.<id>.name` / `labelEnv`, com validação | renomear ID canônico, hardcodear label em routing | resolver mostra ID estável e label esperado |
| Novo seat/role | roster + definição + profile/gates | copiar ID de seat nativo em agente customizado | composição, permissão e teste negativo de caller |
| Novo tool governado | registry/schema + owner gate + ToolSafety + playbook sincronizado | achar que descrição/prompt autoriza | owner correto passa; caller errado e estado incompleto recusam |
| Mudança de approval | objetos versionados e hashes atuais | aceitar reply antiga ou reservation diferente | revisão, reply, child e permission snapshot vinculados |
| Mudança de skill | árvore autoral + gerador + extraction | editar `*.gen.ts` ou apenas docs repo-only | membership/bytes, build e cache extraído coerentes |

## 5. Falhas e limites

H: roster textual não prova disponibilidade; prompt não amplia profile ou paths. P: policy efetiva combina agent/session e é reavaliada no settlement positivo; não prova confinamento global ou concorrência. Leitura de contexto Atlas por Lucy declarada não concede mutation/ownership. Não transferir garantias entre plataformas.

Este L2 preserva os casos H e propaga deltas estáticos P. Contabilidade de reservas/budget sobreposto e transferência extraída do workflow exigem evidência delegada para preservação de settlement/concorrência. J1/J2, approval real, build, CI, binding e publicação pendentes.
