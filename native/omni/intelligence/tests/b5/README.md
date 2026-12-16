# B5 · Prova integrada

## 1. Sucesso

O agente reabre a saída do filtro e a pessoa chega ao mesmo evento usando a navegação
do Inspector. Uma conversão avulsa gera outro pedido. Recuperar sua resposta preserva
a edição que a pessoa fez depois da entrega.

## 2. Completude

A CI de `omni.yml` executa [ci.py](../../ci.py) no manifesto privado. Use o mesmo SHA
em Linux, macOS e Windows. Acompanhe o passo Fabric Intelligence B1 até a linha
`B5 receipt` e confira o resultado do restante do job em cada sistema. A suíte inteira
roda antes das medições. As reaberturas usam os binários release já identificados.

| Exemplo reproduzível na CI | Evidência esperada | Dependência para o aceite final |
| --- | --- | --- |
| [P7](pipeline/mod.rs) · 82 nomes de testes aprovados de B1 a B4, duas linhas de cabeçalho, alterações controladas no fluxo | `B5-P7` recusa 0/2/0, 1/0/0 e 10 de 82. Aceita 0/0/0 com cobertura total. A referência da 92 seleciona o evento 3. A 93 produz o relatório. | C1 fornece os IDs, a contagem, o diagnóstico autorizado e a execução dos três processos. |
| [Actions](actions/mod.rs) · leitura terminal e [espera real](actions/live.rs) | Dois GETs verificam a tentativa 1 do B4. Uma segunda tentativa independente deve estar ativa, mudar e terminar. Uma só coleta alimenta as duas leituras. | Os três jobs Observe precisam emitir `B5 external receipt` para a mesma tentativa autorizada. Uma recusa de acesso ou prazo vencido interrompe a prova. |
| [Pressão](pressure/mod.rs) e [barreira de escrita](pressure/blocked.rs) | Em 3 MiB, separar atraso de 768 KiB, perda de 64 bytes e corte de 2 MiB. Reabrir após descartar os objetos, preservar a versão e revalidar acesso. Com uma escrita parada, o outro leitor e a entrega avançam. | C1 comprova a drenagem única, os bytes do SDK, a parada da árvore e a devolução da vaga uma vez. |
| [Entrega](delivery/mod.rs) · pedido separado, sem Recorder | O runner converte o Markdown de QA negativo com rustdoc 1.98.0. O teste recebe o HTML e confere o hash, a versão 104 após substituição, destino ocupado, entrega da 105 e recuperação da mesma chave após edição. A QA continua negativa. | C1 supervisiona a conversão, persiste a intenção e comprova a recuperação após queda. O teste usa a origem em memória de B4. |

## 3. Invariantes

Sem segunda drenagem, novo banco, Cache ou mudança de contrato. A C3 recebe a referência v1.
A CI não inicia, cancela nem repete o workflow observado. O job manual usa o token
efêmero de leitura apenas no [transporte da prova](qualification/observe.py). O processo
Rust recebe os metadados pelo canal de entrada. A API fica fixa em api.github.com,
sem redirecionamentos, logs, artefatos ou escrita. Um 403 registra o código e os limites
numéricos disponíveis. Falta de cabeçalhos deixa a causa indeterminada.

### Como reproduzir a parte externa

Em `omni.yml` na branch `fabric-intelligence`, fixe `ref` no SHA completo e informe
`observe_attempt` como `https://github.com/OWNER/REPO/actions/runs/ID/attempts/N`.
Use uma tentativa pública independente em andamento. Deixar o campo
vazio mantém a suíte controlada e não concede crédito externo. A tentativa precisa ter
até 100 jobs, cobertura completa e no máximo 1 MiB por rodada. O host consulta a tentativa
e uma página em série, com limite de 10 s por GET, 15 s entre rodadas e até 80 rodadas.
A fila do executor pode fazer a primeira leitura chegar tarde demais.

O host C e o Observe D decidem sobre a mesma resposta. A pessoa vê mudanças enquanto
o agente espera a primeira falha ou o fim. Se um job já falhou, o agente recebe o aviso na leitura inicial.
A saída do agente preserva a espera real da pessoa até a conclusão global. Um aviso
inicial sozinho nunca conta como transição. O fim exige conclusão global, todos os jobs terminados e nenhuma nova consulta.
Compare as rodadas de entrega, o número de GETs, atualizações, despertares e tempos de
processamento. Os tempos com comunicação entre processos incluem o transporte local.
O roteiro A–D controlado segue em B2. Chamadas ao modelo e tokens permanecem desconhecidos.

## 4. Qualidade

| Escopo | Casos de referência e rastreabilidade |
| --- | --- |
| O1–4, C0.2, C0.4, C0.7 · B, G · correção 5 | [Vínculos, serviço e missão](../b2/source/mod.rs), [contadores](../b2/observe/mod.rs), P7 e [espera](../b2/journey/mod.rs) |
| INS1–4, C0.1 · A, F · correções 4 e 7 | [Paridade v1](../b1/trace/parity.mjs), [seleções](../b1/inspect/mod.rs), [teclado](../b1/journey/mod.rs), P7 e [janela](../b2/readers/mod.rs) |
| REC1–4, C0.6 · B, D, E, H | [Adesão](../b3/capture/mod.rs), [falhas](../b3/store/faults.rs), pressão e [reabertura](pressure/report.rs) |
| ART1–4, C0.3, C0.5–7 · C, E, G · correções 2 e 3 | [Preservação](../b4/preserve/mod.rs), [publicação](../b4/publish/mod.rs), [origem](../b4/journey/mod.rs), P7 e entrega |

A carga usa 256 e 2.560 blocos de 4 KiB, um por passo lógico. Compara desligado, Observe,
Observe com eventos e Observe com texto. Tetos de 32 MiB de memória, 64 MiB em disco e
dois workers, incluindo a reserva separada de 8 KiB para os leitores quando ligados.
A barreira independente usa 8 MiB, 32 MiB e dois workers. Verifique a recusa do terceiro
trabalho e a liberação das reservas. A CI mede CPU do processo, pico de RSS, primeiro bloco,
maior atraso, tempo de produção, desligamento dos leitores e duração total. O ensaio aumenta
o volume em 10×. A taxa sustentada de um produtor da C1 ainda precisa ser medida.

## 5. Definição de pronto

[Qualificação](qualification/b5.py) exige que três regressões em cópias descartáveis
derrubem os casos correspondentes. Confiar só na última etapa, atribuir atraso ao Recorder
ou tentar publicar duas vezes, mesmo se a segunda tentativa falhar. O parecer também testa
a retirada de uma plataforma, troca de SHA, perda de medição e falta de observação externa.

O integrador confere os três recibos locais e os três externos na mesma revisão e execução. Uma violação
confirmada reprova. Uma prova obrigatória ausente deixa o parecer pendente. Para aprovar,
exigir também as três jornadas reais da C1, observação de mudança no GitHub, [K1–K8](../../../PLAN.md)
nos três sistemas e ausência de regressões críticas. A CI de componentes não mede esses
indicadores do produto. Nenhuma estimativa de economia de chamadas ao modelo entra no aceite.
