import type { Metadata } from "next";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/fraunces";
import "./globals.css";
import { Toaster } from "sonner";
import { getPublicCampaign } from "@/lib/public-data";
export async function generateMetadata(): Promise<Metadata> {
  const { campaign, configured } = await getPublicCampaign();
  return {
    metadataBase: new URL(
      process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
    ),
    title: {
      default: campaign.name,
      template: `%s | ${campaign.name}`,
    },
    description:
      "Uma campanha independente de apoio ao tratamento veterinário. Cuidado, solidariedade e transparência.",
    robots:
      configured &&
      process.env.NEXT_PUBLIC_SITE_URL?.startsWith("https://") &&
      process.env.MERCADOPAGO_ENVIRONMENT !== "test"
        ? { index: true, follow: true }
        : { index: false, follow: false },
  };
}
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>
        <a
          href="#conteudo"
          className="fixed left-4 top-4 z-[100] -translate-y-24 rounded-xl bg-primary px-5 py-3 text-white focus:translate-y-0"
        >
          Pular para o conteúdo
        </a>
        {children}
        <Toaster position="top-center" richColors closeButton />
      </body>
    </html>
  );
}
