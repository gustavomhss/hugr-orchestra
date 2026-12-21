# Atlas: da evidência ao conhecimento servido

Síntese candidata dos L1 (intakes 07/14), não aceite. Histórico: payload `8a041ca66982dcc2b89aaed46ebe347cb3de57db`; P: comparação estática em `96f273df8a5896e6aef0343b60d5a424ba5e2f66`. F remete ao runtime congelado de N. Sem execução desta L2.

Referências: O=`S4:L1:ownership-boundaries`; E=`S4:L1:atlas-engine`; H=`S4:L1:atlas-host-genesis`; N=`S4:L1:native-runtime-delta`; B=`S4:L1:host-boundaries`. CI é `runtime/ci-r2b/receipt.json` do payload S4.

## Responsabilidades do motor e do host

Atlas liga afirmações, fontes e decisões à leitura verificável e manutenção. O índice fornece endereços e dependências; grounding calcula deriva e atualidade; knowledge valida formas, roteia e recalcula status; o host fornece filesystem/Git, política, persistência e publicação. CAS identifica objetos, sem escolher o que está publicado. [E § What the engine is for, and which kind of evidence this is; H § Purpose: bind a real repository to the pure engine without handing it authority]

Isso separa perguntas que parecem iguais: endereço estável não comprova bytes atuais; `FRESH` não implica `HOLDS`; tier não autentica o ratificador. A canonicalização omite os campos auxiliares `grounding/status/freshness`, normaliza texto NFC e rejeita números não inteiros. Já `OwnershipBody` guarda octetos para conservar exatamente o texto revisado. **Inferência:** alterar representação ou campos de identidade exige avaliar compatibilidade dos objetos e recibos existentes, não apenas a aparência da saída. [E § Contracts and kernel: canonical identity is deliberately narrower than arbitrary JavaScript; O § What each identity means]

## Por que texto igual pode exigir outro resultado

O corpo responde “quais bytes?”. `OwnershipResult` acrescenta autoridade, validade, gaps e evidência. O receipt liga contrato, inputs, resultados dos predecessores e reviews; o artifact acrescenta chave estável, layer/need e navegação; o manifest seleciona artifacts e roots do scope. Assim se preserva o passado e identifica a mudança. [O § What each identity means]

**Inferência aplicada:** corrigir uma lacuna ou a base de autoridade pode mudar o resultado mesmo com Markdown idêntico; o dependente precisa considerar o resultado completo. Inversamente, um caminho de navegação novo não vira automaticamente dependência de build. SHA-256 de transporte, Git blob e versão de input calculada pelo kernel têm finalidades diferentes: igualdade de um não fornece o outro nem prova pertencimento ao commit declarado. O adapter conserva essa obrigação de captura externa. [O § What each identity means; N § Transformação e identidades]

## Como mudanças de fonte orientam a revisão

O observador distingue present(version), ausência corroborada e indisponibilidade; mudança compara versão/receipt, não quarto estado. Falha de Git/leitura não prova remoção. Members observa caminhos; file observa conteúdo. Limite histórico 256.000 bytes; F amplia a 2 MiB. [O § How current inputs are observed; N § Limites e estado da evidência]

Planejamento propaga pelas deps e forma fronteira topológica. Rebuild confere receita, contrato, inputs, predecessores e observações; pode reutilizar vínculos idênticos. F separa avaliação de publicação operacional; saída continua candidata. Inputs omitidos escondem impacto; deps indiscriminadas repetem trabalho. [E § Knowledge: shape, routing, human ratification, and ownership results; H § Ownership publication, observation and rebuild]

## O percurso até uma leitura utilizável

No percurso histórico/F, CAS precede projeção e gates ficam no commit que pode repetir. Accessor seleciona carrier publicado único no scope/provenance e verifica reviews/inputs/deps. P não instala essa porta direta na composição anterior; emissão/evidência atual exige validação de equivalência. CAS e Markdown não provam leitura corrente. [H § Storage, governed emission and committed replay; H § Ownership publication, observation and rebuild; S4-R-024/027]

