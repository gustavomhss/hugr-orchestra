# Bloco 1 — admissão isolada executada

O runtime concluiu a admissão do lote de **nove entradas** com código de saída **0**. A resposta nativa confirma `emission.ok: true`, `emitted: true` e aprovação dos controles `shape`, `truth`, `authz` e `ratify`. O guard canônico do snapshot `7fcd52b8802f79916d38e93a446edb2b7c20225a` passou no CI Linux: 78 regras, 1.119 caminhos, zero bloqueios, sete avisos e zero erros. **O bloco 1 está concluído.**

## Evidência que sustenta a admissão

- Dois pareceres finais autorais GLOBAL02: 36 células PASS de cada juiz, 72 ao todo, sem pedido de evidência aberto. Schema, candidato, entradas, contratos, inputs e resultados exatos foram conferidos.
- A representação final preserva 125 eventos de saída, a autorização para leitura dos 47 arquivos públicos e os suplementos efetivamente entregues. Suas limitações de transporte estão declaradas no índice.
- O builder estrito foi executado sem alteração de regras, preservou os originais e gerou o binding. Os cinco arquivos foram copiados byte a byte para um diretório novo no carrier isolado.
- O principal `/root` registrou ratificação deliberada para este candidato T2/advisory, com os dois pareceres exatos. O marcador nominal não é credencial nem atestado de leitura humana.
- O runtime revalidou o candidato e os bindings e passou pelas próprias verificações de ownership antes da emissão governada. Essas verificações internas não são os 14 casos independentes de consumidores.

## Tentativas preservadas

| Tentativa | Resultado real | Tratamento |
| --- | --- | --- |
| v1 | Erro `evaluation-policy-actor-scope`; saída 1 | Corrigida a omissão de `ATLAS_ACTOR=/root` na invocação. |
| v2 | HOLD no gate `ratify`; saída 2 | Registrada a ratificação explícita prevista para o principal. |
| v3 | Saída 0; quatro gates PASS; emissão confirmada | Um lote de nove entradas admitido no ambiente isolado. |

A política, o runtime, os corpos e os pareceres não foram alterados para obter esse resultado. Os recibos e stdout/stderr originais das três tentativas estão preservados. O texto genérico `guidance.next` retornado pelo produto também permanece literal; o sucesso é determinado pelos campos efetivos de resultado, não por esse texto de orientação.

## Identidades e fontes

- Resultado nativo: [stdout-original.json](native-operation-v3/stdout-original.json).
- Recibo da execução: [outcome.json](native-operation-v3/outcome.json).
- Ratificação nominal: [lead-ratification-v3.json](lead-ratification-v3.json).
- Binding: [binding.json](binding-v1/binding.json).
- Pareceres completos: [J1 GLOBAL02](../public-delivery/closing/j1-global-response-02-original.json) e [J2 GLOBAL02](../public-delivery/closing/j2-global-response-02-original.json).
- Registro completo de identidades, limites e tentativas: [result.json](result.json).

## Guard final

[Execução 48937816164](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48937816164), job 150515294539. O [recibo](../ci/7fcd52/receipt.json) contém os sete avisos, identidade do checkout e hash do log. Seis avisos são de arquivos grandes de evidência; o outro é de uma conversão de tipo em fonte histórica preservada. Nenhum bypass foi acrescentado. O commit posterior que registra este recibo não é apresentado como tip executado no CI.

## Escopo restante

O próximo bloco contém os **14 casos de consumidores independentes**, ainda com zero execuções. As **51 obrigações finais** continuam pendentes de suas próprias provas. A preparação anterior — 190 corpos recuperados, 69 candidatos S1 e 108 preparados entre S1–S4 — permanece aproveitável. A contagem 9/69 não é uma porcentagem do esforço global. Não houve PR, merge ou ativação de produção.
