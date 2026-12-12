# gene11-continuation / B1.DECISION-PROVENANCE

PREPARED_NOT_FROZEN_NOT_DISPATCHED. Preparation-time state only.

# B1.DECISION-PROVENANCE — actual response-to-binding mapping

Execution gene11-continuation; candidate 5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04. The same independent pair, nine entries and four original criteria remain unchanged.

This unit supplies the exact frozen mechanical builder, final-response schema, partial B1 schema, recorded identity-only differences and root preparation review. Evaluate the actual code linking original authored final response bytes to the native binding, including duplicate JSON-key handling, schema/purpose/candidate/reviewer/entry/criterion checks, rejection of partial or open requests, preservation of original bytes and the intended complete request representation. Separate what this mechanical code enforces from the operator's responsibility to preserve the real delivery and from the explicit non-goal of authenticating people or protecting against the same OS user.

The builder has not run; there are no current final decisions, bound vote payloads or admission results. It must receive the complete representation of the actual request messages/envelopes/supplements, never request.md alone. Delivery is still in progress, so no complete-final-delivery artifact exists yet. A future final payload may only copy two actual released final responses, without creating or rewriting votes. Current peer responses are not evidence supplied in this unit.

The B1 schema describes a future nine-cell partial criterion response or REQUEST_EVIDENCE after a separate FIM B1. It is not a permission to decide the other three criteria and does not satisfy the final schema or builder. The final schema permits actual PASS, HOLD, FIX_FIRST or evidence requests; no outcome is prescribed. All 51 final obligations remain pending.

Read literal code and schemas as data. Do not use tools, browse, read filesystem/CAS/oracle, delegate, contact the other reviewer, write a candidate or execute source. Acknowledge blocks and any cutoff during transport. A separate FIM for this finite unit requests only concise scoped observations and gaps, with zero final ADMIT cells; it is not FIM B1 or FIM global.


BEGIN_LITERAL G11-ACTUAL-BINDING-BUILDER
{"id":"G11-ACTUAL-BINDING-BUILDER","bytes":6741,"sha256":"27fc258f75a95e987457be76b26ce45d225d8a7f6f1b0695d8cd05fabf9de46a","provenance":{"source_path":"/workspace/scratch/da364b89d40c/gene11-continuation/build-admission-binding.py","source_bytes":6741,"source_sha256":"27fc258f75a95e987457be76b26ce45d225d8a7f6f1b0695d8cd05fabf9de46a","source_span":[0,6741],"source_commit":"4bec78bc567e4b1afff04c7a41ebf60f16b7e448","source_repo_path":"docs/atlas-genesis-requalification/review-121-evaluation/gene11-continuation/build-admission-binding.py","representation":"Complete unchanged frozen source. No current authored peer response included."}}

#!/usr/bin/env python3
"""Map two actual, released decisions to the exact native evaluation binding.

This is mechanical preparation. It neither produces a vote nor executes Atlas.
Original response bytes and all reasons remain in the copied public evidence.
"""
import argparse
import hashlib
import json
import re
from pathlib import Path


def digest(data):
    return hashlib.sha256(data).hexdigest()


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"Duplicate authored JSON key: {key}")
        result[key] = value
    return result


def authored_json(data):
    text = data.decode("utf-8").strip()
    if text.startswith("```"):
        match = re.fullmatch(r"```(?:json)?\s*\n(.*?)\n```", text, re.DOTALL)
        if match is None:
            raise ValueError("Response is not a single complete authored JSON block")
        text = match.group(1)
    return json.loads(text, object_pairs_hook=unique_object)


