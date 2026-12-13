# K4 v2 · insumos para Intel · 13/12/2026

**Somente compilação.** A [execução 49145876984](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49145876984)
usou a [entrada manual 6f3666a5](https://github.com/gustavomhss/hugr-orchestra/blob/6f3666a58d53ee251d53ea5734278b740621c087/.github/workflows/omni-artifacts.yml),
tentativa 1. O checkout do produto foi [64b89218](https://github.com/gustavomhss/hugr-orchestra/commit/64b89218bcc917f5e762ddcaf5c9f6260de13d12).
A branch temporária de CI não deve ser integrada.

O [arquivo 16689443800](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49145876984/artifacts/16689443800)
contém os executáveis de QA e da fixture, o addon Node, o supervisor e o serviço. A conferência
do [digest do ZIP](artifact.json), dos [cinco SHA-256](intel-inputs.json), da arquitetura Mach-O x64
e da [procedência](proof.json) passou. O hash do QA Intel coincide com o do
[controle preparado antes](../903961ca/builds.json). Os novos bytes não foram executados no Mac local.

A coleta continua bloqueada. O [protocolo](../../../../k4-agent.md) exige calibração antes de
medir o candidato. A [última execução de controles](../55573c69/README.md) reprovou no Windows x64.
O [verificador de prontidão](../../../../../scripts/k4-readiness.mjs) exige os 20 controles
da mesma execução. A [auditoria de hardware](../903961ca/README.md) não substitui essa prova.
Não simular variáveis de GitHub Actions para apresentar um ensaio local como evidência hospedada.
A autorização local para testar o Intel não modifica os controles nem o critério de desempenho.

Nenhuma tentativa de margem ou oficial foi consumida. A janela local requer alimentação externa
e ociosidade. Se a carga passar a interferir com o uso do Mac, interromper a coleta e registrar
a interrupção sem reiniciar. Sem integração, tag, staging ou publicação.
