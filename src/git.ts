/**
 * Git operations for fetching commit data.
 */

import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";

import {
  cleanCommitMessage,
  formatGitDate,
  formatProjectName,
  getMonthStartForGit,
} from "./utils.ts";

export interface Commit {
  repo: string;
  repo_raw: string;
  hash: string;
  full_hash: string;
  author: string;
  email: string;
  message: string;
  raw_message: string;
  date: string;
}

export class GitCommitFetcher {
  private readonly maxCommits: number | null;
  private readonly prevMonth: boolean;

  constructor(maxCommits: number | null = null, prevMonth = false) {
    this.maxCommits = maxCommits;
    this.prevMonth = prevMonth;
  }

  /** Check if a path is a valid git repository. */
  isGitRepo(path: string): boolean {
    const gitDir = join(path, ".git");
    return existsSync(gitDir);
  }

  /**
   * Get the first day of the current (or previous) month for git log.
   * Git's --since is inclusive of the start date.
   */
  getMonthStart(): string {
    return getMonthStartForGit(this.prevMonth ? -1 : 0);
  }

  /** Run a git log command and return its stdout, or null on failure. */
  private runGitLog(repoPath: string, args: string[]): Promise<string | null> {
    return new Promise((resolve) => {
      const child = spawn("git", ["-C", repoPath, "log", ...args], {
        stdio: ["ignore", "pipe", "pipe"],
      });
      let stdout = "";
      let stderr = "";

      child.stdout.setEncoding("utf-8");
      child.stderr.setEncoding("utf-8");
      child.stdout.on("data", (chunk: string) => { stdout += chunk; });
      child.stderr.on("data", (chunk: string) => { stderr += chunk; });
      child.on("error", (err) => {
        console.error(`⚠️ Error reading git log in ${repoPath}: ${err.message}`);
        resolve(null);
      });
      child.on("close", (code) => {
        if (code !== 0) {
          console.error(`⚠️ Error reading git log in ${repoPath}: ${stderr}`);
          resolve(null);
          return;
        }
        resolve(stdout);
      });
    });
  }

  /** Get all commits from the current month for a repository. */
  async getCommitsForMonth(repoPath: string): Promise<Commit[]> {
    if (!this.isGitRepo(repoPath)) {
      console.log(`⚠️ Skipping: ${repoPath} is not a valid git repository`);
      return [];
    }

    try {
      const monthStart = this.getMonthStart();

      const args = ["--since", monthStart, "--pretty=format:%H|%an|%ae|%s|%ad", "--no-patch"];
      if (this.maxCommits !== null) {
        args.unshift(`-${this.maxCommits}`);
      }

      const output = await this.runGitLog(repoPath, args);
      if (output === null) return [];

      const trimmed = output.trim();
      if (!trimmed) return [];

      const projectName = formatProjectName(repoPath);
      const commits: Commit[] = [];

      for (const line of trimmed.split("\n")) {
        const commit = this.parseCommitLine(line, projectName, repoPath);
        if (commit) commits.push(commit);
      }

      return commits;
    } catch (err) {
      console.error(`⚠️ Error in ${repoPath}: ${(err as Error).message}`);
      return [];
    }
  }

  /** Parse a single git log line. */
  private parseCommitLine(
    line: string,
    projectName: string,
    repoPath: string
  ): Commit | null {
    // Split on "|" like Python's split("|", 4): the message may itself
    // contain "|", and the date is everything after the 4th separator.
    const parts = line.split("|");
    if (parts.length < 5) return null;

    const hashVal = parts[0] ?? "";
    const author = parts[1] ?? "";
    const email = parts[2] ?? "";
    const message = parts.slice(3, -1).join("|");
    const date = parts[parts.length - 1] ?? "";

    return {
      repo: projectName,
      repo_raw: repoPath.split(/[\\/]/).pop() ?? repoPath,
      hash: hashVal.slice(0, 8),
      full_hash: hashVal,
      author,
      email,
      message: cleanCommitMessage(message),
      raw_message: message,
      date: formatGitDate(date),
    };
  }

  /** Fetch commits from all repositories. */
  async fetchAllRepos(repos: string[]): Promise<Commit[]> {
    const allCommits: Commit[] = [];

    // Filter valid repos first.
    const validRepos: string[] = [];
    for (let repoPath of repos) {
      if (repoPath.startsWith("~")) {
        repoPath = join(homedir(), repoPath.slice(1));
      }

      if (!existsSync(repoPath)) {
        console.log(`⚠️ Skipping: ${repoPath} does not exist`);
        continue;
      }

      if (!this.isGitRepo(repoPath)) {
        console.log(`⚠️ Skipping: ${repoPath} is not a valid git repository`);
        continue;
      }

      validRepos.push(repoPath);
    }

    if (validRepos.length === 0) return [];

    console.log(`Scanning ${validRepos.length} repositories (${this.getMonthStart()} to today)...`);

    const concurrency = Math.min(4, validRepos.length);
    let nextRepo = 0;

    const workers = Array.from({ length: concurrency }, async () => {
      while (nextRepo < validRepos.length) {
        const repoPath = validRepos[nextRepo++];
        if (!repoPath) continue;

        const commits = await this.getCommitsForMonth(repoPath);
        allCommits.push(...commits);
      }
    });

    await Promise.all(workers);

    console.log("\nCommits by project:");
    for (const repoPath of validRepos) {
      const name = repoPath.split(/[\\/]/).pop() ?? repoPath;
      const projectCommits = allCommits.filter((commit) => commit.repo_raw === name);
      const count = projectCommits.length;
      const label = count === 1 ? "commit" : "commits";
      console.log(`  ${name.padEnd(28)} ${count} ${label}`);
    }
    console.log(`  ${"TOTAL".padEnd(28)} ${allCommits.length} ${allCommits.length === 1 ? "commit" : "commits"}`);
    return allCommits;
  }
}