def main():
    if not __debug__:
        raise RuntimeError("Decision mapping requires Python without optimization")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepared", type=Path, required=True)
    parser.add_argument("--request", type=Path, required=True)
    parser.add_argument("--j1-response", type=Path, required=True)
    parser.add_argument("--j2-response", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    prepared_bytes = args.prepared.read_bytes()
    assert digest(prepared_bytes) == "0f142e3c2bafdce7fd061b95565010c8944bbe9372466fa1401cd260c23dba85"
    prepared = json.loads(prepared_bytes)
    candidate = prepared["candidate_id"]
    assert candidate == "5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04"
    criteria = ["ADMIT-EXACT-TRANSFORM", "ADMIT-SOURCE-BINDINGS", "ADMIT-SEMANTIC-SCOPE", "ADMIT-ISOLATED-PLAN"]
    reviewers = ["/root/gene11_admit_j1", "/root/gene11_admit_j2"]
    request_bytes = args.request.read_bytes()
    request_bytes.decode("utf-8")
    assert request_bytes, "Actual request evidence is required"
    payload = "admission-evidence-gene11-v1"
    request_ref = {"payload_path": f"{payload}/request-original.md", "sha256": digest(request_bytes)}
    decisions, originals, sources = [], [], []
    expected = prepared["candidate"]["entries"]
    assert len(expected) == 9
    for index, (reviewer, path) in enumerate(zip(reviewers, [args.j1_response, args.j2_response]), 1):
        raw = path.read_bytes()
        response = authored_json(raw)
        assert set(response) == {"schema", "reviewer", "candidate_id", "purpose", "scope_and_limits", "response_mode", "verdict", "entries", "requests_for_evidence"}
        assert response["schema"] == "s1-evaluation-admission-review/v1"
        assert response["reviewer"] == reviewer
        assert response["candidate_id"] == candidate
        assert response["purpose"] == "isolated-evaluation-admission"
        assert response["response_mode"] == "DECISION" and response["verdict"] == "PASS"
        assert response["requests_for_evidence"] == [], "An open request cannot be converted to admission"
        assert isinstance(response["scope_and_limits"], str) and response["scope_and_limits"].strip()
        assert isinstance(response["entries"], list) and len(response["entries"]) == len(expected)
        entries = []
        for authored, actual in zip(response["entries"], expected):
            assert set(authored) == {"key", "contract", "result", "inputs_id", "criteria", "semantic_scope_and_limits"}
            assert isinstance(authored["semantic_scope_and_limits"], str) and authored["semantic_scope_and_limits"].strip()
            for field, value in {"key": actual["key"], "contract": actual["contract"], "result": actual["artifact"]["result"], "inputs_id": actual["inputs_id"]}.items():
                assert authored[field] == value, f"Decision identity mismatch: {field}"
            assert isinstance(authored["criteria"], list) and len(authored["criteria"]) == 4
            for criterion, criterion_id in zip(authored["criteria"], criteria):
                assert set(criterion) == {"id", "verdict", "reason", "evidence_anchors"}
                assert criterion["id"] == criterion_id and criterion["verdict"] == "PASS"
                assert isinstance(criterion["reason"], str) and criterion["reason"].strip()
                assert isinstance(criterion["evidence_anchors"], list) and all(isinstance(x, str) for x in criterion["evidence_anchors"])
            entries.append({"key": authored["key"], "contract": authored["contract"], "result": authored["result"], "inputs": authored["inputs_id"], "criteria": [{"id": c["id"], "verdict": c["verdict"]} for c in authored["criteria"]]})
        response_ref = {"payload_path": f"{payload}/j{index}-response-original.md", "sha256": digest(raw)}
        decisions.append({"reviewer": reviewer, "decision_id": "sha256:" + digest(raw), "purpose": response["purpose"], "candidate_id": candidate, "verdict": response["verdict"], "entries": entries, "request_ref": request_ref, "response_ref": response_ref})
        originals.append((f"j{index}-response-original.md", raw))
        sources.append({"reviewer": reviewer, "path": str(path.resolve()), "bytes": len(raw), "sha256": digest(raw), "cells": 36})
    assert sources[0]["sha256"] != sources[1]["sha256"], "Two distinct original responses are required"
    binding = {"schema": "genesis-evaluation-binding/v1", "purpose": "isolated-evaluation-admission", "candidate_id": candidate, "reviewers": reviewers, "decisions": decisions}
    args.output.mkdir(parents=True, exist_ok=False)
    for name, raw in [("request-original.md", request_bytes), *originals]:
        (args.output / name).write_bytes(raw)
    (args.output / "binding.json").write_text(json.dumps(binding, ensure_ascii=False, indent=2) + "\n")
    receipt = {"schema": "genesis.actual-decision-binding-materialization/v1", "candidate_id": candidate, "prepared_sha256": digest(prepared_bytes), "request": {"path": str(args.request.resolve()), "bytes": len(request_bytes), "sha256": digest(request_bytes)}, "responses": sources, "original_bytes_preserved": True, "mapping": "inputs_id maps to native inputs; original scope, reasons and anchors remain in complete original response evidence", "votes_created": 0, "runtime_executed": False, "final_obligations": "ALL_51_PENDING_FINAL_EVIDENCE", "carrier_materialized": False}
    (args.output / "materialization.json").write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(receipt, ensure_ascii=False))


if __name__ == "__main__":
    main()

END_LITERAL G11-ACTUAL-BINDING-BUILDER

BEGIN_LITERAL G11-FINAL-RESPONSE-SCHEMA
{"id":"G11-FINAL-RESPONSE-SCHEMA","bytes":13862,"sha256":"91abaf96d01089ffa242f6b1fc645434080ddf258df0e9ec37dd9985c41a4a13","provenance":{"source_path":"/workspace/scratch/da364b89d40c/gene11-continuation/response-schema.json","source_bytes":13862,"source_sha256":"91abaf96d01089ffa242f6b1fc645434080ddf258df0e9ec37dd9985c41a4a13","source_span":[0,13862],"source_commit":"4bec78bc567e4b1afff04c7a41ebf60f16b7e448","source_repo_path":"docs/atlas-genesis-requalification/review-121-evaluation/gene11-continuation/response-schema.json","representation":"Complete unchanged frozen source. No current authored peer response included."}}

