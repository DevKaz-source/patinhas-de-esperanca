import "server-only";
import { createHash } from "node:crypto";
import { ZodError } from "zod";
import { createServiceSupabase } from "@/lib/supabase/service";

export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = "REQUEST_ERROR",
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  const expected = configured
    ? new URL(configured).origin
    : new URL(request.url).origin;
  // A missing Origin is rejected on browser mutations as well. Provider and cron
  // handlers authenticate separately and must not call this function.
  if (
    !origin ||
    origin !== expected ||
    request.headers.get("sec-fetch-site") === "cross-site"
  ) {
    throw new AppError(
      403,
      "Origem da solicitação não autorizada.",
      "INVALID_ORIGIN",
    );
  }
}

export function clientIp(request: Request) {
  // Vercel overwrites x-vercel-forwarded-for. Do not trust caller-controlled
  // x-forwarded-for on arbitrary deployments; configure a trusted proxy first.
  if (process.env.VERCEL === "1")
    return (
      request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
      "unknown"
    );
  if (process.env.TRUST_PROXY_IP === "true")
    return request.headers.get("x-real-ip")?.trim() || "unknown";
  return "local-or-untrusted";
}

export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
) {
  const opaqueKey = createHash("sha256").update(key).digest("hex");
  const { data, error } = await createServiceSupabase().rpc(
    "consume_rate_limit",
    { p_key: opaqueKey, p_limit: limit, p_window_seconds: windowSeconds },
  );
  if (error)
    throw new AppError(
      503,
      "Não foi possível verificar o limite de solicitações. Tente novamente.",
      "RATE_LIMIT_UNAVAILABLE",
    );
  if (data !== true)
    throw new AppError(
      429,
      "Muitas tentativas. Aguarde um pouco antes de tentar novamente.",
      "RATE_LIMITED",
    );
}

export function safeError(error: unknown) {
  if (error instanceof AppError)
    return Response.json(
      { error: error.message, code: error.code },
      {
        status: error.status,
        headers: {
          "Cache-Control": "no-store",
          ...(error.status === 429 ? { "Retry-After": "60" } : {}),
        },
      },
    );
  if (error instanceof ZodError)
    return Response.json(
      {
        error: "Confira os campos informados e tente novamente.",
        code: "VALIDATION_ERROR",
        fields: error.issues.map((issue) => issue.path.join(".")),
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  if (error instanceof Error && error.message === "SUPABASE_NOT_CONFIGURED")
    return Response.json(
      { error: "O serviço ainda não foi configurado.", code: "NOT_CONFIGURED" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  // Never log provider responses, tokens, donor details, or database query text.
  console.error("request_failed", {
    kind: error instanceof Error ? error.name : "UnknownError",
  });
  return Response.json(
    {
      error: "Não foi possível concluir a solicitação. Tente novamente.",
      code: "INTERNAL_ERROR",
    },
    { status: 500, headers: { "Cache-Control": "no-store" } },
  );
}
