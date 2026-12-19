# google_sheet_gen_2

Git commit logger that sends data to Google Sheets — a TypeScript/Bun migration of the Python `google_sheet_gen` project.

It fetches commits from the current month across multiple repositories and posts them to a Google Sheet via a web app. Runs with no matching commits leave the sheet unchanged. The client sends each commit's full Git hash so the web app can use it as a stable deduplication key; the web app must append only hashes not already present to provide safe incremental updates.

## Install

```bash
bun install
```

## Configure

Create a local configuration file from the tracked template. The app prefers `config.local.json` when present; both local config filenames are ignored by Git.

```bash
cp config.example.json config.local.json
```

Edit `config.local.json`. Each `repositories` entry must be the path to a local folder on the computer running the script, and that folder must contain a `.git` directory. These are not GitHub or other remote URLs. Replace the example `/Users/your-name/...` paths with your own local paths. You can also choose a config file explicitly with `CONFIG_PATH`.

```json
{
  "google_sheet_url": "https://script.google.com/macros/s/.../exec",
  "repositories": ["/absolute/path/to/git-repo", "~/Projects/another-git-repo"],
  "settings": {
    "max_commits_per_run": null,
    "timeout": 60,
    "retries": 2,
    "timezone": "Asia/Kolkata"
  }
}
```

## Run

```bash
bun run index.ts
```

For a one-off config file:

```bash
CONFIG_PATH=config.test.json bun run index.ts
```

## Typecheck

```bash
bun run typecheck
```

## Structure

- `index.ts` — main entry point
- `src/config.ts` — `ConfigLoader` (loads/validates `config.json`)
- `src/git.ts` — `GitCommitFetcher` (runs `git log` per repo)
- `src/sheets.ts` — `SheetSender` (posts commits to Google Sheets with retries; sends full hashes for deduplication)
- `src/utils.ts` — shared utilities (date/message/project-name formatting)
