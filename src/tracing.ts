import crypto from "crypto";

interface TraceContext {
  traceId: string;
  enabled: boolean;
  baseUrl: string;
  authHeader: string;
}

export function startTrace(name: string, input: Record<string, unknown>): TraceContext {
  const pub = process.env.LANGFUSE_PUBLIC_KEY?.trim();
  const sec = process.env.LANGFUSE_SECRET_KEY?.trim();
  const baseUrl = (process.env.LANGFUSE_BASE_URL || "https://cloud.langfuse.com").replace(/\/$/, "");
  const traceId = crypto.randomUUID();

  if (!pub || !sec) {
    return { traceId, enabled: false, baseUrl, authHeader: "" };
  }

  const authHeader = "Basic " + Buffer.from(`${pub}:${sec}`).toString("base64");
  const ctx: TraceContext = { traceId, enabled: true, baseUrl, authHeader };

  void sendIngestion(ctx, [
    {
      id: crypto.randomUUID(),
      type: "trace-create",
      timestamp: new Date().toISOString(),
      body: {
        id: traceId,
        name,
        input,
        tags: ["sme-audit-agent", "dach", "hackathon"],
      },
    },
  ]);

  return ctx;
}

export function recordSpan(
  ctx: TraceContext,
  name: string,
  startTime: string,
  endTime: string,
  input?: unknown,
  output?: unknown,
  metadata?: Record<string, unknown>
): void {
  if (!ctx.enabled) return;
  void sendIngestion(ctx, [
    {
      id: crypto.randomUUID(),
      type: "span-create",
      timestamp: endTime,
      body: {
        id: crypto.randomUUID(),
        traceId: ctx.traceId,
        name,
        startTime,
        endTime,
        input,
        output,
        metadata,
      },
    },
  ]);
}

export function finishTrace(ctx: TraceContext, output: Record<string, unknown>): void {
  if (!ctx.enabled) return;
  void sendIngestion(ctx, [
    {
      id: crypto.randomUUID(),
      type: "trace-create",
      timestamp: new Date().toISOString(),
      body: {
        id: ctx.traceId,
        output,
      },
    },
  ]);
}

async function sendIngestion(ctx: TraceContext, batch: unknown[]): Promise<void> {
  try {
    await fetch(`${ctx.baseUrl}/api/public/ingestion`, {
      method: "POST",
      headers: {
        Authorization: ctx.authHeader,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ batch }),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // Tracing must never break the live demo
  }
}
