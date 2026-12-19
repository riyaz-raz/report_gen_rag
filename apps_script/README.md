# Apps Script deployment

This standalone Apps Script web app keeps the existing seven-column layout, appends commits in a batch, and skips commits whose full Git hash is already in the sheet. It never clears existing rows. Existing `Hash: abc12345` remarks from the old script are also recognized by their 8-character prefix during migration.

## Initial setup

1. Create a standalone project at [script.google.com](https://script.google.com) in the Google account that can edit the destination spreadsheet.
2. Copy the Apps Script project ID from **Project Settings**.
3. Install and authenticate `clasp` locally, then clone/link the Apps Script project. From this repository root:

   ```sh
   npm install --global @google/clasp
   clasp login
   cd apps_script
   clasp clone YOUR_SCRIPT_ID
   ```

   Keep the downloaded `.clasp.json` local; it is ignored by Git. Ensure `Code.js` and `appsscript.json` in this folder are the tracked versions, then run `clasp push`.
4. In Apps Script **Project Settings → Script Properties**, add:
   - `SPREADSHEET_ID`: the ID between `/d/` and `/edit` in the target Google Sheets URL.
   - `SHEET_NAME`: optional tab name; defaults to `Commits`.
5. In the Apps Script editor, choose **Deploy → New deployment → Web app**. Choose an execution identity that has access to the spreadsheet and an access policy compatible with the client. Authorize the requested permissions.
6. Put the web app URL ending in `/exec` in the ignored local `config.local.json` as `google_sheet_url`.

The TypeScript client does not sign in to Google. If the web app requires Google authentication, plain `fetch` from this client will not authenticate. Avoid making a sensitive sheet publicly accessible; use an appropriate access-control design for your environment.

## GitHub Actions CI/CD

The workflow at `.github/workflows/deploy-apps-script.yml` pushes source changes and updates an existing web-app deployment. First create the web-app deployment manually as above, then configure these GitHub repository settings:

- Variable `APPS_SCRIPT_ID`: Apps Script project ID.
- Variable `APPS_SCRIPT_DEPLOYMENT_ID`: deployment ID shown in **Deploy → Manage deployments** (not the `/exec` URL).
- Secret `CLASP_CREDENTIALS`: full JSON contents of the authorized local `~/.clasprc.json` produced by `clasp login`. Use an account that can edit the Apps Script project. Do not commit this credential file; revoke/rotate credentials if exposed.

The workflow runs on pushes to `main` that change files under `apps_script/` or the workflow itself, and can also be run manually from **Actions → Deploy Apps Script → Run workflow**. It pushes the source and updates the pre-created deployment; it does not create the initial deployment or change its access policy. The `/exec` URL should remain the same when the deployment is updated.
