# Membership C — proveniência existente localizada

Foram encontrados dois registros posteriores ao estágio do plano: `binding-membership-fetched.json`, com 328 capturas, e `binding-source-carrier.json`, schema `genesis-source-carrier-materialization/v1`, com 631 arquivos e 22 memberships. `binding-source-tree-intake.json` preserva os metadados externos de commit/tree usados nessa captura. Os três originais estão liberados nos hashes e caminhos absolutos do JSON desta conferência.

A comparação nova foi somente entre metadados públicos. O conjunto das 328 capturas é exatamente o conjunto antes marcado missing no plano, com o mesmo commit C, blob Git e tamanho. Seus SHA256 também coincidem com o carrier record posterior. Os 631 paths do carrier record são exatamente os 631 do plano e dos registros externos de tree, com os mesmos blobs e tamanhos. Não foram encontradas divergências ou ausências nesses conjuntos de registros.

O commit preservado é `96f273df8a5896e6aef0343b60d5a424ba5e2f66`, com tree `e5fd0d2f546177004315cab6ffb37eb69ad08b5c`. A verificação de assinatura `valid` é uma propriedade do registro GitHub já preservado; não foi refeita agora. O arquivo público `native-api-preparation/intake.json` também foi consultado em d0d1aeff818cc9febf259e982cc4944583cf538e, mas permanece um inventário anterior e não foi usado como recibo de conclusão das memberships.

## Enquadramento no prepared E

As 22 scopes do recibo coincidem exatamente com as 22 chaves `members:` do prepared E de candidato `5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04`. Para cada scope, o array ordenado de paths do recibo coincide com os descendentes dos 631 paths externos. A união cobre 631 paths públicos; scopes aninhadas se sobrepõem. O JSON preserva os 22 nomes, contagens, selectors, entradas dependentes e versões do prepared. As versões das observations coincidem com as dos inputs. Não houve recálculo de hash nativo de membership.

## Alcance da observação

Não foi necessário ler os arquivos do carrier atual: a condição para essa verificação alternativa não ocorreu, pois os recibos completos existentes foram localizados. Não foram abertos arquivos-fonte referenciados, CAS ou oracle, nem chamado o runtime. Esta é uma comparação nova de registros antigos, não uma nova captura nem atestação de integridade atual do carrier.

O plano antigo e o catálogo anterior permanecem intactos, incluindo seus estados missing e sua cobertura restrita. O novo registro identifica separadamente a etapa posterior de captura. A completude é limitada aos sete roots e 22 memberships registrados; não é checkout completo do repositório, prova de semântica, decisão ADMIT ou conclusão de campanha.
