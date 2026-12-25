## Agent skills

### Issue tracker

Issues and specs live as local markdown files under `.scratch/<feature-slug>/`. See `docs/agents/issue-tracker.md`.

A feature is completed when every ticket in its `issues/` directory has `Status: done` or `Status: wontfix`; search for the `Status:` lines to check this without opening the files. Do not read the spec or tickets of a completed feature unless the user asks: they are history and may be out of date. Rely on the code, tests, `GLOSSARY.md` and `docs/adr/` instead.

### Triage labels

The five default triage roles, recorded in each issue's `Status:` line. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Ticket workflow

After `implement`, a ticket awaits the user's review: leave its `Status:` unchanged and report that it is ready for review. An agent's `code-review` does not count as this review. Local commits for the ticket are allowed before the review; push only after it has passed.

Only when the user says the review has passed, close the ticket in this order:

1. If this is the feature's last open ticket, find decisions in its spec that still constrain future work and are not recorded in `docs/adr/`. Propose them to the user, and commit an ADR for each one they approve.
2. Commit all of the ticket's remaining uncommitted changes.
3. Set `Status: done` in the ticket's Markdown file and commit that change separately.
4. Push the commits.

Write commit messages in English using Conventional Commits. Every commit for a ticket names its number and slug, taken from the ticket's filename, as the scope: `feat(01-register): add registration endpoint`, `docs(01-register): mark ticket as done`.
