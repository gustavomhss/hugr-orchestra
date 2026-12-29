# Relay | Triagem do hook e integridade da sequência

Status: rascunho para revisão. Responsável e nível de criticidade não ratificados.

## Papel e escopo
Orientar a triagem de falha no registro obrigatório e de execução sem saída padrão. Não concede autoridade para reabrir, retomar ou encerrar uma execução.

## Decisões e procedimento
1. Se o registro obrigatório falhar, interrompa a sequência. Não trate o caso como falha ordinária de etapa nem avance sem registro válido.
2. Se o hook não produzir saída padrão, consulte o estado do arm, a saída de erro e `relay verify`. Se o diagnóstico não for conclusivo, preserve o estado e encaminhe para revisão.

## Invariantes e armadilhas
Ausência de saída não prova sucesso, falha terminal ou retomada. Não use silêncio como evidência de registro válido ou autorização para prosseguir.

## Relações e orientação
Esta orientação conecta a observação do hook ao estado do arm e à conferência do ledger. Não constitui relação de governança ratificada.

## Lacunas
O material revisado não sustenta uma política geral de sequência, retomada ou estados terminais. Para expandir, vincule a transição específica a um evento, à fonte atual em `dev` e a uma passagem aprovada.
