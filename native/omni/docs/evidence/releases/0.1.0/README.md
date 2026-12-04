# Release npm Omni 0.1.0

O recibo `release-lock.json` preserva o conjunto anterior, com o nome global do Windows x64. O npm
aceitou o cadastro público de `@gmhs/hugr-omni-win32-x64-msvc` via staging, e a mudança preserva o
identificador de plataforma `win32-x64-msvc`. Os outros sete pacotes nativos mantêm seus nomes.

O [lock de conteúdo](scoped-release-lock.json) fixa os nove hashes da versão, com o K9 dos dois tarballs
alterados em Windows x64 e os recibos históricos dos sete nativos reaproveitados. Para esses sete alvos,
os recibos registram o pacote principal anterior. O lock anterior conserva sua identidade histórica.
[Execução e recibos do Windows x64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47434268544/artifacts/15893806309)

A integração do candidato, a prova de identidade do espelho e a entrega dos dois tarballs remontados ao
publisher permanecem pendentes. O artefato de K9 contém os recibos e a receita de reconstrução identifica
o artefato de entrada para recuperar os mesmos bytes. O publisher precisa vincular a identidade de
integração e esses arquivos ao lock de conteúdo antes do aval de publicação.
[`release-publisher.md`](../../../release-publisher.md)
