# Fixtures

Fake data used by tests and by the dev server.

- `sample-cv.json` — a valid CV export in the current format (invented person).

Put your real CV in `data/` (git-ignored). `data.example/` shows the layout.

- `legacy-cv-v0.json` — the same fake person in the oldest export shape (bullets as `{id, text}`, no `shouldShow` on education or skills, no `bulletPointIcon`). Used by the migration tests.
- `template-v1.json` — a template in format 1 (before the per-section order and publication settings of #477).
- `job-v2.json` — a job in format 2 (before the optional `kind: "general"` of #623, which marks a CV without a job offer).
- `job-v3.json`, `template-v2.json`, `application-v2.json` — the formats before several job titles (#630): one `headline` string on the job and on an application's frozen variant, no title delimiter in the template.
- `template-v3.json` — a template in format 3 (before the writing language of #501).
- `vault-v3.json` — a CV file with a format 3 vault (before the default writing language of #501).
- `company-v1.json` — a company to apply to, format 1 (#641).
