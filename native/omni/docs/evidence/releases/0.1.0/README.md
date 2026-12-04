# Release npm Omni 0.1.0

O recibo `release-lock.json` preserva o conjunto anterior, com o nome global do Windows x64. O npm
aceitou o cadastro público de `@gmhs/hugr-omni-win32-x64-msvc` via staging, e a mudança preserva o
identificador de plataforma `win32-x64-msvc`. Os outros sete pacotes nativos mantêm seus nomes.

O workflow de publicação exige `scoped-release-lock.json` para os artefatos qualificados com o nome novo.
Registre os hashes, arquivos e recibos do principal e do Windows x64 remontados nesse lock após a prova
de empacotamento e instalação hospedada. O lock anterior conserva sua identidade histórica. A configuração
do publisher continua sujeita ao aceite da release e ao procedimento documentado em
[`release-publisher.md`](../../../release-publisher.md).
