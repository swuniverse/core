# Goal
Production confirmation mails must link to the public frontend with a usable token query.

## Shape and scope
`SendMailInput` already contains correct plain text and HTML URLs. Preserve it and all signatures. The production backend environment must receive `PUBLIC_URL`, `APP_BASE_URL`, and `CORS_ORIGIN`, each defaulting to `https://swuniverse.net` as in Caddy and `.env.production.example`. This also repairs reset and account-deletion mail URLs that use the same missing deployment configuration.

Architect alternatives: change mail URL logic or supply existing environment contracts in Compose. Choose Compose because existing URL construction is correct; adding frontend decoding would hide the missing production configuration. Touch only `docker-compose.prod.yml` and the existing mail spec. No new dependencies, frontend route changes, migrations, token/security changes, or live deployment.

## Bug fix playbook
- [x] Reproduce it yourself on the matching surface via the driver skill (Non-negotiables), even when a debug or instrumentation protocol says to ask the user to reproduce.
  Synthetic production configuration reproduces `http://localhost:5173/verify-email?token=synthetic-token`. Compose assertion before the change failed with `PUBLIC_URL missing from production backend environment`.
- [x] Binary-search the cause. Form the candidate hypotheses, then rule them out until one survives.
  History `379a9509` added SMTP forwarding without public URL forwarding. `deploy-remote.sh` uses Compose `--env-file`, which does not inject arbitrary variables into containers. Verification constructs `?token=` correctly. The pasted `%3Ftoken%3D` and `tt1` are absent from this repository; their external origin remains unverified.
- [x] Plan the fix. If it crosses a function boundary, architect first. Delegate implementation to a subagent using your configured bug-fix model (default in poteto-mode's Models section) with a specific scope.
  Architect sketch above. Project ticket workflow overrides skill model and agent routing. Current session handles planning; available ticket-coder handles only bounded config/spec changes.
- [x] Verify on the same surface. The original repro now passes.
  Actual Docker Compose rendering with synthetic variables fed into the real MailService passes for production defaults and a custom URL override. Both HTML href and text link equal the expected public URL; URL parsing yields `/verify-email` and the synthetic token. Focused Jest passes, 1 suite / 5 tests. Actual recipient-side `%3Ftoken%3D` / `tt1` rewriting remains unverified.
- [x] Stage the commits so the failing repro lands before the fix in git history.
  skip: user has not authorized commits. Run the reproducer before and after the edit instead.
- [x] Run Opening a PR.
  skip: no PR requested. Leave the focused changes uncommitted.

## Review
The diff preserves existing MailService behavior and changes only the missing production environment contracts plus a regression spec. No changed comments or security/data-integrity invariant code. No extra review agent, per project ticket-workflow default. Principles applied: Fix Root Causes chooses Compose forwarding over frontend decoding; Test Behavior, Not Implementation checks actual outgoing HTML/text links and their query semantics.

## Remaining
Collected full verification and live receipt/opening evidence remain outstanding. The ticket stays claimed. No deploy or commit requested.
