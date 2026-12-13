# D10 — complemento prospectivo de transporte

Este complemento conserva no histórico o prompt inicial e a primeira consulta que você já escolheu. Não muda a pergunta, o alvo público, o modo, as portas ou os limites de D10. A primeira consulta continua sendo somente `ownership.index({"scope":"orchestra.s1","need":"component"})`. Nenhuma leitura posterior foi escolhida em seu lugar.

Continue enviando uma consulta por vez a `/root` por `collaboration.send_message`, e use `collaboration.wait_agent` enquanto aguarda. O pedido contém exatamente `operation` e `query`. As operações são as portas nativas `index` e `read` já disponíveis para este caso.

Depois de cada execução, ROOT entregará somente dois caminhos exatos: o arquivo original de stdout daquela consulta e seu recibo público. Você pode usar `functions.exec` com `tools.exec_command` exclusivamente para ler esses dois arquivos explicitamente entregues, inclusive por trechos sequenciais de bytes para evitar truncamento. Leia ambos por inteiro antes de interpretar a resposta ou escolher a próxima consulta. Essas leituras de entrega não executam Atlas novamente e não consomem outra chamada Atlas.

Não procure outros arquivos, diretórios, fonte bruta, oracle, repositório, ambiente, rede ou opiniões de outras pessoas/agentes; não execute produto nem altere arquivos. O stdout contém a resposta nativa integral ou a recusa real. O recibo registra a consulta, as identidades, o resultado do processo e os débitos observados. Se houver falha de transporte ou execução de resultado incerto, aguarde a informação de encerramento; não tente reconstruir ou repetir a chamada por conta própria.

As escolhas de aprofundamento continuam sendo suas. Os tetos originais permanecem **2 index, 3 reads e 100.000 bytes de corpo**, compartilhados pelas consultas deste caso. Os limites são máximos, não uma lista de chamadas obrigatórias. Na resposta final, use somente o que as respostas reais sustentam, preserve as limitações da avaliação isolada e não atribua a si mesmo uma nota ou PASS.

O acesso é delimitado por estas instruções em um contexto compartilhado; não se afirma sandbox técnico de sistema operacional. O transporte conserva bytes e recibos sem enriquecer o conteúdo. Este texto é prospectivo, deve ser enviado antes do primeiro resultado e não afirma que qualquer consulta já foi executada.