{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Independent authored ADMIT response, not a runtime binding",
  "$defs": {
    "criterion": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "id",
        "verdict",
        "reason",
        "evidence_anchors"
      ],
      "properties": {
        "id": {
          "enum": [
            "ADMIT-EXACT-TRANSFORM",
            "ADMIT-SOURCE-BINDINGS",
            "ADMIT-SEMANTIC-SCOPE",
            "ADMIT-ISOLATED-PLAN"
          ]
        },
        "verdict": {
          "enum": [
            "PASS",
            "HOLD",
            "FIX_FIRST"
          ]
        },
        "reason": {
          "type": "string",
          "minLength": 1
        },
        "evidence_anchors": {
          "type": "array",
          "items": {
            "type": "string"
          }
        }
      }
    },
    "entry": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "key",
        "contract",
        "result",
        "inputs_id",
        "criteria",
        "semantic_scope_and_limits"
      ],
      "properties": {
        "key": {
          "type": "string"
        },
        "contract": {
          "type": "string"
        },
        "result": {
          "type": "string"
        },
        "inputs_id": {
          "type": "string"
        },
        "semantic_scope_and_limits": {
          "type": "string",
          "minLength": 1
        },
        "criteria": {
          "type": "array",
          "minItems": 4,
          "maxItems": 4,
          "prefixItems": [
            {
              "allOf": [
                {
                  "$ref": "#/$defs/criterion"
                },
                {
                  "properties": {
                    "id": {
                      "const": "ADMIT-EXACT-TRANSFORM"
                    }
                  }
                }
              ]
            },
            {
              "allOf": [
                {
                  "$ref": "#/$defs/criterion"
                },
                {
                  "properties": {
                    "id": {
                      "const": "ADMIT-SOURCE-BINDINGS"
                    }
                  }
                }
              ]
            },
            {
              "allOf": [
                {
                  "$ref": "#/$defs/criterion"
                },
                {
                  "properties": {
                    "id": {
                      "const": "ADMIT-SEMANTIC-SCOPE"
                    }
                  }
                }
              ]
            },
            {
              "allOf": [
                {
                  "$ref": "#/$defs/criterion"
                },
                {
                  "properties": {
                    "id": {
                      "const": "ADMIT-ISOLATED-PLAN"
                    }
                  }
                }
              ]
            }
          ]
        }
      }
    },
    "evidence_request": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "key",
        "criterion_id",
        "missing_evidence",
        "why_needed"
      ],
      "properties": {
        "key": {
          "enum": [
            "s1.api.boundaries",
            "s1.api.client-projection",
            "s1.api.codegen",
            "s1.api.schema-contracts",
            "s1.api.sdk-composition",
            "s1.api.server-edge",
            "s1.api.session-contract",
            "s1.api.stream-contract",
            "s1.api.surface-disposition",
            "ALL"
          ]
        },
        "criterion_id": {
          "enum": [
            "ADMIT-EXACT-TRANSFORM",
            "ADMIT-SOURCE-BINDINGS",
            "ADMIT-SEMANTIC-SCOPE",
            "ADMIT-ISOLATED-PLAN",
            "ALL"
          ]
        },
        "missing_evidence": {
          "type": "string",
          "minLength": 1
        },
        "why_needed": {
          "type": "string",
          "minLength": 1
        }
      }
    }
  },
  "oneOf": [
    {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "schema": {
          "const": "s1-evaluation-admission-review/v1"
        },
        "reviewer": {
          "enum": [
            "/root/gene11_admit_j1",
            "/root/gene11_admit_j2"
          ]
        },
        "candidate_id": {
          "const": "5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04"
        },
        "purpose": {
          "const": "isolated-evaluation-admission"
        },
        "scope_and_limits": {
          "type": "string",
          "minLength": 1
        },
        "response_mode": {
          "const": "DECISION"
        },
        "verdict": {
          "enum": [
            "PASS",
            "HOLD",
            "FIX_FIRST"
          ]
        },
        "entries": {
          "type": "array",
          "minItems": 9,
          "maxItems": 9,
          "prefixItems": [
            {
              "allOf": [
                {
                  "$ref": "#/$defs/entry"
                },
                {
                  "properties": {
                    "key": {
                      "const": "s1.api.boundaries"
                    },
                    "contract": {
                      "const": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"
                    },
                    "result": {
                      "const": "d4dccaaa5054fe6fd867a98a938fa305e131d4f96ef771800adc2b08e4e07a78"
                    },
                    "inputs_id": {
                      "const": "35656cc46ac604db622d35ae57970b256dc84a00dda5f0da4e9ccb937e831535"
                    }
                  }
                }
              ]
            },
            {
              "allOf": [
                {
                  "$ref": "#/$defs/entry"
                },
                {
                  "properties": {
                    "key": {
                      "const": "s1.api.client-projection"
                    },
                    "contract": {
                      "const": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"
                    },
                    "result": {
                      "const": "22698c411e2f200afe3a20efe6ad8b06eda8d0389beae031437d77bc67572866"
                    },
                    "inputs_id": {
                      "const": "f7626c9528744b4d1dd077f515c0efe6bdff783a9143b2e210f30952904f2675"
                    }
                  }
                }
              ]
            },
            {
              "allOf": [
                {
                  "$ref": "#/$defs/entry"
                },
                {
                  "properties": {
                    "key": {
                      "const": "s1.api.codegen"
                    },
                    "contract": {
                      "const": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"
                    },
                    "result": {
                      "const": "dd4be8f9d67921f641dad261c56235946511cabe119bb3df340b893088cb71ca"
                    },
                    "inputs_id": {
                      "const": "c4886957bca6164b057cd113402b4526a34b7376b96ea89fbc7fe4e6c452bdf6"
                    }
                  }
                }
              ]
            },
            {
              "allOf": [
                {
                  "$ref": "#/$defs/entry"
                },
                {
                  "properties": {
                    "key": {
                      "const": "s1.api.schema-contracts"
                    },
                    "contract": {
                      "const": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"
                    },
                    "result": {
                      "const": "364844d4dd48d4e6bbb0f7a4fd4184001c5c02884823b2a8c19fbac69e08de98"
                    },
                    "inputs_id": {
                      "const": "758754392685cd0fff6501e2d0292cc79e7831a7844566946e6a8c2c97e39d25"
                    }
                  }
                }
              ]
            },
            {
              "allOf": [
                {
                  "$ref": "#/$defs/entry"
                },
                {
                  "properties": {
                    "key": {
                      "const": "s1.api.sdk-composition"
                    },
                    "contract": {
                      "const": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"
                    },
                    "result": {
                      "const": "d60b57ef6a6dc2905083f2b68d15c7bf7df21391313e5ef03e40ef42c33305f9"
                    },
                    "inputs_id": {
                      "const": "84d057478f3e8c74ac536d9474013c17b19c48d4759774f780902417924fdc64"
                    }
                  }
                }
              ]
            },
            {
              "allOf": [
                {
                  "$ref": "#/$defs/entry"
                },
                {
                  "properties": {
                    "key": {
                      "const": "s1.api.server-edge"
                    },
                    "contract": {
                      "const": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"
                    },
                    "result": {
                      "const": "c5838c48330c76ddc5bf046332f11ae78e1f600589b3a2d135e9fea81a3275c8"
                    },
                    "inputs_id": {
                      "const": "46cc55e8a179d931692d8e15d87fac8f3fb37f44748d2d059522ee0f5876728e"
                    }
                  }
                }
              ]
            },
            {
              "allOf": [
                {
                  "$ref": "#/$defs/entry"
                },
                {
                  "properties": {
                    "key": {
                      "const": "s1.api.session-contract"
                    },
                    "contract": {
                      "const": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"
                    },
                    "result": {
                      "const": "d92c0bea9269754a61d79b24a18e0e007d736106b8ac5f30d04cf2bedeca6a21"
                    },
                    "inputs_id": {
                      "const": "b032417c042f415197d1bfc86c68ebe4a7d61f05dff979abb67501bb94ab0507"
                    }
                  }
                }
              ]
            },
            {
              "allOf": [
                {
                  "$ref": "#/$defs/entry"
                },
                {
                  "properties": {
                    "key": {
                      "const": "s1.api.stream-contract"
                    },
                    "contract": {
                      "const": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"
                    },
                    "result": {
                      "const": "8ed1ded434810323493c13a74ce990cceacd44028b356c79340af701f7927951"
                    },
                    "inputs_id": {
                      "const": "7e92cbbba858d7aae6899a732396e5ec655fa1641caf74220448aadebbb06fbc"
                    }
                  }
                }
              ]
            },
            {
              "allOf": [
                {
                  "$ref": "#/$defs/entry"
                },
                {
                  "properties": {
                    "key": {
                      "const": "s1.api.surface-disposition"
                    },
                    "contract": {
                      "const": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"
                    },
                    "result": {
                      "const": "83c091d16504aa7812696f64d417d707402fe9f93f1d26e13bdb001b923caf3b"
                    },
                    "inputs_id": {
                      "const": "ade52b151711a4b207992177dd58ac6dd00d7c30c11cdda91cf9da38f90e7add"
                    }
                  }
                }
              ]
            }
          ]
        },
        "requests_for_evidence": {
          "type": "array",
          "items": {
            "$ref": "#/$defs/evidence_request"
          }
        }
      },
      "required": [
        "schema",
        "reviewer",
        "candidate_id",
        "purpose",
        "scope_and_limits",
        "response_mode",
        "verdict",
        "entries",
        "requests_for_evidence"
      ]
    },
    {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "schema": {
          "const": "s1-evaluation-admission-review/v1"
        },
        "reviewer": {
          "enum": [
            "/root/gene11_admit_j1",
            "/root/gene11_admit_j2"
          ]
        },
        "candidate_id": {
          "const": "5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04"
        },
        "purpose": {
          "const": "isolated-evaluation-admission"
        },
        "scope_and_limits": {
          "type": "string",
          "minLength": 1
        },
        "response_mode": {
          "const": "REQUEST_EVIDENCE"
        },
        "requests_for_evidence": {
          "type": "array",
          "minItems": 1,
          "items": {
            "$ref": "#/$defs/evidence_request"
          }
        }
      },
      "required": [
        "schema",
        "reviewer",
        "candidate_id",
        "purpose",
        "scope_and_limits",
        "response_mode",
        "requests_for_evidence"
      ]
    }
  ]
}

