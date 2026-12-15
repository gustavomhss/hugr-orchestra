# Observação exploratória · Git selecionado pelo ambiente do Windows

[49629363838, tentativa 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49629363838/job/152845901698).
O observador executou 120 ciclos por condição no Xeon Platinum 8573C com a mesma imagem
20261207.389.1 e o mesmo Node da calibração. Executado no shell padrão do Windows,
resolveu Git de SHA-256 eb67dcd0… em vez do e7a4965b… de K4. Este perfil é exploratório.
Não atribuir seus tempos diretamente à calibração. A [comparação dos executáveis](../364b0d8f/README.md)
isolou os dois caminhos na mesma VM com o script de entrada corrigido.

No perfil completo com o executável alternativo, o p95 foi 188,897 ms. Usar uma thread
no grep deu 190,716 ms. Dez consultas à versão deram 167,082 ms. Não há evidência de
ganho com a restrição de threads. Nenhuma mudança na carga de K4.

[Resumo](node-stage-windows/summary.json), [eventos](node-stage-windows/events.jsonl)
e [hash do ZIP](artifacts.json). Dados inelegíveis para calibração ou margem.
