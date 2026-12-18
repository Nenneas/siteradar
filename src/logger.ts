export type LogLevel = "INFO" | "WARN" | "ERROR";

export interface DebugLogEntry {
  timestamp: string;
  level: LogLevel;
  scope: string;
  message: string;
}

const MAX_LOGS = 50;
const buffer: DebugLogEntry[] = [];

function sanitize(input: string): string {
  return input
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, "$1[REDACTED]")
    .replace(/(token=|api_key=|apikey=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(/(xai-|apify_api_|pk_lf_|sk_lf_)[A-Za-z0-9_-]+/gi, "[REDACTED]");
}

function push(level: LogLevel, scope: string, message: string): void {
  const timestamp = new Date().toISOString();
  const cleanMsg = sanitize(message);
  const entry: DebugLogEntry = { timestamp, level, scope, message: cleanMsg };
  buffer.push(entry);
  if (buffer.length > MAX_LOGS) {
    buffer.splice(0, buffer.length - MAX_LOGS);
  }
  const timeShort = timestamp.slice(11, 19);
  const line = `[${timeShort}] [${level}] [${scope}] ${cleanMsg}`;
  if (level === "ERROR") console.error(line);
  else if (level === "WARN") console.warn(line);
  else console.log(line);
}

export const logger = {
  info: (scope: string, message: string) => push("INFO", scope, message),
  warn: (scope: string, message: string) => push("WARN", scope, message),
  error: (scope: string, message: string) => push("ERROR", scope, message),
  getRecent: (): DebugLogEntry[] => [...buffer],
};
