# S1-121-R3 — suplemento documental 01

Fontes públicas já congeladas em `011c5d8dfd62d67c5e8aede1c08231ab8105af78`. O freeze principal de R3 continua `6a18b9c6efbc077898f4f7ede565c2a397a9ba85`; este suplemento é uma entrega posterior de trechos preexistentes, não um dispatch retroativo nem nova execução.

Os três corpos permanecem imutáveis. Nenhuma nova contagem, execução, comparação de produto, CI, observer, binding ou consumo foi realizada para este suplemento. As linhas abaixo são substrings literais dos registros identificados; offsets e hashes medem somente esse transporte.

Leitura dos campos, sem novo julgamento: `reference_count` e `original_occurrences` se referem às ocorrências ordenadas originais; não a paths únicos. O intake declara a preservação da população ordenada e o routing distingue identidades agrupadas de ocorrências. Duplicatas da população original não são deduplicadas neste suplemento. `EXACT_SOURCE_IDENTITY_REUSE_CANDIDATE`, `COMPLETE_FILE_LOCAL_DELTA_CLAIM_PENDING`, `REUSED_COMPLETE_NOTE_CLAIM_PENDING` e `REUSED_TARGETED_NOTE_EVIDENCE_HOLD` são as quatro categorias literais; identidade exata, comparação completa local, reuse completo e reuse direcionado não são admissão semântica. O grupo roteado é a tupla original `(path, Git blob, SHA256)`; o ledger associa a ocorrência atual pelo ID roteado às ocorrências anteriores em `prior_s1_body_occurrences`. O total de 198 é copiado do agregado congelado, não recalculado aqui. As duas notas direcionadas permanecem explicitamente identificadas em S08/S09.

## Fontes congeladas

- **I81** — `docs/atlas-genesis-requalification/s1-body-review-intake-81.json`; blob `462f4538af5574f8896764bfa9db28b5ae40c0ca`; 66199 bytes; SHA-256 `3ef60d74574a4381b01f1a4089f0ac24f603b1a87b052dd3fdc57d9e783bd592`.
- **R61** — `docs/atlas-genesis-requalification/s1-shared-source-routing-61.json`; blob `0f070907138762ce8dd160bdcc98edd0ff1d0b29`; 715351 bytes; SHA-256 `a4fa33fdba22af72875305de0e34f54150245ca7fb4e87e14c2b6e295d0abe4f`.
- **L86** — `docs/atlas-genesis-requalification/s1-scoped-body-candidates-86.json`; blob `e8a88579edfe32333481092ab3ade3003ddda09c`; 297666 bytes; SHA-256 `bab25155a201138502d29f597ca21dfb2290f8ad712aa0218c54f7473224d5d1`.
- **B03** — `docs/atlas-genesis-requalification/review-121-r2/input/blocks/block-03.txt`; blob `23b20cb87bd6e9466cb4ee3dd75b803b8e2c1810`; 31228 bytes; SHA-256 `bdcda0fddb4a3e284805800e87c2615d6668c73f14f3b63fd4125e34c2627ed7`.
- **U02** — `docs/atlas-genesis-requalification/review-121-r2/input/reuse-blocks/reuse-02.txt`; blob `eb9f9d3901d08f5a6a45a669d054e2b6f5164fdf`; 31706 bytes; SHA-256 `dd434b4288e786ef387e0b75857642e6f5b44cf4bc607b7888234134fd827bd9`.

## Trechos literais

### S01 — Identidade, baseline e vínculo ao pacote original

Fonte I81, linhas 1–21, bytes [0,954), 954 bytes, SHA-256 `460b8e6d6a2a45e986b9d94009b2ea1586e55d27bb3ec1476c9dffe7f3dcdd41`.

