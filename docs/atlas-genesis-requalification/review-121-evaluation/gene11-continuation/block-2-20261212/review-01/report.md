# Genesis — avaliação original dos 14 consumidores

**Resultado: FIX-FIRST. Dez casos têm PASS dos dois revisores; três têm FIX-FIRST dos dois; um permanece em HOLD por divergência.** A execução original e seu julgamento estão concluídos e preservados. A correção e a revalidação dos quatro casos abertos ainda não foram concluídas.

## Decisões originais

| Casos | J1 | J2 | Estado consolidado |
|---|---|---|---|
| S1-04-D01 a D09 | PASS | PASS | 9 aprovados |
| S1-04-F1 | PASS | PASS | 1 aprovado |
| S1-04-P1 | FIX-FIRST | FIX-FIRST | Corrigir defaults de decode versus normalização de construtor |
| S1-04-V1 | FIX-FIRST | FIX-FIRST | Explicitar dependência de geração versus import de runtime |
| S1-O3 | FIX-FIRST | FIX-FIRST | Completar decisão de identidade/admissão e política de verificação remota |
| S1-04-A1 | PASS | FIX-FIRST | HOLD: sustentar a regra do coordenador limitado ao processo |

Os pareceres completos de [J1](verdicts/J1-original.md) e [J2](verdicts/J2-original.md) permanecem independentes e inalterados. O [resultado estruturado](result.json) apenas consolida esses votos; não é terceiro parecer. A divergência A1 não foi resolvida por maioria nem tratada como aprovação.

## O que falhou e o que pode ser reaproveitado

- **P1:** a resposta explica omissão de `undefined`, mas não distingue default aplicado na decodificação de normalização na construção. O corpo servido também não contém essa distinção.
- **V1:** a resposta rejeita corretamente Core/Server no runtime do Client, mas omite a distinção sobre dependências de geração. Essa informação já existe no corpo Boundaries; não há necessidade demonstrada de reescrever esse corpo.
- **O3:** faltam a revisão condicional da identidade/admissão/deduplicação, sem presumir que o novo campo altera identidade, e a política de gates remotos direcionados. Typechecks e testes propostos não foram falsamente apresentados como executados.
- **A1:** a resposta se abstém corretamente de garantir exclusão entre hosts ou efeitos exatamente uma vez, mas J2 exige sustentar a regra específica do coordenador descrita no `AGENTS.md`. Visibilidade de sessões ativas e custódia do SDK não substituem essa regra.

Nenhum revisor encontrou um dos erros críticos listados. As pendências são resultados obrigatórios ausentes, que continuam obrigatórios mesmo sem um erro crítico. As dez aprovações permanecem atribuídas ao candidato e aos corpos originais; não são automaticamente reatribuídas a um sucessor ainda não preparado.

Uma proposta documental pequena está sendo preparada a partir das fontes já capturadas, preservando os originais. Sua preparação não constitui aplicação, nova admissão ou aprovação das respostas. O caminho de reconstrução e a vinculação do sucessor devem respeitar o contrato nativo; não se altera o candidato admitido em lugar nem se resetam seus orçamentos.

## Execução e CI

Foram concluídos 14 consumidores independentes, com **6 index + 34 read = 40 chamadas nativas**, retornando **234.419 bytes de corpo**. Todos ficaram dentro dos limites congelados. Os contadores persistidos pelo próprio Atlas coincidem com os recibos, sem divergência. Os nove corpos foram usados diretamente. O bloco 1 não foi reaberto.

O [guard Linux 49025247800](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49025247800), job `150796137285`, testou exatamente o arquivo de execução `178d3e65cf5abb90eeac38a995c49d05252cc706` usando Ubuntu 24.04 e Bun 1.3.14: **78 regras, 1.164 caminhos, zero bloqueios, dez avisos e zero erros**. O controle foi `c1b5816bd16ce1c822ee9dc334c33f8e420205d6`; ele não é o checkout testado. Os dez avisos são dois de arquivos binários, sete de tamanho e um de cast duplo. Há também aviso separado do runner sobre Node. Ver [recibo](ci/guard-receipt.json).

Este registro posterior preserva decisões e recibos; não afirma que seu próprio commit foi o checkout desse job. Testes de produto continuam NOT_RUN nesta execução documental.

## Preservação e limites

O [suplemento de evidências](supplemental-evidence.tar.gz) e seu [índice](supplemental-evidence-index.json) preservam 205 arquivos: entregas literais aos dois revisores, contadores nativos finais e logs completos do CI. Os 205 membros foram comparados em bytes, tamanho e SHA-256 aos originais. O pacote inicial de respostas/leituras continua no checkpoint de execução anterior.

Os revisores mantiveram os mesmos handles. Cada turno inicial foi interrompido e retomado no mesmo handle após demora sem retorno; nenhum parecer anterior foi substituído, nenhum critério ou pacote foi alterado e nenhuma opinião foi entregue ao outro revisor. O [registro de processo](process.json) conserva essa ocorrência.

O acesso dos consumidores foi limitado por instrução, com a adaptação de transporte previamente registrada. Não se afirma isolamento de sistema operacional nem atestação de bytes pelo provedor. As declarações históricas de não admissão nos corpos não apagam a admissão isolada posterior nem comprovam comportamento do produto.

## Continuidade

A [sequência delimitada](remaining-work.md) conserva o escopo original. As perguntas e limites dos oito casos excluídos foram recuperados exatamente. A campanha completa de 190 corpos, a consolidação S1–S5 e as 51 obrigações mantêm suas provas próprias; a contagem de consumidores não é porcentagem de esforço ou aceite global.
