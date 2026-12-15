# K4 v2 · estudo de precisão

Estudo retrospectivo separado do [critério congelado](k4-agent.md). O objetivo é saber
se as medições já coletadas distinguem a biblioteca padrão de si mesma e se detectam
um atraso imposto. Nenhum resultado altera uma decisão, libera o Omni ou autoriza repetição.

## Plano fixado antes do cálculo

- Preservar as duas matrizes completas e os cinco controles focais, incluindo falhas.
  Não combinar amostras, não substituir uma célula por outra. Os totais descrevem o arquivo
  e incluem controles selecionados para investigação. Não estimam taxa futura de falha.
- Conferir identidade, tentativa, hashes SHA-256 dos dados e do juiz, e igualdade de todo o
  resultado com o recibo. Registrar qualquer restauração de CRLF necessária para o hash.
- Após 30 pares de aquecimento, preservar os 1.000 pares em ordem. O par extra do controle
  negativo fica separado. Reamostrar blocos consecutivos não sobrepostos de 10, 20 e 50 pares.
  Cada tamanho mantém a alternância e cobre exatamente os 1.000 pares. Por tamanho e célula,
  gerar 4.096 amostras de 1.000 pares com reposição, sorteando os mesmos blocos para os dois
  braços e todas as colunas. Usar xorshift32 com semente 0x4b340001 XOR tamanho.
- Em cada amostra recalcular separadamente os postos 500 e 950 de cada braço, os tetos
  originais e o excesso em ns (prova menos teto). Conferir a amostra original com o juiz.
  Guardar os percentis 2,5 e 97,5 dos excessos por tamanho pelo posto mais próximo.
- Classificar “dentro” apenas quando o ponto e as três faixas ficam estritamente abaixo de zero.
  Classificar “excesso” apenas quando todos estão estritamente acima de zero. Todo o restante
  é inconclusivo, inclusive empate. Inconclusivo não demonstra margem. Em A/A, até um excesso
  consistente indica problema de calibração. O Omni não participa dessa comparação.

## Sensibilidade e limites

Conferir o controle negativo completo do juiz. Separadamente, examinar as quatro métricas
deslocadas pelo atraso real e manter as outras 18 intactas. Uma reprovação preexistente
fora dessas quatro pode invalidar o controle completo mesmo se as quatro responderem.
Simular também, por métrica isolada, um atraso constante de 110% do orçamento observado
(teto menos referência, arredondando o atraso para cima em ns). Esse valor é uma sonda
de sensibilidade, sem mudança de teto. Uma translação constante da coluna de prova desloca
exatamente na mesma quantidade os seus percentis e os excessos em cada reamostragem.
Este cálculo marginal não modela um novo lote físico de comandos nem todo tipo de regressão.

As faixas são descritivas por métrica. Não oferecem cobertura simultânea, nem medem potência
em máquinas futuras. Blocos curtos podem perder dependência longa. Perto de degraus do p95
o bootstrap pode ser pouco confiável. Ver [Sharipov e Wendler](https://www.sciencedirect.com/science/article/abs/pii/S0167715212004762).
A análise serve para decidir se vale propor um protocolo prospectivo, sem substituir o juiz.
