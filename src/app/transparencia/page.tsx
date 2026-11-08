import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, FileText, ShieldCheck } from "lucide-react";
import { SiteHeader, SiteFooter } from "@/components/site-header";
import { Progress } from "@/components/progress";
import { getPublicCampaign } from "@/lib/public-data";
import { formatDate, formatMoney } from "@/lib/utils";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Transparência",
  description:
    "Arrecadação confirmada, custos do tratamento, taxas, despesas e documentos autorizados.",
  alternates: { canonical: "/transparencia" },
};
export default async function Transparencia() {
  const {
    campaign: c,
    totals: t,
    media,
    expenses,
    configured,
    unavailable,
  } = await getPublicCampaign();
  const docs = media.filter((m) => m.purpose === "document" && m.redacted);
  const paid = expenses
    .filter((e) => e.paid_at)
    .reduce((sum, e) => sum + e.amount_cents, 0);
  return (
    <>
      <SiteHeader name={c.name} />
      <main id="conteudo" className="article-page">
        <Link
          href="/"
          className="mb-8 inline-flex items-center gap-2 text-xs text-muted-foreground"
        >
          <ArrowLeft size={14} /> Voltar à campanha
        </Link>
        <p className="eyebrow mb-5 text-[#5f744a]">Cuidado de forma aberta</p>
        <h1>
          Sua confiança
          <br />
          merece clareza.
        </h1>
        <p>
          Este espaço reúne o destino dos recursos, os pagamentos confirmados e
          os documentos publicados pela responsável.
        </p>
        {!configured ? (
          <div
            role="status"
            className="my-8 rounded-2xl border border-border bg-secondary p-6"
          >
            <h2 className="!mt-0">
              {unavailable
                ? "Informações indisponíveis no momento"
                : "Informações em preparação"}
            </h2>
            <p>
              {unavailable
                ? "Não foi possível consultar o banco de dados. Os valores não serão substituídos por números estimados. Tente novamente em instantes."
                : "A campanha ainda não foi publicada. A responsável deve preencher seus dados, a meta, os custos e as políticas antes de abrir as doações."}
            </p>
          </div>
        ) : (
          <>
            <div className="my-8 grid grid-cols-2 gap-4">
              <Metric
                label="Arrecadação confirmada após reembolsos"
                value={t.raised_cents}
              />
              <Metric label="Meta do tratamento" value={c.goal_cents} />
              <Metric
                label="Reembolsos identificados"
                value={t.refunded_cents}
              />
              <Metric
                label="Taxas informadas pelo processador"
                value={t.fee_cents}
              />
            </div>
            <Progress total={t.raised_cents} goal={c.goal_cents} />
            <p className="mt-3 text-xs">
              {formatMoney(Math.max(0, c.goal_cents - t.raised_cents))} para
              alcançar a meta.
              {c.show_donor_count &&
                ` ${t.donation_count} contribuições confirmadas.`}
            </p>
            <div className="mt-6 rounded-2xl bg-secondary p-5">
              <p className="flex items-center gap-2 text-sm font-medium">
                <ShieldCheck size={18} /> Como o total é calculado
              </p>
              <p className="mt-2 text-xs">
                Somamos os pagamentos aprovados consultados no Mercado Pago,
                descontando reembolsos. Pagamentos pendentes, recusados,
                cancelados e contestados não compõem a arrecadação. Taxas são
                apresentadas separadamente. O total não pode ser editado
                manualmente.
              </p>
            </div>
          </>
        )}
        <h2>Destinação dos recursos</h2>
        <p className="whitespace-pre-line">
          {c.funds_usage ||
            "O destino dos recursos será informado pela responsável antes da abertura da campanha."}
        </p>
        <h2>Custos previstos do tratamento</h2>
        {c.costs.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                Orçamento previsto por categoria
              </caption>
              <thead>
                <tr className="border-b border-border">
                  <th className="py-3 font-medium">Categoria</th>
                  <th className="py-3 text-right font-medium">Previsão</th>
                </tr>
              </thead>
              <tbody>
                {c.costs.map((cost) => (
                  <tr key={cost.id} className="border-b border-border">
                    <td className="py-4 pr-4">{cost.label}</td>
                    <td className="whitespace-nowrap py-4 text-right">
                      {formatMoney(cost.amount_cents)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th className="py-4">Total previsto</th>
                  <td className="py-4 text-right font-semibold">
                    {formatMoney(
                      c.costs.reduce((sum, cost) => sum + cost.amount_cents, 0),
                    )}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <p>Nenhum orçamento foi publicado ainda.</p>
        )}
        <h2>Despesas publicadas</h2>
        {expenses.length ? (
          <>
            <div className="space-y-3">
              {expenses.map((expense) => (
                <article
                  key={expense.id}
                  className="rounded-xl border border-border p-5"
                >
                  <div className="flex flex-wrap justify-between gap-2">
                    <h3 className="font-medium">{expense.title}</h3>
                    <strong>{formatMoney(expense.amount_cents)}</strong>
                  </div>
                  <p className="mt-2 text-xs">
                    {expense.category} ·{" "}
                    {expense.paid_at
                      ? `Pagamento registrado em ${formatDate(expense.paid_at)}`
                      : "Despesa prevista; sem pagamento registrado"}
                  </p>
                  {expense.expense_documents
                    ?.filter((d) => docs.some((m) => m.id === d.media_id))
                    .map((d) => (
                      <a
                        key={d.media_id}
                        href={`/api/media/${d.media_id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 inline-flex items-center gap-2 text-xs underline underline-offset-4"
                      >
                        <FileText size={14} /> Ver comprovante autorizado{" "}
                        <ArrowUpRight size={12} />
                      </a>
                    ))}
                </article>
              ))}
            </div>
            <p className="mt-4 text-sm">
              Total de despesas com pagamento registrado:{" "}
              <strong>{formatMoney(paid)}</strong>. Os comprovantes disponíveis
              estão vinculados a cada despesa.
            </p>
          </>
        ) : (
          <p>Nenhuma despesa foi publicada até o momento.</p>
        )}
        <h2>Documentos autorizados</h2>
        {docs.length ? (
          <div className="space-y-3">
            {docs.map((doc) => (
              <a
                key={doc.id}
                href={`/api/media/${doc.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-3 rounded-xl border border-border p-4 text-sm"
              >
                <span className="flex items-center gap-3">
                  <FileText size={18} />
                  {doc.caption || "Documento da campanha"}
                </span>
                <ArrowUpRight size={16} />
              </a>
            ))}
          </div>
        ) : (
          <p>
            Nenhum documento foi publicado. A disponibilização depende de
            autorização e ocultação dos dados pessoais desnecessários.
          </p>
        )}
        <h2>Responsável pelo recebimento</h2>
        <p>{c.guardian_name || "Identificação aguardando publicação."}</p>
        {c.guardian_bio && (
          <p className="mt-3 whitespace-pre-line">{c.guardian_bio}</p>
        )}
        {c.contact_email && (
          <p className="mt-3">
            Contato:{" "}
            <a className="text-link" href={`mailto:${c.contact_email}`}>
              {c.contact_email}
            </a>
          </p>
        )}
        <p className="mt-3">
          Os pagamentos são processados pela conta Mercado Pago da pessoa ou
          entidade autorizada a receber a campanha. Não há repasse financeiro
          automático para terceiros por este site.
        </p>
        <h2>Taxas e saldo</h2>
        <p className="whitespace-pre-line">
          {c.processor_fee_note ||
            "As taxas dependem do método de pagamento, do prazo de recebimento e das condições da conta no Mercado Pago. As condições específicas serão publicadas pela responsável."}
        </p>
        <p className="mt-3">
          O saldo bancário disponível pode diferir da arrecadação por taxas,
          prazos de liberação, reservas e despesas. Este site não apresenta o
          total arrecadado como saldo bancário.
        </p>
        <h2>Recursos excedentes e encerramento</h2>
        <p className="whitespace-pre-line">
          {c.surplus_policy ||
            "O procedimento para eventual excedente ou encerramento será informado antes da abertura das doações."}
        </p>
        <h2>Natureza da campanha</h2>
        <p>
          Esta é uma campanha independente de apoio veterinário. Sua
          apresentação não constitui certificação de entidade beneficente nem
          promessa de benefício ou dedução fiscal.
        </p>
        <div className="mt-10">
          <Link href="/#doar" className="button button-primary">
            Ajudar com uma doação <ArrowUpRight size={16} />
          </Link>
        </div>
      </main>
      <SiteFooter name={c.name} email={c.contact_email} />
    </>
  );
}
function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-border bg-white p-5">
      <p className="!text-[11px] !leading-5">{label}</p>
      <strong className="mt-3 block text-xl tracking-tight sm:text-2xl">
        {formatMoney(value)}
      </strong>
    </div>
  );
}
