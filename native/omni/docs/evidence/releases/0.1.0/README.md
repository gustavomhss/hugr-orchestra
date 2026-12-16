# Release npm Omni 0.1.0

**Publicada em 04/12/2026.** Ver [decisão do titular e conferência dos nove pacotes](current.md).
K4 inconclusivo e não bloqueante somente para a 0.1.0. Os locks abaixo preservam o histórico.

O recibo `release-lock.json` preserva o conjunto anterior, com o nome global do Windows x64. O npm
aceitou o cadastro público de `@gmhs/hugr-omni-win32-x64-msvc` via staging, e a mudança preserva o
identificador de plataforma `win32-x64-msvc`. Os outros sete pacotes nativos mantêm seus nomes.

O [lock de conteúdo](scoped-release-lock.json) fixa os nove hashes da versão, com o K9 dos dois tarballs
alterados em Windows x64 e os recibos históricos dos sete nativos reaproveitados. Para esses sete alvos,
os recibos registram o pacote principal anterior. O lock anterior conserva sua identidade histórica.
[Execução e recibos do Windows x64](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47434268544/artifacts/15893806309)