~~~~text
{
  "schema": "genesis-s1-body-review-intake/v1",
  "baseline": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
  "evidence_commit": "c7b039055281a9de9406334397e0ea2ecfb91e12",
  "original_package": {
    "commit": "6ebae221780d84218c9c3490207b31d4d4d9c745",
    "path": "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/native-package-final-o7.json",
    "git_blob_sha": "fc633d72050be6a6868efe83670409a4eb5ecb3e"
  },
  "routing": {
    "path": "docs/atlas-genesis-requalification/s1-shared-source-routing-61.json",
    "git_blob_sha": "0f070907138762ce8dd160bdcc98edd0ff1d0b29"
  },
  "locator_reuse": {
    "path": "docs/atlas-genesis-requalification/s1-locator-and-reuse-overlay-62.json",
    "git_blob_sha": "73377788a4e42e9e6b56c2724c5e2797068b0911"
  },
  "effective_notes": {
    "path": "docs/atlas-genesis-requalification/s1-effective-delta-index-81.json",
    "git_blob_sha": "3f7a98631b47d32122dbe636382a81ae0939a670"
  },
~~~~

### S02 — Agregado congelado de Schema

Fonte I81, linhas 112–134, bytes [4045,4862), 817 bytes, SHA-256 `753bbce69e79f02a8801ebe7d3589306434654c0a1640059bb9655a44d14e3fc`.

~~~~text
    {
      "key": "s1.api.schema-contracts",
      "layer": 1,
      "need": "component",
      "body": {
        "path": "resume-20261128/selected/bodies/s1.api.schema-contracts.md",
        "encoding": "utf-8",
        "byte_length": 5188,
        "sha256": "c6ebd6124d89092e859aaa6a6a07c2a6fca5e2cdc82a62254b701b2de60266b2"
      },
      "original_validity": "supported",
      "reference_count": 114,
      "source_status_counts": {
        "REUSED_COMPLETE_NOTE_CLAIM_PENDING": 2,
        "EXACT_SOURCE_IDENTITY_REUSE_CANDIDATE": 96,
        "COMPLETE_FILE_LOCAL_DELTA_CLAIM_PENDING": 16
      },
      "explicit_locator_or_prior_depth_holds": {},
      "build_predecessors": [],
      "body_review_status": "NOT_STARTED",
      "admission": "PENDING",
      "predecessor_gate": "NO_BUILD_PREDECESSORS"
    },
~~~~

### S03 — Agregado congelado de Surface

Fonte I81, linhas 241–275, bytes [8383,9478), 1095 bytes, SHA-256 `71d36b54d913b2bc5a55830b8e95005a983ae3c65a9b4d8ec2244bd88e829475`.

~~~~text
    {
      "key": "s1.api.surface-disposition",
      "layer": 1,
      "need": "entry",
      "body": {
        "path": "resume-20261128/selected/bodies/s1.api.surface-disposition.md",
        "encoding": "utf-8",
        "byte_length": 6726,
        "sha256": "595e0d404064429a953b276141f5601a1bbecceb30242a9914132ebdd26ed5c0"
      },
      "original_validity": "supported",
      "reference_count": 293,
      "source_status_counts": {
        "REUSED_COMPLETE_NOTE_CLAIM_PENDING": 13,
        "EXACT_SOURCE_IDENTITY_REUSE_CANDIDATE": 213,
        "COMPLETE_FILE_LOCAL_DELTA_CLAIM_PENDING": 65,
        "REUSED_TARGETED_NOTE_EVIDENCE_HOLD": 2
      },
      "explicit_locator_or_prior_depth_holds": {
        "REUSED_TARGETED_NOTE_EVIDENCE_HOLD": [
          {
            "index": 27,
            "id": "S1-R-0950"
          },
          {
            "index": 259,
            "id": "S1-R-1839"
          }
        ]
      },
      "build_predecessors": [],
      "body_review_status": "NOT_STARTED",
      "admission": "PENDING",
      "predecessor_gate": "NO_BUILD_PREDECESSORS"
    },
~~~~

### S04 — Preservação das ocorrências ordenadas e limites das categorias

Fonte I81, linhas 1928–1934, bytes [65376,66199), 823 bytes, SHA-256 `c8aa60fe36cc41648b9b8093a996d1d92560931be8783372411eda0164179450`.

~~~~text
  "limits": [
    "These are evidence routing and dependency states, not claim adjudications. An identical source may support only a subset of a historical claim. Test declarations and historical review receipts do not prove present execution or new semantic acceptance.",
    "All 69 original artifact identities, ordered occurrence counts and predecessor links are retained. Occurrence-level detail remains in the immutable routing/package, not copied into a second source of truth.",
    "For changed and reused sources use exact note locators; do not silently promote targeted prior notes. Missing-current-path entries must retain historical status or explicit hold. No product source changes, model judgments, runtime binding, publication or activation."
  ],
  "state": "BODY_REVIEW_INTAKE_RECONCILED_NOT_ADMITTED"
}
~~~~

