# Stream an encrypted d327 checkpoint

This adapter verifies and restores the original d327 checkpoint format. It uses age with a private regular file for input and temporary plaintext output, within the original 120-second timeout. It checks the same encrypted size limit, member format and sizes, paired image hashes, SQLite integrity, credential redactions, protected history, Session and sequence, and Relay authoring tables. Restored databases are exclusive private copies with readback hashes.

Use `verify` or `restore` with absolute paths to the exact original source, an owner-only work directory outside Git, the acquired ciphertext and receipt, the authorized age identity file and a new separate provenance output. For `restore`, add the two new absolute database paths. The authorized identity is consumed by age. It is excluded from stdout, provenance and test artifacts.

The JSON printed to stdout retains the original verified or restored receipt semantics. The separate provenance file identifies this adapter and the exact original source, the decrypted manifest, and both verified database images. The adapter produces no native input or verdict.

The workflow runs seven cases against actual encrypted fixtures on Linux. The published qualification artifact contains only source, roster, metadata and test evidence.