Em F, prepare produz candidato; publish refaz preparo, exige binding e cruza check/atlas-emit. Read usa scope, orçamento e key ou need; section escolhe H2 único. Index verifica bytes sem devolver corpos. Avaliação e histórico explícito não são ativação; binding e distribuição atuais exigem recibo próprio. [N § Binding separado e publicação governada; N § Consumo e manutenção pela porta real; E § Knowledge: shape, routing, human ratification, and ownership results]

Retrieval monta contexto; o caminho histórico ativo usa retrieval-model, não basta alterar pack de referência. Own conserva orçamento/ponteiros/excedente. Memory filtra por owner, sem garantir confidencialidade dos logs. P compõe receipts conjuntos de decisão/Memory; leitura não promove ownership. [E § Retrieval: reference pack policy, live Own, and reproducible host artifacts; E § Memory: owner filtering and recoverable history, without a confidentiality claim]

**Delta por merge (#2006, #2007, #2009).** Catálogo Git local, SCIP e leitura Genesis são independentes: arquivos podem aparecer sem knowledge/index; file-index opt-in produz SCIP de arquivos e report com bytes pinados, não semântica de linguagem. Library lê Genesis aprovado sem code map/Facts/review queue. CAS reutiliza somente identidade verificada por fingerprint de bytes, relê/decodifica a cada read; limites de abertura (32) e lotes (4 entries/8 reviews) não dispensam scope/result/review/body binding. Prefetch/cache não publica nem ratifica. Evidência: ledger desta rodada; sem novo aceite.

## Fronteira externa e pontos de manutenção

Host chama surface/mine via boundary; modelo direto não cria Session durável nem hooks Continuity. Rascunho não é ratificação; ator/token declarados não provam autenticação. P adiciona leitura capturada, workspace/query/Genesis e entrada genesis-knowledge; bundle/paridade/execução permanecem distintos. [B § 3. Atlas host → pacote boundary → origens de domínio]

| Mudança ou sintoma | Começar pelos paths documentados |
|---|---|
| Identidade, bytes ou resultado incompatível | `modules/atlas/packages/kernel/src/canonical.ts`; `modules/atlas/packages/knowledge/src/ownership/shape.ts` e `read.ts` |
| Atualidade ou conjunto afetado inesperado | `modules/atlas/packages/adapter-io/src/ownership-input.ts` e `ownership-rebuild.ts`; `modules/atlas/packages/knowledge/src/ownership/update-plan.ts` |
| CAS existe, mas a porta não serve | `modules/atlas/packages/adapter-io/src/ownership-access.ts`, `read-access.ts`, `governed-emit.ts` e `policy.ts` |
| Comportamento externo ou bundle divergente | `packages/core/src/atlas.ts`; `packages/server/src/handlers/atlas.ts`; `modules/atlas/boundary/script/build.ts` |

Conferir a porta efetiva evita confundir export ou mock com execução. [E § Maintenance starting points and bounded gaps; H § Maintenance and remaining uncertainty]

## Recibos e limites desta síntese

CI histórico: candidato `7102f2e3a1a9a3822bcd0ae054b36ecffe9da553`, run `43077975153`, 220 testes, 22 controles, 18 gerados, dois avisos de tamanho, Worker/writer e seam controlado. Não transfere paridade para P. Run `48223255006`: typecheck e 78 testes selecionados verdes, scanner só sintaxe; não encerra equivalência nem autoriza publicação. [N § Limites e estado da evidência; CI; recibo 09]

Limites: índice, revisão direcionada do host, autenticação, recuperação, emissão/evidência e vínculo RAG. Herdar somente deltas sustentados; intakes ainda não aceitos. Binding, publicação e consumo independentes continuam pendentes.
