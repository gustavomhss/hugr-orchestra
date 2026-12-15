# Inventário independente para os Macs

A [consulta anterior](../903961ca/README.md) dependia de cinco artefatos de compilação do v2,
com expiração prevista para 20/12, mesmo quando a única operação era ler o modelo do Mac.
O [fluxo temporário](https://github.com/gustavomhss/hugr-orchestra/blob/ec6bda2b274dea0ffd791881967e5f1949889ee3/.github/workflows/omni-artifacts.yml)
separa a leitura de hardware dos artefatos, do diagnóstico e de qualquer medição.
O [leitor](https://github.com/gustavomhss/hugr-orchestra/blob/ec6bda2b274dea0ffd791881967e5f1949889ee3/.github/omni-k4/mac-inventory.mjs)
confere arquitetura nativa, sinais de tradução, modelo normalizado de todas as CPUs e identidade
da execução antes de escrever o arquivo. O recibo de inventário é informativo. A prova de
margem exige as duas partes do [K4 v3](../../../../k4-v3.md) nos mesmos modelos.

| Arquitetura | Modelo anterior | Alternativa | Operação e rótulo |
|---|---|---|---|
| Apple Silicon | Apple M1 virtual | Outro modelo identificado, por exemplo M2 | `apple` em `omni-k4-apple-alt` |
| Intel | i7-8700B | i7-9750H local identificado, indisponível para medir | `intel` em `omni-k4-intel-alt` para VM descartável |

Em 15/12, às 00h37 de Brasília, o Mac local estava na bateria a 37%, com limite de CPU
de 26%. Nenhum teste local foi iniciado. Não cadastrar o Mac pessoal no repositório público.
O caminho de execução local autorizado ainda carece de procedência admitida pela qualificação.
O inventário de runners próprios da origem retornou zero. Nenhuma organização ativa visível
com capacidade adicional ou outro Mac conectado ao Desktop Commander.

A [matriz de hardware anterior](https://github.com/gustavomhss/hugr-orchestra/blob/f76a1fa86073e32a7c3ff76ec82206931bd92174/native/omni/docs/evidence/qualification-2026-12-03/runs/95e189a4/README.md)
encontrou os mesmos dois modelos em imagens diferentes. O [catálogo padrão](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)
lista M1 no ARM64 e quatro vCPUs no Windows x64 público. O [catálogo de runners maiores](https://docs.github.com/en/actions/reference/runners/larger-runners)
lista M2. É preciso [organização com plano elegível](https://docs.github.com/en/actions/concepts/runners/larger-runners).
Não há autorização implícita para gastos, migração de repositório ou cadastro de dispositivos.

Para uma futura VM descartável, conferir a origem e a disponibilidade do rótulo antes do
dispatch manual em `omni-artifacts.yml`. A operação padrão `audit` é somente leitura de
arquivos e testes sintéticos no Ubuntu. Usar uma revisão dedicada por operação de inventário
para impedir duplicidade de dispatch. Conferir a tentativa 1, o SHA e o hash do artefato.
Uma máquina que só mudou o nome, a frequência ou a imagem continua sendo uma única CPU.
