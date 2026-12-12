**Eu ainda não havia emitido uma resposta final ADMIT antes da interrupção.** Não há um parecer final anterior a retransmitir. A resposta abaixo é minha resposta original, concluída agora sobre o material recebido: **REQUEST_EVIDENCE**.

O pedido é delimitado à qualificação da admissão isolada do candidato `5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04`. A entrega contém corpos, critérios, referências semânticas e partes importantes do mecanismo. Entretanto, faltam elementos decisivos para concluir a transformação exata, a vinculação dos inputs e a aplicação das restrições de avaliação em todas as portas abrangidas pelo critério `ADMIT-ISOLATED-PLAN`.

## Cobertura efetivamente recebida

Meu registro acumulado de recepção cobre os **20 blocos**, as **seis partes do plano**, os **nove corpos completos**, os **15 excertos históricos selecionados** e o **suplemento factual separado**. Recebi também o FIM efetivo, posterior ao suplemento. Não identifiquei corte aparente nos textos delimitados recebidos.

Entre os materiais de implementação, recebi integralmente `AR-IMPL-01` a `AR-IMPL-06`. De `read.ts`, recebi somente `AR-IMPL-READER`, declarado como linhas 20–106. As projeções de candidato, verificações, reutilização de evidência, casos públicos e resultado R3 foram lidas dentro dos respectivos recortes declarados.

Minha base corrigida conserva a entrega original e as duas erratas:

- **Bloco 06:** correção da duplicação de `GO-A7` na lista embutida de critérios de Session.
- **Bloco 12:** correção do array `delivered_excerpt_ids`, incluindo a ocorrência omitida e o identificador transcrito incorretamente.

Não atribuo leitura aos arrays de inputs, observações, referências ou identidade do runtime omitidos; aos preimages dos resultados identificados apenas por hash; aos pareceres históricos integrais não retransmitidos; às partes restantes do reader; nem às implementações e logs declarados como não transmitidos em `AR-DISCLOSURE`.

Os hashes vinculam os objetos de origem informados. Não os recalculei e não disponho de exportação integral ou hash dos payloads efetivamente entregues pelo host. As erratas e os recibos de recepção permanecem junto dessa limitação.

## Por que preciso dos complementos

### Transformação e preservação dos registros

`AR-IMPL-02` mostra a construção do candidato de avaliação a partir de `prepareNativePackage`, a conservação das entradas por expansão e a incorporação de contratos e evidências semânticas. Também mostra o merge de observações que explica a possibilidade de substituição dos registros duplicados.

O incidente de `AR-E-FIRST-VERIFIER` permanece relevante: a primeira comparação integral falhou, e a verificação posterior passou a admitir uma omissão delimitada de metadados auxiliares. `AR-E-VERIFICATION` informa preservação dos nove payloads e das 706 chaves e versões anteriores, mas o verificador que estabelece o alcance dessa comparação não foi transmitido. Preciso examinar essa comparação e os registros públicos de resultado, incluindo os campos que distinguem identidade do corpo, autoridade, validade e gaps. Isso permite avaliar a transformação sem equiparar igualdade de texto à igualdade de resultado.

### Inputs atuais e mecanismo de observação

Os bindings fornecem `inputs_id` e contagens por entrada; os arrays correspondentes foram omitidos. O código recebido verifica as observações por meio de `ownershipInput`, mas essa implementação, a preparação nativa subjacente e a leitura nativa dos arquivos não foram transmitidas.

Esses trechos são necessários para avaliar o vínculo entre os conjuntos efetivos de inputs, as versões devolvidas pelo mecanismo, a população capturada e o tratamento de inputs indisponíveis ou alterados. São particularmente pertinentes ao input gerado de grande tamanho, cujo limite histórico e cuja aplicabilidade atual foram corretamente mantidos como questões distintas nos corpos.

### Aplicação das restrições em todas as portas

`AR-IMPL-04` contém controles concretos de política, identidade do diretório, operações permitidas, isolamento do estado e uma fachada de runtime. Receber essas definições permite avaliar seus controles locais. Para o alcance integral de `ADMIT-ISOLATED-PLAN`, preciso também dos pontos em que essas funções são efetivamente aplicadas à composição, às portas de ownership e às saídas genéricas.

O trecho de reader recebido termina antes da finalização da leitura e dos helpers restantes. Ele condiciona a revalidação de inputs a `!query.historical`; falta o trecho que estabelece a admissibilidade desse seletor na porta de avaliação e sua relação com o binding do manifesto ao candidato. Não concluo que exista uma violação: delimito a ligação que ainda precisa ser demonstrada.

### Alcance dos testes históricos reutilizados