END_LITERAL G11-FINAL-RESPONSE-SCHEMA

BEGIN_LITERAL G11-B1-RESPONSE-SCHEMA
{"id":"G11-B1-RESPONSE-SCHEMA","bytes":28099,"sha256":"b62a7101da3d53d410fc5d9c580d3f4cc497a8c87e7d81b754edfc2bcbe86725","provenance":{"source_path":"/workspace/scratch/da364b89d40c/gene11-continuation/batch-01-response-schema.json","source_bytes":28099,"source_sha256":"b62a7101da3d53d410fc5d9c580d3f4cc497a8c87e7d81b754edfc2bcbe86725","source_span":[0,28099],"source_commit":"4bec78bc567e4b1afff04c7a41ebf60f16b7e448","source_repo_path":"docs/atlas-genesis-requalification/review-121-evaluation/gene11-continuation/batch-01-response-schema.json","representation":"Complete unchanged frozen source. No current authored peer response included."}}

{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Partial batch review only; never accepted as native admission binding",
  "$defs": {
    "criterion": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "id",
        "verdict",
        "reason",
        "evidence_anchors"
      ],
      "properties": {
        "id": {
          "enum": [
            "ADMIT-EXACT-TRANSFORM",
            "ADMIT-SOURCE-BINDINGS",
            "ADMIT-SEMANTIC-SCOPE",
            "ADMIT-ISOLATED-PLAN"
          ]
        },
        "verdict": {
          "enum": [
            "PASS",
            "HOLD",
            "FIX_FIRST"
          ]
        },
        "reason": {
          "type": "string",
          "minLength": 1
        },
        "evidence_anchors": {
          "type": "array",
          "items": {
            "type": "string"
          }
        }
      }
    },
    "entry": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "key",
        "contract",
        "result",
        "inputs_id",
        "criteria",
        "semantic_scope_and_limits"
      ],
      "properties": {
        "key": {
          "type": "string"
        },
        "contract": {
          "type": "string"
        },
        "result": {
          "type": "string"
        },
        "inputs_id": {
          "type": "string"
        },
        "semantic_scope_and_limits": {
          "type": "string",
          "minLength": 1
        },
        "criteria": {
          "type": "array",
          "minItems": 4,
          "maxItems": 4,
          "prefixItems": [
            {
              "allOf": [
                {
                  "$ref": "#/$defs/criterion"
                },
                {
                  "properties": {
                    "id": {
                      "const": "ADMIT-EXACT-TRANSFORM"
                    }
                  }
                }
              ]
            },
            {
              "allOf": [
                {
                  "$ref": "#/$defs/criterion"
                },
                {
                  "properties": {
                    "id": {
                      "const": "ADMIT-SOURCE-BINDINGS"
                    }
                  }
                }
              ]
            },
            {
              "allOf": [
                {
                  "$ref": "#/$defs/criterion"
                },
                {
                  "properties": {
                    "id": {
                      "const": "ADMIT-SEMANTIC-SCOPE"
                    }
                  }
                }
              ]
            },
            {
              "allOf": [
                {
                  "$ref": "#/$defs/criterion"
                },
                {
                  "properties": {
                    "id": {
                      "const": "ADMIT-ISOLATED-PLAN"
                    }
                  }
                }
              ]
            }
          ]
        }
      }
    },
    "evidence_request": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "key",
        "criterion_id",
        "missing_evidence",
        "why_needed"
      ],
      "properties": {
        "key": {
          "enum": [
            "s1.api.boundaries",
            "s1.api.client-projection",
            "s1.api.codegen",
            "s1.api.schema-contracts",
            "s1.api.sdk-composition",
            "s1.api.server-edge",
            "s1.api.session-contract",
            "s1.api.stream-contract",
            "s1.api.surface-disposition",
            "ALL"
          ]
        },
        "criterion_id": {
          "enum": [
            "ADMIT-EXACT-TRANSFORM",
            "ADMIT-SOURCE-BINDINGS",
            "ADMIT-SEMANTIC-SCOPE",
            "ADMIT-ISOLATED-PLAN",
            "ALL"
          ]
        },
        "missing_evidence": {
          "type": "string",
          "minLength": 1
        },
        "why_needed": {
          "type": "string",
          "minLength": 1
        }
      }
    }
  },
  "oneOf": [
    {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "schema",
        "reviewer",
        "execution_id",
        "batch_id",
        "candidate_id",
        "purpose",
        "scope_and_limits",
        "response_mode",
        "entries",
        "requests_for_evidence"
      ],
      "properties": {
        "schema": {
          "const": "s1-evaluation-admission-batch-review/v1"
        },
        "reviewer": {
          "enum": [
            "/root/gene11_admit_j1",
            "/root/gene11_admit_j2"
          ]
        },
        "execution_id": {
          "const": "gene11-continuation"
        },
        "batch_id": {
          "const": "B1-ISOLATED-PLAN"
        },
        "candidate_id": {
          "const": "5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04"
        },
        "purpose": {
          "const": "isolated-evaluation-admission"
        },
        "scope_and_limits": {
          "type": "string",
          "minLength": 1
        },
        "response_mode": {
          "const": "DECISION"
        },
        "entries": {
          "type": "array",
          "minItems": 9,
          "maxItems": 9,
          "prefixItems": [
            {
              "type": "object",
              "additionalProperties": false,
              "required": [
                "key",
                "contract",
                "result",
                "inputs_id",
                "criteria",
                "semantic_scope_and_limits"
              ],
              "properties": {
                "key": {
                  "const": "s1.api.boundaries"
                },
                "contract": {
                  "const": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"
                },
                "result": {
                  "const": "d4dccaaa5054fe6fd867a98a938fa305e131d4f96ef771800adc2b08e4e07a78"
                },
                "inputs_id": {
                  "const": "35656cc46ac604db622d35ae57970b256dc84a00dda5f0da4e9ccb937e831535"
                },
                "criteria": {
                  "type": "array",
                  "minItems": 1,
                  "maxItems": 1,
                  "prefixItems": [
                    {
                      "type": "object",
                      "additionalProperties": false,
                      "required": [
                        "id",
                        "verdict",
                        "reason",
                        "evidence_anchors"
                      ],
                      "properties": {
                        "id": {
                          "const": "ADMIT-ISOLATED-PLAN"
                        },
                        "verdict": {
                          "enum": [
                            "PASS",
                            "HOLD",
                            "FIX_FIRST"
                          ]
                        },
                        "reason": {
                          "type": "string",
                          "minLength": 1
                        },
                        "evidence_anchors": {
                          "type": "array",
                          "items": {
                            "type": "string"
                          }
                        }
                      }
                    }
                  ]
                },
                "semantic_scope_and_limits": {
                  "type": "string",
                  "minLength": 1
                }
              }
            },
            {
              "type": "object",
              "additionalProperties": false,
              "required": [
                "key",
                "contract",
                "result",
                "inputs_id",
                "criteria",
                "semantic_scope_and_limits"
              ],
              "properties": {
                "key": {
                  "const": "s1.api.client-projection"
                },
                "contract": {
                  "const": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"
                },
                "result": {
                  "const": "22698c411e2f200afe3a20efe6ad8b06eda8d0389beae031437d77bc67572866"
                },
                "inputs_id": {
                  "const": "f7626c9528744b4d1dd077f515c0efe6bdff783a9143b2e210f30952904f2675"
                },
                "criteria": {
                  "type": "array",
                  "minItems": 1,
                  "maxItems": 1,
                  "prefixItems": [
                    {
                      "type": "object",
                      "additionalProperties": false,
                      "required": [
                        "id",
                        "verdict",
                        "reason",
                        "evidence_anchors"
                      ],
                      "properties": {
                        "id": {
                          "const": "ADMIT-ISOLATED-PLAN"
                        },
                        "verdict": {
                          "enum": [
                            "PASS",
                            "HOLD",
                            "FIX_FIRST"
                          ]
                        },
                        "reason": {
                          "type": "string",
                          "minLength": 1
                        },
                        "evidence_anchors": {
                          "type": "array",
                          "items": {
                            "type": "string"
                          }
                        }
                      }
                    }
                  ]
                },
                "semantic_scope_and_limits": {
                  "type": "string",
                  "minLength": 1
                }
              }
            },
            {
              "type": "object",
              "additionalProperties": false,
              "required": [
                "key",
                "contract",
                "result",
                "inputs_id",
                "criteria",
                "semantic_scope_and_limits"
              ],
              "properties": {
                "key": {
                  "const": "s1.api.codegen"
                },
                "contract": {
                  "const": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"
                },
                "result": {
                  "const": "dd4be8f9d67921f641dad261c56235946511cabe119bb3df340b893088cb71ca"
                },
                "inputs_id": {
                  "const": "c4886957bca6164b057cd113402b4526a34b7376b96ea89fbc7fe4e6c452bdf6"
                },
                "criteria": {
                  "type": "array",
                  "minItems": 1,
                  "maxItems": 1,
                  "prefixItems": [
                    {
                      "type": "object",
                      "additionalProperties": false,
                      "required": [
                        "id",
                        "verdict",
                        "reason",
                        "evidence_anchors"
                      ],
                      "properties": {
                        "id": {
                          "const": "ADMIT-ISOLATED-PLAN"
                        },
                        "verdict": {
                          "enum": [
                            "PASS",
                            "HOLD",
                            "FIX_FIRST"
                          ]
                        },
                        "reason": {
                          "type": "string",
                          "minLength": 1
                        },
                        "evidence_anchors": {
                          "type": "array",
                          "items": {
                            "type": "string"
                          }
                        }
                      }
                    }
                  ]
                },
                "semantic_scope_and_limits": {
                  "type": "string",
                  "minLength": 1
                }
              }
            },
            {
              "type": "object",
              "additionalProperties": false,
              "required": [
                "key",
                "contract",
                "result",
                "inputs_id",
                "criteria",
                "semantic_scope_and_limits"
              ],
              "properties": {
                "key": {
                  "const": "s1.api.schema-contracts"
                },
                "contract": {
                  "const": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"
                },
                "result": {
                  "const": "364844d4dd48d4e6bbb0f7a4fd4184001c5c02884823b2a8c19fbac69e08de98"
                },
                "inputs_id": {
                  "const": "758754392685cd0fff6501e2d0292cc79e7831a7844566946e6a8c2c97e39d25"
                },
                "criteria": {
                  "type": "array",
                  "minItems": 1,
                  "maxItems": 1,
                  "prefixItems": [
                    {
                      "type": "object",
                      "additionalProperties": false,
                      "required": [
                        "id",
                        "verdict",
                        "reason",
                        "evidence_anchors"
                      ],
                      "properties": {
                        "id": {
                          "const": "ADMIT-ISOLATED-PLAN"
                        },
                        "verdict": {
                          "enum": [
                            "PASS",
                            "HOLD",
                            "FIX_FIRST"
                          ]
                        },
                        "reason": {
                          "type": "string",
                          "minLength": 1
                        },
                        "evidence_anchors": {
                          "type": "array",
                          "items": {
                            "type": "string"
                          }
                        }
                      }
                    }
                  ]
                },
                "semantic_scope_and_limits": {
                  "type": "string",
                  "minLength": 1
                }
              }
            },
            {
              "type": "object",
              "additionalProperties": false,
              "required": [
                "key",
                "contract",
                "result",
                "inputs_id",
                "criteria",
                "semantic_scope_and_limits"
              ],
              "properties": {
                "key": {
                  "const": "s1.api.sdk-composition"
                },
                "contract": {
                  "const": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"
                },
                "result": {
                  "const": "d60b57ef6a6dc2905083f2b68d15c7bf7df21391313e5ef03e40ef42c33305f9"
                },
                "inputs_id": {
                  "const": "84d057478f3e8c74ac536d9474013c17b19c48d4759774f780902417924fdc64"
                },
                "criteria": {
                  "type": "array",
                  "minItems": 1,
                  "maxItems": 1,
                  "prefixItems": [
                    {
                      "type": "object",
                      "additionalProperties": false,
                      "required": [
                        "id",
                        "verdict",
                        "reason",
                        "evidence_anchors"
                      ],
                      "properties": {
                        "id": {
                          "const": "ADMIT-ISOLATED-PLAN"
                        },
                        "verdict": {
                          "enum": [
                            "PASS",
                            "HOLD",
                            "FIX_FIRST"
                          ]
                        },
                        "reason": {
                          "type": "string",
                          "minLength": 1
                        },
                        "evidence_anchors": {
                          "type": "array",
                          "items": {
                            "type": "string"
                          }
                        }
                      }
                    }
                  ]
                },
                "semantic_scope_and_limits": {
                  "type": "string",
                  "minLength": 1
                }
              }
            },
            {
              "type": "object",
              "additionalProperties": false,
              "required": [
                "key",
                "contract",
                "result",
                "inputs_id",
                "criteria",
                "semantic_scope_and_limits"
              ],
              "properties": {
                "key": {
                  "const": "s1.api.server-edge"
                },
                "contract": {
                  "const": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"
                },
                "result": {
                  "const": "c5838c48330c76ddc5bf046332f11ae78e1f600589b3a2d135e9fea81a3275c8"
                },
                "inputs_id": {
                  "const": "46cc55e8a179d931692d8e15d87fac8f3fb37f44748d2d059522ee0f5876728e"
                },
                "criteria": {
                  "type": "array",
                  "minItems": 1,
                  "maxItems": 1,
                  "prefixItems": [
                    {
                      "type": "object",
                      "additionalProperties": false,
                      "required": [
                        "id",
                        "verdict",
                        "reason",
                        "evidence_anchors"
                      ],
                      "properties": {
                        "id": {
                          "const": "ADMIT-ISOLATED-PLAN"
                        },
                        "verdict": {
                          "enum": [
                            "PASS",
                            "HOLD",
                            "FIX_FIRST"
                          ]
                        },
                        "reason": {
                          "type": "string",
                          "minLength": 1
                        },
                        "evidence_anchors": {
                          "type": "array",
                          "items": {
                            "type": "string"
                          }
                        }
                      }
                    }
                  ]
                },
                "semantic_scope_and_limits": {
                  "type": "string",
                  "minLength": 1
                }
              }
            },
            {
              "type": "object",
              "additionalProperties": false,
              "required": [
                "key",
                "contract",
                "result",
                "inputs_id",
                "criteria",
                "semantic_scope_and_limits"
              ],
              "properties": {
                "key": {
                  "const": "s1.api.session-contract"
                },
                "contract": {
                  "const": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"
                },
                "result": {
                  "const": "d92c0bea9269754a61d79b24a18e0e007d736106b8ac5f30d04cf2bedeca6a21"
                },
                "inputs_id": {
                  "const": "b032417c042f415197d1bfc86c68ebe4a7d61f05dff979abb67501bb94ab0507"
                },
                "criteria": {
                  "type": "array",
                  "minItems": 1,
                  "maxItems": 1,
                  "prefixItems": [
                    {
                      "type": "object",
                      "additionalProperties": false,
                      "required": [
                        "id",
                        "verdict",
                        "reason",
                        "evidence_anchors"
                      ],
                      "properties": {
                        "id": {
                          "const": "ADMIT-ISOLATED-PLAN"
                        },
                        "verdict": {
                          "enum": [
                            "PASS",
                            "HOLD",
                            "FIX_FIRST"
                          ]
                        },
                        "reason": {
                          "type": "string",
                          "minLength": 1
                        },
                        "evidence_anchors": {
                          "type": "array",
                          "items": {
                            "type": "string"
                          }
                        }
                      }
                    }
                  ]
                },
                "semantic_scope_and_limits": {
                  "type": "string",
                  "minLength": 1
                }
              }
            },
            {
              "type": "object",
              "additionalProperties": false,
              "required": [
                "key",
                "contract",
                "result",
                "inputs_id",
                "criteria",
                "semantic_scope_and_limits"
              ],
              "properties": {
                "key": {
                  "const": "s1.api.stream-contract"
                },
                "contract": {
                  "const": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"
                },
                "result": {
                  "const": "8ed1ded434810323493c13a74ce990cceacd44028b356c79340af701f7927951"
                },
                "inputs_id": {
                  "const": "7e92cbbba858d7aae6899a732396e5ec655fa1641caf74220448aadebbb06fbc"
                },
                "criteria": {
                  "type": "array",
                  "minItems": 1,
                  "maxItems": 1,
                  "prefixItems": [
                    {
                      "type": "object",
                      "additionalProperties": false,
                      "required": [
                        "id",
                        "verdict",
                        "reason",
                        "evidence_anchors"
                      ],
                      "properties": {
                        "id": {
                          "const": "ADMIT-ISOLATED-PLAN"
                        },
                        "verdict": {
                          "enum": [
                            "PASS",
                            "HOLD",
                            "FIX_FIRST"
                          ]
                        },
                        "reason": {
                          "type": "string",
                          "minLength": 1
                        },
                        "evidence_anchors": {
                          "type": "array",
                          "items": {
                            "type": "string"
                          }
                        }
                      }
                    }
                  ]
                },
                "semantic_scope_and_limits": {
                  "type": "string",
                  "minLength": 1
                }
              }
            },
            {
              "type": "object",
              "additionalProperties": false,
              "required": [
                "key",
                "contract",
                "result",
                "inputs_id",
                "criteria",
                "semantic_scope_and_limits"
              ],
              "properties": {
                "key": {
                  "const": "s1.api.surface-disposition"
                },
                "contract": {
                  "const": "c4cbc460bb5f67058a7f308027070514357b88ddd19e7ef76ea21a4630608062"
                },
                "result": {
                  "const": "83c091d16504aa7812696f64d417d707402fe9f93f1d26e13bdb001b923caf3b"
                },
                "inputs_id": {
                  "const": "ade52b151711a4b207992177dd58ac6dd00d7c30c11cdda91cf9da38f90e7add"
                },
                "criteria": {
                  "type": "array",
                  "minItems": 1,
                  "maxItems": 1,
                  "prefixItems": [
                    {
                      "type": "object",
                      "additionalProperties": false,
                      "required": [
                        "id",
                        "verdict",
                        "reason",
                        "evidence_anchors"
                      ],
                      "properties": {
                        "id": {
                          "const": "ADMIT-ISOLATED-PLAN"
                        },
                        "verdict": {
                          "enum": [
                            "PASS",
                            "HOLD",
                            "FIX_FIRST"
                          ]
                        },
                        "reason": {
                          "type": "string",
                          "minLength": 1
                        },
                        "evidence_anchors": {
                          "type": "array",
                          "items": {
                            "type": "string"
                          }
                        }
                      }
                    }
                  ]
                },
                "semantic_scope_and_limits": {
                  "type": "string",
                  "minLength": 1
                }
              }
            }
          ]
        },
        "requests_for_evidence": {
          "type": "array",
          "maxItems": 0
        }
      }
    },
    {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "schema",
        "reviewer",
        "execution_id",
        "batch_id",
        "candidate_id",
        "purpose",
        "scope_and_limits",
        "response_mode",
        "requests_for_evidence"
      ],
      "properties": {
        "schema": {
          "const": "s1-evaluation-admission-batch-review/v1"
        },
        "reviewer": {
          "enum": [
            "/root/gene11_admit_j1",
            "/root/gene11_admit_j2"
          ]
        },
        "candidate_id": {
          "const": "5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04"
        },
        "purpose": {
          "const": "isolated-evaluation-admission"
        },
        "scope_and_limits": {
          "type": "string",
          "minLength": 1
        },
        "response_mode": {
          "const": "REQUEST_EVIDENCE"
        },
        "requests_for_evidence": {
          "type": "array",
          "minItems": 1,
          "items": {
            "$ref": "#/$defs/evidence_request"
          }
        },
        "execution_id": {
          "const": "gene11-continuation"
        },
        "batch_id": {
          "const": "B1-ISOLATED-PLAN"
        }
      }
    }
  ]
}

