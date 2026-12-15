# Impacto no consumo do Lean · diagnóstico por plataforma

Uma execução, sem integração no produto, sem ativação do terminal e sem usar os resultados
para aprovar K4. Comparar o mesmo consumidor público em Node 22.23.5, trocando somente
a implementação que executa os comandos. Usar a interface de captura completa de cada
lado (spawn com buffers no Node, run com bytes no Omni). Incluir o custo da entrega ao Lean.

- Fixar HuGR-Lean 4c1558e93c9f50858676545c84636342a61fa7fa. Compilar o TypeScript
  do checkout no CI e criar uma mudança de uma linha no README apenas nessa cópia.
- Conferir o ZIP, o pacote Linux do lock 0.1.0, o addon, o supervisor e os dois arquivos
  JavaScript do lock usados em tempo de execução. Não testar instalação ou publicação npm.
- Em um consumidor já iniciado, rodar status, diff, busca de readonly no código real
  e último commit. Medir o tempo do grupo completo com filtro de biblioteca para cada saída,
  em série e em paralelo. A busca usa uma thread para preservar a ordem.
- Separadamente, iniciar um chamador Node novo por amostra, buscar readonly e fornecer
  a saída completa ao CLI filter do Lean por stdin. O tempo inclui a inicialização do
  chamador, a primeira carga do executor, a busca, a filtragem, a emissão do recibo e
  o encerramento. O custo de iniciar o supervisor está incluído. Cache de arquivos aquecido.
- Exigir igualdade de saída bruta, erro, código e apresentação. Exigir redução real
  para status e busca. Conferir também o erro de referência Git inexistente antes das
  medições. Nenhum resultado divergente, timeout ou amostra incompleta é válido.
- Seis pares de aquecimento salvos em separado. Medir 100 pares por cenário alternando
  a ordem dos braços a cada par, com rotação dos três cenários. Sem recorte de extremos.
  Para cada braço calcular mediana e p95 pelos postos 50 e 95. Registrar a diferença
  dos percentis e, separadamente, os percentis das diferenças pareadas.
- Não inferir significância, equivalência, desempenho em outras máquinas, cobertura de
  sinais, PTY, integração no shell ou aceleração em todos os usos a partir deste ensaio.

## Extensão aos Macs e Windows

Usar uma única matriz independente em macOS 15 Intel e ARM64, Windows Server 2022 x64
e Windows 11 ARM64. Mesmo checkout Lean, Node, comandos, cenários, amostras, ordem e
verificações da coleta Linux já encerrada. Manter o Linux original, sem nova coleta.
Registrar os pares completos à medida que terminam fora da região cronometrada.
Um arquivo parcial não comprova um cenário completo.

Em cada runner, conferir o ZIP arquivado, o tarball nativo do lock e cada arquivo
do pacote. Para Windows x64 restaurar os dois tarballs com a receita versionada e exigir
ambos os hashes. Carregar exatamente os dois arquivos JS do lock usados pelo consumidor.
Preservar bytes LF dos blobs originais em entradas protegidas por hash.

Resolver git e rg por caminho absoluto nos dois executores. Manter os nomes literais
na entrada do filtro. O processo novo lê o mesmo manifesto de caminhos. Usar
[ripgrep 15.1.0](https://github.com/BurntSushi/ripgrep/releases/tag/15.1.0) nativo com
hash fixado para os quatro alvos. No Windows preservar também as variáveis do sistema
e caminhos temporários nos dois braços. O Linux usou rg 14.1.0. Comparar cada braço
com seu controle local. Não agregar tempos de sistemas ou execuções diferentes.
