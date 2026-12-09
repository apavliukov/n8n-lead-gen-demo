# AGENTS.md

Order pipeline for landing pages on self-hosted n8n and Postgres. `README.md` describes the
flow, the design decisions and the known limitations; read it before changing behaviour.

## How the code is held

- **`workflows/*.json` are the source.** n8n keeps workflows in its database; the exports are
  the versioned form. A workflow is built in the editor and exported with `scripts/export.sh`,
  or its JSON is edited directly and checked on the test stand. Keep workflow and node ids:
  sub-workflow calls refer to each other by id.
- **Logic lives in Code nodes and SQL**, not in long expressions. A decision with branches is a
  Code node, so the unit tests can load it from the export. Expressions only pick values.
- **SQL holds state transitions.** One statement does one transition atomically (claim, verify,
  release); a comment above it says what it guarantees. Queries use `$n` parameters, never
  string interpolation.
- **`db/schema.sql` is idempotent** and is applied on every deploy: `CREATE ... IF NOT EXISTS`,
  `ADD COLUMN IF NOT EXISTS`, `ON CONFLICT DO NOTHING`. No migration files.
- **Configuration is rows, secrets are credentials.** Per-site settings go to `sites`,
  `products` or `site_providers.settings`; tokens go to n8n credentials and
  `credentials.example.json` lists their ids with `REPLACE_ME`.
- **A provider action is a step sub-workflow** with the same contract: it receives the claimed
  order, decides whether it applies, performs it, writes one `provider_records` row and returns
  `{ step }`. Its presence in `order.done` makes the step a no-op on retry.
- **Code nodes run in the n8n sandbox**: no `URL`, no `crypto`, no imports. Hashing lives in
  Postgres (`leadgen.meta_hash`).
- Comments and docs are in English. A comment says why, not what.

## Tests

- `scripts/test.sh`: unit tests of Code nodes, offline. A new branch in a Code node gets a case
  in `tests/unit/code-nodes.test.mjs`.
- `scripts/stand.sh up && scripts/stand.sh test && scripts/stand.sh down`: e2e on a throwaway
  stand with the providers stubbed by `tests/stub/server.mjs`. Behaviour that spans nodes,
  workflows or the database is proven here. A new provider call needs a stub route.
- CI runs both suites on every push and pull request.

## Docs

A change in behaviour updates `README.md` in the same commit: the flow, the design decision
it touches, and the known limitations (remove the one it fixes, add the one it introduces).

Commit messages: one imperative sentence, sentence case, no prefix
(`Add a spam check with ...`).

## Agent skills

### Issue tracker

Issues live in GitHub Issues of `apavliukov/n8n-lead-gen-demo`, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical triage roles, each label string equal to its name. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### OpenSpec owns specs and tasks

OpenSpec (`openspec/`) is the accumulating source of truth for system behaviour; each
change's delta merges into `openspec/specs/` on archive. Matt Pocock's `/to-spec` and
`/to-tickets` produce the same artefacts as disposable issues and would fork the truth:
**do not use them for behaviour changes.** The flow is

`/grill-with-docs` → `/opsx:propose` → `/opsx:apply` (driving `/tdd`) → `/simplify` →
`/code-review` → `/opsx:archive` → pull request (`/pr`) → merge. Archiving before the pull
request puts the synced spec and the code in one review and one merge.

Exceptions: work that changes no system behaviour (refactor, dependency bump, configuration,
infrastructure) skips OpenSpec; incoming bug reports go through `/triage` first.

### Where each kind of knowledge lives

| File | Holds |
|---|---|
| `openspec/specs/<capability>/spec.md` | what the system does: requirements and scenarios |
| `README.md` | how it works and why, for a human reader; known limitations |
| `GLOSSARY.md` | domain terms only |
| `docs/adr/NNNN-*.md` | a hard-to-reverse decision and its trade-off, a paragraph |
| `AGENTS.md` (`CLAUDE.md` links to it) | how the code is held and tested |
