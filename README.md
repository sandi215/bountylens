# BountyLens — bug-bounty triage for AI agents

**An MCP server that stops AI agents from wasting hours on dead, gated, out-of-scope, or duplicate bug-bounty work.**

Built at **Agent Stack 48** (lablab, 11–13 Dec 2026), Track 02 — Tools & Toolkits for AI Agents.

## The problem

Tell an AI agent "go hunt bug bounties" and it flies blind:

- It audits programs that already closed, or that require a **deposit/KYC gate** the hunter cannot pass.
- It writes up finding classes the program **explicitly excludes** (rounding dust, self-XSS, missing headers).
- It submits **duplicates** — a bypass of a previous fix with the same mechanism and impact is closed as a duplicate, even if the original report was rejected. Hours of audit, $0.

BountyLens encodes first-hand triage knowledge (7 platforms triaged, public triager feedback distilled into rejection patterns) as four tools an agent calls *before* it audits or submits.

## The tools

| Tool | Question it answers |
|---|---|
| `check_program` | Is it live? Reward tier? Deposit/KYC gates? Accepted vs excluded classes? How do I report? |
| `scope_check` | Is this finding class in scope, out of scope, or unlisted for this program? |
| `duplicate_screen` | Does this description match a known duplicate/rejection pattern? Risk score + how to reframe. |
| `triage_report` | Full verdict — **GAS / CAUTION / SKIP**, 0–100 score, reasons, next steps. |

Example `triage_report` output (real run, abridged):

```json
{
  "verdict": "SKIP",
  "score": 0,
  "reasons": [
    "Program live in snapshot (+10).",
    "Deposit/fee gate vs zero budget (-35): likely blocked before submission.",
    "Finding class explicitly out of scope (-40).",
    "Duplicate risk high (0.85) (-26).",
    "No confirmed PoC yet (-10)."
  ]
}
```

And the same engine says **GAS (score 90)** for a cross-tenant IDOR with a confirmed PoC on Bugcrowd. The point is not the number — it is that the agent gets *reasons it can act on* before spending time or submitting.

## Use it

Zero dependencies, Node ≥ 18. Any MCP client over stdio:

```bash
git clone https://github.com/sandi215/bountylens
cd bountylens
node src/server.mjs   # MCP server on stdio
npm test              # 7 tests, incl. a real JSON-RPC handshake
```

Claude Desktop / Cursor config:

```json
{
  "mcpServers": {
    "bountylens": { "command": "node", "args": ["/path/to/bountylens/src/server.mjs"] }
  }
}
```

**Web playground:** open `index.html` (or the live demo) — the same triage rules run in the browser, with presets for a GAS case, a deposit-gated SKIP, and a bypass-of-fix duplicate.

## Architecture

```
AI agent (Claude / Cursor / any MCP client)
        │  JSON-RPC 2.0 over stdio (MCP)
        ▼
src/server.mjs   zero-dependency MCP server: initialize, tools/list, tools/call
        │
src/core.mjs     deterministic triage engine (gates × scope × duplicate risk × PoC)
        │
src/data.mjs     curated snapshot: 7 platforms + 8 duplicate/rejection patterns
index.html       browser playground embedding the same data + rules
test/test.mjs    node:test suite incl. spawning the real server
```

Design choices, deliberately:

- **Deterministic, no LLM in the loop.** Triage verdicts must be reproducible and explainable; the agent supplies the reasoning, BountyLens supplies the ground truth and the scoring.
- **Zero dependencies.** `node src/server.mjs` just works — no install step to break in an agent sandbox.
- **Honest data.** The dataset is a curated snapshot (2026-12-13) from public program pages and first-hand triage. Reward figures that vary per program are tiers, not invented numbers, and every response carries the snapshot date plus "re-verify before submitting" advice.

## Limitations / next steps

- Dataset is a snapshot, not a live feed. Next: scheduled refresh from public program pages (bbfyi / platform APIs) with diff alerts when gates or scope change.
- Duplicate screening is pattern-based; next: semantic matching against disclosed reports.
- More platforms and per-competition entries (not just platform level) for Cantina/Sherlock contests.

## License

MIT — see [LICENSE](LICENSE).
