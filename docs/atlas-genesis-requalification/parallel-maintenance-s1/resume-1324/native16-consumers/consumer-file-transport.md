# D11, D12 e D13 — transporte prospectivo por consulta

Este complemento deve ser enviado ao novo contexto de cada consumidor antes do primeiro resultado. ROOT preserva o prompt original, a pergunta, o alvo público, o modo routine e os limites do caso. Nenhuma consulta inicial ou posterior é predeterminada por esta ponte.

Você escolhe uma consulta por vez e envia a ROOT somente `operation` (`index` ou `read`) e `query`, pelas portas nativas já descritas no seu caso. Aguarde a resposta antes de escolher a próxima consulta. Os máximos de cada caso são **2 index, 3 reads e 30.000 bytes de corpo**; não há obrigação de esgotá-los. O orçamento de outro consumidor não aumenta o seu.

Após cada execução, ROOT entregará apenas dois caminhos exatos: o stdout original integral dessa consulta e seu recibo público. Você pode usar `functions.exec` com `tools.exec_command` exclusivamente para ler esses dois arquivos explicitamente entregues, inclusive em trechos sequenciais para evitar truncamento. Leia ambos inteiros antes de interpretar o resultado ou escolher o próximo acesso. Ler esses arquivos é transporte e não executa novamente Atlas.

Não procure outros arquivos, diretórios, código-fonte, oracle, repositório, ambiente, rede ou opiniões de agentes/revisores; não execute produto nem modifique arquivos. O stdout preserva a resposta nativa ou a recusa real. O recibo informa a consulta, o processo, a identidade e o orçamento do seu caso. Uma falha ou resultado incerto encerra a execução; não tente repetir a chamada ou reconstruir o estado.

Quando terminar, envie sua resposta final a ROOT usando somente o que as respostas reais sustentam e sinalize explicitamente `{"operation":"finish"}`. Finish não é consulta nativa e não cobra orçamento. Não atribua a si mesmo PASS ou aceitação. ROOT preservará sua resposta final fora da mailbox; o encerramento abre o próximo caso somente depois de confirmado.

O transporte é delimitado por instruções num contexto compartilhado. Não se afirma sandbox técnico de sistema operacional. Nenhum resultado futuro é presumido. As escolhas de leitura e a análise do caso continuam sendo suas.
