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
  console.log("🚀 report_gen_rag");
  console.log("=".repeat(50));
  console.log(`📅 Logging commits for: ${month}`);
  console.log("➕ Mode: Send commits without clearing existing sheet data");
  console.log("=".repeat(50));
}

async function main(): Promise<void> {
  // Parse flags.
  const prevMonth = process.argv.includes("--prev");

  // Print header.
  printHeader(prevMonth);

  // Load configuration.
  const config = new ConfigLoader("config.json");
  config.load();
  config.printSummary();
  console.log();

  // Get settings.
  const repositories = config.getRepositories();
  const sheetUrl = config.getSheetUrl();
  const settings = config.getSettings();

  // Get settings with defaults.
  const maxCommits = (settings.max_commits_per_run as number | null | undefined) ?? null;
  const timeout = (settings.timeout as number | undefined) ?? 120;
  const retries = (settings.retries as number | undefined) ?? 3;

  // Fetch commits.
  console.log("📂 Fetching commits from repositories...");
  console.log("-".repeat(50));

  const fetcher = new GitCommitFetcher(maxCommits, prevMonth);
  const allCommits = await fetcher.fetchAllRepos(repositories);

  if (allCommits.length === 0) {
    console.log("\nℹ️ No commits found for this month");
    console.log("   Sheet left unchanged");
    console.log("=".repeat(50));
    console.log("🏁 Done!");
    return;
  }

  // Sort commits by date (newest first).
  allCommits.sort((a, b) => b.date.localeCompare(a.date));

  // Send to Google Sheets in a single request.
  console.log("-".repeat(50));
  const sender = new SheetSender(sheetUrl, retries, timeout);

  const [successCount, totalCount] = await sender.sendCommits(allCommits);

  // Print summary.
  console.log("\n" + "=".repeat(50));
  if (successCount === totalCount && successCount > 0) {
    const month = prevMonth ? getPreviousMonth() : getCurrentMonth();
    console.log(`📊 Successfully logged all ${successCount} commits for ${month}`);
  } else if (successCount > 0) {
    console.log(`📊 Partially logged ${successCount}/${totalCount} commits for ${getCurrentMonth()}`);
    console.log("💡 Run the script again to retry failed commits");
  } else if (successCount === 0 && totalCount > 0) {
    console.log("❌ Failed to log commits. Check your configuration and network.");
    console.log(`💡 Try increasing 'timeout' in config (currently ${timeout}s)`);
    process.exit(1);
  } else {
    console.log("📊 No commits to send; sheet left unchanged");
  }
  console.log("🏁 Done!");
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
