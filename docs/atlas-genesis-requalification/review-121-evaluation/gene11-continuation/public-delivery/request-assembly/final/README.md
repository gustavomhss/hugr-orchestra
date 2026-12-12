# Representação final dos pedidos efetivos de gene11

`request-representation.txt` é a representação final para o campo `--request` do binding. Contém os textos efetivamente enviados, as fontes públicas autorizadas e um índice com os limites de custódia. A montagem deste arquivo não foi enviada aos revisores como um novo pedido.

Foram contabilizados 125 eventos reais de mensagem: 62 destinados a `/root/gene11_admit_j1` e 63 a `/root/gene11_admit_j2`. Os 104 eventos da base imutável permanecem intactos; a extensão acrescenta 21. Há dois fechamentos B1, dois fechamentos GLOBAL e os dois pedidos posteriores de recuperação ou reemissão. Envelopes preparados e nunca enviados, tentativas abortadas e bootstrap indisponível não são contabilizados como pedidos preservados.

As 47 fontes públicas autorizadas somam 2.230.401 bytes. Quatorze arquivos já estavam presentes integralmente no prefixo preservado; 33 foram acrescentados com seus bytes exatos. Os quatro suplementos posteriores permanecem vinculados às mensagens literais que os transportaram, sem ampliar a lista de leitura direta. Os recibos distinguem leitura, parsing e reúso de material retido. Identidade de bytes e sucesso de envio não foram tratados como prova de leitura.

## Originais autorais

As duas respostas selecionadas são `public-delivery/closing/j1-global-response-02-original.json` e `public-delivery/closing/j2-global-response-02-original.json`. Cada uma contém nove entradas e 36 células autorais PASS, sem pedidos adicionais. A validação do custodiante se limitou ao schema e às identidades exatas; nenhum campo ou voto foi preenchido ou corrigido por terceiros.

Os originais B1, o GLOBAL01 completo de J2 e as suas divergências permanecem preservados e separados das reemissões. O primeiro GLOBAL de J1 não foi recuperado integralmente: estão preservados o fragmento 1 realmente recebido, o limite de recuperação declarado pelo autor e o limite de leitura do status. Nenhuma parte ausente foi reconstruída. O GLOBAL02 de J1 é uma nova resposta autoral, não a recuperação literal da primeira.

`coverage-support.txt` reúne os recibos, despachos e respostas de custódia em arquivo separado. Esses textos de entrada não são mensagens de um revisor para o outro. `index.json` fornece os spans, hashes, destinatários, relações de ordem e proveniência. `verification.json` registra a igualdade dos spans e a validação estrutural das duas respostas selecionadas.

## Limites mantidos

O texto literal original de spawn não está disponível para nenhum dos revisores. Configuração e confirmação de prontidão não foram usadas para reconstruí-lo. Não existe atestação de bytes do host para as mensagens ou leituras. A ordem relativa entre a entrega de persistence a J2 e o followup de leitura paralela permanece explicitamente parcial. O índice conserva a grafia incorreta do hash no primeiro recibo de J1 e sua correção autoral posterior.

O montador é `../continuation/assemble-final.py`, com entradas congeladas em `../continuation/inputs-final.json`, também copiadas em `inputs-snapshot.json`. Ele exige um diretório de saída novo e pode reproduzir os quatro arquivos derivados e a verificação. Os montadores e manifests dos dois drafts permanecem como fontes de reprodução histórica; seus grandes arquivos gerados não são fontes da representação final.

Esta finalização é do arquivo de entradas. Não executa o builder, admissão nativa, consumidores, testes de produto ou obrigações finais. A seleção explícita dos arquivos de custódia a arquivar está em `archive-selection.json`; a raiz adiciona separadamente as provas reais de sua operação nativa.
