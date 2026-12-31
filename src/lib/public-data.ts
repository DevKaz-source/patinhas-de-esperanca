import "server-only";
import { cache } from "react";
import { createPublicSupabase } from "@/lib/supabase/public";
import type { Campaign, PublicCampaignData } from "@/lib/types";
import { readPageCopy } from "@/lib/site-copy";
import { isPortfolioMode } from "@/lib/publication-mode";

export const emptyCampaign: Campaign = {
  id: "",
  slug: "patinhas-de-esperanca",
  name: "Patinhas de Esperança",
  animal_name: null,
  hero_title: "Uma pequena ajuda. Uma nova chance.",
  summary:
    "Um espaço de cuidado, solidariedade e transparência para apoiar um tratamento veterinário.",
  story: "",
  treatment_status: "",
  guardian_name: "",
  guardian_bio: "",
  contact_email: "",
  goal_cents: 0,
  status: "draft",
  costs: [],
  social_links: {},
  thank_you_message:
    "Seu gesto de cuidado faz parte desta história. Obrigado por estar aqui.",
  funds_usage: "",
  surplus_policy: "",
  processor_fee_note: "",
  privacy_contact: "",
  privacy_retention: "",
  og_title: "",
  og_description: "",
  show_donor_count: false,
};
const emptyData: PublicCampaignData = {
  campaign: emptyCampaign,
  copy: {},
  media: [],
  updates: [],
  expenses: [],
  supporters: [],
  totals: {
    raised_cents: 0,
    donation_count: 0,
    refunded_cents: 0,
    fee_cents: 0,
    net_cents: 0,
  },
  configured: false,
};

export const getPublicCampaign = cache(
  async (): Promise<PublicCampaignData> => {
    // A prelaunch portfolio never queries a real campaign or invents totals.
    if (isPortfolioMode()) return emptyData;
    if (
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !(
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
      )
    )
      return emptyData;
    try {
      const db = createPublicSupabase();
      const { data: campaign, error } = await db
        .from("campaigns")
        .select(
          "id,slug,name,animal_name,hero_title,summary,story,treatment_status,guardian_name,guardian_bio,contact_email,goal_cents,status,costs,social_links,thank_you_message,funds_usage,surplus_policy,processor_fee_note,privacy_contact,privacy_retention,og_title,og_description,show_donor_count",
        )
        .eq("slug", process.env.CAMPAIGN_SLUG || "patinhas-de-esperanca")
        .in("status", ["active", "paused", "closed"])
        .maybeSingle();
      if (error) throw error;
      if (!campaign) return emptyData;
      const results = await Promise.all([
        db
          .from("campaign_media")
          .select(
            "id,campaign_id,kind,purpose,caption,alt,sort_order,is_cover,is_public,authorized,redacted",
          )
          .eq("campaign_id", campaign.id)
          .eq("is_public", true)
          .eq("authorized", true)
          .order("sort_order"),
        db
          .from("campaign_updates")
          .select("id,campaign_id,title,body,media_id,published_at")
          .eq("campaign_id", campaign.id)
          .not("published_at", "is", null)
          .lte("published_at", new Date().toISOString())
          .order("published_at", { ascending: false }),
        db
          .from("expenses")
          .select(
            "id,campaign_id,title,category,amount_cents,paid_at,is_public,expense_documents(media_id)",
          )
          .eq("campaign_id", campaign.id)
          .eq("is_public", true)
          .order("paid_at", { ascending: false }),
        db.rpc("campaign_totals", { campaign_uuid: campaign.id }),
        db.rpc("public_supporters", { campaign_uuid: campaign.id }),
        db
          .from("site_settings")
          .select("value")
          .eq("key", "public_copy")
          .maybeSingle(),
      ]);
      if (results.some((r) => r.error)) throw new Error("public_read_failed");
      const raw = Array.isArray(results[3].data)
        ? results[3].data[0]
        : results[3].data;
      return {
        campaign: { ...emptyCampaign, ...campaign },
        copy: readPageCopy(results[5].data?.value),
        media: results[0].data ?? [],
        updates: results[1].data ?? [],
        expenses: results[2].data ?? [],
        totals: {
          raised_cents: Number(raw?.raised_cents ?? 0),
          donation_count: Number(raw?.donation_count ?? 0),
          refunded_cents: Number(raw?.refunded_cents ?? 0),
          fee_cents: Number(raw?.fee_cents ?? 0),
          net_cents: Number(raw?.net_cents ?? 0),
        },
        configured: true,
        supporters: (results[4].data ?? []).map(
          (row: {
            display_name: string | null;
            amount_cents: number | null;
          }) => ({
            display_name: row.display_name,
            amount_cents:
              row.amount_cents === null ? null : Number(row.amount_cents),
          }),
        ),
      };
    } catch {
      console.error("[public-campaign] Falha ao consultar conteúdo publicado.");
      return { ...emptyData, unavailable: true };
    }
  },
);