`AR-RUNTIME-REUSE` informa 54 testes específicos de avaliação e um conjunto maior de testes no job histórico. O registro distingue adequadamente fixtures sintéticas de votos e consumidores dos nove corpos atuais. Contudo, contagens por arquivo não permitem verificar quais restrições de fase, portas, budgets e drift foram efetivamente exercitadas.

Solicito somente os recortes decisivos dos testes e resultados já referidos, junto do fundamento literal da reutilização no runtime R. Não é necessário produzir um novo consumidor, uma nova admissão ou uma nova execução para responder a este pedido.

## Resposta conforme AR-RESPONSE

```json
{
  "schema": "s1-evaluation-admission-review/v1",
  "reviewer": "/root/gene10_custodian/review121_j2",
  "candidate_id": "5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04",
  "purpose": "isolated-evaluation-admission",
  "scope_and_limits": "Resposta original J2 após o FIM efetivo de S1-121-E-ADMIT. Foram recebidos os 20 blocos do pedido congelado em 985bce374003f93ce075f33bab5041df65602ead, as duas erratas explícitas de transporte e o suplemento separado congelado em 0ecfe266b3956328a8dbdc62d27f6d4d46f10360. A cobertura inclui seis partes do plano, nove corpos completos, quinze excertos históricos selecionados, AR-IMPL-01 a AR-IMPL-06 integrais e somente as linhas 20–106 de read.ts. Projeções e identidades externas não equivalem à leitura dos preimages e arrays omitidos. Não houve ferramentas, leitura de arquivos, execução, escrita de artefatos ou consulta ao voto atual do outro juiz. Esta resposta solicita evidência e não produz as 36 decisões ADMIT nem um binding de runtime. Os pareceres e HOLDs históricos permanecem preservados; todos os 51 critérios finais permanecem PENDING_FINAL_EVIDENCE. O guard informado no suplemento aplica-se a d7100f44a098a9bf550cc157118376df1b65e8f2 e não constitui voto ADMIT.",
  "response_mode": "REQUEST_EVIDENCE",
  "requests_for_evidence": [
    {
      "key": "ALL",
      "criterion_id": "ADMIT-EXACT-TRANSFORM",
      "missing_evidence": "Fornecer literalmente review121-evaluation/verify-evaluation.py, 5592 bytes, SHA256 71e59b94836b04a598591f5be19b6dc5f1a7c93ea880c2864f04db0dbeb2e369, especialmente a comparação dos nove payloads e a delimitação das dez omissões de sha256 auxiliar. Fornecer também os nove registros públicos de resultado correspondentes aos result IDs de AR-BINDINGS, com seus campos de corpo, autoridade, validade e gaps, a partir do pacote ou captura pública congelados. Manter a vinculação exata por key e result e distinguir qualquer projeção de um preimage integral.",
      "why_needed": "AR-E-FIRST-VERIFIER registra falha da igualdade integral; AR-E-VERIFICATION registra uma comparação posterior com exceção delimitada, mas o verificador não foi transmitido. AR-IMPL-02 explica o merge de observações, sem substituir a verificação de seu resultado concreto. Os corpos completos e os IDs recebidos não permitem, por si, examinar todos os campos que compõem os resultados preservados. Esses elementos são necessários para concluir que a transformação conserva precisamente os dados pertinentes e que a exceção de representação não encobre outra mudança."
    },
    {
      "key": "ALL",
      "criterion_id": "ADMIT-SOURCE-BINDINGS",
      "missing_evidence": "Fornecer os valores efetivos de /candidate/entries/*/inputs e as observações e referências correspondentes do prepared.json congelado, SHA256 0f142e3c2bafdce7fd061b95565010c8944bbe9372466fa1401cd260c23dba85. Uma apresentação deduplicada pode ser usada se conservar literalmente cada par key/version, a membresia exata por entrada e a declaração de projeção e omissões. Fornecer os trechos decisivos de prepareNativePackage em genesis-native.ts, SHA256 07c8103ef3809ff6d91e8678fa4193e397706a93f7705fc990aaa29d32d44a84; ownership-input.ts, SHA256 9cb3d220d5f2de83e34c0303e5e6744c83e08a22e5ffdf5f5151355d88056f36; genesis-native-io.ts, SHA256 04d04c1ad64d5f8f916d5416df650d23e13aba997ad19baf78e6ec32e9397983; e evaluation-runtime-identity.ts, SHA256 ecdc39431c4e94735099295958af871636edab0bb204f3947a0f20d624ccd013. Os trechos devem incluir captura e comparação de versões, membresia, leitura integral e limites de tamanho, recusa de indisponibilidade ou drift e composição da identidade do runtime.",
      "why_needed": "AR-BINDINGS omite os arrays efetivos e fornece apenas inputs_id e contagens. AR-IMPL-02 delega a preparação e a observação corrente às funções indicadas. Sem os conjuntos concretos e esses controles, não posso concluir a correspondência entre inputs, versões, fonte fixada, implementação e candidato, nem qualificar o tratamento atual do input gerado grande com base em um limite histórico. Não solicito a árvore inteira de fontes do produto; solicito os registros de binding e o mecanismo decisivo que lhes dá significado."
    },
    {
      "key": "ALL",
      "criterion_id": "ADMIT-ISOLATED-PLAN",
      "missing_evidence": "Fornecer os trechos omitidos de read.ts, linhas 1–19 e 107 até o fim, fonte SHA256 3489e4b680a53b32bc03456d7bdaea2334a72141ba772189aed561abd5fd3404, e os validadores pertinentes de shape.ts, SHA256 1301342b6072c619a378bfefdc04bea0db66c9bab1464dea18571aa75cd50214. Fornecer evaluation-manifest-binding.ts, SHA256 ed6c4a178c4f720b4db662cb1566252ac2ea885e48faa6548ff1b9b75ea0cee0; evaluation-state-io.ts, SHA256 0765038123585bc707c5369add97727cac8a603362ffa8ffe1cf970d6d549388; e store-evaluation-identity.ts, SHA256 f8ba09da56a1e117ddd0447a9334bceea20d41458a7da640f49cfa47d16f5552. Acrescentar os call sites literais do runtime R que aplicam assertEvaluationComposition, constrainEvaluationRuntime, phaseFilteredStore ou controles equivalentes às portas ownership.index/read, ao handler de emissão e aos caminhos genéricos, de replay e de exportação/importação abrangidos por AR-PROTOCOL. Incluir o tratamento do seletor historical na porta de avaliação e o vínculo efetivo do manifesto e das entradas ao candidato.",
      "why_needed": "AR-IMPL-04 fornece as definições dos controles, mas a aplicação deles às demais portas não foi transmitida. AR-IMPL-READER cobre apenas parte da cadeia e condiciona a verificação corrente de inputs a !query.historical. O critério exige restrição de todas as portas suportadas e recusa da seleção operacional padrão. Preciso das ligações e recusas efetivas para avaliar esse alcance, sem inferir enforcement a partir de nomes de funções, documentação ou arquivos omitidos."
    },
    {
      "key": "ALL",
      "criterion_id": "ADMIT-ISOLATED-PLAN",
      "missing_evidence": "Fornecer recortes literais, com arquivo e faixa, dos testes públicos e de evaluation-pilot.log já referidos em AR-RUNTIME-REUSE que demonstrem os controles decisivos: recusa de fase operacional para avaliação, binding exato de candidato e geração, restrições das portas genéricas e de replay/exportação, persistência e exaustão de budgets, recusa de contenção ou estado parcial e recusa de drift aplicável. Fornecer também o conteúdo pertinente de /compatibility/files omitido de prior-evidence-reuse.json, SHA256 2d9ff47154baeaf2c29199d671f2851ebaa66444177efd7746081cfc140b6e2a, e o recorte do recibo já citado para a qualificação do delta de dependência de @noble/hashes no run 46157365177. Identificar explicitamente o que pertence ao mecanismo histórico, o que foi comparado com R e o que não foi executado novamente.",
      "why_needed": "As contagens de 54 testes específicos e 278 testes totais, somadas à declaração de ausência de mudanças em quatro arquivos de teste, não mostram quais restrições foram exercitadas nem o alcance de sua reutilização no runtime instalado. Os recortes pedidos permitem avaliar o suporte empírico já existente sem convertê-lo em voto semântico, resultado de consumidor atual ou qualificação completa do produto. O guard do suplemento verifica higiene do repositório em outro commit e não resolve essa lacuna."
    }
  ]
}
```

## Estados que permanecem preservados

A suficiência documental anterior conserva seu alcance sobre os corpos e as evidências então julgados. Os HOLDs de R2 e a qualificação prospectiva limitada de R3 permanecem históricos, sem alteração retroativa.

A presente resposta **não conclui a admissão isolada**. Também não transforma os recibos de preparação, inicialização, materialização do runtime ou o guard posterior em cumprimento dos critérios operacionais e de campanha. Os **51 critérios finais continuam `PENDING_FINAL_EVIDENCE`**.

Os complementos solicitados são públicos e vinculados às fontes e aos recibos já identificados. Não solicito o voto atual do outro juiz, conteúdo reservado, novas respostas de oracle ou execução antecipada da admissão.
