# Gustavo Schneiter — AI systems engineer (one-pager)

**I build HuGR: infrastructure that makes AI coding agents cheaper to run and harder to ship mistakes with.**
TypeScript · Rust · Python · MIT/Apache-2.0 · Remote, Brazil (UTC-3)

## Projects & proof

- **HuGR Lean** — deterministic local filtering of agent tool output, no model calls, original always recoverable byte-for-byte.
  - One 2.03M-token GitHub Actions log → **3,291 tokens (99.8%)**; Node report 3,406 → 54 tokens (all 62 outcomes).
  - Live A/B (8 pinned tasks): **−47.9% input** (95% CI −60.0% to −30.1%), task success unchanged.
  - `hugr-lean` on npm: releases to **0.16.2**, **4,100+ downloads in 2026**.
- **HuGR Orchestra** — governed multi-agent coding harness: Maestro plans, specialists build, a *separate* reviewer checks, a human approves before merge; every check in a relay ledger.
  - Desktop app (signed macOS builds) + CLI on npm (`@humanguardrail/cli`).
- **HuGR Fabric** (formerly Omni) — native Rust process/terminal runtime for TypeScript: never hangs on exit, stops the whole process tree on timeout/cancel.
  - One conformance suite across Node/Bun/Deno; PTY on Linux/macOS/Windows.

## How I work

Design by contract (protocol doc before code) · verify before claiming (every number ships with its falsifier) · never review yourself (separate reviewer seat, human gate) · ship the proof with the code (benchmarks, ledgers, CI receipts).

## Honest limits

Solo open-source maintainer: no external adopter testimonials yet, 0 stars — downloads and rerunnable benchmarks are the adoption signal today. Fabric is pre-release under its new name (published preview ships as `hugr-omni`).

## Links

Repo: github.com/gustavomhss/hugr-orchestra · Lean: github.com/gustavomhss/HuGR-Lean (npm: hugr-lean) · Portfolio: gustavomhss.github.io · humangr.com · helmold9@gmail.com
