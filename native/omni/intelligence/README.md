# HuGR - Fabric · Inspector offline

Alguém avisou que a suíte falhou. Abra a tentativa, veja o que foi confirmado naquele
instante e confira o relatório sem rodar a suíte de novo. O exemplo privado usa somente
os [dois históricos públicos da C0](../contracts/fixtures). Funciona sem Desktop ou serviço.

## Duas perguntas

**Um auxiliar ficou vivo depois da falha no Windows?** Em `run-win`, o evento 3 mostra
que a raiz saiu com código 1 aos 40 ms. A última amostra de 4 MiB era de 25 ms antes.
A confirmação do fim da árvore chegou aos 100 ms. Os 60 ms entre as confirmações
não provam que um auxiliar continuou vivo. O relatório apareceu aos 105 ms, no evento 5.

**A suíte Linux passou?** Em `run-linux`, faltam os eventos 2 e 3. O evento 4 confirma
a limpeza da árvore. O resultado da raiz continua desconhecido. A máquina declara CPU
sem suporte e capacidade de memória desconhecida.

## Exemplo de uso

A partir de `native/omni/intelligence/`, com Rust 1.98 e as dependências disponíveis,
estas são as duas entradas do [exemplo](examples/inspect/main.rs).

```text
cargo run --locked --example inspect -- run-win
cargo run --locked --example inspect -- run-linux --agent
```

- No Windows de exemplo, use `e` e depois `o` para ir ao fim e abrir o relatório.
  O conteúdo esperado é `hello`. Se um byte mudar, a abertura falha e a seleção continua
  no mesmo lugar. Peça a versão original ao produtor.
- Confirme cada tecla com Enter. Setas ou `p` e `n` percorrem eventos e lacunas.
  Home e End ou `h` e `e` vão aos extremos. Use `c` para copiar a referência exibida
  e `q` para sair. Se o terminal consumir as setas, as letras funcionam sem modo especial.
- Com `--agent`, a resposta ocupa uma linha JSON com foco, fatos e referências,
  sem abrir o conteúdo. A referência abaixo pode substituir o ID como argumento único.
  A seleção explícita prevalece sobre o foco automático.

```json
{"kind":"inspect","version":1,"originId":"local","targetId":"win-1","executionId":"run-win","sessionId":"checkout-1","selection":{"streamId":"trace","fromSeq":2}}
```

## Integração

**C3.** Com origem e destino resolvidos, use `Reference::whole`. Para uma citação,
use `Reference::parse` com limite. Abra o documento com `Trace::read`, indexe uma vez
com `Evidence::trace` e chame [inspect](src/read/inspect/mod.rs) com o acesso atual.
Selecionar 3 inclui 3. Retomar com `Trace::replay(3)` começa em 4. Em caso de cópias
ambíguas, peça a fonte. Para posição indisponível, ofereça abrir a tentativa inteira
como ação separada. Uma referência nunca concede acesso.

**Permissão e limites.** O exemplo mapeia apenas os dois IDs públicos, com até 64 KiB
por documento e 4 KiB por referência. A resposta mostra até oito eventos da seleção,
a contagem omitida e o contexto. Outros consumidores precisam delimitar entrada e saída,
confirmar a origem e verificar o acesso de cada leitor a metadados e conteúdo separadamente.
Sem autorização local verificável, solicite acesso ou reconexão. Faça I/O em um worker.
O nome da sessão segue a [regra da C0](../contracts/README.md).
Cada par substituto válido ocupa duas das 128 unidades UTF-16. Uma metade isolada é rejeitada
pelos dois leitores, inclusive em uma sequência de escape JSON.

**Artifacts e B4.** A origem fornece um vínculo estável por tentativa, sessão, destino,
origem, ID e versão. Reserve espaço privado antes de [abrir](src/artifacts/verify/mod.rs).
A fonte é lida uma vez, em blocos de até 16 KiB, com no máximo um byte extra para detectar
excesso. Só a cópia conferida por tamanho e SHA-256 pode ser entregue. O acesso é revisto
antes de cada bloco. A revogação impede a entrega seguinte. O consumidor responde pelos
blocos já aceitos. A cópia temporária é descartada ao fechar. Um ID nunca forma um caminho.

**B2 e B3.** Usar estes casos comuns com a fonte autorizada `local`, tentativa `run-win`.
A [contagem de bytes](src/coverage.rs) recebe a identidade completa da fonte e do canal.
São exemplos de leitura para a próxima integração. A captura ainda está fora deste bloco.

