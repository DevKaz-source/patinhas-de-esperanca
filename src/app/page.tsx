import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Heart,
  Leaf,
  PawPrint,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  FileText,
  CalendarDays,
  HandHeart,
} from "lucide-react";
import { getPublicCampaign } from "@/lib/public-data";
import { formatDate, formatMoney, progressPercent } from "@/lib/utils";
import { SiteHeader, SiteFooter } from "@/components/site-header";
import { Progress } from "@/components/progress";
import { Gallery } from "@/components/gallery";
import { Share } from "@/components/share";
import { DonationForm } from "@/components/donation-form";
export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const { campaign: c, media, configured } = await getPublicCampaign();
  const title = c.og_title || c.name,
    description = c.og_description || c.summary;
  const photo =
    media.find(
      (m) => m.is_cover && m.kind === "image" && m.purpose === "gallery",
    ) || media.find((m) => m.kind === "image" && m.purpose === "gallery");
  const images = photo
    ? [{ url: `/api/media/${photo.id}`, alt: photo.alt || c.name }]
    : undefined;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: "/" },
    robots: configured ? undefined : { index: false, follow: true },
    openGraph: {
      title,
      description,
      type: "website",
      locale: "pt_BR",
      url: "/",
      siteName: c.name,
      images,
    },
    twitter: {
      card: photo ? "summary_large_image" : "summary",
      title,
      description,
      images: photo ? [`/api/media/${photo.id}`] : undefined,
    },
    verification: { google: process.env.GOOGLE_SITE_VERIFICATION },
  };
}
export default async function Home() {
  const {
    campaign: c,
    totals,
    media,
    updates,
    expenses,
    supporters,
    copy,
    configured,
    unavailable,
  } = await getPublicCampaign();
  const photos = media.filter(
    (m) => m.kind === "image" && m.purpose === "gallery",
  );
  const cover = photos.find((m) => m.is_cover) || photos[0];
  const paymentReady = Boolean(
    (process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_SECRET_KEY) &&
    process.env.NEXT_PUBLIC_SITE_URL?.startsWith("https://") &&
    process.env.MERCADOPAGO_ACCESS_TOKEN &&
    process.env.MERCADOPAGO_COLLECTOR_ID &&
    process.env.MERCADOPAGO_WEBHOOK_SECRET &&
    ["test", "production"].includes(process.env.MERCADOPAGO_ENVIRONMENT || ""),
  );
  const canDonate = configured && c.status === "active" && paymentReady;
  const documents = media.filter((m) => m.purpose === "document" && m.redacted);
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "";
  return (
    <>
      <SiteHeader name={c.name} />
      <main id="conteudo">
        {process.env.MERCADOPAGO_ENVIRONMENT === "test" && (
          <p
            role="status"
            className="bg-[#f8e8c7] px-6 py-3 text-center text-xs font-medium text-[#705228]"
          >
            Ambiente de testes — não faça doações reais. Pagamentos de teste não
            entram na arrecadação pública.
          </p>
        )}
        <section className="container-shell pb-14 pt-10 md:pb-20 md:pt-16">
          <div className="grid items-center gap-10 lg:grid-cols-[1.04fr_1fr] lg:gap-20">
            <div className="pb-2">
              <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-[#d9e2cf] bg-[#f0f3e9] px-3.5 py-2 text-[10px] font-semibold uppercase tracking-[.12em]">
                <span className="size-1.5 rounded-full bg-[#77965d]" /> Pequenos
                gestos. Muito cuidado.
              </div>
              <h1 className="display max-w-[620px] text-[clamp(46px,5.5vw,74px)]">
                {c.hero_title}
              </h1>
              {c.animal_name && (
                <p className="mt-5 text-sm font-semibold text-[#63804e]">
                  Juntos pelo tratamento de {c.animal_name}.
                </p>
              )}
              <p className="mt-6 max-w-[420px] text-[15px] leading-[1.85] text-muted-foreground">
                {c.summary}
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="#doar" className="button button-primary">
                  <Heart size={16} strokeWidth={1.8} /> Ajudar com uma doação{" "}
                  <ArrowUpRight size={16} />
                </Link>
                <Link href="#historia" className="button button-ghost">
                  Conhecer a história <ArrowDown size={15} />
                </Link>
              </div>
              <div className="mt-8 flex items-start gap-2.5 text-[11px] leading-5 text-muted-foreground">
                <ShieldCheck
                  className="mt-0.5 shrink-0 text-[#688156]"
                  size={16}
                />
                <span>
                  Doações pelo Mercado Pago.
                  <br className="sm:hidden" /> Prestação de contas aberta a
                  todos.
                </span>
              </div>
            </div>
            <div className="relative mx-auto w-full max-w-[490px] pb-7">
              <div className="hero-surface aspect-[.93]">
                {cover ? (
                  <Image
                    src={`/api/media/${cover.id}`}
                    alt={
                      cover.alt ||
                      `Fotografia de ${c.animal_name || "campanha"}`
                    }
                    fill
                    unoptimized
                    priority
                    sizes="(max-width:1024px) 90vw,490px"
                    className="z-[1] object-cover"
                  />
                ) : (
                  <div className="absolute inset-0 z-[1] flex flex-col items-center justify-center px-10 pb-8 text-center">
                    <div className="relative mb-8 flex size-32 rotate-[-12deg] items-center justify-center rounded-[40%] bg-[#d7e1c9]">
                      <PawPrint
                        size={68}
                        strokeWidth={1.15}
                        className="text-[#6f8858]"
                      />
                      <Heart
                        size={28}
                        strokeWidth={1.4}
                        className="absolute -right-2 top-0 rotate-12 fill-[#e9a184] text-[#e9a184]"
                      />
                    </div>
                    <p className="font-display text-[29px] leading-tight tracking-tight text-[#526849]">
                      Toda história merece
                      <br />
                      uma nova chance.
                    </p>
                    <p className="mt-5 max-w-52 text-[11px] leading-5 text-[#5d6d56]">
                      A fotografia real será publicada pela responsável pela
                      campanha.
                    </p>
                  </div>
                )}
              </div>
              <div className="absolute -right-2 top-9 z-[2] flex size-[76px] rotate-12 flex-col items-center justify-center rounded-full border-[5px] border-background bg-[#f1bb9f] text-[#714735] md:-right-5">
                <Heart size={23} strokeWidth={1.5} />
                <span className="mt-1 text-[8px] font-bold uppercase tracking-wide">
                  Com carinho
                </span>
              </div>
              <div className="absolute bottom-0 left-4 right-4 z-[2] flex items-center gap-4 rounded-2xl border border-[#e3e8da] bg-white p-5 shadow-[0_8px_30px_#2d4b2f0b] md:left-6 md:right-6">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#f0f3e8]">
                  <Leaf
                    size={21}
                    strokeWidth={1.5}
                    className="text-[#688156]"
                  />
                </span>
                <div>
                  <p className="text-[13px] font-semibold">
                    Uma rede de cuidado, de verdade.
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Cada gesto ajuda a escrever o próximo capítulo.
                  </p>
                </div>
              </div>
            </div>
          </div>
          <div className="mt-12 grid gap-6 rounded-2xl border border-[#dce3d3] bg-[#f2f4ec] p-6 sm:p-8 lg:mt-16 lg:grid-cols-[1fr_1.15fr_auto] lg:items-center lg:gap-12">
            <div>
              <p className="eyebrow mb-2 text-[#5b6e4d]">
                Nossa corrente de cuidado
              </p>
              {configured ? (
                <>
                  <p className="text-[32px] font-semibold leading-tight tracking-tight">
                    {formatMoney(totals.raised_cents)}{" "}
                    <span className="text-xs font-normal tracking-normal text-muted-foreground">
                      arrecadados
                    </span>
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Pagamentos confirmados, descontados os reembolsos.
                  </p>
                </>
              ) : (
                <>
                  <p className="text-lg font-semibold">
                    {unavailable
                      ? "Dados temporariamente indisponíveis"
                      : "A campanha está sendo preparada"}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {unavailable
                      ? "Tente novamente em instantes."
                      : "Os valores aparecerão após a publicação dos dados reais."}
                  </p>
                </>
              )}
            </div>
            <div>
              <div className="mb-3 flex justify-between text-xs">
                <span>
                  {c.goal_cents
                    ? `Meta: ${formatMoney(c.goal_cents)}`
                    : "Meta aguardando publicação"}
                </span>
                {c.goal_cents > 0 && (
                  <strong>
                    {progressPercent(totals.raised_cents, c.goal_cents).toFixed(
                      0,
                    )}
                    %
                  </strong>
                )}
              </div>
              <Progress total={totals.raised_cents} goal={c.goal_cents} />
              <p className="mt-3 text-[11px] text-muted-foreground">
                {c.goal_cents
                  ? `${formatMoney(Math.max(0, c.goal_cents - totals.raised_cents))} para alcançar a meta`
                  : "Transparência em cada etapa."}
                {c.show_donor_count &&
                  ` · ${totals.donation_count} contribuições confirmadas`}
              </p>
            </div>
            <Link
              href="/transparencia"
              className="flex items-center gap-2 text-xs font-semibold"
            >
              Ver prestação de contas <ArrowRight size={15} />
            </Link>
          </div>
        </section>
        <section id="historia" className="section-space border-t border-border">
          <div className="container-shell grid gap-10 lg:grid-cols-[.7fr_1fr] lg:gap-28">
            <div>
              <p className="eyebrow mb-5 text-[#63784e]">
                01 / Uma vida, uma história
              </p>
              <h2 className="section-title">
                {copy.story_title || (
                  <>
                    Por trás de cada
                    <br />
                    patinha, um mundo
                    <br />
                    <span className="italic text-[#7a8f61]">de afeto.</span>
                  </>
                )}
              </h2>
              <p className="mt-6 max-w-72 text-sm leading-7 text-muted-foreground">
                {copy.story_intro ||
                  "Conhecer a história é o primeiro passo para fazer parte dela."}
              </p>
              <a
                href="#galeria"
                className="mt-7 inline-flex items-center gap-2 text-xs font-semibold"
              >
                Ver os momentos <ArrowUpRight size={15} />
              </a>
            </div>
            <div>
              <div className="mb-6 flex size-12 items-center justify-center rounded-2xl bg-[#f5e5da]">
                <HandHeart
                  size={25}
                  strokeWidth={1.5}
                  className="text-[#b57557]"
                />
              </div>
              {c.story ? (
                <p className="prose-content text-[15px]">{c.story}</p>
              ) : (
                <div className="prose-content">
                  <p className="text-lg text-foreground">
                    Esta história será contada por quem a vive.
                  </p>
                  <p className="mt-4 text-sm">
                    A responsável está preparando o relato, as informações sobre
                    o tratamento e os registros autorizados. Eles serão
                    publicados neste espaço.
                  </p>
                </div>
              )}
              {c.treatment_status && (
                <div className="mt-6 rounded-2xl bg-[#edf1e6] p-5">
                  <p className="mb-2 flex items-center gap-2 text-xs font-semibold">
                    <Stethoscope size={16} /> Momento atual do tratamento
                  </p>
                  <p className="prose-content text-sm">{c.treatment_status}</p>
                </div>
              )}
              {c.guardian_name && (
                <div className="mt-8 border-t border-border pt-5">
                  <p className="text-sm font-semibold">{c.guardian_name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Responsável pela campanha
                  </p>
                  {c.guardian_bio && (
                    <p className="prose-content mt-4 text-sm">
                      {c.guardian_bio}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
        <section id="galeria" className="container-shell pb-20">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
            <div>
              <p className="eyebrow mb-4 text-[#63784e]">
                Registros de uma vida
              </p>
              <h2 className="section-title">
                {copy.gallery_title || (
                  <>
                    Pequenos momentos.
                    <br className="sm:hidden" /> Grandes motivos.
                  </>
                )}
              </h2>
            </div>
            <p className="max-w-60 text-xs leading-6 text-muted-foreground">
              {copy.gallery_intro ||
                "Fotografias reais, compartilhadas com cuidado e autorização."}
            </p>
          </div>
          <Gallery media={photos} />
        </section>
        <section id="doar" className="section-space bg-[#eaf0e2]">
          <div className="container-shell grid items-start gap-12 lg:grid-cols-[1fr_1fr] lg:gap-24">
            <div className="lg:sticky lg:top-32">
              <p className="eyebrow mb-5 text-[#526a43]">
                02 / Faça parte desse cuidado
              </p>
              <h2 className="section-title max-w-md">
                {copy.donation_title || (
                  <>
                    O tamanho do gesto
                    <br />é você quem escolhe.
                    <br />
                    <span className="italic text-[#7b8f66]">
                      O carinho é imenso.
                    </span>
                  </>
                )}
              </h2>
              <p className="mt-6 max-w-96 text-sm leading-7 text-muted-foreground">
                {copy.donation_intro ||
                  "Escolha um valor que faça sentido para você. A contribuição segue diretamente para a conta da responsável autorizada no Mercado Pago."}
              </p>
              <div className="mt-9 space-y-6">
                {[
                  [
                    Heart,
                    "Doe do seu jeito",
                    "Pix ou pagamento no ambiente do Mercado Pago.",
                  ],
                  [
                    ShieldCheck,
                    "Acompanhe com clareza",
                    "Só pagamentos confirmados entram na arrecadação.",
                  ],
                  [
                    FileText,
                    "Veja o destino dos recursos",
                    "Custos, despesas e documentos publicados em um só lugar.",
                  ],
                ].map(([Icon, title, text], i) => {
                  const I = Icon as typeof Heart;
                  return (
                    <div key={i} className="flex gap-4">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[#d1ddc7]">
                        <I size={18} strokeWidth={1.5} />
                      </span>
                      <div>
                        <h3 className="text-sm font-semibold">
                          {String(title)}
                        </h3>
                        <p className="mt-1 text-xs leading-6 text-muted-foreground">
                          {String(text)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <DonationForm
              campaignId={c.id}
              available={canDonate}
              pixEnabled={process.env.MERCADOPAGO_PIX_ENABLED === "true"}
              status={c.status}
            />
          </div>
        </section>
        {supporters.length > 0 && (
          <section
            className="container-shell py-12"
            aria-label="Apoiadores que autorizaram divulgação"
          >
            <p className="eyebrow mb-5 text-[#63784e]">
              Pessoas que fazem parte deste cuidado
            </p>
            <div className="flex flex-wrap gap-3">
              {supporters.map((supporter, index) => (
                <div
                  key={index}
                  className="flex items-center gap-2 rounded-full border border-border bg-white px-4 py-3 text-xs"
                >
                  <Heart size={13} className="text-[#c78b6f]" />
                  <span>
                    {supporter.display_name || "Contribuição anônima"}
                  </span>
                  {supporter.amount_cents !== null && (
                    <strong>{formatMoney(supporter.amount_cents)}</strong>
                  )}
                </div>
              ))}
            </div>
            <p className="mt-4 text-[11px] text-muted-foreground">
              Somente contribuições confirmadas com autorização de divulgação.
              Nome e valor respeitam as escolhas individuais de cada pessoa.
            </p>
          </section>
        )}
        <section id="atualizacoes" className="section-space">
          <div className="container-shell grid gap-10 lg:grid-cols-[.7fr_1fr] lg:gap-28">
            <div>
              <p className="eyebrow mb-5 text-[#63784e]">
                03 / Um passo de cada vez
              </p>
              <h2 className="section-title">
                {copy.updates_title || "Diário de cuidado."}
              </h2>
              <p className="mt-5 max-w-72 text-sm leading-7 text-muted-foreground">
                {copy.updates_intro ||
                  "Consultas, tratamento e notícias. Acompanhe os próximos capítulos com a gente."}
              </p>
            </div>
            <div className="space-y-8">
              {updates.length ? (
                updates.map((u) => (
                  <article
                    key={u.id}
                    className="relative border-l border-[#d6dfcd] pb-2 pl-7"
                  >
                    <span className="absolute -left-[5px] top-1 size-2.5 rounded-full bg-[#83986c]" />
                    <time
                      className="text-[11px] text-muted-foreground"
                      dateTime={u.published_at}
                    >
                      {formatDate(u.published_at)}
                    </time>
                    <h3 className="mb-3 mt-2 text-xl font-semibold tracking-tight">
                      {u.title}
                    </h3>
                    <p className="prose-content text-sm">{u.body}</p>
                    {u.media_id && photos.some((p) => p.id === u.media_id) && (
                      <div className="relative mt-5 aspect-video overflow-hidden rounded-2xl">
                        <Image
                          src={`/api/media/${u.media_id}`}
                          alt={u.title}
                          fill
                          unoptimized
                          sizes="(max-width:1024px) 90vw,50vw"
                          className="object-cover"
                        />
                      </div>
                    )}
                  </article>
                ))
              ) : (
                <div className="rounded-2xl border border-border p-7">
                  <CalendarDays
                    size={25}
                    strokeWidth={1.4}
                    className="mb-5 text-[#879a70]"
                  />
                  <h3 className="text-base font-medium">
                    O primeiro capítulo vem em breve.
                  </h3>
                  <p className="mt-3 text-sm leading-7 text-muted-foreground">
                    As atualizações serão publicadas pela responsável, com data
                    e informações sobre cada etapa do tratamento.
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>
        <section className="border-y border-border bg-white py-16">
          <div className="container-shell">
            <div className="flex flex-col justify-between gap-8 md:flex-row md:items-end">
              <div>
                <p className="eyebrow mb-4 text-[#63784e]">
                  Cuidado também é transparência
                </p>
                <h2 className="section-title">
                  {copy.transparency_title || "Sua confiança merece clareza."}
                </h2>
              </div>
              <Link
                href="/transparencia"
                className="button button-outline self-start"
              >
                Ver todos os detalhes <ArrowUpRight size={16} />
              </Link>
            </div>
            <div className="mt-9 grid gap-8 md:grid-cols-3">
              <div className="border-t border-border pt-6">
                <span className="text-xs text-[#65794e]">01</span>
                <h3 className="mb-3 mt-3 text-base font-semibold">
                  Para onde vai a ajuda
                </h3>
                <p className="text-sm leading-7 text-muted-foreground">
                  {c.funds_usage ||
                    "O detalhamento dos custos do tratamento será publicado antes da abertura das doações."}
                </p>
                {c.costs?.length > 0 && (
                  <p className="mt-4 text-xs font-medium">
                    {c.costs.length} categorias de custos detalhadas
                  </p>
                )}
              </div>
              <div className="border-t border-border pt-6">
                <span className="text-xs text-[#65794e]">02</span>
                <h3 className="mb-3 mt-3 text-base font-semibold">
                  Registros e documentos
                </h3>
                <p className="text-sm leading-7 text-muted-foreground">
                  Documentos autorizados e comprovantes de despesas, com os
                  dados pessoais desnecessários ocultados.
                </p>
                <p className="mt-4 text-xs font-medium">
                  {documents.length
                    ? `${documents.length} documentos publicados`
                    : "Aguardando documentos autorizados"}
                </p>
              </div>
              <div className="border-t border-border pt-6">
                <span className="text-xs text-[#65794e]">03</span>
                <h3 className="mb-3 mt-3 text-base font-semibold">
                  Contas sempre acessíveis
                </h3>
                <p className="text-sm leading-7 text-muted-foreground">
                  Acompanhe as despesas divulgadas, os reembolsos e as taxas
                  informadas pelo processador.
                </p>
                <p className="mt-4 text-xs font-medium">
                  {expenses.length
                    ? `${expenses.length} despesas publicadas`
                    : "Nenhuma despesa publicada até o momento"}
                </p>
              </div>
            </div>
          </div>
        </section>
        <section className="section-space">
          <div className="container-shell">
            <div className="soft-grid relative overflow-hidden rounded-[30px] bg-[#f2e9df] p-8 md:p-14">
              <Sparkles
                className="absolute right-7 top-8 text-[#c59b7a]"
                strokeWidth={1}
                size={32}
              />
              <p className="eyebrow mb-4 text-[#825a3f]">
                O carinho pode ir mais longe
              </p>
              <h2 className="section-title max-w-xl">
                {copy.share_title || (
                  <>
                    Compartilhar também
                    <br />é um jeito de ajudar.
                  </>
                )}
              </h2>
              <p className="mb-7 mt-5 max-w-md text-sm leading-7 text-[#7b756b]">
                {copy.share_intro ||
                  "Talvez alguém na sua rede possa fazer parte desta história. Leve essa corrente de cuidado para mais pessoas."}
              </p>
              <Share title={c.og_title || c.name} url={siteUrl} />
            </div>
          </div>
        </section>
        {configured && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: JSON.stringify({
                "@context": "https://schema.org",
                "@type": "WebPage",
                name: c.name,
                description: c.summary,
                url: siteUrl || undefined,
                inLanguage: "pt-BR",
              }).replace(/</g, "\\u003c"),
            }}
          />
        )}
      </main>
      <SiteFooter
        name={c.name}
        email={c.contact_email}
        socialLinks={c.social_links}
      />
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur md:hidden">
        <Link href="#doar" className="button button-primary w-full">
          <Heart size={16} /> Quero ajudar <ArrowUpRight size={16} />
        </Link>
      </div>
    </>
  );
}
