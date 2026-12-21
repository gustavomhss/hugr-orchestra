# Avaliar o Atlas nas plataformas do Orchestra

Esta entrega reúne instaladores beta do **Orchestra Desktop com Atlas**. Escolha o arquivo correspondente ao sistema
e ao processador do computador. No Mac Intel, escolha **macOS x64**.

| Computador | Arquivos disponíveis |
| --- | --- |
| Mac Intel | DMG ou ZIP para macOS x64 |
| Mac com Apple Silicon | DMG ou ZIP para macOS arm64 |
| Windows em processador Intel ou AMD de 64 bits | Instalador EXE para Windows x64 |
| Windows em processador ARM64 | Instalador EXE para Windows arm64 |
| Linux x64 | AppImage, DEB ou RPM, conforme a distribuição |

Cada arquivo de avaliação tem seu próprio resultado de instalação e percurso do Atlas. Consulte o relatório que
acompanha a entrega: a existência de um instalador, deste guia ou de um manifesto não significa que a execução foi
aprovada. Artefatos de tentativas malsucedidas permanecem identificados como diagnóstico.

## Conferir o pacote recebido

O ZIP externo de cada formato contém o instalador original, `NATIVE-CANDIDATE.json`, `SHA256SUMS`,
`BUILD-RECEIPT.json` e este guia. Extraia esse ZIP antes de abrir o instalador. O manifesto identifica versão,
plataforma, arquitetura, revisão do código e hash do instalador. Os recibos de instalação e da jornada são entregues
separadamente e precisam corresponder a essa mesma identidade.

Se quiser conferir o hash do instalador, use `shasum -a 256` no macOS, `Get-FileHash -Algorithm SHA256` no PowerShell
ou `sha256sum` no Linux, passando o caminho do arquivo. Compare o valor completo com o manifesto recebido.

## Instalar em um ambiente de avaliação

Use uma máquina virtual ou uma conta de usuário separada, sem uma instalação beta anterior. O aplicativo usa a
identidade **HuGR Orchestra Beta**. Cada conta mantém seus próprios dados; usar um segundo formato na mesma conta
pode reencontrar o perfil beta que o primeiro criou. Para comparar formatos desde o início, use ambientes separados.

| Formato | Como abrir |
| --- | --- |
| DMG | Abra a imagem, copie **HuGR Orchestra Beta.app** para a pasta de aplicativos do ambiente de avaliação, ejete a imagem e abra a cópia instalada. |
| ZIP do aplicativo macOS | Extraia o arquivo, mova **HuGR Orchestra Beta.app** para a pasta de aplicativos do ambiente de avaliação e abra essa cópia. |
| EXE do Windows | Execute o instalador da arquitetura escolhida e abra **HuGR Orchestra Beta** pelo atalho instalado. |
| AppImage | Dê permissão de execução ao arquivo e abra o próprio AppImage em uma distribuição com FUSE disponível. |
| DEB | Instale com o gerenciador de pacotes de uma distribuição compatível com DEB e abra o aplicativo instalado. |
| RPM | Instale com o gerenciador de pacotes de uma distribuição compatível com RPM e abra o aplicativo instalado. |

O relatório distingue funcionamento de assinatura e avaliação pelo sistema operacional. Uma avaliação funcional sem
assinatura não comprova a aprovação do Gatekeeper ou do SmartScreen. No Windows, uma assinatura válida também não
comprova a reputação de download daquele arquivo. Consulte o resultado do formato escolhido antes da instalação.

## Percorrer um projeto e reabrir

1. Abra um repositório destinado à avaliação e entre em **Extensions → Atlas → Code map**.
2. Use **Set up Atlas** quando o projeto ainda não estiver preparado. Confira instalação e indexação separadamente;
   uma instalação concluída pode acompanhar uma indexação indisponível. O Atlas obtém o runtime necessário na
   primeira utilização. No Windows ARM64 nativo, o indexador TypeScript usa Node ARM64.
3. Encontre o mesmo arquivo no Mapa e na Lista. Abra sua leitura, consulte o arquivo atual e retorne ao mesmo objeto.
   O catálogo usa os caminhos relativos do Git também no Windows. Confira a cobertura dos arquivos consultados;
   a indicação de cobertura parcial continua registrando arquivos sem índice e limitações de verificação.
4. Quando houver fatos registrados, percorra uma afirmação até a referência de fonte e volte. A referência registra
   a evidência daquela afirmação; o arquivo atual mostra o conteúdo presente no projeto.
5. Encerre o aplicativo normalmente. No macOS, escolha **Quit HuGR Orchestra Beta** ou pressione **Command–Q**;
   fechar somente a janela deixa o aplicativo em execução. No Windows e no Linux, feche a janela principal.
6. Abra novamente a mesma instalação, na mesma conta, com o mesmo projeto. Confira a continuidade do catálogo,
   dos fatos e das fontes. Reinstalar, apagar o perfil ou mudar o projeto cria outra avaliação.

## Alcance da entrega

A entrega é destinada à avaliação beta e não publica uma versão estável nem promove os feeds oficiais. O relatório
declara os ambientes realmente usados, as limitações de cobertura e o resultado de cada instalação. Um ciclo de
encerramento e reabertura comprova apenas esse percurso; ele não substitui avaliação de atualização, recuperação após
falha ou uso prolongado.

Referências sobre distribuição e confiança:

- Apple: https://developer.apple.com/documentation/security/customizing-the-notarization-workflow/
- Microsoft: https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation
