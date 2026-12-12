A avaliação de **S1-121-E-ADMIT ainda não tinha uma resposta formal concluída antes da interrupção**. Eu havia confirmado a entrega e iniciado a avaliação após o FIM, mas não havia emitido um JSON de decisão ou pedido de evidência. Portanto, não há resultado original concluído desta etapa para retransmitir como texto byte-exato.

Continuei meu próprio julgamento sobre o contexto recebido. **Minha primeira resposta formal desta etapa é REQUEST_EVIDENCE**, delimitada abaixo. Não usei ferramentas nem consultei o voto atual do outro juiz.

## Cobertura e estado da base recebida

Recebi e li os **20 blocos**, as **seis partes contíguas do plano**, os **nove corpos**, os **15 excertos históricos**, as implementações e os recibos efetivamente transcritos, o **suplemento factual do guard** e o **FIM efetivo**. Não observei truncamento nos blocos recebidos.

A base corrigida preserva a entrega original de AR-BODY-08 e a errata explícita de seu historical source pin para `1cde2ff7a71bcf7aecb5d030917b577165135d38`. As projeções continuam sendo projeções: não contabilizo como lidos os preimages, arrays, módulos, logs ou intervalos expressamente omitidos em AR-DISCLOSURE.

Os pedidos decorrem dessas **omissões documentadas da entrega**, particularmente quanto aos resultados completos, composição dos inputs e aplicação dos controles nos caminhos de runtime. Não estou declarando que os registros ausentes sejam incorretos. Tampouco transformo os números informados nos recibos em inspeção dos respectivos conteúdos.

O material recebido distingue corretamente a preparação E, a inicialização posterior do store/policy e a ausência de admissions e consumidores. A projeção da verificação anterior à inicialização não precisa ser reescrita para parecer posterior. O guard informado permanece atribuído a `d7100f44a098a9bf550cc157118376df1b65e8f2`; não fornece voto ADMIT ou prova dos caminhos de runtime.

## Resposta conforme AR-RESPONSE

