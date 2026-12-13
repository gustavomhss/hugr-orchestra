# K4 v2 · disponibilidade de CPU em 13/12/2026

**BLOQUEADO antes de medir.** A [falha no Windows x64](../55573c69/README.md) continua válida.
A investigação exige separar a capacidade disponível para dez comandos concorrentes da
ociosidade inicial. Nenhum controle, medição de margem ou rodada oficial foi iniciado nesta etapa.

## Conferência do preparo

[Execução 49143874389](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49143874389),
[fonte temporária 903961ca](https://github.com/gustavomhss/hugr-orchestra/commit/903961ca483ac1484ee1936ea5ceb528a67de36f),
tentativa 1, operação `audit`. Apenas o [job de auditoria](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49143874389/job/151174889339)
executou. Os [demais jobs](jobs.json) foram omitidos pela seleção da operação.

- Os dois testes sintéticos do inventário passaram. As verificações rejeitam arquitetura
  emulada, CPUs indisponíveis, troca do executável Git e modelos Mac já observados.
- O CI conferiu a identidade do pai 55573c69 e a ausência de mudanças em `native/omni`.
  Os [cinco ZIPs e executáveis de QA](builds.json) foram validados diretamente contra os
  artefatos de 49141137679. Não se reutiliza nenhum resultado de medição.
- Os cinco artefatos originais começam a expirar no GitHub em 20/12/2026 às 17h33 UTC.
  Se expirarem, o fluxo interrompe antes de medir. Não substituir o binário silenciosamente.
- A branch `omni-k4-capacity` serve apenas para o dispatch manual, nunca para integração.
  O estado verde da auditoria não equivale à disponibilidade da máquina ou ao êxito do isolamento.

## Condições para a próxima ação

1. A API do repositório não listou runners próprios. O [catálogo público padrão](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)
   limita o Windows x64 a quatro vCPUs. [Runners maiores](https://docs.github.com/en/actions/concepts/runners/larger-runners)
   requerem uma organização elegível. Não foi localizada capacidade adicional autorizada.
2. Para o experimento preparado, usar somente uma VM descartável, exclusiva do job, sem segredos,
   com Windows Server 2022 x64, 16 vCPUs disponíveis, Git 2.56.1.windows.2 e Node 22.23.5.
   Verificar a alocação no provedor antes de registrar o runner de uso único. A contagem
   observada pela VM não comprova exclusividade dos núcleos físicos. Não registrar estações
   pessoais no repositório público. O rótulo esperado é `omni-k4-win16-55573c69`.
3. Conferir no GitHub a operação e o SHA para excluir dispatch duplicado. A operação
   `controls` usa o mesmo binário Windows verificado. Rust paralelo no host maior precisa
   passar antes dos 19 controles restantes. O juiz original continua exigindo 20 controles
   completos da mesma execução. Não iniciar enquanto faltar a máquina.
4. Para inventário em hosts descartáveis, as operações `apple` e `intel` leem apenas o
   hardware nos rótulos `omni-k4-apple-alt` e `omni-k4-intel-alt`. O [inventário anterior](https://github.com/gustavomhss/hugr-orchestra/blob/f76a1fa86073e32a7c3ff76ec82206931bd92174/native/omni/docs/evidence/qualification-2026-12-03/runs/95e189a4/README.md)
   encontrou M1 e i7-8700B nas duas imagens. O [catálogo maior](https://docs.github.com/en/actions/reference/runners/larger-runners)
   especifica M2 e não garante o modelo Intel. Não contar capacidade anunciada como CPU observada.

Sem margem positiva conforme o [protocolo congelado](../../../../k4-agent.md), o oficial
permanece bloqueado. Sem merge, tag, staging ou publicação.
