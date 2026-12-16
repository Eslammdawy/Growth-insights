# Project Rules â€” Sales Growth Analyzer

## Keep documentation in sync after EVERY change

After any change to the project (code, config, data pipeline, scripts, styling,
dependencies, or behavior), and before reporting the task as done, you MUST
update both files in the same turn:

1. **`worklog.md`**
   - Update the `**Last Updated**:` date to today's date (YYYY-MM-DD).
   - Update the `**Status**:` line with the latest verification results
     (`tsc --noEmit`, Vitest, `npm run build`) if they were run.
   - Add a new dated subsection under "Summary of Recent Improvements",
     continuing the existing numbering (e.g. `### 1.N <Title> (YYYY-MM-DD)`),
     with concise bullets: what changed, why, and the files touched
     (backtick file paths).

2. **`README.md`**
   - Reflect any change to features, architecture, metrics/definitions,
     configuration, scripts/commands, setup steps, or UI behavior.
   - Remove or correct anything the change made outdated.
   - If the change has no user/developer-facing effect (e.g. a pure internal
     refactor), README edits may be skipped â€” but say so explicitly in the
     worklog entry ("README: no changes needed").

Follow the existing style and structure of each file; do not rewrite unrelated
sections. Mention in the final response that both files were updated.

## Totals check after every data refresh (`npm run convert`)

Whenever the source `.xlsx` workbooks are updated or `public/data/sales.json.gz`
is regenerated via `npm run convert` (whether run by the agent or reported by
the user), you MUST verify the full totals reconciliation chain before
reporting the refresh as done:

1. **Run the check**:
   - `npm run convert` runs `checkTotals` and prints the reconciliation report
     automatically at the end (exiting non-zero on any `FAIL`).
   - If the user already ran `npm run convert` or you need to re-verify without
     re-converting, run `npm run check-totals`.

2. **Include a reconciliation summary in the final response**:
   - **Per-year totals**: Source `.xlsx` vs. `sales.json.gz` vs. dashboard
     engine net `Value` and `Qty` (plus `Gross` sales).
   - **Level reconciliation**: Every level's `Σ` (`SubType`, `SubType → Chain`
     children, `Chains`, `Distributor + excluded`, `Territory`, `Brick`,
     `Customer`, `Line`, `Item`, `Month`) vs. the dashboard KPI total for both
     **Full year (LFL off)** and **Dashboard default (LFL on)** scenarios.
   - **Expected structural gaps** (reported as `INFO`): `Bonus` / `Return Bonus`
     dropped by the converter, no-`Line` items excluded by the engine, `Ezaby`
     excluded from the `Distributor` table, and unassigned/independent rows
     excluded from the `Chains` table.
   - **Any `FAIL`**: Investigate and report the exact discrepancy. Never mark a
     data refresh as complete while a `FAIL` remains unexplained.

3. **Record in `worklog.md`**:
   - Log the data refresh and its totals-check result under "Summary of Recent
     Improvements".

## Commit all changes after EVERY change

After any change to the project (code, config, docs, data pipeline, scripts,
styling, dependencies, or rules), once verification passes and `worklog.md` and
`README.md` are updated, you MUST stage and commit all changes in `app/` before
reporting the task as done:

1. **Stage & commit locally**:
   - Run `git add -A` and `git commit -m "<clear, concise commit message>"`
     inside `app/` (do not push to a remote unless the user explicitly asks).
   - Never commit if verification (`tsc --noEmit`, tests, build, or
     `check-totals` after a data refresh) has unresolved failures.

2. **Verify & report**:
   - Run `git status --short` to confirm a clean working tree.
   - Include the commit hash and message in the final response.

