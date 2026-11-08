import Link from "next/link";
import { ArrowUpRight, Heart, Menu, PawPrint } from "lucide-react";
export function SiteHeader({
  name = "Patinhas de Esperança",
}: {
  name?: string;
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#e7e9df] bg-[#fbfaf7]/95 backdrop-blur-md">
      <div className="container-shell flex h-[86px] items-center justify-between gap-4">
        <Link
          href="/"
          aria-label={`${name} — início`}
          className="flex items-center gap-2.5 no-underline"
        >
          <span className="flex size-10 items-center justify-center rounded-full bg-[#e5eddd]">
            <PawPrint size={22} strokeWidth={1.7} />
          </span>
          <span className="max-w-44 text-[14px] font-semibold leading-tight tracking-tight">
            {name}
          </span>
        </Link>
        <nav
          aria-label="Principal"
          className="hidden items-center gap-8 text-[12px] font-medium md:flex"
        >
          <Link href="/#historia">A história</Link>
          <Link href="/#atualizacoes">Diário de cuidado</Link>
          <Link href="/transparencia">
            Transparência <ArrowUpRight className="inline" size={13} />
          </Link>
        </nav>
        <Link
          href="/#doar"
          className="button button-primary hidden sm:inline-flex"
        >
          <Heart size={15} /> Quero ajudar
        </Link>
        <details className="relative sm:hidden">
          <summary
            aria-label="Abrir navegação"
            className="list-none rounded-full border border-border p-3"
          >
            <Menu size={19} />
          </summary>
          <nav
            aria-label="Navegação móvel"
            className="absolute right-0 top-14 flex w-60 flex-col gap-5 rounded-2xl border border-border bg-background p-6 shadow-lg"
          >
            <Link href="/#historia">A história</Link>
            <Link href="/#atualizacoes">Diário de cuidado</Link>
            <Link href="/transparencia">Transparência</Link>
            <Link href="/#doar">Quero ajudar</Link>
          </nav>
        </details>
      </div>
    </header>
  );
}
export function SiteFooter({
  name = "Patinhas de Esperança",
  email,
  socialLinks = {},
}: {
  name?: string;
  email?: string;
  socialLinks?: { instagram?: string; tiktok?: string; whatsapp?: string };
}) {
  return (
    <footer className="border-t border-border py-10">
      <div className="container-shell flex flex-col justify-between gap-7 md:flex-row">
        <div>
          <Link
            href="/"
            className="flex items-center gap-2 text-sm font-semibold"
          >
            <PawPrint size={20} />
            {name}
          </Link>
          <p className="mt-3 max-w-80 text-xs leading-relaxed text-muted-foreground">
            Cuidado que se compartilha. Uma campanha independente de apoio ao
            tratamento veterinário.
          </p>
        </div>
        <nav
          aria-label="Rodapé"
          className="flex flex-wrap gap-x-7 gap-y-4 text-xs text-muted-foreground"
        >
          <Link href="/transparencia">Transparência</Link>
          <Link href="/privacidade">Privacidade</Link>
          {email && <a href={`mailto:${email}`}>Fale com a responsável</a>}
          <Link href="/admin">Área administrativa</Link>
          {Object.entries(socialLinks)
            .filter(([, url]) => url?.startsWith("https://"))
            .map(([network, url]) => (
              <a
                key={network}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {
                  {
                    instagram: "Instagram",
                    tiktok: "TikTok",
                    whatsapp: "WhatsApp",
                  }[network as "instagram" | "tiktok" | "whatsapp"]
                }
              </a>
            ))}
        </nav>
      </div>
    </footer>
  );
}
