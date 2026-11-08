import { beforeEach, describe, expect, it, vi } from "vitest";
const { getUser, maybeSingle, configured } = vi.hoisted(() => ({
  getUser: vi.fn(),
  maybeSingle: vi.fn(),
  configured: vi.fn(),
}));
vi.mock("@/lib/supabase/config", () => ({ isSupabaseConfigured: configured }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: async () => ({
    auth: { getUser },
    from: () => ({
      select: () => ({ eq: () => ({ eq: () => ({ maybeSingle }) }) }),
    }),
  }),
}));
import { getAdmin, requireAdmin } from "@/lib/auth";

beforeEach(() => {
  configured.mockReturnValue(true);
  getUser.mockResolvedValue({
    data: { user: { id: "owner-id" } },
    error: null,
  });
  maybeSingle.mockResolvedValue({
    data: { user_id: "owner-id", role: "owner", active: true },
    error: null,
  });
});

describe("administrative access", () => {
  it("fails closed when external configuration is missing", async () => {
    configured.mockReturnValue(false);
    expect(await getAdmin()).toBeNull();
    await expect(requireAdmin()).rejects.toMatchObject({ status: 503 });
  });
  it("rejects invalid server-revalidated sessions", async () => {
    getUser.mockResolvedValue({
      data: { user: null },
      error: new Error("expired"),
    });
    await expect(requireAdmin()).rejects.toMatchObject({ status: 401 });
  });
  it("rejects ordinary users missing the authorized admin row", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(requireAdmin()).rejects.toMatchObject({ status: 401 });
  });
  it("permits editors for content but requires owner for financial actions", async () => {
    maybeSingle.mockResolvedValue({
      data: { user_id: "owner-id", role: "editor", active: true },
      error: null,
    });
    expect((await requireAdmin()).admin.role).toBe("editor");
    await expect(requireAdmin("owner")).rejects.toMatchObject({ status: 403 });
  });
  it("permits an authenticated, explicitly authorized owner", async () => {
    expect((await requireAdmin("owner")).admin.role).toBe("owner");
    expect(getUser).toHaveBeenCalled();
  });
});
