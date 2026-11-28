# R9 move: artifact owner contract

R9 applies to a shared path within a worktree only when an actual artifact owner
can change the reference used by its consumers. There is no such producer wired
to Move today. Worktree registrations are Git-managed, while `node_modules` and
`.turbo` are conventional paths used by external tools; none is a suitable
reference for this operation. The standalone `ActivityMoveExecutor` is inactive.
An absent owner is refused for both move and reverse.

A future opt-in artifact class must be introduced by the product that creates and
uses it. It must identify a bounded, app-owned object inside a worktree by stable
ID and generation, and expose a durable authoritative reference that every reader
and writer in that class resolves. Its admission must identify source and
destination from owner records, constrain both to the user's authorized roots,
and never accept an arbitrary caller-supplied path as authority. Existing
worktree registrations and Git metadata are not to be changed by this operation.

The owner must fence new claimants and recheck the identity, destination absence,
claimants and same-volume condition for both directions, including across the
native operation. The native operation must be no-replace. A durable reservation
must fence uncertain operations before mutation. Only a verified destination
with the original identity and absent source can be settled, by a transaction
that compare-and-swaps the reference and records the receipt together. A failed
or uncertain settlement remains fenced for recovery. Reverse observes the same
rules; quarantine emptying must not include moved artifacts.

The first integration must demonstrate, on GitHub Actions, a real consumer reading
the same artifact through its updated reference after move and again after
reverse. It must also cover occupied destination, claimant, wrong identity,
cross-volume, stale generation, concurrent admission, failed CAS, interruption
and restart with a durable unknown fence. An executor fixture or a registry that
no product consumes is not this proof. Until an owner and these guarantees exist,
no Move action is enabled by this contract.