| Fonte e observação | Interpretação |
| --- | --- |
| Eventos a partir de 2 | Cobertura parcial. Antes de 2 o histórico é desconhecido. Sem nenhum evento confirmado, informar a limitação. |
| stdout com [0, 48) e [32, 64) | 64 bytes distintos. O mesmo intervalo em stderr ou PTY é independente. |
| stdout com bloco final vazio, `lostBefore=64` e `droppedBytes=64` pela mesma perda | 64 bytes perdidos uma vez, mesmo sem novos bytes. |
| stderr interrompido sem contagem | Perda de tamanho desconhecido. Não juntar texto através da lacuna. |
| Fim normal de stdout, sem confirmação do fim de outra fonte | Só stdout terminou. A limpeza em 4 ainda permite o artefato em 5. |

## Aceite na CI remota

O [gate do Fabric](../scripts/ci.mjs) chama [a etapa B1](ci.py) em Linux, macOS e Windows.
Ela seleciona explicitamente `intelligence/Cargo.toml` e o pacote `fabric-intelligence`.
Preserva os testes de contrato da C0. O filtro do workspace da raiz não restringe os casos do B1.

A etapa valida a revisão, registra as versões, roda Rustfmt e Clippy e exige os 20 casos
obrigatórios uma vez cada. A saída da suíte em release alimenta diretamente a
[comparação com TypeScript](tests/b1/trace/parity.mjs). Somente documentos públicos de teste
entram nessa comparação. Ausência de evidência, filtro vazio e timeout impedem o aceite.

A CI aplica cada alteração abaixo em uma cópia temporária, exige a falha específica
e restaura a cópia. A suíte final roda no checkout original.

| Pacote | Alteração deliberada | Caso que deve falhar |
| --- | --- | --- |
| WP01 | Aceitar sequência repetida | `strict_sequence_even_when_both_events_are_samples` |
| WP02 | Excluir o primeiro evento selecionado | `exact_selection_does_not_consume_or_change_replay` |
| WP03 | Remover a comparação de SHA-256 | `open_only_the_bound_bytes` |
| WP04 | Ignorar a seleção explícita na entrada do exemplo | `actual_input_and_agent_output_round_trip` |

A etapa executa a jornada da tentativa Windows em 30 processos novos por sistema.
As linhas `B1 release` registram bytes e tempos de abertura inicial, navegação no índice
e verificação. A abertura mede a primeira leitura do processo, sem presumir cache de
disco vazio. O pico de RSS inclui o processo de teste. No Windows, a medição usa o pico
até a confirmação da entrega. Nos demais sistemas, considera a vida inteira do processo.
Use as medianas como referência por sistema, sem extrapolar para outras cargas.
O aceite exige `B1 verified` nos três sistemas para o mesmo SHA.

## B2 · Observe com fontes controladas

**O teste do cupom travou?** Em 30 segundos, o executor passou de 335 para 347
casos concluídos de 500. Há 12 novas conclusões. Sem a contagem, os mesmos 9 segundos
de CPU confirmam atividade e deixam o progresso desconhecido. Silêncio por si só
não pede intervenção.

As três entradas do [exemplo privado](examples/observe.rs) usam dados de demonstração.
A URL exata seleciona uma resposta local de exemplo. Nenhuma delas inicia um comando
gerenciado, acessa a rede ou requer o Desktop.

```text
cargo run --locked --example observe
cargo run --locked --example observe -- --agent
cargo run --locked --example observe -- https://github.com/example/cart/actions/runs/123
```

No teclado, use `f` para fixar a amostra, `n` para receber a falha e `v` para voltar
ao presente. Confirme cada ação com Enter. Se a janela já perdeu o evento, a seleção
fica indisponível até uma nova escolha. O agente usa o mesmo resumo. No exemplo de
Actions, Windows falhou e Linux continua. O resultado global permanece desconhecido.

### Cinco critérios de revisão

1. **Sucesso.** Uma pessoa pode rever o passado enquanto outro leitor acompanha o
   presente. Uma falha de job merece atenção mesmo com o workflow ainda em andamento.
2. **Completude.** [WP01](src/live/source/mod.rs) recebe pedidos e tentativas validados
   pela C1 ou emite GETs para o host autorizado. [WP02](src/live/observe/mod.rs)
   interpreta as medições. [WP03](src/live/readers/mod.rs) mantém cursores, posição
   fixa e espera. [WP04](src/live/view/mod.rs) compõe as respostas. O Inspector reutiliza
   a evidência do B1. Abrir o relatório continua sendo uma ação separada.
