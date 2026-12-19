/**
 * Configuration loading and validation.
 */

import { existsSync, readFileSync } from "node:fs";

export interface Settings {
  max_commits_per_run?: number | null;
  timeout?: number;
  retries?: number;
  timezone?: string;
  [key: string]: unknown;
}

export interface Config {
  google_sheet_url: string;
  repositories: string[];
  settings?: Settings;
}

export class ConfigLoader {
  private static readonly REQUIRED_FIELDS = ["google_sheet_url", "repositories"];

  private readonly configPath: string;
  private config: Config | null = null;

  constructor(
    configPath = process.env.CONFIG_PATH ??
      (existsSync("config.local.json") ? "config.local.json" : "config.json")
  ) {
    this.configPath = configPath;
  }

  /** Load and validate configuration. Exits the process if config is invalid. */
  load(): Config {
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(this.configPath, "utf-8"));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        console.error(`❌ Config file '${this.configPath}' not found!`);
        console.error("📋 Create config.local.json from config.example.json, or set CONFIG_PATH");
        process.exit(1);
      }
      console.error(`❌ Error parsing config file: ${(err as Error).message}`);
      process.exit(1);
    }

    this.config = raw as Config;
    this.validate();
    if (this.config === null) {
      throw new Error("Configuration not loaded");
    }
    return this.config;
  }

  /** Validate required fields in config. Exits the process on failure. */
  private validate(): void {
    if (!this.config) {
      throw new Error("Configuration not loaded");
    }

    for (const field of ConfigLoader.REQUIRED_FIELDS) {
      if (!(field in this.config)) {
        console.error(`❌ Missing required field: '${field}' in config`);
        process.exit(1);
      }
    }

    if (!this.config.google_sheet_url) {
      console.error("❌ Google Sheet URL is empty in config");
      process.exit(1);
    }

    if (!this.config.repositories || this.config.repositories.length === 0) {
      console.error("❌ No repositories specified in config");
      process.exit(1);
    }
  }

  /** Get list of repositories from config. */
  getRepositories(): string[] {
    return this.config?.repositories ?? [];
  }

  /** Get Google Sheets web app URL. */
  getSheetUrl(): string {
    return this.config?.google_sheet_url ?? "";
  }

  /** Get settings from config. */
  getSettings(): Settings {
    return this.config?.settings ?? {};
  }

  /** Print a configuration summary. */
  printSummary(): void {
    if (!this.config) return;

    const url = this.config.google_sheet_url;
    console.log("📋 Configuration:");
    console.log(`   Sheet URL: ${url.slice(0, 50)}...`);
    console.log(`   Repositories: ${this.config.repositories.length}`);

    const settings = this.config.settings;
    if (settings) {
      console.log("   Settings:");
      for (const key of Object.keys(settings)) {
        console.log(`      ${key}: ${settings[key]}`);
      }
    }
  }
}
