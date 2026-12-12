# Security audit before publishing to GitHub

Date: 12 December 2026. Scope: the whole `LUMENDEO` folder, its Git history, and the nested `PAMELA-WEB-APP` repository.
No secret values appear in this report. Files and variables are identified by name only.

## Summary

| # | Severity | Finding | Status |
|---|----------|---------|--------|
| 1 | **Critical** | `PAMELA-WEB-APP` history contains `.env.backup` with a Django `SECRET_KEY` and a PostgreSQL `DATABASE_URL` / `DATABASE_PUBLIC_URL` (with password). The branch is pushed to `github.com/Paisley-Studio/PAMELA-WEB-APP`. | **Open: rotate now** |
| 2 | High | `lumendeo-tv.json` in the project root is a live Firebase service-account key (contains `private_key`). | Ignored, never committed. Keep it out of the folder if possible. |
| 3 | High | `PAMELA-WEB-APP/pamela.json` is a second Firebase service-account key. It was not covered by either `.gitignore`. | **Fixed**: now ignored by both repositories. Never committed. |
| 4 | Medium | `PAMELA-WEB-APP` is a separate Git repository nested in this one and was not ignored, so `git add .` at the root would have tried to add it. | **Fixed**: `PAMELA-WEB-APP/` added to the root `.gitignore`. |
| 5 | Medium | `fusion_force/settings.py` (in `PAMELA-WEB-APP`) falls back to a hard-coded `SECRET_KEY` (`dev-key-123`) when the environment variable is missing. | Open: fail closed in production instead. |
| 6 | Low | `scripts/.work/chrome-prof/` holds a full Chrome profile (cookies, login data, session storage) used by local tooling. | Ignored (`scripts/.work/`). Delete it when no longer needed. |
| 7 | Info | `public/js/firebase.js` contains the Firebase **web** API key. | Expected: web keys are public by design. Make sure the key is restricted to your domains in Google Cloud Console and that Firestore rules enforce access. |
| 8 | Info | `scripts/dev-server.mjs`, `tests/unit/crypto.test.js`, `worker/src/vault.js` and `scripts/check-secrets.mjs` match secret patterns. | False positives: AWS documentation example keys, test fixtures, and PEM-parsing code. |

## LumenDeo repository (root)

- **Tracked files:** 116. None are credential files.
- **History:** one commit (`267c717`) on `main`, with no other branches. Every file ever added was checked by name, and every commit's content was scanned for private keys, Google, Stripe, GitHub, AWS and Slack tokens, and service-account fields. Only the false positives in findings 7 and 8 matched.
- **Working tree:** modified and untracked files were scanned the same way. No credentials were found outside the ignored `lumendeo-tv.json`.
- **`.env` files:** none exist. `.env`, `.env.*`, `.dev.vars*` and service-account patterns were already ignored.
- **Cloudflare:** `wrangler.jsonc` contains configuration `vars` only and no API tokens. Worker secrets are expected to be set with `wrangler secret put`.
- **Payment and SMS:** no M-PESA, Stripe, email or SMS credentials were found in files or history. The Worker's vault stores provider keys at runtime, encrypted, and they are not in the repository.
- **Existing workflows:** none existed before this audit.

### Protective changes made

- Root `.gitignore`: added `PAMELA-WEB-APP/`, `*.p12`, `*.pfx`, `*.jks`, `*.keystore`, `id_rsa*`, `id_ed25519*`, `*.ppk`, `credentials*.json`, `client_secret*.json`, `.npmrc`, `.netrc`, `.claude/settings.local.json`.
- `PAMELA-WEB-APP/.gitignore`: added `pamela.json`. This is a change inside that separate repository. Review it and commit it there.
- `motion-production/lumendeo-film/.gitignore`: ignores `.env*`, keys, service accounts, `node_modules`, renders and scratch audio.
- `motion-production/lumendeo-film/scripts/validate.mjs` fails the build (locally and in CI) if a credential-like file or string appears in the film project.

## PAMELA-WEB-APP (nested, separate repository)

- Remote: `Paisley-Studio/PAMELA-WEB-APP`. Branch `main` is level with `origin/main`, so its history is on GitHub.
- **`.env.backup`** was committed in `8606ed4` and is still present in `6ece7c9` (it is deleted only in the uncommitted working tree). Variable names exposed: `DEBUG`, `SECRET_KEY`, `DATABASE_URL`, `DATABASE_PUBLIC_URL`. The database URLs include a username, password and host.
- `fusion_force/settings.py` and `railway.json` are also in history. `settings.py` reads its secrets from the environment; see finding 5.
- I could not check whether the GitHub repository is public, because the `gh` CLI is not installed. **Treat the credentials as exposed either way.**

## Remediation, in order

1. **Rotate the PAMELA database password now** (the Railway PostgreSQL service behind `DATABASE_URL`), then update the deployment's environment variables.
2. **Generate a new Django `SECRET_KEY`** and deploy it. This invalidates sessions and signed tokens made with the old key.
3. Review database access logs for unknown connections since 12 October 2026.
4. Only then clean the history, if you want it clean. Rotation is what actually protects you; cleaning only stops further copies.
   - `git filter-repo --path .env.backup --invert-paths` in a fresh clone, then a force-push. Everyone else must re-clone.
   - Or delete and recreate the GitHub repository from cleaned history.
   - GitHub may keep cached views and forks. Ask GitHub Support to purge them if the repository was public.
   - **I have not rewritten any history or force-pushed. That needs your explicit go-ahead.**
5. In `settings.py`, replace the `dev-key-123` fallback with a hard failure when `SECRET_KEY` is unset and `DEBUG` is off.
6. Move `lumendeo-tv.json` and `pamela.json` out of the project folders (for example to a password manager or a secured folder outside the repository). Rotate them if they have ever been shared by email, chat or uploads.
7. Restrict the Firebase web API key to your domains (Google Cloud Console > Credentials).
8. Delete `scripts/.work/chrome-prof/` when you no longer need it.

## Is the LumenDeo repository safe to publish?

**The LumenDeo repository itself:** its tracked files and history contain no credentials. With the `.gitignore` changes above, `lumendeo-tv.json`, `PAMELA-WEB-APP/` and the Chrome profile stay out of commits. Before every push, run `git status` and check that `lumendeo-tv.json` and `PAMELA-WEB-APP/` are not listed.

**PAMELA-WEB-APP is not safe** until steps 1 to 3 are done, because its pushed history already contains live database credentials.

## The video production and its CI

- `motion-production/lumendeo-film` contains no credentials and needs none. Rendering never touches Firebase, the Worker, payments or any production service.
- The workflow `.github/workflows/render-lumendeo.yml` uses a sparse checkout of only `motion-production/lumendeo-film`, a read-only token, `persist-credentials: false` and no repository secrets. It uploads only the finished MP4 files.
- Assets were copied individually from `public/img`, `public/fonts` and the sample artwork. No configuration, data or application code was copied.
