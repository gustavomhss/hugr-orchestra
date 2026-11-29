# Genesis ROOT · runtime integrado ao dev

O PR [#1759](https://github.com/gustavomhss/hugr-orchestra/pull/1759) integrou o runtime ao dev em a9a2b55d1247b572fef91a2b118e883aaf4088c5. O CLI standalone oferece prepare, publish, index e read por um executável Atlas separado. O corpus precisa do marcador local de isolamento para receber operações.

O [Actions Linux](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46291735197) compilou o CLI de release, empacotou e instalou os tarballs npm locais e conferiu os bytes dos binários instalados. Exercitou as quatro operações, o symlink da instalação e as recusas de autoridade, ausência do companion e drift. Os quatro hashes de implementação coincidiram com o runtime qualificado. No Mac, o companion compilado leu um corpus S2 existente e reproduziu o manifesto, resultado, recibo e hash de corpo. [Recibo](integration-receipt.json)

As cinco fatias e os 39 PASS anteriores permanecem preservados. O merge do runtime foi independente. O merge global do Genesis continua bloqueado no critério integral do ledger e nas aprovações globais condicionadas a ele. Não houve chamadas de modelo, reenvios históricos ou ativação de produção.
