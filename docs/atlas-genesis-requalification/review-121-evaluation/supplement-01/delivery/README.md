# Supplement01 — public delivery assembly

State: **PREPARED_NOT_FROZEN_NOT_DISPATCHED**. Root owns public scan, freeze, custody, dispatch and FIM. This directory creates no host receipt, reviewer response, ADMIT decision, runtime result or final obligation acceptance.

`request.md` is the neutral continuation request for the same E and reviewer pair. `selected-sources.json` lists the finite explicit public selection and expected file identities. `packet.md` contains every selected file literally between external delimiters. `sections.json` gives its exact packet/source byte spans and upstream provenance. `blocks.json` binds the ordered transport slices; every block file is at most 22000 UTF-8 bytes and contains only packet bytes, without a per-block envelope.

Concatenate all block files in listed order with no inserted separator. The result must equal packet.md byte for byte. Long-line cuts occur only at UTF-8 character boundaries and are explicit in blocks.json. If custody adds an external message envelope, measure the complete message independently and keep it at or below 25000 UTF-8 bytes; do not alter the block payload. Block files do not emit FIM.

`assemble-delivery.py` checks every selected source against its expected identity and assembles these files. `verify-delivery.py --against-sources` checks the delivered source slices and full block reconstruction using only the explicitly listed public files. Neither script imports or executes the supplied evidence scripts or product source. Python optimizations that disable assertions are refused.

For archival recovery, `verify-delivery.py --restore-blocks` regenerates missing block files from the exact packet offsets and then verifies them. Existing differing block bytes are refused. The packet and section map likewise preserve every literal selected file without requiring a second archived copy of each code chunk. Do not infer that an archived locator was transmitted or read.

The archive proposal is a positive file list. Raw MCP materialization responses, duplicate transport chunks and original product source copies are outside that minimum. Prior AR-PLAN, the nine bodies, AR-RESPONSE, policy and reader context remain explicit references to the prior package; current J1/J2 responses are not in this packet. The external-capture-evidence-required limitation and all projection omissions remain literal.
