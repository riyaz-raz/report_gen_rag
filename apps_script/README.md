# Apps Script deployment

This standalone Apps Script web app keeps the existing seven-column layout, appends commits in a batch, and skips commits whose full Git hash is already in the sheet. It never clears existing rows. Existing `Hash: abc12345` remarks from the old script are also recognized by their 8-character prefix during migration.

## Existing Apps Script project setup

This repository is linked locally to the existing Apps Script project using the ignored `apps_script/.clasp.json`. The tracked manifest preserves the existing deployment settings (`Asia/Kolkata`, execute as the deploying user, anonymous web-app access).

The local handler is intentionally different from the old deployed handler: it no longer clears the sheet, expects `full_hash` instead of `hash`, and writes to the tab named by Script Property `SHEET_NAME` (default `Commits`) in the spreadsheet identified by `SPREADSHEET_ID`. Confirm these properties point to the correct spreadsheet and tab before pushing. The old handler used the active tab, so this change could target a different tab if `SHEET_NAME` is wrong.

To inspect the local/remote differences without pushing, from this directory run:

```sh
clasp status
```

After reviewing the differences and confirming the target tab, push manually with `clasp push` from `apps_script/`. Do not use `clasp clone` in this folder again; clone has already been done separately to avoid overwriting the repository source. Then update the existing deployment or let the configured GitHub Actions workflow update it.

Put the existing web app URL ending in `/exec` in the ignored local `config.local.json` as `google_sheet_url`. The TypeScript client does not sign in to Google, so the existing anonymous access setting allows it to POST without Google authentication. Only keep anonymous access if public access to the endpoint is acceptable.

## GitHub Actions CI/CD

The workflow at `.github/workflows/deploy-apps-script.yml` pushes source changes and updates the existing web-app deployment. Configure these GitHub repository settings:

- Variable `APPS_SCRIPT_ID`: Apps Script project ID.
- Variable `APPS_SCRIPT_DEPLOYMENT_ID`: deployment ID shown in **Deploy → Manage deployments** (not the `/exec` URL).
- Secret `CLASP_CREDENTIALS`: full JSON contents of the authorized local `~/.clasprc.json` produced by `clasp login`. Use an account that can edit the Apps Script project. Do not commit this credential file; revoke/rotate credentials if exposed.

The workflow runs on pushes to `main` that change files under `apps_script/` or the workflow itself, and can also be run manually from **Actions → Deploy Apps Script → Run workflow**. It pushes the source and updates the pre-created deployment; it does not create the initial deployment or change its access policy. The `/exec` URL should remain the same when the deployment is updated.
