export type CampaignStatus = "draft" | "active" | "paused" | "closed";
export interface Campaign {
  id: string;
  slug: string;
  name: string;
  animal_name: string | null;
  hero_title: string;
  summary: string;
  story: string;
  treatment_status: string;
  guardian_name: string;
  guardian_bio: string;
  contact_email: string;
  goal_cents: number;
  status: CampaignStatus;
  costs: { id: string; label: string; amount_cents: number }[];
  social_links: { instagram?: string; tiktok?: string; whatsapp?: string };
  thank_you_message: string;
  funds_usage: string;
  surplus_policy: string;
  processor_fee_note: string;
  privacy_contact: string;
  privacy_retention: string;
  og_title: string;
  og_description: string;
  show_donor_count: boolean;
  created_at?: string;
  updated_at?: string;
}
export interface CampaignMedia {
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
  created_at?: string;
}
export interface CampaignUpdate {
  id: string;
  campaign_id: string;
  title: string;
  body: string;
  media_id: string | null;
  published_at: string;
  created_at?: string;
}
export interface Expense {
  id: string;
  campaign_id: string;
  title: string;
  category: string;
  amount_cents: number;
  paid_at: string | null;
  is_public: boolean;
  expense_documents?: { media_id: string }[];
}
export interface CampaignTotals {
  raised_cents: number;
  donation_count: number;
  refunded_cents: number;
  fee_cents: number;
  net_cents: number;
}
export interface PublicCampaignData {
  copy: import("@/lib/site-copy").PageCopy;
  campaign: Campaign;
  media: CampaignMedia[];
  updates: CampaignUpdate[];
  expenses: Expense[];
  totals: CampaignTotals;
  supporters: { display_name: string | null; amount_cents: number | null }[];
  configured: boolean;
  unavailable?: boolean;
}
