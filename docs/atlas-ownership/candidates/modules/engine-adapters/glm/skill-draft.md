# L43 · Adaptador GLM

**Estado:** candidata para revisão. Responsável e criticidade não ratificados.

## Papel e escopo

Orienta a passagem pelo pré-requisito de login no host GLM ao iniciar um turno com a conta ZCode Coding Plan selecionada. Não cobre cobrança, disponibilidade do modelo, inferência, sessão expirada ou recuperação automática.

## Ações e decisões

1. Identifique a conta ZCode Coding Plan selecionada pelo host.
2. Verifique se o login corresponde à conta selecionada. Se não houver confirmação, não prossiga com o turno: solicite que o operador faça login da conta selecionada no host.
3. Depois da confirmação, registre somente que o pré-requisito de login foi atendido. Avalie execução e outros pré-requisitos separadamente.

## Invariantes e armadilhas

- Não tratar login de outra conta como confirmação.
- Não solicitar credenciais no chat.
- Não inferir saldo, acesso ao modelo ou sucesso da inferência a partir do login.
- A mensagem pedindo login não comprova que um turno chegou a ser executado.

## Orientação e relações

Comece no ponto de entrada do host GLM quando precisar esclarecer o bloqueio que antecede um turno. A conta selecionada é a entrada desse procedimento; o estado do login é a condição para continuar. Isso descreve uma relação operacional, não uma dependência de Ownership ratificada.

## Evidência e lacunas

O ponto de entrada do host GLM em dev, commit 0bd38d75, sustenta o pré-requisito. A revisão do acervo corrobora esse escopo; o recibo completo fica na revisão privada. Não foi verificado aqui como cada interface exibe a conta ou o login, como o host distingue expiração de outras falhas, nem o funcionamento de um turno real. Atribuição, criticidade, relações governadas e ativação seguem pendentes.
