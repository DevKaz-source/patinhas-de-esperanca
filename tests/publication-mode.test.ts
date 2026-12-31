import { afterEach, describe, expect, it, vi } from "vitest";
import { isPortfolioMode } from "@/lib/publication-mode";
import { getPublicCampaign } from "@/lib/public-data";
import { createPublicSupabase } from "@/lib/supabase/public";
import { createDonation } from "@/lib/payments/service";
import { paymentConfig } from "@/lib/payments/config";
import { POST } from "@/app/api/donations/route";

vi.mock("@/lib/supabase/public", () => ({ createPublicSupabase: vi.fn() }));
vi.mock("@/lib/payments/service", () => ({ createDonation: vi.fn() }));
vi.mock("@/lib/payments/config", () => ({ paymentConfig: vi.fn() }));

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("explicit portfolio mode", () => {
  it("only activates for the explicit portfolio value", () => {
    vi.stubEnv("PUBLIC_CAMPAIGN_MODE", "");
    expect(isPortfolioMode()).toBe(false);
    vi.stubEnv("PUBLIC_CAMPAIGN_MODE", "portfolio");
    expect(isPortfolioMode()).toBe(true);
  });

  it("returns a safe draft without reading even a configured public database", async () => {
    vi.stubEnv("PUBLIC_CAMPAIGN_MODE", "portfolio");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.invalid");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "fake-test-key");
    const result = await getPublicCampaign();
    expect(result.configured).toBe(false);
    expect(result.unavailable).not.toBe(true);
    expect(result.campaign.status).toBe("draft");
    expect(result.totals.raised_cents).toBe(0);
    expect(createPublicSupabase).not.toHaveBeenCalled();
  });

  it("disables new donations before payment setup or provider creation", async () => {
    vi.stubEnv("PUBLIC_CAMPAIGN_MODE", "portfolio");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.invalid");
    const request = new Request("https://example.invalid/api/donations", {
      method: "POST",
      headers: {
        Origin: "https://example.invalid",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ amount_cents: 1000 }),
    });
    const response = await POST(request);
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "portfolio_mode" });
    expect(paymentConfig).not.toHaveBeenCalled();
    expect(createDonation).not.toHaveBeenCalled();
  });
});