### S05 — Identidade roteada e distinção entre grupos e ocorrências

Fonte R61, linhas 25441–25447, bytes [714382,715351), 969 bytes, SHA-256 `90b75c81d594f1ca4a824204c28a54d7ca9584f02eedc1e6f1997b55519b0012`.

~~~~text
  "limits": [
    "All 69 historical bodies, all 1,896 source identities, all 2,787 occurrences and 85 distinct receipt payloads verified by the pinned CI assembler. Reconstructed compact route rows directly from run logs and matched original package and queue totals; full identity, note path and locator evidence is in the verified artifact.",
    "Group ordinals sort the original tuple (path, Git blob, SHA256). Exact current source matches and prior-note matches are reuse candidates, not new semantic decisions. Prior notes must be applied only to affected claims. 11 current paths require follow-up; historical records and protocol remain historical.",
    "Eight same-layer build edges must be respected. Original s1.core.research deep-read budget gap must not be solved by silently dropping or normalizing bytes. No new independent judges, product execution, native binding, publication or activation."
  ],
  "state": "SOURCE_ROUTING_VERIFIED_NOT_ADMITTED"
}
~~~~

### S06 — Agregado de compartilhamento com os oito candidatos anteriores

Fonte L86, linhas 22–51, bytes [944,1998), 1054 bytes, SHA-256 `9fe3cd08ef808e8df4ae3a3f104eeee0377d63eaa9da64d8c62c55ad1b0c4ec8`.

~~~~text
  "counts": {
    "body_candidates": 1,
    "reference_occurrences": 293,
    "exact_patches": 11,
    "claims": 10,
    "original_body_sha256_verified": 1
  },
  "prior_api_overlap": {
    "previous_candidates": 8,
    "reference_occurrences_shared_with_previous_candidates": 198,
    "prior_candidate_ledgers": [
      {
        "path": "docs/atlas-genesis-requalification/s1-scoped-body-candidates-82.json",
        "git_blob_sha": "3c69c289e74c517b63d8ed31a71906c2d7856eb4"
      },
      {
        "path": "docs/atlas-genesis-requalification/s1-scoped-body-candidates-83.json",
        "git_blob_sha": "1458ccc6b78f9ec3929b74563f2f20198f889de0"
      },
      {
        "path": "docs/atlas-genesis-requalification/s1-scoped-body-candidates-84.json",
        "git_blob_sha": "44123ee2d6c1620cc5081ac8ada731602856c451"
      },
      {
        "path": "docs/atlas-genesis-requalification/s1-scoped-body-candidates-85.json",
        "git_blob_sha": "59210a609ea9077362690f8783c669e45de15593"
      }
    ],
    "targeted_reference_occurrences": 2
  },
~~~~

### S07 — Campos de identidade e relação prior_s1_body_occurrences: duas entradas literais

Fonte L86, linhas 493–554, bytes [31439,34112), 2673 bytes, SHA-256 `0ea1a2e5a04b82dd5e255795aa4a596ca29edc0b29757420bd288cecc889c4ee`.

