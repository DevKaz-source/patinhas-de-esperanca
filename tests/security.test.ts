import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceSupabase: () => ({ rpc }),
}));
import {
  AppError,
  assertSameOrigin,
  clientIp,
  rateLimit,
  safeError,
} from "@/lib/security";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://campanha.example");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("mutation security", () => {
  it("rejects missing and malicious origin even with forged host", () => {
    expect(() =>
      assertSameOrigin(
        new Request("https://evil.example/api/admin", {
          headers: { origin: "https://evil.example" },
        }),
      ),
    ).toThrow(AppError);
    expect(() =>
      assertSameOrigin(new Request("https://campanha.example/api/admin")),
    ).toThrow(AppError);
    expect(() =>
      assertSameOrigin(
        new Request("https://campanha.example/api/admin", {
          headers: {
            origin: "https://campanha.example",
            "sec-fetch-site": "cross-site",
          },
        }),
      ),
    ).toThrow(AppError);
    expect(() =>
      assertSameOrigin(
        new Request("https://campanha.example/api/admin", {
          headers: { origin: "https://campanha.example" },
        }),
      ),
    ).not.toThrow();
  });

  it("ignores arbitrary forwarded IPs unless deployment proxy is trusted", () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("TRUST_PROXY_IP", "");
    const request = new Request("https://campanha.example", {
      headers: {
        "x-forwarded-for": "spoof",
        "x-vercel-forwarded-for": "203.0.113.8",
        "x-real-ip": "spoof",
      },
    });
    expect(clientIp(request)).toBe("local-or-untrusted");
    vi.stubEnv("VERCEL", "1");
    expect(clientIp(request)).toBe("203.0.113.8");
  });

  it("stores only hashed rate-limit identifiers and fails closed when unavailable", async () => {
    rpc.mockResolvedValueOnce({ data: true, error: null });
    await expect(
      rateLimit("login:private@example.invalid", 5, 60),
    ).resolves.toBeUndefined();
    const params = rpc.mock.calls[0][1];
    expect(params.p_key).toMatch(/^[a-f0-9]{64}$/);
    expect(params.p_key).not.toContain("private");
    rpc.mockResolvedValueOnce({ data: false, error: null });
    await expect(rateLimit("login", 5, 60)).rejects.toMatchObject({
      status: 429,
    });
    rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "database connection details" },
    });
    await expect(rateLimit("login", 5, 60)).rejects.toMatchObject({
      status: 503,
    });
  });

  it("does not disclose unknown exception or validation input content", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = safeError(
      new Error("secret_access_token customer@example.invalid"),
    );
    expect(response.status).toBe(500);
    expect(await response.text()).not.toMatch(/secret|customer/);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/secret|customer/);
    log.mockRestore();
    const parsed = z
      .object({ email: z.email() })
      .safeParse({ email: "private personal input" });
    const validation = safeError(parsed.error);
    expect(validation.status).toBe(400);
    expect(await validation.text()).not.toContain("private personal input");
  });
});
