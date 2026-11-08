import "server-only";
import { requireAdmin } from "@/lib/auth";
import { AppError } from "@/lib/security";
import type { AdminSnapshot } from "./types";

export async function getAdminSnapshot(): Promise<AdminSnapshot> {
  const { supabase, admin } = await requireAdmin();
  const { data: campaign, error } = await supabase
    .from("campaigns")
    .select("*")
    .eq("slug", process.env.CAMPAIGN_SLUG || "patinhas-de-esperanca")
    .maybeSingle();
  if (error) throw new AppError(500, "Não foi possível carregar a campanha.");
  const empty = {
    role: admin.role,
    campaign: null,
    media: [],
    updates: [],
    expenses: [],
    totals: {
      raised_cents: 0,
      donation_count: 0,
      refunded_cents: 0,
      fee_cents: 0,
      net_cents: 0,
    },
    dashboard: { pending_count: 0, refunded_cents: 0, daily: [] },
    logs: [],
  } as AdminSnapshot;
  if (!campaign) return empty;
  const [media, updates, expenses, totals, dashboard, logs] = await Promise.all(
    [
      supabase
        .from("campaign_media")
        .select("*")
        .eq("campaign_id", campaign.id)
        .order("sort_order")
        .limit(500),
      supabase
        .from("campaign_updates")
        .select("*")
        .eq("campaign_id", campaign.id)
        .order("created_at", { ascending: false })
        .limit(500),
      supabase
        .from("expenses")
        .select("*,expense_documents(media_id)")
        .eq("campaign_id", campaign.id)
        .order("created_at", { ascending: false })
        .limit(500),
      supabase.rpc("campaign_totals", { campaign_uuid: campaign.id }),
      supabase.rpc("admin_dashboard", { p_campaign_id: campaign.id }),
      admin.role === "owner"
        ? supabase
            .from("audit_logs")
            .select("id,action,entity_type,created_at")
            .order("created_at", { ascending: false })
            .limit(20)
        : Promise.resolve({ data: [], error: null }),
    ],
  );
  for (const result of [media, updates, expenses, totals, dashboard, logs])
    if (result.error)
      throw new AppError(
        500,
        "Não foi possível carregar os dados do painel. Verifique as migrations.",
      );
  const aggregate = Array.isArray(totals.data) ? totals.data[0] : totals.data;
  return {
    ...empty,
    campaign,
    media: media.data ?? [],
    updates: updates.data ?? [],
    expenses: expenses.data ?? [],
    totals: aggregate ?? empty.totals,
    dashboard: dashboard.data ?? empty.dashboard,
    logs: logs.data ?? [],
  };
}
