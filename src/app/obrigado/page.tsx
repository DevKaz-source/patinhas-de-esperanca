import type { Metadata } from "next";
import { SiteHeader, SiteFooter } from "@/components/site-header";
import { PaymentStatus } from "@/components/payment-status";
import { Share } from "@/components/share";
import { getPublicCampaign } from "@/lib/public-data";
export const metadata: Metadata = {
  title: "Sua contribuição",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";
export default async function Obrigado({
  searchParams,
}: {
  searchParams: Promise<{ donation?: string }>;
}) {
  const params = await searchParams;
  const { campaign } = await getPublicCampaign();
  const id = /^[0-9a-f-]{36}$/i.test(params.donation || "")
    ? params.donation
    : undefined;
  return (
    <>
      <SiteHeader name={campaign.name} />
      <main id="conteudo" className="container-shell py-16">
        <PaymentStatus id={id} message={campaign.thank_you_message} />
        <div className="mx-auto mt-10 max-w-xl">
          <h2 className="mb-5 text-center text-lg font-medium">
            Faça esse cuidado chegar mais longe.
          </h2>
          <Share
            title={campaign.name}
            url={process.env.NEXT_PUBLIC_SITE_URL || ""}
          />
        </div>
      </main>
      <SiteFooter name={campaign.name} email={campaign.contact_email} />
    </>
  );
}
