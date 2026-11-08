import type { z } from "zod";
import type { campaignSchema } from "./validation";
export type AdminCampaign = z.infer<typeof campaignSchema>;
export type AdminMedia = {
  id: string;
  campaign_id: string;
  storage_path: string;
  kind: "image" | "document";
  purpose: "gallery" | "document";
  caption: string;
  alt: string;
  sort_order: number;
  is_cover: boolean;
  is_public: boolean;
  authorized: boolean;
  redacted: boolean;
  created_at: string;
};
export type AdminUpdate = {
  id: string;
  campaign_id: string;
  title: string;
  body: string;
  media_id: string | null;
  published_at: string | null;
};
export type AdminExpense = {
  id: string;
  campaign_id: string;
  title: string;
  category: string;
  amount_cents: number;
  paid_at: string | null;
  is_public: boolean;
  expense_documents: { media_id: string }[];
};
export type AdminDonation = {
  id: string;
  live_mode: boolean;
  amount_cents: number;
  status: string;
  method: string;
  donor_email: string | null;
  donor_name: string | null;
  is_anonymous: boolean;
  created_at: string;
  payment_transactions: {
    provider_payment_id: string;
    status: string;
    amount_cents: number;
    refunded_cents: number;
    fee_cents: number;
    net_cents: number;
    metadata: Record<string, unknown>;
  }[];
};
export type AdminSnapshot = {
  role: "owner" | "editor";
  campaign: AdminCampaign | null;
  media: AdminMedia[];
  updates: AdminUpdate[];
  expenses: AdminExpense[];
  totals: {
    raised_cents: number;
    donation_count: number;
    refunded_cents: number;
    fee_cents: number;
    net_cents: number;
  };
  dashboard: {
    pending_count: number;
    refunded_cents: number;
    daily: { date: string; amount_cents: number }[];
  };
  logs: {
    id: string;
    action: string;
    entity_type: string;
    created_at: string;
  }[];
};