~~~~text
        {
          "index": 0,
          "id": "S1-R-0015",
          "path": "AGENTS.md",
          "historical_commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
          "historical_git_blob": "ef3b523b0c00aed722582b870c1919188edc4c4f",
          "current_git_blob": "643ec9f8f960895b2e3294f7f2cc25db6f8488e4",
          "route": "CURRENT_DELTA_PRIOR_NOTE_REUSE_CANDIDATE",
          "claim_family": "Historical scope, assignment, guidance and provenance",
          "disposition": "PRESERVE_HISTORICAL_SCOPE_AND_UPDATE_MAINTENANCE_INTENT",
          "source_observation_scope": "BOUNDED_STATIC_DELTA_ONLY",
          "reuse_notes": [
            {
              "id": "S2-R-014",
              "path": "docs/atlas-genesis-requalification/s2-locator-and-reuse-overlay-33.json",
              "git_blob_sha": "9ef44708e4ca150c7ba7d443c448cf5e36121aac",
              "scope": "COMPLETE_STATIC_TEXT_COMPARISON"
            },
            {
              "id": "S3-R-008",
              "path": "docs/atlas-genesis-requalification/s3-relay-l1-intake-20.json",
              "git_blob_sha": "586d39962538789465fb9ccbd28e0d144f51ce7f",
              "scope": "COMPLETE_STATIC_TEXT_COMPARISON"
            },
            {
              "id": "S4-R-012",
              "path": "docs/atlas-genesis-requalification/s4-current-source-delta-notes-05.json",
              "git_blob_sha": "f70aa7912049a0ec36d655e244287539f9ffb20b",
              "scope": "COMPLETE_TEXT_DELTA_REVIEW"
            }
          ],
          "prior_s1_body_occurrences": [
            {
              "key": "s1.api.boundaries",
              "index": 0
            },
            {
              "key": "s1.api.codegen",
              "index": 0
            }
          ],
          "semantic_admission": "PENDING"
        },
        {
          "index": 1,
          "id": "S1-R-0019",
          "path": "docs/architecture/phase-plans/70-90-briefs/EXP-PROTOCOL.md",
          "historical_commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
          "historical_git_blob": "ec98f67b2646c04b3c71e0bef28f5fc121a0fe43",
          "current_git_blob": "ec98f67b2646c04b3c71e0bef28f5fc121a0fe43",
          "route": "CURRENT_EXACT_REUSE_CANDIDATE",
          "claim_family": "Historical scope, assignment, guidance and provenance",
          "disposition": "PRESERVE_HISTORICAL_SCOPE_AND_UPDATE_MAINTENANCE_INTENT",
          "source_observation_scope": "EXACT_SOURCE_IDENTITY_ORIGINAL_SCOPE_ONLY",
          "prior_s1_body_occurrences": [
            {
              "key": "s1.api.boundaries",
              "index": 1
            }
          ],
          "semantic_admission": "PENDING"
        },
~~~~

### S08 — Nota direcionada: Core Session

Fonte L86, linhas 1172–1199, bytes [60797,61998), 1201 bytes, SHA-256 `7ef2282e8b04186e281365a56d9c77d3fa943dfb3b7895ef6ef99e1fea6d8c24`.

~~~~text
        {
          "index": 27,
          "id": "S1-R-0950",
          "path": "packages/core/src/session.ts",
          "historical_commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
          "historical_git_blob": "402a192a69bcad6a4b08c695657e24ff5e335f93",
          "current_git_blob": "db49906e278d66d48c4384994898f8bb36b1769f",
          "route": "CURRENT_DELTA_PRIOR_NOTE_REUSE_CANDIDATE",
          "claim_family": "Incomplete inherited Session and PTY comparisons",
          "disposition": "TARGETED_PRIOR_NOTE_HOLD",
          "source_observation_scope": "TARGETED_NOTE_NOT_COMPLETE",
          "reuse_notes": [
            {
              "id": "S4-N-060",
              "path": "docs/atlas-genesis-requalification/s4-host-rag-integration-deltas-13.json",
              "git_blob_sha": "d7d01bfab5df4f32d7223e8a43ddd8fedb0fa738",
              "scope": "TARGETED_DELTA_COMPARISON"
            }
          ],
          "prior_s1_body_occurrences": [
            {
              "key": "s1.api.session-contract",
              "index": 0
            }
          ],
          "explicit_hold": "PRIOR_TARGETED_COMPARISON_NOT_COMPLETE",
          "semantic_admission": "PENDING"
        },
~~~~

### S09 — Nota direcionada: Server PTY

Fonte L86, linhas 5485–5512, bytes [262701,263913), 1212 bytes, SHA-256 `9b04cc429817d914725f175547463d530881682d215b733d965d9007d5fb2827`.

