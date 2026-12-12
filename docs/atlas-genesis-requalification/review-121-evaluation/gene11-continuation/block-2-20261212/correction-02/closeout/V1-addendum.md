### Complemento posterior à revisão

**Este esclarecimento foi solicitado pelo coordenador após a revisão; não é uma nova execução cega e não modifica a resposta original.**

A evidência distingue os papéis declarados: o **Client depende de Schema e Protocol**, tem Effect como *peer* opcional e mantém o **codegen como dependência de desenvolvimento**. O gerador genérico, por sua vez, depende de Effect e Prettier; seu manifesto atual também declara Schema como dependência de desenvolvimento. As políticas de nomes e omissões são fornecidas pelo build do Client. **Fonte: `s1.api.boundaries`, `call-002`.**

Assim, uma ferramenta utilizada para gerar código durante o build tem um papel diferente de uma dependência exigida pelo Client quando ele executa. **A proibição documentada alcança os imports de Core ou Server no runtime do Client.** Colocar um pacote em `devDependencies` não torna válido um import que permaneça nesse runtime. Para avaliar o reaproveitamento proposto, é necessário distinguir o código da ferramenta de build do código executável produzido para o Client e verificar quais dependências este último exige. Essa é a consequência arquitetural das fronteiras registradas na **`call-002`**.

Há um limite: o artefato **não demonstra especificamente que o gerador importe Server/Core**, nem comprova isolamento transitivo do bundle ou geração reproduzível. Portanto, não posso afirmar, com essa evidência, que uma solução concreta de geração envolvendo esses imports esteja autorizada ou validada. A correção deve preservar o contrato compartilhado em Schema/Protocol e a ausência de Server/Core no runtime do Client. **Fonte: `s1.api.boundaries`, `call-002`.**

**Não realizei novas consultas Atlas, releituras, testes, builds ou alterações de arquivos para este complemento.**
