/**
 * report_gen_rag - Logs repository commits to Google Sheets.
 *
 * Usage:
 *   bun run index.ts
 */

import { ConfigLoader } from "./src/config.ts";
import { GitCommitFetcher } from "./src/git.ts";
import { SheetSender } from "./src/sheets.ts";
import { getCurrentMonth, getPreviousMonth } from "./src/utils.ts";

function printHeader(prevMonth: boolean): void {
  const month = prevMonth ? getPreviousMonth() : getCurrentMonth();
  console.log(`\nCommit report — ${month}`);
  console.log("─".repeat(40));
}

async function main(): Promise<void> {
  // Parse flags.
  const prevMonth = process.argv.includes("--prev");

  // Print header.
  printHeader(prevMonth);

  // Load configuration.
  const config = new ConfigLoader();
  config.load();

  // Get settings.
  const repositories = config.getRepositories();
  const sheetUrl = config.getSheetUrl();
  const settings = config.getSettings();

  // Get settings with defaults.
  const maxCommits = (settings.max_commits_per_run as number | null | undefined) ?? null;
  const timeout = (settings.timeout as number | undefined) ?? 120;
  const retries = (settings.retries as number | undefined) ?? 3;

  // Fetch commits.
  console.log("\nFetching commits...");

  const fetcher = new GitCommitFetcher(maxCommits, prevMonth);
  const allCommits = await fetcher.fetchAllRepos(repositories);

  if (allCommits.length === 0) {
    console.log("\nNo commits found. Sheet was not changed.");
    return;
  }

  // Sort commits by date (newest first).
  allCommits.sort((a, b) => b.date.localeCompare(a.date));

  // Send to Google Sheets in a single request.
  const sender = new SheetSender(sheetUrl, retries, timeout);

  const [successCount, totalCount] = await sender.sendCommits(allCommits);

  // Print summary.
  console.log();
  if (successCount === totalCount && successCount > 0) {
    console.log(`Done: ${successCount}/${totalCount} commits sent for ${prevMonth ? getPreviousMonth() : getCurrentMonth()}.`);
  } else if (successCount > 0) {
    console.log(`Partial success: ${successCount}/${totalCount} commits sent.`);
    console.log("Run the script again to retry.");
  } else if (successCount === 0 && totalCount > 0) {
    console.log("Failed to send commits. Check the sheet URL, network, and timeout setting.");
    process.exit(1);
  } else {
    console.log("No commits to send; sheet was not changed.");
  }
}

try {
  await main();
} catch (err) {
  if ((err as Error).name === "AbortError") {
    console.log("\n\n⚠️ Interrupted by user");
    console.log("ℹ️ Sheet may be partially updated. Run again to complete.");
    process.exit(0);
  }
  console.log(`\n❌ Unexpected error: ${(err as Error).message}`);
  console.error((err as Error).stack);
  process.exit(1);
}
