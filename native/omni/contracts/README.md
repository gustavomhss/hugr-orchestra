# C0 · Contratos de integração do HuGR - Fabric

Exemplo de uso. O Windows devolveu código 1, a árvore terminou 60 ms depois e há um relatório verificável.
Do Linux só sabemos que a árvore terminou. O resultado se perdeu na reconexão. Qualquer consumidor deve
conseguir explicar essa diferença com [os mesmos dados](fixtures/).

Esta base interna permite trabalhar em paralelo. A API pública e o protocolo do supervisor continuam congelados.
O trabalho acontece na raiz de [hugr-fabric](https://github.com/gustavomhss/hugr-fabric).
Use `wp/fabric-contracts` para a integração, `wp/fabric-runtime` para C1, `wp/fabric-intelligence` para C2
e `wp/fabric-platform` para C3. Somente revisões integradas na `main` seguem para o Orchestra.
A cópia em `native/omni` recebe a árvore completa pelo fluxo de sincronização do consumidor.
Não edite essa cópia para desenvolver o produto.
Cada uma é dona do seu diretório, incluindo exemplos, testes e documentação. A integração é coordenada por C0.

| Frente | Diretório | Primeira prova que alguém consegue usar |
| --- | --- | --- |
| C1 Runtime | `runtime/` | Dar nome à execução, acompanhar de dois lugares e liberar a árvore uma vez. |
| [C2 Intelligence](C2.md) | `intelligence/` | Voltar à falha, abrir o relatório correto e explicar uma lacuna. |
| [C3 Platform](C3.md) | `platform/` | Comparar dois destinos e distinguir falha, ausência de suporte e falta de evidência. |

## Acordo v1

[Tipos e replay](v1.mts) · [leitor JSON](parse.mts) · [casos de contrato](v1.test.mjs).
Em Node 22.17 com `--experimental-strip-types`, ou Bun, importe diretamente os módulos .mts.
Leia uma string JSON com `parseTrace(json)`. Use `replay(trace, cursor)` para receber
`{ events, cursor, missing }`. Para outras linguagens, confira o mesmo JSON e os mesmos casos de rejeição.

- **Execution** identifica uma tentativa iniciada. Retry gera outro ID. Um erro antes de spawn continua sendo
  erro de admissão ou criação. **Session** agrupa tentativas, tem ID estável, nome de exibição e responsável
  pela vida do processo. Nem o nome, nem o ID, nem um PID autorizam controle. Use nomes sem dados privados.
- **ExecutionTarget** identifica o destino na hora da execução. **Capabilities** declara o que ele consegue
  fazer. Desconhecido, indisponível, medido e imposto têm sentidos distintos. Só anuncie o que foi verificado.
- **Event** pertence a uma execução. Um escritor por fluxo atribui `seq` a partir de 1. O cursor é exclusivo,
  guardado por ID de execução e fluxo. Relógio Unix em ms serve para exibição. A ordem vem de `seq`.
  O primeiro evento é `started`. Uma fatia pode ter lacunas. O leitor conta ausências até o último evento
  conhecido. Nada permite inferir que o fim de um arquivo seja o fim do trabalho.
- `root-exited` traz o resultado de wait. Só `reason=exit` e código 0 indicam sucesso do comando.
  `tree-stopped` exige confirmação do término da árvore. Pode haver artefatos após a limpeza.
  Um erro de comunicação exige indicar incerteza e preservar o erro original. Nunca invente uma saída.
- **ResourceSnapshot** contém ao menos uma medição de árvore. RSS em bytes, CPU acumulada em ms.
  Ausência de campo significa desconhecido. **Artifact** identifica bytes por ID opaco, tamanho e SHA-256
  minúsculo. Verifique os bytes antes de abrir. O ID é relativo à execução e nunca vira caminho por concatenação.
- O leitor aceita metadados fechados v1. Capture saída, credenciais e outras entradas sensíveis fora desse
  formato, com autorização e retenção explícitas. Limite os bytes antes de decodificar uma entrada externa.
  Para enriquecer um fluxo, o Recorder preserva a fonte e seus buracos e mantém um cursor próprio separado.
  Não mescle sequências de escritores diferentes. Perdas de bytes e eventos são medidas separadas.

## Critério comum de qualidade

Comece pelo exemplo de uso mais curto. Preserve o caminho básico de run/spawn sem inicialização adicional.
Meça custo de início, memória com consumidor lento e limpeza após cancelamento. Registre plataforma, cenário,
antes/depois e limites do que foi observado. Exiba a ação de recuperação quando houver falha. A prova inclui
um cenário real além dos exemplos sintéticos. Testes rodam na CI do projeto. Sem push, publicação ou release
durante esta etapa. Se faltar algo comum, registre um caso mínimo na sua frente e peça a extensão a C0.
O [escopo das campanhas](../docs/campaigns.md) inclui a ideia futura de Git dos processos, fora desta entrega.