3. **Invariantes.** O host mantém a autoridade, o relógio monotônico e a única drenagem
   do Core. Só use o mesmo grupo para acessos comprovadamente equivalentes. Revalide
   a autorização de metadados, detalhes e conteúdo em cada operação. Em caso de revogação,
   remova o leitor e suas pendências. Desconexão exige recuperar a chave original com
   nova autorização. Um prazo de observação jamais encerra o trabalho observado.
4. **Qualidade.** Uma janela emprestada por fluxo. O host reserva por canal até 64
   leitores e até 64 KiB por resposta, com uma pendência por leitor. Os blocos têm
   posição em bytes entregues, ordinal estável e perdas na origem separadas. Reenvie
   o bloco desde o último consumo efetivo. Só confirme com `ack` após a entrega.
   Ao perder bytes, descarte a linha parcial. Nunca some o total de perdas à mesma
   lacuna imediata. O produtor deve separar blocos a cada perda e sinalizar cada fim.
5. **Aceite.** [A etapa de CI](ci.py) exige os testes de B1 e B2 por nome, com controles
   negativos em cópia temporária. Em B2, remove a verificação da instância, usa CPU
   como progresso, avança antes do consumo, ignora a seleção e mistura tentativas de
   jobs. Cada controle precisa falhar no caso esperado. A suíte restaurada precisa passar
   em Linux, macOS e Windows na mesma revisão.

### Integração do host

A C1 entrega alterações por chave de pedido e posições monotônicas por fluxo. Uma
tentativa avulsa usa a identidade do Trace. A origem confirma a continuidade da missão.
A C2 mantém só o último registro e as diferenças comparáveis. O host chama as operações
curtas em série e realiza I/O fora delas. O acesso a detalhes recebe uma função de
leitura sob demanda para a tentativa confirmada. A C3 pode continuar usando o B1.

Para Actions, uma instância de `Actions` atende até 64 leitores em até oito coletas.
Use `join`, solicite `next` sob demanda e passe o GET relativo ao cliente autorizado
do GitHub.com. Desabilite redirecionamentos externos e aplique `max_bytes` antes de
armazenar a resposta. Use `accept` uma vez por ticket. Informe o maior prazo entre a
reposição da cota e a espera pedida pelo provedor. O cliente do host preserva o vínculo
entre o GET e a origem. A C2 valida repositório, execução e tentativa e não busca logs.
A referência sem número de tentativa fica vinculada na primeira leitura confirmada.
Para uma nova tentativa use `/attempts/N`.

Uma rodada contém um GET de execução e até quatro páginas de 100 jobs, em série,
com 1 MiB de entrada total. Cadência mínima de 5 s, prazo de 10 s por GET, até 240
requisições por coleta. Recuo de 10, 20 e 40 s em falhas consecutivas. Respeite a
pausa maior da origem. A quarta falha encerra a coleta. Sem confirmação de cobertura,
não exiba fração fechada. O cliente gh instalado aceita `run view --attempt --json`.
Para controlar cada página, use as leituras GET individuais no transporte do host.

A integração arma `poll` no mesmo turno que confere a posição. O host controla o
despertar e os prazos. Para a espera de falha ou fim, o avanço bem-sucedido é consumido
sem chamar o modelo. Cada renovação técnica preserva o leitor e o prazo absoluto.
Passe pelo próximo ponto seguro do host para entregar uma alteração pendente.
Chame `leave` ao sair e descarte o transporte local que perdeu o último interessado.
A saída nunca exige uma operação de escrita no GitHub.

### Limites da prova

A CI compara 256 e 2.560 blocos de 4 KiB, com acompanhamento desligado, um leitor,
dois leitores e um parado. Mede tempo de entrega, custo da atualização, pico de bytes
pendentes, liberação de reservas, controle simulado, CPU e pico do processo de teste.
No Windows a resolução do relógio de CPU pode produzir zero em amostras curtas.
Os campos de entrega desligada são inaplicáveis. A memória residual registrada é
a reserva do Observe ao sair. O RSS inclui o processo de teste.

A comparação de espera usa o mesmo roteiro de sete rodadas com falha no fim.
A e B simulam retorno curto e longo. C e D usam renovação pelo host com e sem
Observe, mantendo o compartilhamento. As contagens medem entregas de ferramenta
e leituras controladas. Chamadas reais de modelo e economia de tokens permanecem
desconhecidas. O B5 deve medir o SDK, a drenagem e o controle reais da C1, assim
como uma tentativa autorizada do GitHub e o custo do cliente existente.

## B3 · Recorder

**O cupom falhou na tentativa 81 e passou na 82.** Abra a cópia da 81 pelo par
`(Key.copy, Key.attempt)`. O resumo mostra a saída da raiz e a limpeza da árvore.
Se o gravador caiu durante o envio do relatório, o último fato pode ser a limpeza.
A falta da referência deixa a produção do relatório em aberto.

