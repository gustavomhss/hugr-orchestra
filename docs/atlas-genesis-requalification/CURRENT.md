# Genesis — estado atual da campanha

## Bloco 2: execução dos 14 consumidores concluída; pareceres pendentes

O candidato de nove entradas S1 API já admitido no bloco 1 foi restaurado exatamente, com a mesma geração e o mesmo manifesto. Nenhum parecer semântico do bloco 1 foi reaberto. A restauração isolada executou prepare, inicialização de store e uma admissão com os quatro gates aprovados.

Os **14 consumidores independentes terminaram suas respostas**. Foram realizadas **6 consultas de índice e 34 leituras nativas**, retornando **234.419 bytes de corpo**, dentro dos limites congelados. As nove entradas foram usadas diretamente; os outros cinco casos cobriram mudança permitida, import proibido, impacto entre componentes, falha operacional e abstenção fora do escopo. A verificação mecânica dos arquivos e recibos encontrou zero divergências.

As respostas originais, consultas, recibos, restrições de acesso e desvios de entrega estão preservados no [checkpoint do bloco 2](review-121-evaluation/gene11-continuation/block-2-20261212/status.md). O par atual de revisores foi inicializado e está recebendo o pacote congelado. **Ainda não existe aprovação dos 14 casos.** Conclusão de execução e aprovação semântica são estados separados.

O escopo continua sendo avaliação isolada do candidato `5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04`, geração `0c9177938463ca14c2736685a4af4e0609c522990b54fe6152b8cc066a9b835f`, manifesto `d134a53fb1afce72bacf7323fc20bac1ac8d40e8129ce6b188a6bd40bcf4daa0`. O trabalho não executou testes de produto, ativou produção, abriu PR ou fez merge.

## O que permanece fora deste resultado

As 51 obrigações finais conservam sua matriz e exigem análise de aplicabilidade das evidências. Os oito casos originais excluídos deste plano, incluindo manutenção e recuperação, continuam identificados no plano congelado. A campanha completa de 190 corpos e os demais candidatos S1–S5 não recebem aprovação por esta contagem de 14 consumidores. Não há porcentagem de esforço restante derivada desses números.

## Evidência anterior preservada

O bloco 1 permanece concluído. Seu snapshot de arquivo `7fcd52b8802f79916d38e93a446edb2b7c20225a` passou no [guard Linux 48937816164](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48937816164): 78 regras, zero bloqueios, sete avisos e zero erros. Esse resultado é histórico e não é apresentado como CI deste novo checkpoint.

O histórico integral que anteriormente ocupava este arquivo está preservado em [CURRENT até o bloco 1](history/CURRENT-20261212-block1.md), com os mesmos bytes do commit `f9fb680c45fd9abe873deff11ea349e9bca55dfb`. Os estados antigos continuam sendo evidência dos respectivos snapshots, sem substituir o estado atual acima.
