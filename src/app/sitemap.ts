import type { MetadataRoute } from "next";
import { getPublicCampaign } from "@/lib/public-data";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.NEXT_PUBLIC_SITE_URL;
  const { configured, campaign } = await getPublicCampaign();
  if (!base || !configured) return [];
  return ["", "/transparencia", "/privacidade"].map((path) => ({
    url: `${base.replace(/\/$/, "")}${path}`,
    ...(campaign.updated_at
      ? { lastModified: new Date(campaign.updated_at) }
      : {}),
    changeFrequency: "weekly",
    priority: path === "" ? 1 : 0.5,
  }));
}
