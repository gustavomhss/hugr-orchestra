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
O leitor exige texto Unicode válido. Um substituto UTF-16 isolado em um nome, aceito
por JSON.parse quando escapado, é recusado pelo leitor Rust. C0 precisa alinhar esse limite.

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

## Pedido de integração à C0 · CI remota

A raiz executa um workspace diferente. Selecionar explicitamente este manifesto em
Linux, macOS e Windows, a partir de `native/omni`, preservando os testes da C0.
Registrar o SHA, sistema, pacote, versões e nomes dos casos que passaram. Conservar
a saída completa do teste Rust em UTF-8 como `b1.log` para a comparação com TypeScript.

```text
cargo fmt --manifest-path intelligence/Cargo.toml --all -- --check
cargo clippy --locked --manifest-path intelligence/Cargo.toml -p fabric-intelligence --all-targets -- -D warnings
cargo test --locked --manifest-path intelligence/Cargo.toml -p fabric-intelligence --all-targets -- --show-output
node --experimental-strip-types intelligence/tests/b1/trace/parity.mjs b1.log
```

Exigir os casos da biblioteca e de [B1](tests/b1.rs), sem filtros ou casos ignorados.
Usar Node 22.17 ou compatível. A comparação usa apenas documentos públicos de teste.
Em cópias isoladas, aplicar uma alteração por vez e exigir falha do caso indicado.
Restaurar e repetir no SHA final. Ausência de evidência ou timeout impede o aceite.

| Pacote | Alteração deliberada | Caso que deve falhar |
| --- | --- | --- |
| WP01 | Aceitar sequência repetida | `strict_sequence_even_when_both_events_are_samples` |
| WP02 | Excluir o primeiro evento selecionado | `exact_selection_does_not_consume_or_change_replay` |
| WP03 | Remover a comparação de SHA-256 | `open_only_the_bound_bytes` |
| WP04 | Ignorar a seleção explícita na entrada do exemplo | `actual_input_and_agent_output_round_trip` |

Para medir na CI, isolar a jornada Windows em perfil release, com 30 processos novos
por sistema. Registrar pico de RSS do processo de teste e preservar as linhas
`C2-JOURNEY` com bytes e latências de abertura inicial, navegação no índice já carregado
e verificação. A abertura mede a primeira leitura do processo, sem presumir cache de
disco vazio. Comparar os dados brutos por sistema. O resultado funcional e o custo
permanecem pendentes até a execução remota.