A [jornada completa](tests/b3/journey/mod.rs) usa duas tentativas, uma pessoa e um
agente. O trecho abaixo abre a seleção do agente na cópia escolhida pelo catálogo.

```rust
let history = recording.open(&key, &reader)?;
let (_, summary, validation) = history.summary(&reader)?;
let point = Selection::new(&key.copy, 3, 3);
history.select(&reader, &point, |view| show(view.citation, view.events))?;
```

### Cinco axiomas

1. **Sucesso.** Voltar à tentativa certa sem executar o trabalho. Consultar cada leitor
   com sua própria autoridade. O arquivo do relatório só é aberto sob demanda via
   `Opening::deliver` do B1 e `History::artifact_access` a cada entrega.
2. **Completude.** A origem fornece a política efetiva. `Budget::start` com `None`
   fica desligado. `Policy::events` habilita apenas fatos. Cada `Output` adicional exige
   canal autorizado e cota por ponta. A integração consulta `Capture::wants` antes de
   obter bytes, fornece blocos já drenados e sinaliza o fim de cada fonte. Para revogar
   use `revoke` ou `cancel`. Uma escrita já entregue ao sistema pode terminar.
3. **Invariantes.** Uma drenagem na C1, cursores independentes na C2. O pedido, a
   missão e a tentativa são os originais. A raiz, a árvore e a confirmação final são
   fatos separados. `drained()` indica fim das fontes. Consulte também a adesão,
   as lacunas e os cortes. O segundo argumento do callback de `fragment` manda
   reiniciar o decodificador. Nunca interprete a saída como comandos de terminal.
4. **Qualidade.** O host compartilha um orçamento e alterna uma chamada a `Writer::step`
   por gravação em workers, inclusive ao vencerem 100 ms de espera. Os horários usam
   milissegundos Unix. Cada lote tem até 64 KiB. A fila reserva dois lotes de eventos,
   com até 4 KiB por fato e 8 MiB por histórico. Cada ponta admite até 4 MiB por canal.
   Há até 1.024 segmentos por buffer, 2.048 lotes por fluxo e duas páginas por seleção.
   São limites internos da versão. Saturação fica explícita. O índice compartilhado é
   reconstruível na passagem de validação. A seleção retorna o contexto dos lotes lidos.
   Para o resultado geral consulte o resumo.
5. **Aceite.** A CI exige os casos de [captura](tests/b3/capture/mod.rs),
   [pressão](tests/b3/buffer/mod.rs), [reabertura](tests/b3/store/mod.rs),
   [falhas de disco e isolamento](tests/b3/store/faults.rs) e da jornada. Em cópias
   descartáveis força gravação indevida, duplicação das pontas, fechamento na limpeza e
   troca de tentativa. Compara custo desligado, eventos e texto com 256 e 2.560 blocos
   de 4 KiB. Registra separadamente carga útil, memória reservada, RSS, escrita, espaço,
   validação, índice e salto. Tempos do exemplo medem operações de software.

### Responsabilidades da integração

O catálogo confiável do host mantém uma entrada `Recording` por diretório privado
exclusivo até a limpeza. Após reinício, reserva novamente as cópias com `Budget::retain`
e a política original antes de admitir novas gravações. Não use um ID como caminho.
O host verifica identidade, ação, conteúdo e vigência em `Authority` a cada chamada,
interrompe a captura revogada e retenta `CleanupPending`. A retenção é da cópia.
Uma autorização que exige contato com a origem devolve `Reconnect` quando offline.

O formato local é privado. SHA-256 permite detectar danos em arquivos sob custódia do
host. A garantia cobre queda do gravador com volume preservado. Perda do volume,
adulteração por quem controla o armazenamento e queda de energia ficam fora desta prova.
B3 usa fontes controladas. A drenagem, a parada e a liberação de vaga reais ficam para
B5. A preservação da versão do relatório é do B4. A C3 mantém a entrada de inspeção de B1.

## B4 · Artifacts

A tentativa 81 produziu um relatório de falha. A 82 já substituiu o arquivo de trabalho.
Com a versão da 81 preservada, a pessoa abre aquela falha e o agente confere os mesmos
bytes. Se alguém editar a entrega, o original continua disponível até a expiração da cópia.

### Caminho da entrega

A [jornada de referência](tests/b4/journey/mod.rs) usa uma origem controlada. O host
fornece um diretório privado, o vínculo confirmado com a versão finalizada e a autorização
do participante. Em um worker, o núcleo da operação é o seguinte.

