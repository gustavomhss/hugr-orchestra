# Avaliar o Atlas no Orchestra

Este pacote é uma versão de avaliação do **Orchestra Desktop para Linux x64**, com o Atlas integrado. O aplicativo e o backend estão incluídos no pacote. A revisão, os hashes e os componentes usados no build estão registrados em `CANDIDATE.json` e `provenance/`.

A aprovação de execução depende do recibo da jornada que acompanha a entrega. A presença deste guia dentro de um pacote de diagnóstico não transforma uma execução incompleta em aprovação.

## Abrir o candidato

1. Se o download veio como ZIP do GitHub Actions, extraia esse ZIP. Na pasta que contém o `.tar.gz`, `CANDIDATE.json` e o `SHA256SUMS` externo, execute `sha256sum -c SHA256SUMS`. Essa conferência vincula o arquivo compactado e o manifesto aos hashes recebidos. Depois, extraia o `.tar.gz` para uma pasta própria.
2. Abra um terminal na pasta que contém `launch.sh` e `CANDIDATE.json`.
3. Confira os arquivos e inicie o aplicativo:

```bash
sha256sum -c SHA256SUMS
./launch.sh
```

O launcher informa o caminho do perfil antes de iniciar. Ele cria ou reutiliza um perfil exclusivo deste candidato, ao lado da pasta extraída. O banco, a configuração, o cache e o estado ficam nesse perfil. A versão de avaliação usa a identidade beta e não inclui um feed de atualização.

Execute o candidato diretamente pela pasta extraída. O pacote não exige instalação como aplicativo do sistema. O uso dos diretórios próprios mantém a avaliação separada do perfil da sua instalação habitual.

Para escolher outro local de perfil, defina `ATLAS_DELIVERY_PROFILE` com um caminho absoluto. O launcher aceita um diretório vazio ou um perfil já vinculado ao mesmo candidato:

```bash
ATLAS_DELIVERY_PROFILE=/caminho/absoluto/atlas-avaliacao ./launch.sh
```

## Percorrer um projeto

Abra um repositório de trabalho próprio para a avaliação. Ao preparar o Atlas pela primeira vez, o produto pode precisar obter os componentes de indexação que correspondem à linguagem do projeto. A preparação concluída deve produzir um catálogo com os arquivos esperados.

No Atlas, confira o objeto escolhido no Mapa e na Lista, abra sua leitura e consulte o arquivo atual. Quando houver conhecimento registrado, percorra uma afirmação até sua fonte e volte à mesma afirmação. A fonte registrada e o arquivo atual mantêm seus significados distintos: uma indexação de código, sozinha, não equivale à criação de afirmações de conhecimento.

Feche o aplicativo normalmente e execute `./launch.sh` novamente. O perfil permanece no mesmo local. Essa reabertura é a etapa que verifica a continuidade do projeto e dos dados; extrair outra cópia ou apagar o perfil cria uma avaliação diferente.

## O que acompanha a entrega

- `app/`: aplicativo Electron e backend empacotados.
- `launch.sh` e `launch.shell`: inicialização com perfil de avaliação separado.
- `CANDIDATE.json`: identidade do candidato e inventário dos componentes.
- `SHA256SUMS`: hashes dos arquivos do pacote.
- `provenance/`: recibos do build e catálogo de modelos usado na compilação.
- Evidências da jornada entregues separadamente: resultados, capturas, logs e revisão independente, vinculados à revisão efetivamente executada.

## Plataforma e publicação

Este arquivo é executável em **Linux x64**. A versão para Mac Intel precisa de seu próprio pacote e verificação nativos; o resultado Linux não comprova execução no macOS. Esta entrega de avaliação não é uma publicação estável e não promove os feeds oficiais do Orchestra.
