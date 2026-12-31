import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/admin/donations/route";
import { AppError } from "@/lib/security";

const mocked = vi.hoisted(() => ({
  admin: vi.fn(),
  insert: vi.fn(),
  envFilter: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requireAdmin: mocked.admin }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceSupabase: () => ({ from: () => ({ insert: mocked.insert }) }),
}));
vi.mock("@/lib/security", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/security")>()),
  rateLimit: vi.fn().mockResolvedValue(undefined),
}));

const request = () =>
  new Request("https://campaign.example/api/admin/donations?format=csv");
beforeEach(() => {
  vi.stubEnv("MERCADOPAGO_ENVIRONMENT", "test");
  mocked.envFilter.mockClear();
  mocked.insert.mockReset().mockImplementation(async (row) => ({
    error:
      typeof row.entity_id === "string" && row.entity_id.length
        ? null
        : { code: "23502" },
  }));
  mocked.admin.mockReset().mockResolvedValue({
    user: { id: "owner" },
    supabase: {
      from: () => ({
        select: () => ({
          eq: (field: string, value: boolean) => {
            mocked.envFilter(field, value);
            return {
              order: () => ({
                range: async () => ({
                  error: null,
                  count: 1,
                  data: [
                    {
                      id: "donation",
                      live_mode: false,
                      amount_cents: 2500,
                      donor_name: "=FORMULA()",
                      donor_email: "fixture@example.invalid",
                      payment_transactions: [{ provider_payment_id: "123" }],
                    },
                  ],
                }),
              }),
            };
          },
        }),
      }),
    },
  });
});

afterEach(() => vi.unstubAllEnvs());

it("exports an audited CSV compatible with the non-null audit entity and distinguishes test payments", async () => {
  const result = await GET(request());
  expect(result.status).toBe(200);
  expect(result.headers.get("content-type")).toContain("text/csv");
  const csv = await result.text();
  expect(csv).toContain('"live_mode"');
  expect(csv).toContain('"false"');
  expect(csv).toContain("'=FORMULA()");
  expect(mocked.admin).toHaveBeenCalledWith("owner");
  expect(mocked.insert).toHaveBeenCalledWith(
    expect.objectContaining({
      entity_id: "export:page:1",
      action: "donations.export",
      details: { count: 1, page: 0, live_mode: false },
    }),
  );
});

it("filters both the API and CSV to the server's configured environment", async () => {
  await GET(new Request("https://campaign.example/api/admin/donations"));
  expect(mocked.envFilter).toHaveBeenLastCalledWith("live_mode", false);
  vi.stubEnv("MERCADOPAGO_ENVIRONMENT", "production");
  await GET(request());
  expect(mocked.envFilter).toHaveBeenLastCalledWith("live_mode", true);
});

it("does not expose donor exports when audit storage fails", async () => {
  mocked.insert.mockResolvedValue({ error: { code: "unavailable" } });
  const result = await GET(request());
  expect(result.status).toBe(503);
  expect(await result.text()).not.toContain("fixture@example.invalid");
});

it("refuses exports to an unauthorized account", async () => {
  mocked.admin.mockRejectedValue(new AppError(403, "Acesso restrito"));
  expect((await GET(request())).status).toBe(403);
  expect(mocked.insert).not.toHaveBeenCalled();
});
