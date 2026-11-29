# Genesis ROOT · reconciliação de 29/11/2026

**Estado global `INCOMPLETE_BLOCKED`. As cinco entregas isoladas estão aceitas.**

| Fatia | Artefatos | Consumo aceito | Fechamento selecionado |
| --- | ---: | ---: | --- |
| S1 | 69 | 9 | [Resultado final, incluindo o delta O7](https://github.com/gustavomhss/hugr-orchestra/blob/6ebae221780d84218c9c3490207b31d4d4d9c745/modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/resume-20261128/final/result.json) |
| S2 | 13 | 14 | [Concordância e readback governado](https://github.com/gustavomhss/hugr-orchestra/blob/d8420d53b4ad568b5e129ef47915fdef433fd3c5/modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s2/handoff.json) |
| S3 | 11 | 7 | [Aceite local e manutenção M0–M3](https://github.com/gustavomhss/hugr-orchestra/blob/d854b8dbbe0ec90b1a323e8c88bc808fda19cbfb/modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s3/handoff.json) |
| S4 | 15 | 5 | [Fechamento de conhecimento e custódia operacional](https://github.com/gustavomhss/hugr-orchestra/blob/1ac89da7b1c30ca4c36f803c0ea8bc65011aa9db/modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s4/handoff.json) |
| S5 | 82 | 4 | [Fechamento governado e 82 readbacks](https://github.com/gustavomhss/hugr-orchestra/blob/b9a94e462fe89d312be6c0a60cb444e922ae9745/modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s5/resume-20261128/s5-atlas-validation-20261129/status.json) |

A auditoria reproduziu a partição de **14.442 entradas**, conferiu **190 chaves distintas** nos cinco candidatos e comparou **8.435 chaves de input**. A única divergência de versão entre os prepares selecionados foi `s4/runtime/maintenance-operation.mjs`. A revisão atual da S4 coincide com a versão aprovada pela S5 e usa o limite de entrada do runtime. [Entradas, hashes e recibos](input-audit.json)

O importador real aceitou a configuração original da S4 e recusou o pacote antigo na presença do driver atual com `native-source-drift`. O preparo seguinte atualizou duas referências explícitas ao arquivo e manteve **15 resultados, dependências de build e raízes idênticos**. Os 15 vínculos de input mudaram. O novo preparo fica pendente de binding governado. [Resultado da execução](s4-delta.json) · [Delta reproduzível do transporte](s4-transport-source-pin.diff)

O G1 segue bloqueado no critério integral. O ledger histórico não traz reserva anterior ao envio e trilha de retries para todas as tentativas. A leitura dos bancos de qualificação no Mac confirmou **574 liquidações em 577 tentativas observadas** no recorte auditado. Três envios da S5 permanecem com reservas e sem usage de liquidação, dois sem terminal e um com terminal retido. Esses números têm escopo de qualificação e deixam os eventos históricos sem telemetria como `UNKNOWN`. [Reconciliação e fontes originais](accounting.json)

O [mapa dos 50 critérios](acceptance-map.json) registra a fila restante. G2 ainda exige binding da S4 e prova de rebuild/reúso da união. G3 e G4 cobrem ativação isolada, recuperação, rollback e os gates do candidato. G5 depende das provas transversais e dos dois pareceres do ROOT. G6 depende do aceite do dono. Rodar Terra agora não recuperaria os recibos originais de G1.

O guard do repositório passou contra `origin/dev` em `4e50aa7339584dd5ec4a96788ec73dae71df6d40`, com zero findings. Zero chamadas novas de modelo. Nenhum merge, disparo de workflow ou ativação. O [congelamento anterior](../freeze-worklist.md) fica preservado como histórico.
