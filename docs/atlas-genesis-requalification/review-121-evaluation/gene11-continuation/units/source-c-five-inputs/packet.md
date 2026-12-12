# gene11-continuation / B2.SOURCE-C-FIVE-INPUTS

Bounded public source-correlation supplement for ADMIT-SOURCE-BINDINGS. The same five rows apply to every listed entry that binds the input. The receipt below preserves exact file paths, source C, GitHub blob identities, SHA256 comparisons, candidate observation positions and carrier readback. It does not replace the original 631-path capture or add a semantic decision. PREPARED, NOT YET FROZEN OR DISPATCHED.

BEGIN_LITERAL G11-SOURCE-C-FIVE-INPUTS
{"id":"G11-SOURCE-C-FIVE-INPUTS","byte_length":12240,"sha256":"62dd655efafce1f8c913abfb9372ad42f3888d661b8a535afcd9f8e5a1898bed","representation":"Complete newly recorded public source readback receipt, no source code execution."}

{
  "schema": "genesis.public-source-c-five-inputs-readback/v1",
  "recorded_at_utc": "2026-12-12T04:22:15.822132+00:00",
  "candidate_id": "5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04",
  "source_revision": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
  "prepared": {
    "path": "/workspace/scratch/c9b200e3f6e3/review121-evaluation/prepared.json",
    "bytes": 708751,
    "sha256": "0f142e3c2bafdce7fd061b95565010c8944bbe9372466fa1401cd260c23dba85"
  },
  "method": "Five GitHub file reads at explicit immutable source C with base64 content. Decode exact bytes, compute SHA256 and Git blob SHA1 over blob <byte-length> NUL <raw>, compare with GitHub-reported blob and already frozen candidate observations; compare the five current carrier files without mutation.",
  "provenance": {
    "source_responses_file": "source-responses.json",
    "source_responses_bytes": 105056,
    "source_responses_sha256": "ced4f71f8064e76968372d616fc274e592ded6d8d0e453e7c0538e76f298db6c",
    "raw_response_body_in_packet": false,
    "call_scope": "Exactly the five explicit paths listed below; no broader Core capture.",
    "kind": "New external readback on the pinned historical source C; not a retroactive claim about the older 631-path capture."
  },
  "rows": [
    {
      "source_path": "AGENTS.md",
      "source_revision": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
      "fetch_tool": "mcp__codex_apps__github_fetch_file",
      "fetch_arguments": {
        "repository_full_name": "gustavomhss/hugr-orchestra",
        "path": "AGENTS.md",
        "ref": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
        "encoding": "base64"
      },
      "remote_display_url": "https://github.com/gustavomhss/hugr-orchestra/blob/96f273df8a5896e6aef0343b60d5a424ba5e2f66/AGENTS.md",
      "source_bytes": 16583,
      "reported_git_blob_sha": "643ec9f8f960895b2e3294f7f2cc25db6f8488e4",
      "computed_git_blob_sha": "643ec9f8f960895b2e3294f7f2cc25db6f8488e4",
      "computed_source_sha256": "f87f3c732f8aafec8d02501a5f11f050c07d33d350890fb12f69d8b288b830f9",
      "reported_blob_matches_computed": true,
      "candidate_observation_selector": "/candidate/observations/3",
      "candidate_observation": {
        "key": "file:AGENTS.md",
        "version": "ddf83469dd223f2e7719ce6a70f1bf7130e2cdfe61cadccb506a38cad494d71f",
        "sha256": "f87f3c732f8aafec8d02501a5f11f050c07d33d350890fb12f69d8b288b830f9"
      },
      "source_sha256_equals_candidate_sha256": true,
      "entries_and_positions": [
        {
          "key": "s1.api.boundaries",
          "input_positions_zero_based": [
            3
          ]
        },
        {
          "key": "s1.api.codegen",
          "input_positions_zero_based": [
            3
          ]
        },
        {
          "key": "s1.api.surface-disposition",
          "input_positions_zero_based": [
            3
          ]
        }
      ],
      "current_carrier_readback": {
        "path": "/workspace/scratch/c9b200e3f6e3/runtime-review121-evaluation/AGENTS.md",
        "exists": true,
        "bytes": 16583,
        "sha256": "f87f3c732f8aafec8d02501a5f11f050c07d33d350890fb12f69d8b288b830f9",
        "equal_to_source_C_bytes": true
      }
    },
    {
      "source_path": "packages/core/src/host.ts",
      "source_revision": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
      "fetch_tool": "mcp__codex_apps__github_fetch_file",
      "fetch_arguments": {
        "repository_full_name": "gustavomhss/hugr-orchestra",
        "path": "packages/core/src/host.ts",
        "ref": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
        "encoding": "base64"
      },
      "remote_display_url": "https://github.com/gustavomhss/hugr-orchestra/blob/96f273df8a5896e6aef0343b60d5a424ba5e2f66/packages/core/src/host.ts",
      "source_bytes": 3802,
      "reported_git_blob_sha": "a0fc5bc9a36e50315b0ddddf4de3566555711250",
      "computed_git_blob_sha": "a0fc5bc9a36e50315b0ddddf4de3566555711250",
      "computed_source_sha256": "9c20433f123ac8ea41773434faaceaecfe87787143689f6862ef28e05a87cb0f",
      "reported_blob_matches_computed": true,
      "candidate_observation_selector": "/candidate/observations/12",
      "candidate_observation": {
        "key": "file:packages/core/src/host.ts",
        "version": "3d8879acc4cf7cbdd8409665c7cafd9ceac3135777d4394439083faa840293bb",
        "sha256": "9c20433f123ac8ea41773434faaceaecfe87787143689f6862ef28e05a87cb0f"
      },
      "source_sha256_equals_candidate_sha256": true,
      "entries_and_positions": [
        {
          "key": "s1.api.boundaries",
          "input_positions_zero_based": [
            12
          ]
        },
        {
          "key": "s1.api.sdk-composition",
          "input_positions_zero_based": [
            5
          ]
        },
        {
          "key": "s1.api.surface-disposition",
          "input_positions_zero_based": [
            31
          ]
        }
      ],
      "current_carrier_readback": {
        "path": "/workspace/scratch/c9b200e3f6e3/runtime-review121-evaluation/packages/core/src/host.ts",
        "exists": true,
        "bytes": 3802,
        "sha256": "9c20433f123ac8ea41773434faaceaecfe87787143689f6862ef28e05a87cb0f",
        "equal_to_source_C_bytes": true
      }
    },
    {
      "source_path": "packages/core/vendor/README.md",
      "source_revision": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
      "fetch_tool": "mcp__codex_apps__github_fetch_file",
      "fetch_arguments": {
        "repository_full_name": "gustavomhss/hugr-orchestra",
        "path": "packages/core/vendor/README.md",
        "ref": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
        "encoding": "base64"
      },
      "remote_display_url": "https://github.com/gustavomhss/hugr-orchestra/blob/96f273df8a5896e6aef0343b60d5a424ba5e2f66/packages/core/vendor/README.md",
      "source_bytes": 2916,
      "reported_git_blob_sha": "ee3e8515694a7a5588f7aed14ce39096a186b410",
      "computed_git_blob_sha": "ee3e8515694a7a5588f7aed14ce39096a186b410",
      "computed_source_sha256": "b5f49e40a5b64676a3f8196e1350a5514418ce914e8065d99a7bda872c91715c",
      "reported_blob_matches_computed": true,
      "candidate_observation_selector": "/candidate/observations/401",
      "candidate_observation": {
        "key": "file:packages/core/vendor/README.md",
        "version": "25e92f4f1f050a246508a2e591f046ec61c843559f4ea7304a399209efffedb6",
        "sha256": "b5f49e40a5b64676a3f8196e1350a5514418ce914e8065d99a7bda872c91715c"
      },
      "source_sha256_equals_candidate_sha256": true,
      "entries_and_positions": [
        {
          "key": "s1.api.schema-contracts",
          "input_positions_zero_based": [
            257
          ]
        },
        {
          "key": "s1.api.surface-disposition",
          "input_positions_zero_based": [
            620
          ]
        }
      ],
      "current_carrier_readback": {
        "path": "/workspace/scratch/c9b200e3f6e3/runtime-review121-evaluation/packages/core/vendor/README.md",
        "exists": true,
        "bytes": 2916,
        "sha256": "b5f49e40a5b64676a3f8196e1350a5514418ce914e8065d99a7bda872c91715c",
        "equal_to_source_C_bytes": true
      }
    },
    {
      "source_path": "packages/core/src/session.ts",
      "source_revision": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
      "fetch_tool": "mcp__codex_apps__github_fetch_file",
      "fetch_arguments": {
        "repository_full_name": "gustavomhss/hugr-orchestra",
        "path": "packages/core/src/session.ts",
        "ref": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
        "encoding": "base64"
      },
      "remote_display_url": "https://github.com/gustavomhss/hugr-orchestra/blob/96f273df8a5896e6aef0343b60d5a424ba5e2f66/packages/core/src/session.ts",
      "source_bytes": 39866,
      "reported_git_blob_sha": "db49906e278d66d48c4384994898f8bb36b1769f",
      "computed_git_blob_sha": "db49906e278d66d48c4384994898f8bb36b1769f",
      "computed_source_sha256": "70e33d35faa4ccff8946affc78df2e14b06896bf02331a31e3c5fee9b38302a3",
      "reported_blob_matches_computed": true,
      "candidate_observation_selector": "/candidate/observations/497",
      "candidate_observation": {
        "key": "file:packages/core/src/session.ts",
        "version": "c03db652110d876664f5caca930319a8313226d025d95e9d25e91ea7f2a8b568",
        "sha256": "70e33d35faa4ccff8946affc78df2e14b06896bf02331a31e3c5fee9b38302a3"
      },
      "source_sha256_equals_candidate_sha256": true,
      "entries_and_positions": [
        {
          "key": "s1.api.session-contract",
          "input_positions_zero_based": [
            14
          ]
        },
        {
          "key": "s1.api.surface-disposition",
          "input_positions_zero_based": [
            303
          ]
        }
      ],
      "current_carrier_readback": {
        "path": "/workspace/scratch/c9b200e3f6e3/runtime-review121-evaluation/packages/core/src/session.ts",
        "exists": true,
        "bytes": 39866,
        "sha256": "70e33d35faa4ccff8946affc78df2e14b06896bf02331a31e3c5fee9b38302a3",
        "equal_to_source_C_bytes": true
      }
    },
    {
      "source_path": "packages/core/src/session/store.ts",
      "source_revision": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
      "fetch_tool": "mcp__codex_apps__github_fetch_file",
      "fetch_arguments": {
        "repository_full_name": "gustavomhss/hugr-orchestra",
        "path": "packages/core/src/session/store.ts",
        "ref": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
        "encoding": "base64"
      },
      "remote_display_url": "https://github.com/gustavomhss/hugr-orchestra/blob/96f273df8a5896e6aef0343b60d5a424ba5e2f66/packages/core/src/session/store.ts",
      "source_bytes": 11518,
      "reported_git_blob_sha": "69793447f694d7ba2fdd3993e238670571985002",
      "computed_git_blob_sha": "69793447f694d7ba2fdd3993e238670571985002",
      "computed_source_sha256": "3aae03c5aeb1dbf2cc5dd41e110ce11071d5613b981254030fb7365f7cc7d8ff",
      "reported_blob_matches_computed": true,
      "candidate_observation_selector": "/candidate/observations/498",
      "candidate_observation": {
        "key": "file:packages/core/src/session/store.ts",
        "version": "8f6fc28236408b141c50f79919f62ce45f8328378b84658e5071e8de2bff32fb",
        "sha256": "3aae03c5aeb1dbf2cc5dd41e110ce11071d5613b981254030fb7365f7cc7d8ff"
      },
      "source_sha256_equals_candidate_sha256": true,
      "entries_and_positions": [
        {
          "key": "s1.api.session-contract",
          "input_positions_zero_based": [
            15
          ]
        },
        {
          "key": "s1.api.surface-disposition",
          "input_positions_zero_based": [
            304
          ]
        }
      ],
      "current_carrier_readback": {
        "path": "/workspace/scratch/c9b200e3f6e3/runtime-review121-evaluation/packages/core/src/session/store.ts",
        "exists": true,
        "bytes": 11518,
        "sha256": "3aae03c5aeb1dbf2cc5dd41e110ce11071d5613b981254030fb7365f7cc7d8ff",
        "equal_to_source_C_bytes": true
      }
    }
  ],
  "checks": {
    "files": 5,
    "reported_git_blob_equal_computed": true,
    "source_sha256_equal_frozen_candidate": true,
    "source_bytes_equal_existing_carrier": true
  },
  "limits": [
    "This packet supplies public correlation evidence, not a new semantic judgment or a claim that the reviewers read the five full source bodies.",
    "The 631-path historical capture remains unchanged; these five records are a separate bounded supplement.",
    "The original observation versions are copied unchanged, not recalculated by executing product code.",
    "The GitHub connector's exact-ref file response and reported blob provide the path-to-C link; no independent signature authentication or replay of every intermediate Git tree is claimed.",
    "Candidate, source, runtime, plan, contract, schema and criteria are unchanged.",
    "No product or tests executed; no carrier files changed; no private oracle or CAS body read; no current reviewer opinions used as evidence.",
    "The approved 47-file direct-read list remains unchanged. This new packet is prepared for literal delivery to both reviewers."
  ]
}

END_LITERAL G11-SOURCE-C-FIVE-INPUTS

END_PACKET B2.SOURCE-C-FIVE-INPUTS
