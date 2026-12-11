# Review 121 R3 native metadata successor scripts

These scripts perform mechanical document assembly and native data verification.
They supply no semantic vote. The concrete final consolidation is pinned to
`review121-r3/result.json`, 58,589 bytes,
`ad29c968721c80930addfb80231d7d1fe15335211739bd54924f968f64141a6f`.

## Files and inputs

- `native_successor_common.py`: exact public R2/R3 file allowlists, body identities,
  final-schema checks, path restrictions, immutable baseline checks, runtime byte
  pins and designated public CAS reads.
- `build-native-successor.py`: read-only validation by default. `--write` creates
  only the new R3 package, approved public evidence copies and assembly records.
- `prepare-and-verify-native.py`: `--run-once` invokes only the installed Bun/TS
  `prepare` entry. `--verify-only` rechecks already returned public results.

The baseline is candidate
`876afe6972ca95f5c203e84e28868ec7514bbcc2f5510f0164ae9a80dc10dc81`.
The required files are the four exact R2 `native` records and the fourteen public
R3 files explicitly named in `PUBLIC_FILES`. The public final opinions retain
their original filenames and exact bytes. Initial delivery and supplement
source packets are included as observed documentary inputs.

No custom decision schema or guessed final fields are used. The validator reads
the real `s1-r3-public-result/v1` fields: the original J1/J2 identifiers and opinion
hashes; three exact body identities; 63 documentary PASS cells per judge;
limited prospective process PASS; operational/campaign HOLD; zero open mandatory
documentary findings or evidence requests; preserved historical holds; and no
body/source mutations.

## Root execution after review

Read-only public evidence and in-memory package validation, without touching or
reading the isolated R3 carrier:

```bash
python -B /workspace/scratch/c9b200e3f6e3/review121-r3-nativework/build-native-successor.py
```

Optional carrier preflight also reads only its designated original package and
nine body files:

```bash
python -B /workspace/scratch/c9b200e3f6e3/review121-r3-nativework/build-native-successor.py \
  --carrier /workspace/scratch/c9b200e3f6e3/runtime-review121-r3
```

Explicit metadata assembly, to be run by root only after approving these scripts:

```bash
python -B /workspace/scratch/c9b200e3f6e3/review121-r3-nativework/build-native-successor.py \
  --carrier /workspace/scratch/c9b200e3f6e3/runtime-review121-r3 \
  --output-directory /workspace/scratch/c9b200e3f6e3/review121-r3/native \
  --write
```

An optional `--assembly-request /absolute/public/request.md` archives a
root-authored request byte-for-byte as one additional observed input. All
destinations are checked before mutation; existing outputs are never overwritten.

The one native operation, also to be run by root only:

```bash
python -B /workspace/scratch/c9b200e3f6e3/review121-r3-nativework/prepare-and-verify-native.py \
  --output-directory /workspace/scratch/c9b200e3f6e3/review121-r3/native \
  --run-once
```

Optionally add `--runtime-source-revision` with the exact R revision. That value is
recorded as caller-supplied provenance; the Bun binary, CLI entry and four native
implementation files are independently rehashed against exact pins. No Git
command is run to infer provenance.

The prepare command is exactly the installed Bun binary, the installed
`modules/atlas/scripts/genesis-native.ts`, `prepare`, the designated isolated R3
carrier, the new package relative path, and the new prepared-output path. An
exclusive `prepare-started.json` prevents a second call even after a failure.
The script preserves stdout, stderr, timestamps, exit code and duration before
checking results. It never retries. A later `--verify-only` performs no runtime
operation.

## Preservation and scope controls

The new package preserves six artifact records exactly. All nine bodies, source
refs, build dependencies, navigation, producer references, runtime receipt refs,
roots, the 50-ID contract and the opaque oracle reference remain unchanged. Only
the three reviewed artifacts receive current R3 authority, bounded documentary
`supported` validity, scoped gaps, additive evidence/input keys/review refs and a
new assembly recipe.

The previous R2 authority is retained by the exact prior package path/hash,
artifact selector, literal authority-basis hash and prior native result ID. R2
review refs remain in the new semantic-reference list with their historical
meaning stated explicitly. Original evidence strings remain unchanged. Only the
R2 process `BLOCKING` gap string receives a dated disposition stating that the R3
prospective decision applies only to R3; its complete original wording is also
retained. Every execution, publication and operational gap stays exact. Effective operational
and campaign status remains `PENDING`; actual R3 operational/campaign `HOLD`
is copied into the authority record without being relabeled.

With no optional assembly request, assembly adds 18 observation keys: fourteen
released R3 payloads, three recipe files and the exact existing R2 package.
Expected total: **706** observations, including all prior **688**. The optional
request adds one. The verifier requires exact preservation of the prior
observations and their returned versions/order, every old per-entry input
version, six complete native entries, all nine original body IDs and bytes, and
the entire prepared 51-ID obligation set.

CAS verification opens only the nine public result IDs returned in the new
candidate and the nine public body IDs already named in the hash-pinned R2
verification. It does not traverse CAS, read private paths, read oracle/index
contents, or follow arbitrary reference bodies. The real native `prepare`
implementation itself preserves the opaque reserved reference as part of its
existing data operation; the scripts do not inspect that content.

Native admissions remain zero. There is no evaluation, binding, publication,
activation, consumer exercise, product test or Git mutation in either script.
Later evaluation belongs to the separate root-managed genesis-evaluation route.
