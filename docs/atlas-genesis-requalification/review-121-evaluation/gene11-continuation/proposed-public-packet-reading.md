# Proposta de leitura direta dos pacotes públicos

Estado: **aguardando decisão explícita do usuário; ainda não efetiva**.

A regra de execute-genesis em `.orchestra/skills/execute-genesis/references/judging.md` impede ferramentas para os juízes e exige que o principal forneça o conteúdo. O transporte atual preserva essa regra, mas depende da retransmissão literal dos pacotes em mensagens.

A proposta é permitir, prospectivamente, que os mesmos dois revisores leiam apenas os arquivos públicos já congelados e enumerados em `proposed-public-packet-reading.json`. Isso elimina a retransmissão manual desses textos. Os pacotes, fontes, omissões declaradas, candidato, critérios, dupla e exigência de duas decisões finais permanecem iguais. Cada revisor deve registrar quais arquivos leu e conservar os limites das evidências.

Continuam vedados edição, execução de produto ou testes, rede, delegação, acesso ao oracle reservado, a corpos CAS fora do pacote e às opiniões do outro juiz. A permissão proposta é uma restrição de atuação por instrução e escopo; não se apresenta como isolamento técnico do filesystem. A leitura e extração de trechos dos pacotes públicos pode usar ferramentas de leitura. Nenhum código contido no pacote pode ser executado.

Os pareceres anteriores ficam preservados com seu procedimento original. Qualquer uso novo de ferramentas deve ser declarado prospectivamente, sem atribuir retrospectivamente a esse processo o rótulo de revisão sem ferramentas. Enquanto não houver autorização do usuário, a entrega literal e a proibição atual de ferramentas continuam em vigor.