```json
{
  "schema": "s1-evaluation-admission-review/v1",
  "reviewer": "/root/gene10_custodian/review121_j1",
  "candidate_id": "5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04",
  "purpose": "isolated-evaluation-admission",
  "scope_and_limits": "Primeira resposta formal de J1 nesta etapa, emitida após o FIM efetivo. Recebidos e lidos os 20 blocos, as seis partes contíguas do plano, os nove corpos, os 15 excertos históricos e o suplemento factual separado, sem corte aparente. Preservadas a transcrição original de AR-BODY-08 e a errata explícita do historical source pin. Fontes e arrays omitidos nas projeções não foram considerados lidos. Nenhuma ferramenta, consulta a outro juiz, execução ou escrita de arquivo foi realizada por este juiz nesta etapa. As identidades são externas; não há atestação criptográfica dos payloads do host. Este pedido não altera os pareceres documentais anteriores nem seus limites, não requalifica R2, não atribui aprovação operacional ao PASS documental e não produz células ADMIT decididas. Os 51 critérios finais permanecem PENDING_FINAL_EVIDENCE. O guard do suplemento é evidência de higiene do repositório no commit d7100f44a098a9bf550cc157118376df1b65e8f2, sem aprovação ADMIT derivada. Os pedidos abaixo são comuns às nove entradas porque incidem sobre sua transformação e os controles compartilhados do candidato completo.",
  "response_mode": "REQUEST_EVIDENCE",
  "requests_for_evidence": [
    {
      "key": "ALL",
      "criterion_id": "ADMIT-EXACT-TRANSFORM",
      "missing_evidence": "J1-E-ADMIT-EV01 — Entregar os campos completos dos nove objetos públicos OwnershipResult apontados pelos result IDs de AR-BINDINGS, incluindo kind, version, body, authority, validity e gaps, e a relação de cada body CAS com o corpo textual recebido. Entregar também review121-evaluation/verify-evaluation.py integral, identificado em AR-DISCLOSURE com 5592 bytes e SHA256 71e59b94836b04a598591f5be19b6dc5f1a7c93ea880c2864f04db0dbeb2e369, e o trecho pertinente de review121-r3/native/assembly.json que registra a preservação das seis entradas e a alteração delimitada das três entradas R3. Se uma comparação mecânica congelada já vincula esses campos exatamente aos trechos de authority e gaps do plano, pode fornecê-la com seu verificador literal e selectors exatos, evitando repetir a prosa. A evidência deve mostrar também o controle que limita a diferença de representação às dez omissões auxiliares de SHA256 relatadas, preservando a primeira falha.",
      "why_needed": "AR-BINDINGS fornece IDs de resultados e metadados de navegação, enquanto o plano fornece applicability e limits atribuídos. Falta o vínculo verificável entre esses textos e os objetos completos de resultado que a admissão servirá. AR-E-VERIFICATION declara nine_original_entry_payloads_exact, mas seu verificador não foi transmitido. A primeira asserção falhou e o controle posterior passou a aceitar uma diferença delimitada de representação; preciso examinar esse controle para avaliar transformação exata, sem presumir que igualdade de corpo implica igualdade de resultado, autoridade, validade ou gaps. Âncoras: AR-BINDINGS, AR-PLAN.1–6, AR-E-FIRST-VERIFIER, AR-E-VERIFICATION, AR-NATIVE-VERIFICATION e AR-DISCLOSURE."
    },
    {
      "key": "ALL",
      "criterion_id": "ADMIT-SOURCE-BINDINGS",
      "missing_evidence": "J1-E-ADMIT-EV02 — Fornecer os valores congelados de candidate.entries[*].inputs para as nove entradas e candidate.references, omitidos do prepared de 708751 bytes, SHA256 0f142e3c2bafdce7fd061b95565010c8944bbe9372466fa1401cd260c23dba85. Incluir os registros de observação de membership e os 25 additional_observations omitidos de AR-E-VERIFICATION, com a vinculação às observações usadas pelo candidato. Pode apresentar uma tabela compartilhada de pares key/version e mapas ordenados por entrada, desde que a projeção preserve todos os membros, duplicatas e ordem necessários à reconstrução dos inputs e dependencies que formam cada inputs_id. Não solicito o conteúdo integral dos arquivos de produto correspondentes a esses inputs.",
      "why_needed": "Os input_count e inputs_id recebidos identificam conjuntos, mas não mostram quais fontes, memberships e versões efetivamente compõem cada entrada. É necessário conferir a inclusão das fontes adicionais obrigatórias, a distinção entre inputs históricos e atuais e a ligação das referências ao baseline C. A preservação declarada de 706 versões e o total de 731 observações não substituem a identificação dos membros pertinentes. Esse material permite avaliar os bindings sem tratar todos os preimages de fonte como já lidos. Âncoras: AR-BINDINGS, AR-E-VERIFICATION, AR-NATIVE-VERIFICATION, AR-PLAN.1–6 e AR-DISCLOSURE."
    },
    {
      "key": "ALL",
      "criterion_id": "ADMIT-SOURCE-BINDINGS",
      "missing_evidence": "J1-E-ADMIT-EV03 — Entregar, no runtime R fixado em 34da8aa2aa2685324894aa3f8c52cfcf6d525b12, os módulos omitidos modules/atlas/packages/adapter-io/src/genesis-native.ts, ownership-input.ts e evaluation-runtime-identity.ts, cujos tamanhos informados são respectivamente 12432, 10304 e 5598 bytes. Incluir os trechos chamados de genesis-native-format.ts e genesis-native-io.ts que determinam captura, validação, membership, versões e limites de leitura aplicáveis. Fornecer a evidência pública de captura já existente que vincula as fontes correntes ao pin C, conservando o regime declarado external-capture-evidence-required. Para o runtime instalado, entregar a parte omitida compatibility/files do registro de reuse e o recibo já citado de qualificação da mudança de dependência @noble/hashes, sem nova execução.",
      "why_needed": "AR-IMPL-02 recaptura o pacote por prepareNativePackage, consulta ownershipInput e incorpora evaluationRuntimeIdentity; essas três operações decisivas estão delegadas a código não transmitido. Os recibos mostram uma preparação real e uma identidade de runtime relatada como igual à CI, mas não permitem, sozinhos, examinar cobertura e recusa perante input indisponível, mudança de membership ou alteração de receita e metadados. A diferença entre a fonte de produto C, a implementação R e o carrier parcial também precisa permanecer verificável. Não solicito os bytes dos 1172 arquivos do runtime nem um novo teste. Âncoras: AR-IMPL-02, AR-RUNTIME-RESULT, AR-RUNTIME-METADATA, AR-RUNTIME-RELOCATION, AR-RUNTIME-REUSE e AR-DISCLOSURE."
    },
    {
      "key": "ALL",
      "criterion_id": "ADMIT-ISOLATED-PLAN",
      "missing_evidence": "J1-E-ADMIT-EV04 — Completar a entrega de modules/atlas/packages/knowledge/src/ownership/read.ts com as linhas 1–19 e 107–fim, mantendo a identidade de fonte já informada; entregar os módulos omitidos ownership/shape.ts e ownership/types.ts, além de adapter-io/src/evaluation-manifest-binding.ts, evaluation-state-io.ts e store-evaluation-identity.ts. Os tamanhos destes cinco módulos foram informados em AR-DISCLOSURE como 7089, 5964, 3164, 1467 e 4096 bytes. Usar somente a versão R fixada, com identidades e intervalos de entrega explícitos.",
      "why_needed": "O trecho AR-IMPL-READER termina ao carregar o body e omite finalização, navegação e helpers. As validações de forma, vínculo do manifesto e leitura segura do estado também foram omitidas. Preciso verificar o fechamento do caminho do reader, a cobertura das entradas exigidas, os reviews, os limites efetivamente aplicados e a identidade persistente do estado. As funções presentes em AR-IMPL-04/05 fornecem controles relevantes, mas não substituem as implementações delegadas que elas utilizam. Âncoras: AR-IMPL-READER, AR-IMPL-04, AR-IMPL-05, AR-PROTOCOL e AR-DISCLOSURE."
    },
    {
      "key": "ALL",
      "criterion_id": "ADMIT-ISOLATED-PLAN",
      "missing_evidence": "J1-E-ADMIT-EV05 — Fornecer recortes literais dos pontos de aplicação, no runtime R, dos controles assertEvaluationComposition, constrainEvaluationRuntime, phaseFilteredStore e genericOwnershipVisible, bem como da seleção do manifesto e da cobrança do orçamento pelo reader/index. Incluir os ramos pertinentes de composição, despacho do handler e emissores especiais, seleção direta pelo assembler público, replay/staging, export/import genérico e UI que implementam as recusas declaradas no protocolo. Para cada caminho, identificar arquivo e intervalo e incluir seu contexto de chamada suficiente. Acrescentar os trechos já congelados de testes e log que sustentam a cobertura desses controles e sua reutilização em R; bastam os intervalos decisivos, não o log completo. Se alguma dessas provas não existir, informar a ausência sem produzir execução nova para este pedido.",
      "why_needed": "ADMIT-ISOLATED-PLAN exige que a política alcance todos os caminhos suportados de leitura, escrita, replay e export. A entrega mostra definições de filtros e uma fachada restrita, mas não mostra todos os locais em que esses controles são aplicados. O handler permanece um objeto delegado, e a definição isolada de um filtro não comprova sua instalação nos caminhos genéricos. O resumo de 54 testes históricos, com decisões sintéticas, não identifica por si só a cobertura de cada caminho nem sua aplicação ao runtime R. Este pedido verifica a fronteira expressamente exigida, sem pedir sandbox de sistema operacional, autenticação de identidade física ou execução de consumidores. Âncoras: AR-CRITERIA, AR-PROTOCOL, AR-IMPL-01, AR-IMPL-02, AR-IMPL-04, AR-RUNTIME-REUSE e AR-DISCLOSURE."
    }
  ]
}
```

Os pedidos se limitam a **evidência pública e versões já fixadas**, com identificação dos trechos efetivamente enviados. Não peço novo oracle, alteração dos corpos, execução de produto, admissão antecipada, consumidor, reset de orçamento ou novo resultado de guard.

A evidência semântica documental recebida continuará sendo avaliada em seu alcance próprio. **Não emito agora PASS, HOLD ou FIX_FIRST para células ainda dependentes desses vínculos**, conforme o ramo REQUEST_EVIDENCE de AR-RESPONSE. Permaneço no mesmo handle para a continuação.
