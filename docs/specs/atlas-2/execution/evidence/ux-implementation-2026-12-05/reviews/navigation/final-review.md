# Navegação — parecer final da continuação k11k11

**Resultado: aprovado no escopo revisado.** O bloqueio `RETURN-NATIVE-1024` está fechado. Não encontrei novo defeito de navegação nos percursos examinados. Este parecer não representa aceite estético do proprietário nem certificação integral de acessibilidade.

## Fonte e evidência

A implementação de produto é `fbda53ccbaa9fcb027e3f896c766ff9e426f5b82` (fonte 9). A fonte 10, `255fbe129b7bb2d42b3861f805210ea00866fde0`, muda somente a conferência dos nomes das capturas em `atlas-v2-capture.spec.ts`. A comparação recuperada tem um único arquivo de teste modificado. Os seis arquivos de produto/teste examinados nesta revisão coincidem com os SHA-256 do registro `committed-state-10.json`.

| Grupo | Fonte | Execução | Resultado conferido |
| --- | --- | --- | --- |
| Mapa | 9 | [47566190237](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47566190237) | 23 aprovados, zero falhas |
| Fluxos | 9 | [47566193416](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47566193416) | 21 aprovados, zero falhas |
| Capturas e coerência | 10 | [47567075838](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47567075838) | 12 aprovados, zero falhas |

Conferi os registros de resultado e os logs desses grupos. O arquivo de evidência da fonte 10 tem SHA-256 `be9f630a00dd164afcc05afa98fe6a0c8e675aca767f6fb2ef81db1e26ea010e`, recalculado nesta revisão. O snapshot executado é `fd492a9cbe0f0e19be0f4fe1f1b0bd4d4aff35cc`. Seu manifesto nativo registra `automatedCapture: PASS`, 16 capturas esperadas, quatro variantes de layout, 40 observações de interação e nenhum erro de navegador. Os tempos são amostras descritivas de automação; não constituem certificação de desempenho.

## Fechamento do bloqueio nativo

Na fonte 7, voltar de Responsabilidades ao leitor exclusivo e fechá-lo com Escape deixava o foco no viewport, embora o objeto estivesse exposto. A correção de produto da fonte 9 adia a escolha do destino até a primeira medição do mapa e a restauração de sua câmera. A função de retorno confere novamente a chave de navegação, se outro leitor foi aberto e se o usuário mudou o foco. Isso evita consumir a devolução depois de um novo percurso.

O teste final preserva a exigência original: **o botão do objeto exato recebe foco após Escape**. Em seguida, Enter reabre o mesmo objeto; a rolagem guardada permanece igual e o foco entra por um controle fixo visível quando o título está acima do trecho retomado. Esse percurso terminou nas quatro combinações de 1024/1440 px e claro/escuro. A fonte 10 corrige a lista esperada de capturas, sem remover essas asserções.

Examinei pessoalmente os quatro PNGs `native-cached-reader-focus` da execução final. Em 1024 px, o leitor ocupa a área útil, mantém Responsabilidades na posição de leitura e mostra foco em **Voltar ao mapa**. Em 1440 px, o mapa e o leitor coexistem: o nó selecionado está legível, Responsabilidades continua visível e o foco está no botão fixo de fechar. A função de captura nativa chama `page.screenshot` sem reenquadrar a leitura antes da imagem.

## Continuidade dos demais percursos

Os testes de fonte 9 e a inspeção de seus artefatos sustentam estes resultados:

- **Fonte → objeto:** em 1440 e 390 px, voltam a aba Fontes, o mesmo objeto, a mesma referência e a posição de leitura. O acionador recupera foco antes da captura preservada.
- **Responsabilidades → exploração:** conserva o objeto, a apresentação em Lista, a aba Resumo, o alvo do contexto, a rolagem do leitor e a da Lista. O botão Ler responsabilidades reaparece inteiro.
- **Consulta → mapa → consulta:** conserva o resultado efetivamente executado e o formulário editado como identidades diferentes. O cartão correto volta a receber foco. Uma resposta tardia de uma execução abandonada não substitui a execução recuperada pelo histórico.
- **Busca ampliada → origem:** conserva termo, escopo e apresentação; a busca no repositório inteiro continua uma decisão explícita. O landing examinado mostra o campo README.md focado dentro do escopo atlas.
- **Leitor → mapa:** o percurso de conteúdo longo verifica câmera manual preservada, objeto exposto ao lado do dock e foco no botão exato. A revisão de código confirma que a devolução do foco não solicita novo enquadramento da câmera deliberada.
- **Objeto ausente:** os cenários aprovados mantêm a identidade pedida em Mapa, Lista, resultados e atualização da leitura. Um homônimo disponível não substitui silenciosamente o objeto ausente.
- **Destinos:** paleta e links legados têm o destino canônico de Mapa, Lista ou Biblioteca. A alternância de apresentação mantém o contexto pertinente.

Os quatro PNGs de retorno de fonte/Responsabilidades da fonte 9 têm enquadramento `landing-viewport-preserved`, manifesto `COMPLETED` e teste `expected`. Isso elimina a limitação de capturas antigas que haviam levado o documento ao título antes da imagem. As capturas feitas após ponteiro não são tratadas como prova visual de um anel de foco por teclado; o foco exato é verificado pelas asserções anteriores à captura.

## Legibilidade observada

Examinei também os quatro mapas iniciais do corpus nativo na fonte 10. A escala indicada é 100%; nomes e propósito dos cartões expostos têm tamanho legível, os objetos são sólidos e as conexões permanecem anexadas. A miniaturização do grafo inteiro não reaparece nessas capturas. A seleção posterior mantém o objeto investigado legível, com um leitor adequado à largura disponível.

O grafo inicial é maior que o viewport: há objetos periféricos parcialmente recortados à direita e abaixo. Isso é compatível com a câmera em escala de leitura e com os controles de pan/enquadramento previstos; não significa que o grafo inteiro esteja simultaneamente visível. O resultado não deve ser descrito como “nenhum recorte em qualquer estado”. No retorno de teclado a 390 px examinado pessoalmente, o objeto selecionado está inteiro e focado, sem sobreposição dos controles.

No total, examinei **16 imagens originais**: oito de fonte 9 e oito de fonte 10. O JSON anexo registra caminho, hash, fonte, snapshot, run, teste e observação individual. Não atribuo revisão visual às demais imagens do arquivo.

## Limites e decisão

A evidência provém do bundle de produção em Chromium no Linux/GitHub Actions, com cenários sintéticos declarados e um corpus derivado executado pelas portas nativas. Ela não é uma sessão observada do Desktop instalado nem uma avaliação com pessoas reais. Zoom nativo do navegador em 200/400%, leitor de tela, espaçamento de texto, toque/pinch e aceite estético do proprietário continuam sem nova qualificação por este parecer. A captura de ampliação CSS não substitui essas verificações.

**O perfil de navegação pode ser encerrado para esta candidata com `PASS_IN_REVIEWED_SCOPE`.** Não há bloqueador de navegação remanescente nas evidências examinadas. Nenhum teste, aplicação ou navegador foi executado localmente; nenhum arquivo de produto/teste ou conteúdo do GitHub foi alterado nesta revisão.
