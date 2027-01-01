/**
 * Utility functions for the commit logger.
 */

/** Format a Date in a given format like Python's strftime. */
function strftime(date: Date, format: string): string {
  const pad = (n: number, width = 2) => String(n).padStart(width, "0");
  const months = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];

  return format
    .replace(/%Y/g, () => String(date.getUTCFullYear()).padStart(4, "0"))
    .replace(/%B/g, () => months[date.getUTCMonth()] ?? "")
    .replace(/%m/g, () => pad(date.getUTCMonth() + 1))
    .replace(/%d/g, () => pad(date.getUTCDate()))
    .replace(/%H/g, () => pad(date.getUTCHours()))
    .replace(/%M/g, () => pad(date.getUTCMinutes()))
    .replace(/%S/g, () => pad(date.getUTCSeconds()));
}

/** Get a month name and year relative to now, e.g. "August 2026". */
export function getMonth(offset: number): string {
  const now = new Date();
  return strftime(
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1)),
    "%B %Y"
  );
}

/** Get current month name and year, e.g. "August 2026". */
export function getCurrentMonth(): string {
  return getMonth(0);
}

/** Get previous month name and year, e.g. "July 2026". */
export function getPreviousMonth(): string {
  return getMonth(-1);
}

/** Get the first day of a month relative to now (UTC). */
export function getMonthStart(offset: number): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1, 0, 0, 0, 0));
}

/** Get the first day of the current month (UTC). */
export function getCurrentMonthStart(): Date {
  return getMonthStart(0);
}

/** Get the first day of the previous month (UTC). */
export function getPreviousMonthStart(): Date {
  return getMonthStart(-1);
}

/**
 * Clean a commit message by removing common conventional-commit prefixes.
 */
export function cleanCommitMessage(message: string): string {
  const prefixes = [
    "feat:", "fix:", "chore:", "docs:", "style:", "refactor:",
    "perf:", "test:", "build:", "ci:",
  ];

  for (const prefix of prefixes) {
    if (message.toLowerCase().startsWith(prefix)) {
      return message.slice(prefix.length).trim();
    }
  }

  return message;
}

/** Title-case a string, approximating Python's str.title(). */
function toTitleCase(value: string): string {
  return value.replace(/\w\S*/g, (word) => {
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  });
}

/**
 * Format a repository path to a clean project name.
 */
export function formatProjectName(repoPath: string): string {
  const repoName = repoPath.split(/[\\/]/).pop() ?? repoPath;

  // Clean up common patterns (order matters, mirrors the Python source).
  const replacements: Record<string, string> = {
    "_flutter": "",
    "_v2": "",
    "_v3": "",
    "_customer": " Customer",
    "_dealer": " Dealer",
    "_admin": " Admin",
  };

  let projectName = repoName;
  for (const old of Object.keys(replacements)) {
    if (projectName.includes(old)) {
      projectName = projectName.replace(old, replacements[old] ?? "");
    }
  }

  return toTitleCase(projectName);
}

/**
 * Parse a git date string like "Fri Jul 25 14:30:00 2026 +0530"
 * as a UTC Date. Returns null if it cannot be parsed.
 */
function parseGitDate(dateStr: string): Date | null {
  const datePart = dateStr.split("+")[0]!.trim();
  const match = datePart.match(
    /^[A-Za-z]+\s+([A-Za-z]+)\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})\s+(\d{4})$/
  );
  if (!match) return null;

  const monthNames = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  const month = monthNames.indexOf(match[1] ?? "");
  if (month === -1) return null;

  const day = Number(match[2]);
  const hours = Number(match[3]);
  const minutes = Number(match[4]);
  const seconds = Number(match[5]);
  const year = Number(match[6]);

  const date = new Date(Date.UTC(year, month, day, hours, minutes, seconds));
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Convert a git date string to a readable format.
 *
 * e.g. "Fri Jul 25 14:30:00 2026 +0530" -> "2026-07-25 14:30"
 */
export function formatGitDate(dateStr: string): string {
  const date = parseGitDate(dateStr);
  if (!date) return dateStr;
  return strftime(date, "%Y-%m-%d %H:%M");
}

/**
 * Check if a git date string is in the current month.
 */
export function isInCurrentMonth(dateStr: string): boolean {
  const date = parseGitDate(dateStr);
  if (!date) return false;
  const now = new Date();
  return (
    date.getUTCFullYear() === now.getUTCFullYear() &&
    date.getUTCMonth() === now.getUTCMonth()
  );
}

/**
 * Get the first day of a month for git log.
 * Git's --since is inclusive of the start date, so no adjustment is needed.
 * Pass offset = -1 for the previous month.
 */
export function getMonthStartForGit(offset = 0): string {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const date = [
    start.getFullYear(),
    String(start.getMonth() + 1).padStart(2, "0"),
    String(start.getDate()).padStart(2, "0"),
  ].join("-");
  const offsetMinutes = -start.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absoluteOffset = Math.abs(offsetMinutes);
  const offsetHours = String(Math.floor(absoluteOffset / 60)).padStart(2, "0");
  const offsetRemainder = String(absoluteOffset % 60).padStart(2, "0");

  return `${date}T00:00:00${sign}${offsetHours}:${offsetRemainder}`;
}