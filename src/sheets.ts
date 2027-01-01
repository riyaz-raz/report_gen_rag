/**
 * Sends commit data to Google Sheets via a web app.
 */

import type { Commit } from "./git.ts";

interface SheetPayload {
  action: string;
  commits: Array<{
    repo: string;
    full_hash: string;
    author: string;
    email: string;
    message: string;
    date: string;
  }>;
}

interface SheetResponse {
  status?: string;
  message?: string;
  appended?: number;
  skipped?: number;
}

const BATCH_SIZE = 100;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class SheetSender {
  private readonly sheetUrl: string;
  private readonly retries: number;
  private readonly timeout: number;

  constructor(sheetUrl: string, retries = 3, timeout = 60) {
    this.sheetUrl = sheetUrl;
    this.retries = retries;
    this.timeout = timeout;
  }

  /** Send commits to Google Sheets. Returns [successCount, totalCount]. */
  async sendCommits(commits: Commit[]): Promise<[number, number]> {
    if (commits.length === 0) {
      console.log("📊 No new commits to send. Leaving the sheet unchanged.");
      return [0, 0];
    }

    console.log(`Sending ${commits.length} commits to Google Sheets...`);

    const commitData = commits.map((commit) => ({
      repo: commit.repo,
      full_hash: commit.full_hash,
      author: commit.author,
      email: commit.email,
      message: commit.message,
      date: commit.date,
    }));

    let acknowledged = 0;
    let appended = 0;
    let skipped = 0;
    const batchCount = Math.ceil(commitData.length / BATCH_SIZE);

    for (let start = 0; start < commitData.length; start += BATCH_SIZE) {
      const batch = commitData.slice(start, start + BATCH_SIZE);
      const batchNumber = Math.floor(start / BATCH_SIZE) + 1;
      console.log(`  Batch ${batchNumber}/${batchCount}: ${batch.length} commits`);

      const result = await this.sendRequest({ action: "update_commits", commits: batch });
      if (!result) break;

      acknowledged += batch.length;
      appended += result.appended ?? batch.length;
      skipped += result.skipped ?? 0;
      const percent = Math.round((acknowledged / commitData.length) * 100);
      console.log(`  Progress: ${percent}% (${acknowledged}/${commitData.length})`);
    }

    console.log(`  Added: ${appended}; already present/skipped: ${skipped}`);
    return [acknowledged, commitData.length];
  }

  /** Send an HTTP request with retry logic. */
  private async sendRequest(payload: SheetPayload): Promise<SheetResponse | null> {
    const total = payload.commits.length;

    for (let attempt = 0; attempt < this.retries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeout * 1000);

      try {
        const response = await fetch(this.sheetUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        // Try to parse JSON even if status is 500 (to read error messages).
        // Read the body once, then parse it (avoids "Body already used").
        const text = await response.text();
        let result: SheetResponse;
        try {
          result = JSON.parse(text) as SheetResponse;
        } catch {
          console.log(`   ❌ Invalid JSON response: ${text.slice(0, 100)}`);
          if (attempt < this.retries - 1) {
            console.log(`      Retrying in ${2 ** (attempt + 1)}s...`);
            await sleep(2 ** (attempt + 1) * 1000);
          }
          continue;
        }

        // Handle 5xx server errors (retryable).
        if (response.status >= 500) {
          console.log(`   ❌ Server error (HTTP ${response.status}): ${JSON.stringify(result)}`);
          if (attempt < this.retries - 1) {
            console.log(`      🔄 Retrying in ${2 ** (attempt + 1)}s...`);
            await sleep(2 ** (attempt + 1) * 1000);
          }
          continue;
        }

        // Handle 4xx client errors (not retryable).
        if (!response.ok) {
          console.log(`   ❌ HTTP ${response.status}: ${response.statusText}`);
          return null;
        }

        // Success path.
        const status = result.status ?? "unknown";
        const message = result.message ?? "";

        if (status === "success") {
          if (result.appended === undefined || result.skipped === undefined) {
            console.log(`  Batch accepted (${total} commits).`);
          } else {
            console.log(`  Batch result: ${result.appended} added, ${result.skipped} already present.`);
          }
          if (message) console.log(`  ${message}`);
          return result;
        }

        console.log(`   ❌ Request rejected: ${status} - ${message || "No details returned"}`);
        return null;
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          console.log(`   ⏰ Timeout (attempt ${attempt + 1}/${this.retries})`);
        } else {
          console.log(`   ❌ Request failed: ${(err as Error).message}`);
        }
        if (attempt < this.retries - 1) {
          console.log(`      Retrying in ${2 ** (attempt + 1)}s...`);
          await sleep(2 ** (attempt + 1) * 1000);
        }
      } finally {
        clearTimeout(timer);
      }
    }

    console.log(`  Batch failed: ${total} commits not confirmed after ${this.retries} attempts.`);
    return null;
  }
}