```rust
let asset = depot.preserve(version, producer, retention, authority, &mut usage)?;
let requested = [Output { name: "report.html", version, asset: &asset }];
let ready = target.prepare(&requested, authority, &mut usage)?;
let delivery = ready.publish(authority, acknowledge);
```

Para consultar a versão preservada, use `asset.read` com a referência original e a
autoridade atual. Para recuperar o pedido, use apenas `origin.recover(key)`. Com duas
saídas e uma edição concorrente na segunda, a resposta humana pode ser
`105 · Failed · root 0 · 1/2 delivered. Destination occupied. Existing file preserved.`
O agente recebe a mesma estrutura em JSON com `effects` igual a `["published","occupied"]`.
O trabalho interno do conversor fica desconhecido até confirmação da própria ferramenta.

### Cinco axiomas

1. **Sucesso.** Entregar o arquivo completo em nome livre. Preservar uma edição mesmo
   quando ela aparece entre o preparo e a publicação. Se o nome estiver ocupado antes
   do início, abrir a versão histórica ou escolher outro destino com uma nova chave.
2. **Completude.** [Preservação](src/artifacts/delivery/preserve/mod.rs) retém uma referência
   estável sem cópia ou salva a versão transitória antes de perdê-la.
   [Publicação](src/artifacts/delivery/publish/mod.rs) prepara o conjunto e publica por
   arquivo. [Recuperação](src/artifacts/delivery/request/mod.rs) consulta o registro da C1.
   A entrega funciona com o Recorder desligado. O Cache continua adiado.
3. **Invariantes.** O host vincula a intenção ao produtor, versões, pasta e nomes exatos.
   A C1 registra a intenção antes dos efeitos, protege a geração da missão, autoriza cada
   publicação e confirma o resultado. Sem confirmação, consultar a chave original.
   Um arquivo visível sozinho não comprova a entrega. Um código de saída zero pode
   coexistir com falha de entrega. Um arquivo publicado nunca é apagado para reverter o lote.
4. **Qualidade.** Compartilhar `Budget` com o Recorder. Até 32 saídas por pedido,
   reserva do conjunto antes da cópia e SHA-256 em blocos de 16 KiB na mesma passagem.
   Cada entrega usa um temporário independente em diretório privado no volume de destino.
   A ligação física cria exclusivamente o nome final. A remoção posterior retira só o
   nome privado. A pendência conserva a reserva até `depot.retry()` concluir a limpeza.
5. **Aceite.** A CI exige os casos de [preservação](tests/b4/preserve/mod.rs),
   [concorrência e limpeza](tests/b4/publish/mod.rs) e recuperação. Em cópias temporárias
   aceita uma tentativa errada, força sobrescrita e admite um pedido repetido. Cada
   regressão precisa derrubar o respectivo caso antes da suíte restaurada. A medição
   usa um [relatório real da QA](../docs/evidence/qualification-2026-12-03/runs/27685c8a/full-qa/negative/report.md)
   e um [produtor controlado](tests/b4/cost.rs) que escapa texto em HTML. A falha
   intencional da QA continua registrada.

### Onde a garantia vale

O host só qualifica o destino quando controla os ancestrais, a pasta privada, as permissões
efetivas e o volume local com suporte a ligações exclusivas. No Windows isso inclui as ACLs
herdadas. A C2 verifica novamente as condições observáveis antes de publicar. Os metadados
ajudam a detectar mudanças. A garantia depende da custódia exclusiva do temporário.
Se faltar essa garantia ou o produtor não permitir saída privada, passar `None` a
`submit` como destino qualificado. A operação termina antes do início.

Mantenha o proprietário das cópias e o orçamento ativos até a limpeza. A retenção da
versão pertence ao catálogo do host. Descarte o objeto expirado em um worker e confira
as pendências. O adaptador da C1 deve fazer a admissão durável e a consulta autenticada.
B5 qualifica o rustdoc supervisionado, o reinício da origem e a integração real.

## B5 · Prova integrada da C2

O checkout mostra **0 falhas**. A suíte terminou, o filtro saiu com código 2 e o gerador
publicou o resumo do que conseguiu ler. A pessoa pode abrir a saída da etapa 92 e o
agente pode citar o mesmo evento. Com permissão para ler o diagnóstico, ambos encontram
a linha 84 sem `status`. Sem essa permissão, o código 2 continua visível e a causa fica em aberto.

[Exemplos, limites e matriz de aceite](tests/b5/README.md) · O host de teste controla as
origens locais. A integração com o runtime da C1 e a qualificação do produto ficam pendentes.
