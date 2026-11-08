import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/admin/content/[resource]/route";
import { POST as saveCopy } from "@/app/api/admin/site-copy/route";
import { AppError } from "@/lib/security";
const mocked = vi.hoisted(() => ({
  admin: vi.fn(),
  update: vi.fn(),
  upsert: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requireAdmin: mocked.admin }));
vi.mock("@/lib/security", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/security")>();
  return { ...original, rateLimit: vi.fn().mockResolvedValue(undefined) };
});
function request(body: unknown, origin = "https://campaign.example") {
  return new Request("https://campaign.example/api/admin/content/campaign", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
const context = { params: Promise.resolve({ resource: "campaign" }) };
const campaign = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Nome real configurável",
  animal_name: null,
  hero_title: "Uma nova chance",
  summary: "",
  story: "",
  treatment_status: "",
  guardian_name: "",
  guardian_bio: "",
  contact_email: "",
  goal_cents: 0,
  status: "draft",
  costs: [],
  social_links: {},
  thank_you_message: "",
  funds_usage: "",
  surplus_policy: "",
  processor_fee_note: "",
  privacy_contact: "",
  privacy_retention: "",
  og_title: "",
  og_description: "",
  show_donor_count: false,
};
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://campaign.example");
  mocked.update.mockReset();
  mocked.upsert.mockReset().mockResolvedValue({ error: null });
  mocked.admin
    .mockReset()
    .mockResolvedValue({
      user: { id: "owner" },
      admin: { role: "owner" },
      supabase: {
        from: () => ({ update: mocked.update, upsert: mocked.upsert }),
      },
    });
  mocked.update.mockReturnValue({
    eq: () => ({
      select: () => ({
        single: async () => ({ data: { id: campaign.id }, error: null }),
      }),
    }),
  });
});
describe("admin HTTP validation and writes", () => {
  it("persists allowed campaign content fields", async () => {
    const response = await POST(request(campaign), context);
    expect(response.status).toBe(200);
    expect(mocked.update).toHaveBeenCalledWith(
      expect.objectContaining({ name: campaign.name, status: "draft" }),
    );
    expect(mocked.update.mock.calls[0][0]).not.toHaveProperty("id");
  });
  it("cannot add a manually confirmed financial total", async () => {
    const response = await POST(
      request({ ...campaign, raised_cents: 999999 }),
      context,
    );
    expect(response.status).toBe(400);
    expect(mocked.update).not.toHaveBeenCalled();
  });
  it("rejects cross-site changes before authorization/write", async () => {
    expect(
      (await POST(request(campaign, "https://attacker.invalid"), context))
        .status,
    ).toBe(403);
    expect(mocked.admin).not.toHaveBeenCalled();
  });
  it("requires an authenticated administrator", async () => {
    mocked.admin.mockRejectedValue(new AppError(401, "Sessão necessária"));
    expect((await POST(request(campaign), context)).status).toBe(401);
    expect(mocked.update).not.toHaveBeenCalled();
  });
  it("requires owner to edit site copy and persists only validated plain text", async () => {
    expect(
      (await saveCopy(request({ story_title: "Um título autorizado" }))).status,
    ).toBe(200);
    expect(mocked.admin).toHaveBeenCalledWith("owner");
    expect(mocked.upsert).toHaveBeenCalledWith({
      key: "public_copy",
      value: { story_title: "Um título autorizado" },
    });
  });
});
