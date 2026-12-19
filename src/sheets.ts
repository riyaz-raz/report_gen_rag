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
  [key: string]: unknown;
}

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

    const payload: SheetPayload = { action: "update_commits", commits: commitData };
    return this.sendRequest(payload);
  }

  /** Send an HTTP request with retry logic. */
  private async sendRequest(payload: SheetPayload): Promise<[number, number]> {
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
          if (attempt < this.retries - 1) await sleep(2 ** (attempt + 1) * 1000);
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
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        // Success path.
        const status = result.status ?? "unknown";
        const message = result.message ?? "";

        if (status === "success") {
          console.log(`  Progress: 100% (${total}/${total})`);
          console.log(`  ${message || "Upload complete."}`);
          return [total, total];
        } else {
          console.log(`   ❌ Server logic error: ${status} - ${message}`);
          if (attempt < this.retries - 1) {
            console.log(`      🔄 Retrying in ${2 ** (attempt + 1)}s...`);
            await sleep(2 ** (attempt + 1) * 1000);
          }
          continue;
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          console.log(`   ⏰ Timeout (attempt ${attempt + 1}/${this.retries})`);
        } else {
          console.log(`   ❌ Request failed: ${(err as Error).message}`);
        }
        if (attempt < this.retries - 1) {
          console.log(`      🔄 Retrying in ${2 ** (attempt + 1)}s...`);
          await sleep(2 ** (attempt + 1) * 1000);
        }
      } finally {
        clearTimeout(timer);
      }
    }

    console.log(`  Progress: 0% (${total} commits not confirmed)`);
    console.log(`  Failed after ${this.retries} attempts.`);
    return [0, total];
  }
}