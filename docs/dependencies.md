# Dependencies: automatic checks and how to handle them (#599)

Three things watch the packages. None of them runs on a normal pull request.

| What                                             | When                                                                                   | Where                         |
| ------------------------------------------------ | -------------------------------------------------------------------------------------- | ----------------------------- |
| Dependabot **version updates** (npm and Actions) | Mondays, grouped into one minor+patch pull request per group                           | `.github/dependabot.yml`      |
| Dependabot **alerts and security updates**       | As soon as an advisory is published                                                    | GitHub repository settings    |
| **Audit workflow** (`pnpm audit`)                | Mondays, by hand (Run workflow), and on a push to `main` that changes `pnpm-lock.yaml` | `.github/workflows/audit.yml` |

The audit has two steps: `pnpm audit --prod --audit-level=high` fails the run (a high or critical
finding in what ships), and a plain `pnpm audit` is a report that never fails it, because the
alerts so far (#610) were all dev tooling, which `--prod` does not see. It reads only the
lockfile, so the job is a minute or less. GitHub Actions minutes are limited (#399): keep it
weekly and off pull requests.

## Dependabot pull requests and releases

Every merge to `main` is a release (#527). So the weekly batch is handled once a week:

1. Dependabot opens its pull requests on Monday (CI runs on them, non-draft).
2. Once CI is green, tell the user the grouped minor+patch pull request is ready to test. Merge it
   only after the user has tested it and explicitly approved that pull request (#614). Read the
   changelog of anything surprising in the group.
3. In the same branch (Dependabot's branch, or a branch off it): add a line under
   `## [Unreleased]` in `CHANGELOG.md` (`### Changed`, or `### Security` for a vulnerability fix)
   and bump the **patch** version in the three places (`package.json`, `src/shared/version.ts`,
   the changelog heading). A security update goes out the same day; routine updates can wait and
   share one patch release with the other pull requests of that week.
4. A major bump of anything that is not held back: ask before merging, as for the app itself.
   Every dependency pull request waits for the user's explicit approval before it is merged.

## Held-back packages (#154)

Dependabot ignores these (see the comments in `dependabot.yml`), so no pull request appears for them:

- `eslint`, `@eslint/js`: stay on v9 (majors ignored).
- `eslint-plugin-unicorn`: stays on v65 (majors ignored).
- `typescript`: stays on 6.0 (majors and minors ignored; patches still come).
- `@types/node`: follows Node 24 (majors ignored).

Review them by hand when the reason for holding back may be gone: when a new Node LTS becomes
the project's Node, when typescript-eslint and the lint plugins support the next TypeScript or
ESLint, and in any case at each minor release of the app. If you lift one, change `dependabot.yml`,
the line in `CLAUDE.md` and this file together.

## The two `pnpm.overrides` (#610)

`package.json` forces `@typescript-eslint/typescript-estree>minimatch` and `workbox-build>glob`
to fixed versions because their parents cap an old major with known vulnerabilities. Whenever
typescript-eslint or workbox-build is updated (also by Dependabot), check whether the parent now
asks for a fixed version itself, and if so remove the override, run `pnpm install` and
`pnpm audit`.

## When an audit fails

- **Blocking step (production):** find the path with `pnpm why <package>`, update or override it,
  and release a patch the same day.
- **Report step (dev only):** not urgent, but fix it in the next weekly batch; open an issue if
  it needs an override.
- Before a real release, run `pnpm audit` once by hand.

## Owner settings (not changeable from the code)

Set in the GitHub repository settings under "Code security": Dependabot alerts, Dependabot
security updates, secret scanning and push protection. State when #599 was done: alerts,
security updates and secret scanning enabled, push protection disabled.