~~~~text
        {
          "index": 259,
          "id": "S1-R-1839",
          "path": "packages/server/src/handlers/pty.ts",
          "historical_commit": "1cde2ff7a71bcf7aecb5d030917b577165135d38",
          "historical_git_blob": "8510e41f51ddc8738229a529fdbc9382324ff94e",
          "current_git_blob": "73f541cb4043dabd70606e3913885e910589f9e0",
          "route": "CURRENT_DELTA_PRIOR_NOTE_REUSE_CANDIDATE",
          "claim_family": "Incomplete inherited Session and PTY comparisons",
          "disposition": "TARGETED_PRIOR_NOTE_HOLD",
          "source_observation_scope": "TARGETED_NOTE_NOT_COMPLETE",
          "reuse_notes": [
            {
              "id": "S2-R-418",
              "path": "docs/atlas-genesis-requalification/s2-wire-shared-rendering-deltas-41.json",
              "git_blob_sha": "96f9e5884a324061314504c6130198f1db0dfe25",
              "scope": "TARGETED_STATIC_TEXT_COMPARISON"
            }
          ],
          "prior_s1_body_occurrences": [
            {
              "key": "s1.api.server-edge",
              "index": 17
            }
          ],
          "explicit_hold": "PRIOR_TARGETED_COMPARISON_NOT_COMPLETE",
          "semantic_admission": "PENDING"
        },
~~~~

### S10 — Recibo mecânico já entregue em R2: reconciliação e não executado

Fonte B03, linhas 152–177, bytes [4733,5553), 820 bytes, SHA-256 `e55a46fa5bd1ad8417d51538b881eb8cb23f3adde0a3ecc07a90b1cd3c6cb1d5`.

~~~~text
  "current_reference_ledger": {
    "original_occurrences": 293,
    "same_git_blob": 213,
    "file_local_delta_notes": 65,
    "prior_notes": 15,
    "prior_notes_recorded_complete": 13,
    "targeted_holds": [
      "packages/core/src/session.ts",
      "packages/server/src/handlers/pty.ts"
    ],
    "occurrences_reusing_prior_s1_routes": 198,
    "same_original_paths_as_291_manifest_plus_two_core": true,
    "changed_files_with_some_actual_or_prepared_evidence": 80,
    "coverage_count_is_not_complete_branch_or_semantic_acceptance": true
  },
  "not_performed": [
    "Product tests",
    "Build/install",
    "Code generation",
    "Operation/type recount",
    "Runtime/reader/Atlas execution",
    "Semantic acceptance",
    "Native binding",
    "Prior producer entire mechanical check suite rerun"
  ]
}
~~~~

### S11 — Identidade congelada do input corrente types.ts

Fonte U02, linhas 208–233, bytes [6970,7868), 898 bytes, SHA-256 `a103cd1863d4b0dd1c31748f1371e76049554250a8cea7eb843e3d5c41fdf4e7`.

~~~~text
## REUSE-118-C-10

{
  "id": "REUSE-118-C-10",
  "kind": "PREVIOUSLY_DELIVERED_LITERAL_SOURCE_RANGE",
  "source": {
    "commit": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "path": "packages/client/src/generated/types.ts",
    "git_blob_sha": "bb4c294bd85258ba116ee03a58cc7a704fd3f878",
    "sha256": "55f55e327b82941fb4444d5d7cbbf7690a5448da0c11425e99610df7cfa94ad0",
    "byte_length": 485537,
    "local_source_path": "_inputs/review118-current/packages/client/src/generated/types.ts"
  },
  "byte_start": 14078,
  "byte_end_exclusive": 14180,
  "byte_length": 102,
  "sha256": "5451e52823c3aa81e71725ff954c8b2424e6cb87ae1d3e58d264696137c30c01",
  "applies_to": [
    "s1.api.surface-disposition"
  ],
  "reconstructed_from": "review-118-r1/requests/message-C.txt:fence:152"
}

````
    readonly time: { readonly created: number; readonly updated: number; readonly archived?: number }
````
~~~~

FIM DO SUPLEMENTO DOCUMENTAL 01. As conclusões, os desconhecidos e qualquer necessidade adicional de evidência continuam a cargo do mesmo juiz. Não usar ferramentas.