END_LITERAL G11-B1-RESPONSE-SCHEMA

BEGIN_LITERAL G11-IDENTITY-DIFFERENCES
{"id":"G11-IDENTITY-DIFFERENCES","bytes":3641,"sha256":"7043aa6a9a46af19f4041d1b1b95ade5ddc0f24751e466afe152ec98943e40b8","provenance":{"source_path":"/workspace/scratch/da364b89d40c/gene11-continuation/identity-differences.json","source_bytes":3641,"source_sha256":"7043aa6a9a46af19f4041d1b1b95ade5ddc0f24751e466afe152ec98943e40b8","source_span":[0,3641],"source_commit":"4bec78bc567e4b1afff04c7a41ebf60f16b7e448","source_repo_path":"docs/atlas-genesis-requalification/review-121-evaluation/gene11-continuation/identity-differences.json","representation":"Complete unchanged frozen source. No current authored peer response included."}}

{
  "schema": "genesis.new-conversation-review-contract-diff/v1",
  "candidate_unchanged": {
    "candidate_id": "5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04",
    "prepared": {
      "byte_length": 708751,
      "sha256": "0f142e3c2bafdce7fd061b95565010c8944bbe9372466fa1401cd260c23dba85",
      "git_blob_sha": "dc0d3f63897afa076e4611cb877ef15d5d4a4978"
    }
  },
  "final_response_schema": {
    "original": {
      "byte_length": 13918,
      "sha256": "d62f4ef3d9f9bc9a37375eaf78ec032d71ebd7bf14cdd54344052541ae0f8d6d",
      "git_blob_sha": "b6e45d4eb281d0e54b4d0731dfe049ce8a348693"
    },
    "new": {
      "byte_length": 13862,
      "sha256": "91abaf96d01089ffa242f6b1fc645434080ddf258df0e9ec37dd9985c41a4a13",
      "git_blob_sha": "29f0097aecfa6cc5a9886d749339d15ac1892995"
    },
    "json_value_changes_only": [
      {
        "pointer": "/oneOf/0/properties/reviewer/enum/0",
        "old": "/root/gene10_custodian/review121_j1",
        "new": "/root/gene11_admit_j1"
      },
      {
        "pointer": "/oneOf/0/properties/reviewer/enum/1",
        "old": "/root/gene10_custodian/review121_j2",
        "new": "/root/gene11_admit_j2"
      },
      {
        "pointer": "/oneOf/1/properties/reviewer/enum/0",
        "old": "/root/gene10_custodian/review121_j1",
        "new": "/root/gene11_admit_j1"
      },
      {
        "pointer": "/oneOf/1/properties/reviewer/enum/1",
        "old": "/root/gene10_custodian/review121_j2",
        "new": "/root/gene11_admit_j2"
      }
    ],
    "criteria_and_entry_constraints_unchanged": true
  },
  "final_binding_builder": {
    "original": {
      "byte_length": 6762,
      "sha256": "c1f981999afb5a6bdcdd84ad99477966b807653f524afa7e504ea0a8c2420a62",
      "git_blob_sha": "19830c723d61fc15b0a690d594ed802a256630bb"
    },
    "new": {
      "byte_length": 6741,
      "sha256": "27fc258f75a95e987457be76b26ce45d225d8a7f6f1b0695d8cd05fabf9de46a",
      "git_blob_sha": "c10da8efabd688641310c14df34fb83e4235db32"
    },
    "literal_replacements_only": [
      {
        "old": "/root/gene10_custodian/review121_j1",
        "new": "/root/gene11_admit_j1",
        "occurrences": 1
      },
      {
        "old": "/root/gene10_custodian/review121_j2",
        "new": "/root/gene11_admit_j2",
        "occurrences": 1
      },
      {
        "old": "admission-evidence-v1",
        "new": "admission-evidence-gene11-v1",
        "occurrences": 1
      }
    ],
    "other_bytes_unchanged": true,
    "executed": false
  },
  "partial_batch_schema": {
    "identity": {
      "byte_length": 28099,
      "sha256": "b62a7101da3d53d410fc5d9c580d3f4cc497a8c87e7d81b754edfc2bcbe86725",
      "git_blob_sha": "04a86de0ca288d40bb438e95a0f55eee8e7f7fa6"
    },
    "schema": "s1-evaluation-admission-batch-review/v1",
    "native_final_builder_accepts_it": false
  },
  "first_unit_schema": {
    "identity": {
      "byte_length": 6682,
      "sha256": "8349fa8a66db87ba785d32f739f99174f4040899208086baa293af481bd94e98",
      "git_blob_sha": "7711d0acaf117f88568f4deeedd48e832fadd630"
    },
    "schema": "s1-evaluation-admission-subscope-review/v1",
    "criterion_decisions_allowed": false,
    "native_final_builder_accepts_it": false
  },
  "reviewer_metadata": {
    "byte_length": 867,
    "sha256": "f547ae1effa30814aa37dbf2f4c6a2b549e8155b60ed12cfbb67f23e4ce549aa",
    "git_blob_sha": "b44ea9f9a09c1509568652e3d76c3d2c278e31e3"
  },
  "original_files_mutated": false,
  "change_reason": "Original policy creates a new pair in a new chat; old conversation handles were unavailable. Fresh literal review, not transfer of memory or prior votes."
}

