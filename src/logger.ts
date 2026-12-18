import fs from "fs";
import path from "path";

export type LogLevel = "INFO" | "WARN" | "ERROR";

export interface DebugLogEntry {
  timestamp: string;
  level: LogLevel;
  scope: string;
  message: string;
}

const MAX_MEM_LOGS = 80;
const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB cap
const LOG_DIR = path.join(process.cwd(), "logs");
const LOG_FILE = path.join(LOG_DIR, "siteradar.log");

const buffer: DebugLogEntry[] = [];

function ensureLogDir(): void {
  try {
    if (!fs.existsSync(LOG_DIR)) {
      fs.mkdirSync(LOG_DIR, { recursive: true });
    }
  } catch {
    // Never crash server if filesystem is read-only
  }
}

function sanitize(input: string): string {
  return input
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, "$1[REDACTED]")
    .replace(/(Authorization:\s*[^\s,;"']+)/gi, "Authorization: [REDACTED]")
    .replace(/(token=|api_key=|apikey=|secret=)[^&\s"']+/gi, "$1[REDACTED]")
    .replace(/(xai-|apify_api_|pk_lf_|sk_lf_|olo_)[A-Za-z0-9_-]+/gi, "[REDACTED]");
}

function appendToFile(formattedLine: string): void {
  try {
    ensureLogDir();
    if (fs.existsSync(LOG_FILE)) {
      const stat = fs.statSync(LOG_FILE);
      if (stat.size > MAX_FILE_BYTES) {
        const tail = fs.readFileSync(LOG_FILE, "utf8").slice(-Math.floor(MAX_FILE_BYTES / 2));
        const firstNewline = tail.indexOf("\n");
        fs.writeFileSync(LOG_FILE, firstNewline >= 0 ? tail.slice(firstNewline + 1) : tail, "utf8");
      }
    }
    fs.appendFileSync(LOG_FILE, formattedLine + "\n", "utf8");
  } catch {
    // Never break app execution on log write error
  }
}

function push(level: LogLevel, scope: string, message: string): void {
  const timestamp = new Date().toISOString();
  const cleanMsg = sanitize(message);
  const entry: DebugLogEntry = { timestamp, level, scope, message: cleanMsg };
  buffer.push(entry);
  if (buffer.length > MAX_MEM_LOGS) {
    buffer.splice(0, buffer.length - MAX_MEM_LOGS);
  }
  const fileLine = `[${timestamp}] [${level}] [${scope}] ${cleanMsg}`;
  appendToFile(fileLine);

  const timeShort = timestamp.slice(11, 19);
  const consoleLine = `[${timeShort}] [${level}] [${scope}] ${cleanMsg}`;
  if (level === "ERROR") console.error(consoleLine);
  else if (level === "WARN") console.warn(consoleLine);
  else console.log(consoleLine);
}

export const logger = {
  info: (scope: string, message: string) => push("INFO", scope, message),
  warn: (scope: string, message: string) => push("WARN", scope, message),
  error: (scope: string, message: string) => push("ERROR", scope, message),
  getRecent: (): DebugLogEntry[] => [...buffer],
  getLogFilePath: (): string => LOG_FILE,
  readLogFile: (): string => {
    try {
      ensureLogDir();
      if (!fs.existsSync(LOG_FILE)) return "";
      return fs.readFileSync(LOG_FILE, "utf8");
    } catch {
      return "";
    }
  },
};
