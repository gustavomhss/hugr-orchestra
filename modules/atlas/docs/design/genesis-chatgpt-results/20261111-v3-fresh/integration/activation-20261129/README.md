# Genesis ROOT · geração isolada

A geração isolada `27361565ef2f541783b8ce16e2de73ca6464a88e9688e929588f2235aac11001` está ativa. Um único commit governado no Atlas seleciona os cinco manifestos, com **190 resultados preservados** e **8.888 inputs observados sem conflito de versão**. Os cinco escopos foram lidos por meio da seleção. [Seleção ativa](active-selection.json) · [Recibo da ativação](root-activation-receipt.json)

| Frente | Resultado |
| --- | --- |
| S1 | Corrigidos 1.244 vínculos de arquivos em 10 artefatos. O pacote foi publicado no Atlas isolado e o rebuild sem alterações preservou o manifesto com zero chamadas. [Delta preparado](s1-bindings-prepared.json) · [Rebuild](s1-rebuild-local.json) |
| S2 | Rebuild sem alterações comprovado no manifesto ordinário original e na publicação isolada local. O controle de drift apontou nove artefatos afetados e quatro reutilizáveis. O U1 com alteração continua PASS no candidato anterior ao delta de L2. A execução desse caso no manifesto ordinário atual segue em aberto. [Prova ordinária](s2-rebuild-original.json) · [Rebuild local](s2-rebuild-local.json) · [Compatibilidade U1](s2-u1-compatibility.json) |
| S3 | Corrigidos 3.466 vínculos de arquivos em três artefatos com o conteúdo exato do arquivo original de Actions. O pacote foi publicado no Atlas isolado e o rebuild sem alterações preservou o manifesto com zero chamadas. [Delta preparado](s3-bindings-prepared.json) · [Rebuild](s3-rebuild-local.json) |
| S4 e S5 | Manifestos e recibos isolados anteriores reutilizados. A seleção do ROOT mantém os cinco depósitos independentes atrás do mesmo ponteiro de geração. [Recibo da ativação](root-activation-receipt.json) |
| Ledger | As fontes adicionais consultadas não trouxeram recibos originais de liquidação da S5 ou prova de reserva pré-envio no histórico. **0/3 envios originais da S5 liquidados**, sem reenvio nem alteração do ledger. A consulta ao log unificado do Mac expirou. [Busca de custódia](ledger-custody.json) |

O Atlas recusou ler a geração durante o preparo, retomou o candidato durável em outro processo e confirmou os cinco escopos após o commit. O leitor concorrente permaneceu em HOLD até a seleção ficar disponível. A repetição da ativação já confirmada devolveu a mesma geração e preservou os bytes da projeção. O executor recusou uma seleção incompleta, um manifesto de outra identidade e um predecessor incorreto. [Controles da geração](root-activation-receipt.json)

Duas chamadas Terra via OAuth, com as duas reservas liquidadas, emitiram os novos bindings exatos da S1, S2 e S3. Os resultados e os 39 PASS locais foram reutilizados. [Uso das chamadas](donor-binding-usage.json) · [Custódia dos votos](donor-binding-custody.json)

O programa de ativação foi executado no runtime `34da8aa2aa2685324894aa3f8c52cfcf6d525b12`. Para reproduzir, use o [programa da ativação](root-activation.ts) em `modules/atlas/scripts` desse checkout isolado e a seleção publicada neste registro. Monte cada manifesto pelo par escopo, candidato e identidade CAS. O [derivador dos transportes](apply-member-bindings.py) reproduz os bytes aprovados da S1/S3 a partir do inventário anterior e dos originais pinados.

O aceite global continua aberto no ledger integral, no rebuild com alteração e nos demais gates do candidato, incluindo CI e revisão final. Sem merge e sem ativação de produção.