END_LITERAL G11-IDENTITY-DIFFERENCES

BEGIN_LITERAL G11-PREPARATION-REVIEW
{"id":"G11-PREPARATION-REVIEW","bytes":880,"sha256":"8cbe6ff1e0d2385104428dbb724cdeb32c95f2abdae6c5169bbdf6a5f6792683","provenance":{"source_path":"/workspace/scratch/da364b89d40c/gene11-continuation/root-preparation-review.json","source_bytes":880,"source_sha256":"8cbe6ff1e0d2385104428dbb724cdeb32c95f2abdae6c5169bbdf6a5f6792683","source_span":[0,880],"source_commit":"4bec78bc567e4b1afff04c7a41ebf60f16b7e448","source_repo_path":"docs/atlas-genesis-requalification/review-121-evaluation/gene11-continuation/root-preparation-review.json","representation":"Complete unchanged frozen source. No current authored peer response included."}}

{
  "schema": "genesis-root-document-review/v1",
  "execution_id": "gene11-continuation",
  "recorded_at_utc": "2026-12-12T01:35:14.584851+00:00",
  "scope": "Preparation documents and identity bindings only; no semantic admission judgment",
  "request_read_in_full": true,
  "unit_request_read_in_full": true,
  "response_schema_json_changes_only": "4 reviewer enum values; exact equality after those substitutions independently checked",
  "builder_bytes_changes_only": "2 reviewer handles and 1 payload namespace; all other bytes independently checked equal",
  "unit_sections_checked": 9,
  "unit_blocks_checked": 3,
  "packet_sha256": "ee91a4e47487e5b96db43761481aaf3abb6330c182af9cfaa4a66f7a34b0d734",
  "product_tests_or_runtime_executed": false,
  "binding_builder_executed": false,
  "new_admission_decisions": 0,
  "final_obligations": "ALL_51_PENDING_FINAL_EVIDENCE"
}

END_LITERAL G11-PREPARATION-REVIEW

END_PREPARED_PACKET. Not a delivery FIM.
