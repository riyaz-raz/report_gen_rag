const HEADERS = [
  "PROJECT",
  "Task",
  "Date",
  "Status",
  "Progress (%)",
  "Remarks / Issues",
  "Dependencies",
];

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const contents = e && e.postData && e.postData.contents;
    if (!contents) return jsonResponse({ status: "error", message: "Missing request body" });

    const data = JSON.parse(contents);
    if (data.action !== "update_commits" || !Array.isArray(data.commits)) {
      return jsonResponse({ status: "error", message: "Expected action 'update_commits' and a commits array" });
    }

    const commits = data.commits.map(validateCommit);
    if (commits.some(function (commit) { return commit === null; })) {
      return jsonResponse({ status: "error", message: "Each commit must include repo, full_hash, author, email, message, and date as strings" });
    }
    if (commits.length === 0) {
      return jsonResponse({ status: "success", count: 0, appended: 0, skipped: 0 });
    }

    lock.waitLock(30000);
    try {
      const properties = PropertiesService.getScriptProperties();
      const spreadsheetId = properties.getProperty("SPREADSHEET_ID");
      if (!spreadsheetId) throw new Error("Set the SPREADSHEET_ID Script Property before use");

      const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
      const sheetName = properties.getProperty("SHEET_NAME") || "Commits";
      const sheet = spreadsheet.getSheetByName(sheetName) || spreadsheet.insertSheet(sheetName);

      if (sheet.getLastRow() === 0) {
        sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
        sheet.setFrozenRows(1);
      }

      const existing = readExistingHashes(sheet);
      const knownFullHashes = new Set(existing.full);
      const oldShortHashes = new Set(existing.legacy);
      const rows = [];

      commits.forEach(function (commit) {
        const hash = commit.full_hash.toLowerCase();
        if (knownFullHashes.has(hash) || oldShortHashes.has(hash.substring(0, 8))) return;
        knownFullHashes.add(hash);
        rows.push([
          safeCell(commit.repo),
          safeCell(commit.message || "No message"),
          safeCell(commit.date || new Date().toISOString()),
          "Committed",
          "",
          "Hash: " + hash + " | Author: " + safeCell(commit.author) + " <" + safeCell(commit.email) + ">",
          "",
        ]);
      });

      if (rows.length > 0) {
        sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, HEADERS.length).setValues(rows);
      }

      return jsonResponse({
        status: "success",
        count: commits.length,
        appended: rows.length,
        skipped: commits.length - rows.length,
      });
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    return jsonResponse({ status: "error", message: String(error && error.message ? error.message : error) });
  }
}

function validateCommit(commit) {
  if (!commit || typeof commit !== "object") return null;
  const fields = ["repo", "full_hash", "author", "email", "message", "date"];
  for (let i = 0; i < fields.length; i++) {
    if (typeof commit[fields[i]] !== "string") return null;
  }
  if (!/^[0-9a-f]{40,64}$/i.test(commit.full_hash)) return null;
  return commit;
}

function readExistingHashes(sheet) {
  const result = { full: [], legacy: [] };
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return result;

  sheet.getRange(2, 6, lastRow - 1, 1).getDisplayValues().forEach(function (row) {
    const match = String(row[0]).match(/Hash:\s*([0-9a-f]{8,64})/i);
    if (!match) return;
    const hash = match[1].toLowerCase();
    if (hash.length < 40) result.legacy.push(hash);
    else result.full.push(hash);
  });
  return result;
}

function safeCell(value) {
  const text = String(value == null ? "" : value);
  return /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
}

function jsonResponse(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
