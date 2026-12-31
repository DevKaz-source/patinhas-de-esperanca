"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Check,
  FileText,
  Heart,
  ImagePlus,
  LayoutDashboard,
  LogOut,
  Plus,
  Settings2,
  Trash2,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { SiteCopyForm } from "./site-copy-form";
import { formatMoney, formatDate } from "@/lib/utils";
import type {
  AdminCampaign,
  AdminDonation,
  AdminExpense,
  AdminMedia,
  AdminSnapshot,
  AdminUpdate,
} from "@/lib/admin/types";

type Tab =
  "overview" | "campaign" | "media" | "updates" | "expenses" | "donations";
type Refresh = () => Promise<void>;
async function api(path: string, body?: unknown, method = "POST") {
  const response = await fetch(path, {
    method,
    headers:
      body instanceof FormData
        ? undefined
        : { "Content-Type": "application/json" },
    body:
      body === undefined
        ? undefined
        : body instanceof FormData
          ? body
          : JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error ?? "A operação não foi concluída.");
  return data;
}
async function operation(
  action: () => Promise<unknown>,
  message = "Alterações salvas.",
) {
  try {
    await action();
    toast.success(message);
    return true;
  } catch (error) {
    toast.error(
      error instanceof Error ? error.message : "Não foi possível concluir.",
    );
    return false;
  }
}
function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label className="grid gap-2 text-sm font-medium text-[#33483a]">
      <span>{label}</span>
      {children}
      {hint && (
        <span className="text-xs font-normal leading-5 text-stone-500">
          {hint}
        </span>
      )}
    </label>
  );
}
function CheckField({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-3 text-sm leading-6">
      <input
        className="mt-1 size-4 accent-[#476c56]"
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}
function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-[#ccd6c9] bg-[#f9faf6] p-8 text-center text-sm leading-7 text-stone-600">
      {children}
    </div>
  );
}
function SectionTitle({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="mb-8">
      <p className="text-xs font-semibold uppercase tracking-[.16em] text-[#596b55]">
        {eyebrow}
      </p>
      <h2 className="mt-2 text-3xl font-semibold tracking-tight text-[#263e31]">
        {title}
      </h2>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-stone-600">
        {description}
      </p>
    </div>
  );
}

export function AdminPanel({
  initial,
  email,
}: {
  initial: AdminSnapshot;
  email: string;
}) {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState(initial);
  const [tab, setTab] = useState<Tab>("overview");
  const refresh = async () => {
    const result = await api("/api/admin/overview", undefined, "GET");
    setSnapshot(result);
    router.refresh();
  };
  const links: [Tab, string, typeof Heart][] = [
    ["overview", "Visão geral", LayoutDashboard],
    ["campaign", "Campanha", Settings2],
    ["media", "Fotos e documentos", ImagePlus],
    ["updates", "Atualizações", FileText],
    ["expenses", "Despesas", Wallet],
    ...(snapshot.role === "owner"
      ? [["donations", "Doações", Heart] as [Tab, string, typeof Heart]]
      : []),
  ];
  return (
    <div className="min-h-screen bg-[#f6f7f2] text-[#263e31]">
      <header className="border-b border-[#e0e5dc] bg-white px-5 py-5 md:px-9">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3 font-semibold">
            <span className="grid size-10 place-items-center rounded-xl bg-[#eaf0e6]">
              <Heart size={20} />
            </span>
            {snapshot.campaign?.name ?? "Patinhas de Esperança"}
            <span className="rounded-full bg-[#f1f3ed] px-3 py-1 text-[10px] uppercase tracking-wider">
              Painel
            </span>
          </Link>
          <div className="flex items-center gap-4 text-xs">
            <span className="hidden text-stone-500 sm:block">
              {email} · {snapshot.role === "owner" ? "Responsável" : "Editor"}
            </span>
            <button
              className="flex min-h-11 items-center gap-2"
              onClick={() =>
                void operation(async () => {
                  await api("/api/admin/logout");
                  router.replace("/admin/login");
                  router.refresh();
                }, "Você saiu da conta.")
              }
            >
              <LogOut size={16} />
              Sair
            </button>
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-[1440px] md:grid-cols-[230px_1fr]">
        <nav
          aria-label="Administração"
          className="flex gap-2 overflow-x-auto border-b border-[#e0e5dc] p-4 md:flex-col md:border-b-0 md:border-r md:p-6"
        >
          {links.map(([id, label, Icon]) => (
            <button
              key={id}
              aria-current={tab === id ? "page" : undefined}
              onClick={() => setTab(id)}
              className={`flex min-h-12 shrink-0 items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-medium transition ${tab === id ? "bg-[#dfe9da] text-[#2e503a]" : "text-[#677364] hover:bg-white"}`}
            >
              <Icon size={18} />
              {label}
            </button>
          ))}
          <Link
            href="/"
            className="mt-2 flex min-h-12 shrink-0 items-center px-4 text-xs text-[#66785e] md:mt-8"
          >
            Abrir campanha ↗
          </Link>
        </nav>
        <main id="conteudo" className="min-w-0 px-5 py-8 md:p-9 lg:p-12">
          {!snapshot.campaign ? (
            <Empty>
              A campanha inicial não foi encontrada. Aplique as migrations do
              banco de dados.
            </Empty>
          ) : (
            <>
              {tab === "overview" && <Overview snapshot={snapshot} />}{" "}
              {tab === "campaign" && (
                <>
                  <CampaignForm
                    campaign={snapshot.campaign}
                    refresh={refresh}
                  />
                  {snapshot.role === "owner" && <SiteCopyForm />}
                </>
              )}{" "}
              {tab === "media" && (
                <MediaManager
                  campaignId={snapshot.campaign.id}
                  media={snapshot.media}
                  refresh={refresh}
                />
              )}{" "}
              {tab === "updates" && (
                <UpdatesManager
                  campaignId={snapshot.campaign.id}
                  updates={snapshot.updates}
                  media={snapshot.media}
                  refresh={refresh}
                />
              )}{" "}
              {tab === "expenses" && (
                <ExpensesManager
                  campaignId={snapshot.campaign.id}
                  expenses={snapshot.expenses}
                  media={snapshot.media}
                  refresh={refresh}
                />
              )}{" "}
              {tab === "donations" && snapshot.role === "owner" && (
                <DonationsManager refresh={refresh} />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
function Overview({ snapshot }: { snapshot: AdminSnapshot }) {
  const { totals, campaign, dashboard } = snapshot;
  const percent = campaign?.goal_cents
    ? Math.min(
        100,
        Math.round((Number(totals.raised_cents) / campaign.goal_cents) * 100),
      )
    : 0;
  const daily = dashboard.daily ?? [];
  const maximum = Math.max(1, ...daily.map((row) => Number(row.amount_cents)));
  return (
    <>
      <SectionTitle
        eyebrow="Tudo em um só lugar"
        title="Cada cuidado faz diferença."
        description="Acompanhe os valores reais confirmados pelo processador. Pagamentos de teste aparecem nas transações, mas nunca entram nos totais ou no gráfico."
      />
      <div className="mb-8 rounded-2xl border border-[#dbe3d5] bg-[#edf2e8] px-5 py-4 text-sm">
        Status da campanha:{" "}
        <strong>
          {
            {
              draft: "Rascunho",
              active: "Ativa",
              paused: "Pausada",
              closed: "Encerrada",
            }[campaign?.status ?? "draft"]
          }
        </strong>
        .{" "}
        {campaign?.status === "draft"
          ? "Preencha os dados reais, publique a capa e configure os pagamentos antes de ativar."
          : "Os totais são calculados automaticamente; não podem ser editados."}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Arrecadação confirmada", formatMoney(Number(totals.raised_cents))],
          ["Contribuições confirmadas", String(totals.donation_count)],
          ["Pagamentos pendentes", String(dashboard.pending_count)],
          ["Reembolsos", formatMoney(Number(totals.refunded_cents))],
        ].map(([label, value]) => (
          <div
            key={label}
            className="rounded-2xl border border-[#e0e5dc] bg-white p-6"
          >
            <p className="text-xs text-stone-500">{label}</p>
            <p className="mt-3 text-2xl font-semibold">{value}</p>
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <section className="rounded-2xl border border-[#e0e5dc] bg-white p-6">
          <div className="flex flex-wrap justify-between gap-3">
            <h3 className="font-semibold">Arrecadação por dia</h3>
            <span className="text-xs text-stone-500">
              Últimos 30 dias · valores após estornos
            </span>
          </div>
          {daily.length ? (
            <>
              <div
                className="mt-8 flex h-44 items-end gap-1"
                role="img"
                aria-label="Gráfico de arrecadação por data; valores disponíveis na tabela abaixo."
              >
                {daily.map((row) => (
                  <div
                    key={row.date}
                    title={`${row.date}: ${formatMoney(Number(row.amount_cents))}`}
                    className="min-w-1 flex-1 rounded-t-md bg-[#8baa79]"
                    style={{
                      height: `${Math.max(2, (Number(row.amount_cents) / maximum) * 100)}%`,
                    }}
                  />
                ))}
              </div>
              <details className="mt-5 text-xs">
                <summary className="cursor-pointer">
                  Ver valores do gráfico
                </summary>
                <div className="mt-3 max-h-48 overflow-y-auto">
                  {daily.map((row) => (
                    <p
                      key={row.date}
                      className="flex justify-between border-b py-2"
                    >
                      <span>{formatDate(row.date)}</span>
                      <span>{formatMoney(Number(row.amount_cents))}</span>
                    </p>
                  ))}
                </div>
              </details>
            </>
          ) : (
            <div className="mt-6">
              <Empty>As contribuições confirmadas aparecerão aqui.</Empty>
            </div>
          )}
        </section>
        <section className="rounded-2xl border border-[#e0e5dc] bg-white p-6">
          <h3 className="font-semibold">Caminho até a meta</h3>
          <p className="mt-6 text-4xl font-semibold">{percent}%</p>
          <progress
            aria-label="Percentual da meta"
            className="mt-4 h-2 w-full accent-[#769264]"
            value={percent}
            max={100}
          />
          <p className="mt-4 text-sm text-stone-600">
            Meta:{" "}
            {campaign?.goal_cents
              ? formatMoney(campaign.goal_cents)
              : "A definir"}
          </p>
          <p className="mt-3 text-xs leading-6 text-stone-500">
            Taxas registradas: {formatMoney(Number(totals.fee_cents))}
            <br />
            Valor líquido informado pelo provedor:{" "}
            {formatMoney(Number(totals.net_cents))}
          </p>
        </section>
      </div>
      <section className="mt-8">
        <h3 className="mb-4 font-semibold">Últimas atividades</h3>
        {snapshot.logs.length ? (
          <div className="overflow-hidden rounded-2xl border border-[#e0e5dc] bg-white">
            {snapshot.logs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap justify-between gap-2 border-b border-[#eef0e9] px-5 py-4 text-sm"
              >
                <span>
                  {log.action}{" "}
                  <span className="text-stone-500">· {log.entity_type}</span>
                </span>
                <time className="text-xs text-stone-500">
                  {formatDate(log.created_at)}
                </time>
              </div>
            ))}
          </div>
        ) : (
          <Empty>
            {snapshot.role === "editor"
              ? "A trilha de auditoria detalhada é reservada à responsável."
              : "Ainda não há atividades registradas."}
          </Empty>
        )}
      </section>
    </>
  );
}

function CampaignForm({
  campaign,
  refresh,
}: {
  campaign: AdminCampaign;
  refresh: Refresh;
}) {
  const [form, setForm] = useState<AdminCampaign>(campaign);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof AdminCampaign>(
    key: K,
    value: AdminCampaign[K],
  ) => setForm((prev) => ({ ...prev, [key]: value }));
  const textFields: [keyof AdminCampaign, string, number?][] = [
    ["name", "Nome da campanha"],
    ["animal_name", "Nome do animal"],
    ["hero_title", "Título principal"],
    ["summary", "Descrição resumida", 3],
    ["story", "História completa", 8],
    ["treatment_status", "Situação atual do tratamento", 3],
    ["guardian_name", "Nome público da responsável"],
    ["guardian_bio", "Relato da responsável", 4],
    ["contact_email", "E-mail público de contato"],
    ["thank_you_message", "Mensagem de agradecimento", 3],
    ["funds_usage", "Destinação dos recursos", 4],
    ["surplus_policy", "Excedentes e encerramento", 4],
    ["processor_fee_note", "Informações sobre taxas do processador", 3],
    ["privacy_contact", "E-mail para solicitações de privacidade"],
    ["privacy_retention", "Política de retenção e exclusão de dados", 4],
    ["og_title", "Título para compartilhamento"],
    ["og_description", "Descrição para compartilhamento", 3],
  ];
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    const payload = Object.fromEntries(
      [
        "id",
        ...textFields.map(([key]) => key),
        "goal_cents",
        "status",
        "costs",
        "social_links",
        "show_donor_count",
      ].map((key) => [key, form[key as keyof AdminCampaign]]),
    );
    await operation(async () => {
      await api("/api/admin/content/campaign", payload);
      await refresh();
    });
    setBusy(false);
  }
  return (
    <>
      <SectionTitle
        eyebrow="Conteúdo e identidade"
        title="A história, com a sua voz."
        description="Use apenas informações reais e autorizadas. O nome da responsável e os e-mails abaixo serão públicos. O total arrecadado vem exclusivamente dos pagamentos."
      />
      <form onSubmit={submit} className="space-y-7">
        <div className="grid gap-6 rounded-2xl border border-[#e0e5dc] bg-white p-6 lg:grid-cols-2">
          {textFields.map(([key, label, rows]) => (
            <div key={key} className={rows ? "lg:col-span-2" : ""}>
              <Field label={label}>
                {rows ? (
                  <textarea
                    className="input w-full resize-y"
                    rows={rows}
                    maxLength={key === "story" ? 20000 : 5000}
                    value={String(form[key] ?? "")}
                    onChange={(e) => set(key, e.target.value)}
                  />
                ) : (
                  <input
                    className="input w-full"
                    maxLength={300}
                    value={String(form[key] ?? "")}
                    onChange={(e) => set(key, e.target.value)}
                  />
                )}
              </Field>
            </div>
          ))}
        </div>
        <section className="grid gap-6 rounded-2xl border border-[#e0e5dc] bg-white p-6 sm:grid-cols-2">
          <Field label="Meta real (R$)">
            <input
              className="input"
              type="number"
              min="0"
              max="100000000"
              step="0.01"
              value={form.goal_cents / 100}
              onChange={(e) =>
                set("goal_cents", Math.round(Number(e.target.value) * 100))
              }
            />
          </Field>
          <Field label="Status da campanha">
            <select
              className="input"
              value={form.status}
              onChange={(e) =>
                set("status", e.target.value as AdminCampaign["status"])
              }
            >
              <option value="draft">Rascunho</option>
              <option value="active">Ativa · aceita doações</option>
              <option value="paused">Pausada</option>
              <option value="closed">Encerrada</option>
            </select>
          </Field>
          <CheckField
            label="Divulgar a quantidade de contribuições confirmadas"
            checked={form.show_donor_count}
            onChange={(v) => set("show_donor_count", v)}
          />
        </section>
        <section className="space-y-4 rounded-2xl border border-[#e0e5dc] bg-white p-6">
          <h3 className="font-semibold">Custos previstos do tratamento</h3>
          <p className="text-xs leading-6 text-stone-500">
            Insira o orçamento real. Despesas efetivamente pagas são registradas
            na seção Despesas.
          </p>
          {form.costs.map((cost, index) => (
            <div
              key={cost.id}
              className="grid items-end gap-3 sm:grid-cols-[1fr_160px_44px]"
            >
              <Field label={`Item ${index + 1}`}>
                <input
                  className="input"
                  value={cost.label}
                  required
                  maxLength={150}
                  onChange={(e) =>
                    set(
                      "costs",
                      form.costs.map((row, i) =>
                        i === index ? { ...row, label: e.target.value } : row,
                      ),
                    )
                  }
                />
              </Field>
              <Field label="Valor (R$)">
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="0.01"
                  value={cost.amount_cents / 100}
                  onChange={(e) =>
                    set(
                      "costs",
                      form.costs.map((row, i) =>
                        i === index
                          ? {
                              ...row,
                              amount_cents: Math.round(
                                Number(e.target.value) * 100,
                              ),
                            }
                          : row,
                      ),
                    )
                  }
                />
              </Field>
              <button
                type="button"
                className="grid size-11 place-items-center rounded-lg text-red-700 hover:bg-red-50"
                aria-label={`Remover custo ${index + 1}`}
                onClick={() =>
                  set(
                    "costs",
                    form.costs.filter((_, i) => i !== index),
                  )
                }
              >
                <Trash2 size={17} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="button button-secondary"
            onClick={() =>
              set("costs", [
                ...form.costs,
                { id: crypto.randomUUID(), label: "", amount_cents: 0 },
              ])
            }
          >
            <Plus size={16} />
            Adicionar custo
          </button>
        </section>
        <section className="grid gap-5 rounded-2xl border border-[#e0e5dc] bg-white p-6 sm:grid-cols-3">
          {(["instagram", "tiktok", "whatsapp"] as const).map((key) => (
            <Field
              key={key}
              label={key[0].toUpperCase() + key.slice(1)}
              hint="Link público completo em HTTPS."
            >
              <input
                className="input min-w-0"
                type="url"
                placeholder="https://"
                value={form.social_links[key] ?? ""}
                onChange={(e) =>
                  set("social_links", {
                    ...form.social_links,
                    [key]: e.target.value,
                  })
                }
              />
            </Field>
          ))}
        </section>
        <div className="sticky bottom-0 -mx-2 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#dce3d7] bg-[#f6f7f2]/95 p-4 backdrop-blur">
          <p className="max-w-lg text-xs leading-5 text-stone-600">
            Para ativar: dados completos, finalidade dos recursos, política de
            excedentes, privacidade e uma capa real autorizada.
          </p>
          <button className="button button-primary" disabled={busy}>
            <Check size={17} />
            {busy ? "Salvando…" : "Salvar campanha"}
          </button>
        </div>
      </form>
    </>
  );
}

function MediaManager({
  campaignId,
  media,
  refresh,
}: {
  campaignId: string;
  media: AdminMedia[];
  refresh: Refresh;
}) {
  const [busy, setBusy] = useState(false);
  const [dragged, setDragged] = useState<string | null>(null);
  const [purpose, setPurpose] = useState<"gallery" | "document">("gallery");
  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    let successful = 0;
    for (const file of Array.from(files)) {
      const form = new FormData();
      form.set("file", file);
      form.set("campaign_id", campaignId);
      form.set("purpose", purpose);
      if (
        await operation(
          () => api("/api/admin/media", form),
          `${file.name}: enviado como privado.`,
        )
      )
        successful++;
    }
    if (successful) await operation(refresh, "Galeria atualizada.");
    setBusy(false);
  }
  async function reorder(id: string, target: string) {
    const ids = media.map((item) => item.id);
    const source = ids.indexOf(id);
    const destination = ids.indexOf(target);
    if (source < 0 || destination < 0 || source === destination) return;
    ids.splice(source, 1);
    ids.splice(destination, 0, id);
    await operation(async () => {
      await api("/api/admin/content/order", {
        campaign_id: campaignId,
        media_ids: ids,
      });
      await refresh();
    }, "Ordem atualizada.");
  }
  return (
    <>
      <SectionTitle
        eyebrow="Arquivos verdadeiros, publicação consciente"
        title="Fotos que contam a história."
        description="Envie os arquivos reais da responsável. Todos entram como privados. Revise a legenda, a autorização e os dados pessoais antes de publicar."
      />
      <div className="mb-5 max-w-xl">
        <Field
          label="Finalidade dos arquivos enviados"
          hint="Documentos veterinários e comprovantes, mesmo em imagem, não entram na galeria de fotografias."
        >
          <select
            className="input"
            value={purpose}
            onChange={(e) => setPurpose(e.target.value as typeof purpose)}
          >
            <option value="gallery">Fotografias da história do animal</option>
            <option value="document">
              Documentos veterinários ou comprovantes
            </option>
          </select>
        </Field>
      </div>
      <label
        className={`mb-8 flex min-h-40 cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-[#c5d3bd] bg-white px-6 text-center ${busy ? "pointer-events-none opacity-60" : ""}`}
      >
        <ImagePlus size={28} className="text-[#769264]" />
        <span className="font-semibold">
          {busy
            ? "Preparando e enviando arquivos…"
            : "Selecionar fotografias ou documentos"}
        </span>
        <span className="text-xs leading-5 text-stone-500">
          JPEG, PNG e WebP otimizados automaticamente · PDF sem conteúdo ativo
          <br />
          Até 4 MB por arquivo · PDF até 50 páginas
        </span>
        <input
          className="sr-only"
          aria-label="Enviar fotografias ou documentos"
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,application/pdf"
          disabled={busy}
          onChange={(e) => {
            void upload(e.target.files);
            e.target.value = "";
          }}
        />
      </label>
      {media.length ? (
        <>
          <p className="mb-4 text-xs text-stone-500">
            Arraste para organizar ou use os botões de mover. A publicação não
            oculta dados automaticamente.
          </p>
          <div className="grid gap-5 lg:grid-cols-2">
            {media.map((item, index) => (
              <div
                key={item.id}
                draggable
                onDragStart={() => setDragged(item.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragged) void reorder(dragged, item.id);
                  setDragged(null);
                }}
              >
                <MediaCard
                  item={item}
                  refresh={refresh}
                  onMove={(direction) =>
                    void reorder(item.id, media[index + direction].id)
                  }
                  canUp={index > 0}
                  canDown={index < media.length - 1}
                />
              </div>
            ))}
          </div>
        </>
      ) : (
        <Empty>
          A galeria está pronta para receber as fotografias reais. Nenhuma
          imagem fictícia será exibida.
        </Empty>
      )}
    </>
  );
}
function MediaCard({
  item,
  refresh,
  onMove,
  canUp,
  canDown,
}: {
  item: AdminMedia;
  refresh: Refresh;
  onMove: (direction: number) => void;
  canUp: boolean;
  canDown: boolean;
}) {
  const [form, setForm] = useState({
    id: item.id,
    caption: item.caption ?? "",
    alt: item.alt ?? "",
    purpose: item.purpose,
    is_public: item.is_public,
    authorized: item.authorized,
    redacted: item.redacted,
  });
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    await operation(async () => {
      await api("/api/admin/content/media", form);
      await refresh();
    });
    setBusy(false);
  }
  return (
    <article className="overflow-hidden rounded-2xl border border-[#dfe5d9] bg-white">
      <a
        href={`/api/media/${item.id}`}
        target="_blank"
        rel="noreferrer"
        aria-label={`Abrir ${item.caption || "arquivo para revisão"}`}
        className="relative flex h-52 items-center justify-center bg-[#e8eddf]"
      >
        {item.kind === "image" ? (
          <Image
            src={`/api/media/${item.id}`}
            alt={item.alt || "Fotografia privada aguardando descrição"}
            unoptimized
            width={600}
            height={400}
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="grid justify-items-center gap-3 text-sm">
            <FileText size={38} />
            Abrir PDF para revisão ↗
          </span>
        )}
        <span className="absolute right-3 top-3 rounded-full bg-white/95 px-3 py-1 text-[10px] font-semibold uppercase">
          {item.is_cover ? "Capa · " : ""}
          {item.is_public ? "Publicado" : "Privado"}
        </span>
      </a>
      <div className="space-y-4 p-5">
        <Field label="Finalidade do arquivo">
          <select
            className="input"
            value={form.purpose}
            disabled={item.kind === "document"}
            onChange={(e) =>
              setForm({
                ...form,
                purpose: e.target.value as "gallery" | "document",
              })
            }
          >
            <option value="gallery">Galeria de fotografias</option>
            <option value="document">Documento ou comprovante</option>
          </select>
        </Field>
        <Field label="Legenda">
          <input
            className="input"
            maxLength={500}
            value={form.caption}
            onChange={(e) => setForm({ ...form, caption: e.target.value })}
          />
        </Field>
        {item.kind === "image" && (
          <Field label="Descrição acessível da fotografia">
            <input
              className="input"
              maxLength={300}
              value={form.alt}
              onChange={(e) => setForm({ ...form, alt: e.target.value })}
            />
          </Field>
        )}
        <CheckField
          label="A responsável autorizou a publicação deste arquivo."
          checked={form.authorized}
          onChange={(v) => setForm({ ...form, authorized: v })}
        />
        {form.purpose === "document" && (
          <CheckField
            label="Revisei o documento e ocultei os dados pessoais desnecessários no próprio arquivo."
            checked={form.redacted}
            onChange={(v) => setForm({ ...form, redacted: v })}
          />
        )}
        <CheckField
          label="Tornar este arquivo público na campanha"
          checked={form.is_public}
          onChange={(v) => setForm({ ...form, is_public: v })}
        />
        <div className="flex flex-wrap items-center gap-2 border-t border-[#edf0e8] pt-4">
          <button
            className="button button-primary text-xs"
            disabled={busy}
            onClick={() => void save()}
          >
            {busy ? "Salvando…" : "Salvar arquivo"}
          </button>
          {item.kind === "image" &&
            item.purpose === "gallery" &&
            !item.is_cover && (
              <button
                className="button button-secondary text-xs"
                onClick={() =>
                  void operation(async () => {
                    await api("/api/admin/content/cover", {
                      campaign_id: item.campaign_id,
                      media_id: item.id,
                    });
                    await refresh();
                  }, "Capa atualizada.")
                }
              >
                Definir capa
              </button>
            )}
          <div className="ml-auto flex">
            <button
              className="grid size-11 place-items-center disabled:opacity-30"
              aria-label="Mover arquivo para cima"
              disabled={!canUp}
              onClick={() => onMove(-1)}
            >
              <ArrowUp size={16} />
            </button>
            <button
              className="grid size-11 place-items-center disabled:opacity-30"
              aria-label="Mover arquivo para baixo"
              disabled={!canDown}
              onClick={() => onMove(1)}
            >
              <ArrowDown size={16} />
            </button>
            <button
              className="grid size-11 place-items-center text-red-700"
              aria-label="Remover arquivo"
              onClick={() => {
                if (
                  window.confirm(
                    "Excluir este arquivo permanentemente? Arquivos vinculados a despesas ou atualizações precisam ser desvinculados primeiro.",
                  )
                )
                  void operation(async () => {
                    await api("/api/admin/media", { id: item.id }, "DELETE");
                    await refresh();
                  }, "Arquivo removido.");
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

function UpdatesManager({
  campaignId,
  updates,
  media,
  refresh,
}: {
  campaignId: string;
  updates: AdminUpdate[];
  media: AdminMedia[];
  refresh: Refresh;
}) {
  const empty = {
    campaign_id: campaignId,
    title: "",
    body: "",
    media_id: null,
    published_at: null,
  };
  const [form, setForm] = useState<Omit<AdminUpdate, "id"> & { id?: string }>(
    empty,
  );
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    const payload = {
      id: form.id,
      campaign_id: campaignId,
      title: form.title,
      body: form.body,
      media_id: form.media_id,
      published_at: form.published_at,
    };
    const ok = await operation(async () => {
      await api("/api/admin/content/updates", payload);
      await refresh();
    });
    if (ok) setForm(empty);
    setBusy(false);
  }
  return (
    <>
      <SectionTitle
        eyebrow="Diário do tratamento"
        title="Compartilhe os próximos passos."
        description="Publique consultas, exames, notícias e relatórios reais. Salve como rascunho enquanto prepara as informações."
      />
      <form
        onSubmit={submit}
        className="mb-8 space-y-5 rounded-2xl border border-[#e0e5dc] bg-white p-6"
      >
        <h3 className="font-semibold">
          {form.id ? "Editar atualização" : "Nova atualização"}
        </h3>
        <Field label="Título">
          <input
            className="input"
            value={form.title}
            required
            minLength={3}
            maxLength={200}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
        </Field>
        <Field label="Texto da atualização">
          <textarea
            className="input"
            rows={6}
            required
            minLength={3}
            maxLength={20000}
            value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })}
          />
        </Field>
        <Field label="Fotografia">
          <select
            className="input"
            value={form.media_id ?? ""}
            onChange={(e) =>
              setForm({ ...form, media_id: e.target.value || null })
            }
          >
            <option value="">Sem fotografia</option>
            {media
              .filter(
                (item) => item.kind === "image" && item.purpose === "gallery",
              )
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.caption || item.alt || item.id.slice(0, 8)}
                  {!item.is_public ? " (privada)" : ""}
                </option>
              ))}
          </select>
        </Field>
        <CheckField
          label="Publicar na timeline"
          checked={Boolean(form.published_at)}
          onChange={(v) =>
            setForm({
              ...form,
              published_at: v ? new Date().toISOString() : null,
            })
          }
        />
        {form.published_at && (
          <Field label="Data e hora da publicação">
            <input
              type="datetime-local"
              className="input"
              value={new Date(
                new Date(form.published_at).getTime() -
                  new Date(form.published_at).getTimezoneOffset() * 60000,
              )
                .toISOString()
                .slice(0, 16)}
              onChange={(e) => {
                if (e.target.value)
                  setForm({
                    ...form,
                    published_at: new Date(e.target.value).toISOString(),
                  });
              }}
            />
          </Field>
        )}
        <div className="flex gap-3">
          <button className="button button-primary" disabled={busy}>
            {busy
              ? "Salvando…"
              : form.id
                ? "Salvar atualização"
                : "Criar atualização"}
          </button>
          {form.id && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setForm(empty)}
            >
              Cancelar edição
            </button>
          )}
        </div>
      </form>
      {updates.length ? (
        <div className="space-y-4">
          {updates.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl border border-[#e0e5dc] bg-white p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="mb-2 text-xs text-stone-500">
                    {item.published_at
                      ? `Publicação: ${formatDate(item.published_at)}`
                      : "Rascunho"}
                  </p>
                  <h3 className="font-semibold">{item.title}</h3>
                  <p className="mt-3 line-clamp-3 whitespace-pre-line text-sm leading-6 text-stone-600">
                    {item.body}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    className="button button-secondary text-xs"
                    onClick={() => {
                      setForm(item);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  >
                    Editar
                  </button>
                  <button
                    className="grid size-11 place-items-center text-red-700"
                    aria-label={`Excluir ${item.title}`}
                    onClick={() => {
                      if (
                        window.confirm(`Excluir a atualização “${item.title}”?`)
                      )
                        void operation(async () => {
                          await api(
                            "/api/admin/content/updates",
                            { id: item.id },
                            "DELETE",
                          );
                          await refresh();
                        }, "Atualização excluída.");
                    }}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <Empty>
          As atualizações publicadas aparecerão na timeline da campanha.
        </Empty>
      )}
    </>
  );
}

function ExpensesManager({
  campaignId,
  expenses,
  media,
  refresh,
}: {
  campaignId: string;
  expenses: AdminExpense[];
  media: AdminMedia[];
  refresh: Refresh;
}) {
  const empty = {
    campaign_id: campaignId,
    title: "",
    category: "",
    amount_cents: 0,
    paid_at: null as string | null,
    is_public: false,
    document_ids: [] as string[],
  };
  const [form, setForm] = useState<typeof empty & { id?: string }>(empty);
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    const ok = await operation(async () => {
      await api("/api/admin/content/expenses", form);
      await refresh();
    });
    if (ok) setForm(empty);
    setBusy(false);
  }
  return (
    <>
      <SectionTitle
        eyebrow="Prestação de contas"
        title="Transparência em cada cuidado."
        description="Registre os gastos reais. Para publicar uma despesa, informe a data do pagamento e anexe ao menos um comprovante autorizado e público, com dados pessoais ocultados."
      />
      <form
        onSubmit={submit}
        className="mb-8 space-y-5 rounded-2xl border border-[#e0e5dc] bg-white p-6"
      >
        <h3 className="font-semibold">
          {form.id ? "Editar despesa" : "Registrar despesa"}
        </h3>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Descrição">
            <input
              className="input"
              value={form.title}
              required
              minLength={3}
              maxLength={200}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </Field>
          <Field label="Categoria">
            <input
              className="input"
              value={form.category}
              required
              maxLength={100}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            />
          </Field>
          <Field label="Valor pago (R$)">
            <input
              className="input"
              type="number"
              min="0.01"
              max="100000000"
              step="0.01"
              required
              value={form.amount_cents / 100}
              onChange={(e) =>
                setForm({
                  ...form,
                  amount_cents: Math.round(Number(e.target.value) * 100),
                })
              }
            />
          </Field>
          <Field label="Data de pagamento">
            <input
              className="input"
              type="date"
              value={form.paid_at ?? ""}
              required={form.is_public}
              onChange={(e) =>
                setForm({ ...form, paid_at: e.target.value || null })
              }
            />
          </Field>
        </div>
        <fieldset className="rounded-xl border border-[#e4e9df] p-4">
          <legend className="px-2 text-sm font-medium">Comprovantes</legend>
          <p className="mb-4 text-xs text-stone-500">
            Envie os arquivos em Fotos e documentos e revise a autorização antes
            de vinculá-los.
          </p>
          <div className="max-h-56 space-y-3 overflow-y-auto">
            {media.some((item) => item.purpose === "document") ? (
              media
                .filter((item) => item.purpose === "document")
                .map((item) => (
                  <CheckField
                    key={item.id}
                    label={`${item.caption || item.alt || item.id.slice(0, 8)} · ${item.is_public ? "público" : "privado"}`}
                    checked={form.document_ids.includes(item.id)}
                    onChange={(v) =>
                      setForm({
                        ...form,
                        document_ids: v
                          ? [...form.document_ids, item.id]
                          : form.document_ids.filter((id) => id !== item.id),
                      })
                    }
                  />
                ))
            ) : (
              <p className="text-sm text-stone-500">Nenhum arquivo enviado.</p>
            )}
          </div>
        </fieldset>
        <CheckField
          label="Publicar esta despesa na prestação de contas"
          checked={form.is_public}
          onChange={(v) => setForm({ ...form, is_public: v })}
        />
        <div className="flex gap-3">
          <button className="button button-primary" disabled={busy}>
            {busy
              ? "Salvando…"
              : form.id
                ? "Salvar despesa"
                : "Registrar despesa"}
          </button>
          {form.id && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setForm(empty)}
            >
              Cancelar edição
            </button>
          )}
        </div>
      </form>
      {expenses.length ? (
        <div className="space-y-4">
          {expenses.map((item) => (
            <article
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e0e5dc] bg-white p-5"
            >
              <div>
                <p className="text-xs text-stone-500">
                  {item.category} · {item.is_public ? "Pública" : "Privada"}
                  {item.paid_at ? ` · ${formatDate(item.paid_at)}` : ""}
                </p>
                <h3 className="mt-2 font-semibold">{item.title}</h3>
                <p className="mt-2 text-lg">
                  {formatMoney(Number(item.amount_cents))}
                </p>
                <div className="mt-3 flex flex-wrap gap-3">
                  {item.expense_documents.map((doc, i) => (
                    <a
                      key={doc.media_id}
                      className="text-xs underline"
                      href={`/api/media/${doc.media_id}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Comprovante {i + 1} ↗
                    </a>
                  ))}
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  className="button button-secondary text-xs"
                  onClick={() => {
                    setForm({
                      id: item.id,
                      campaign_id: item.campaign_id,
                      title: item.title,
                      category: item.category,
                      amount_cents: Number(item.amount_cents),
                      paid_at: item.paid_at,
                      is_public: item.is_public,
                      document_ids: item.expense_documents.map(
                        (doc) => doc.media_id,
                      ),
                    });
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  Editar
                </button>
                <button
                  className="grid size-11 place-items-center text-red-700"
                  aria-label={`Excluir despesa ${item.title}`}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Excluir a despesa “${item.title}” de ${formatMoney(Number(item.amount_cents))}? A exclusão ficará registrada na auditoria.`,
                      )
                    )
                      void operation(async () => {
                        await api(
                          "/api/admin/content/expenses",
                          { id: item.id },
                          "DELETE",
                        );
                        await refresh();
                      }, "Despesa excluída.");
                  }}
                >
                  <Trash2 size={17} />
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <Empty>
          Ainda não há despesas registradas. Inclua apenas valores reais e
          comprovantes legítimos.
        </Empty>
      )}
    </>
  );
}

const donationStatuses: Record<string, string> = {
  created: "Criada",
  pending: "Pendente",
  in_process: "Em análise",
  authorized: "Autorizada",
  in_mediation: "Em mediação",
  approved: "Aprovada",
  rejected: "Recusada",
  cancelled: "Cancelada",
  refunded: "Reembolsada",
  charged_back: "Chargeback",
  expired: "Expirada",
  partially_refunded: "Reembolso parcial",
};
function DonationsManager({ refresh }: { refresh: Refresh }) {
  const [filters, setFilters] = useState({
    search: "",
    status: "",
    from: "",
    to: "",
  });
  const [applied, setApplied] = useState("");
  const [items, setItems] = useState<AdminDonation[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [csvPage, setCsvPage] = useState(0);
  async function load(query: string, targetPage = 0) {
    setBusy(true);
    setError("");
    try {
      const data = await api(
        `/api/admin/donations?${query}&page=${targetPage}`,
        undefined,
        "GET",
      );
      setItems(data.items);
      setCount(data.count);
      setPage(targetPage);
      setApplied(query);
      setCsvPage(0);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Falha ao carregar.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let alive = true;
    fetch("/api/admin/donations")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (alive) {
          setItems(data.items);
          setCount(data.count);
          setBusy(false);
        }
      })
      .catch((error) => {
        if (alive) {
          setError(error.message ?? "Não foi possível carregar.");
          setBusy(false);
        }
      });
    return () => {
      alive = false;
    };
  }, []);
  const reload = async () => {
    await load(applied, page);
    await refresh();
  };
  return (
    <>
      <SectionTitle
        eyebrow="Financeiro · acesso da responsável"
        title="Cada contribuição, registrada."
        description="Os dados abaixo são privados. Confirmações, reembolsos e chargebacks vêm do Mercado Pago. A reconciliação consulta o provedor; não permite alterar pagamentos manualmente."
      />
      <form
        className="grid items-end gap-4 rounded-2xl border border-[#e0e5dc] bg-white p-5 sm:grid-cols-2 xl:grid-cols-5"
        onSubmit={(event) => {
          event.preventDefault();
          const query = new URLSearchParams(
            Object.fromEntries(
              Object.entries(filters).filter(([, value]) => value),
            ),
          ).toString();
          void load(query);
        }}
      >
        <Field label="ID da doação ou pagamento">
          <input
            className="input min-w-0"
            value={filters.search}
            maxLength={100}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
          />
        </Field>
        <Field label="Status">
          <select
            className="input"
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value })}
          >
            <option value="">Todos</option>
            {Object.entries(donationStatuses).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="De (Cuiabá)">
          <input
            type="date"
            className="input min-w-0"
            value={filters.from}
            onChange={(e) => setFilters({ ...filters, from: e.target.value })}
          />
        </Field>
        <Field label="Até (Cuiabá)">
          <input
            type="date"
            className="input min-w-0"
            value={filters.to}
            onChange={(e) => setFilters({ ...filters, to: e.target.value })}
          />
        </Field>
        <button
          className="button button-primary justify-center"
          disabled={busy}
        >
          Filtrar
        </button>
      </form>
      <div className="my-5 flex flex-wrap items-center justify-between gap-4 text-xs">
        <p>{count} registro(s) nos filtros aplicados</p>
        <div className="flex items-center gap-3">
          {count > 1000 && (
            <label>
              CSV página{" "}
              <select
                aria-label="Página de exportação CSV"
                className="input ml-2"
                value={csvPage}
                onChange={(e) => setCsvPage(Number(e.target.value))}
              >
                {Array.from({ length: Math.ceil(count / 1000) }, (_, i) => (
                  <option key={i} value={i}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </label>
          )}
          <a
            className="button button-secondary text-xs"
            href={`/api/admin/donations?${applied}&format=csv&page=${csvPage}`}
          >
            Exportar CSV {count > 1000 ? "(até 1.000/página)" : ""}
          </a>
        </div>
      </div>
      {error && (
        <p
          role="alert"
          className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-800"
        >
          {error}
        </p>
      )}
      {busy ? (
        <p role="status" className="py-10 text-center text-sm">
          Consultando registros…
        </p>
      ) : items.length ? (
        <div className="space-y-4">
          {items.map((item) => (
            <DonationRow key={item.id} item={item} refresh={reload} />
          ))}
        </div>
      ) : (
        <Empty>Nenhuma doação encontrada para os filtros selecionados.</Empty>
      )}
      <div className="mt-6 flex justify-between gap-3">
        <button
          className="button button-secondary"
          disabled={page === 0 || busy}
          onClick={() => void load(applied, page - 1)}
        >
          Anterior
        </button>
        <span className="self-center text-xs">
          Página {page + 1} de {Math.max(1, Math.ceil(count / 50))}
        </span>
        <button
          className="button button-secondary"
          disabled={(page + 1) * 50 >= count || busy}
          onClick={() => void load(applied, page + 1)}
        >
          Próxima
        </button>
      </div>
    </>
  );
}
function DonationRow({
  item,
  refresh,
}: {
  item: AdminDonation;
  refresh: Refresh;
}) {
  const [busy, setBusy] = useState(false);
  const [refund, setRefund] = useState("");
  const [openRefunds, setOpenRefunds] = useState<
    | {
        id: string;
        amount_cents: number;
        status: string;
        provider_refund_id: string | null;
        needs_review: boolean;
      }[]
    | null
  >(null);
  const refundUrl = `/api/admin/donations/${item.id}/refund`;
  async function loadOpenRefunds() {
    const result = await api(refundUrl, undefined, "GET");
    setOpenRefunds(result.operations);
  }
  async function resumeRefund(id: string, canSend: boolean) {
    if (
      canSend &&
      !window.confirm(
        "Retomar esta solicitação de reembolso com a chave original?",
      )
    )
      return;
    setBusy(true);
    await operation(async () => {
      try {
        await api(refundUrl, { resume_operation_id: id });
        await refresh();
      } finally {
        await loadOpenRefunds();
      }
    }, "Operação de reembolso consultada.");
    setBusy(false);
  }
  const [paymentId, setPaymentId] = useState(
    item.payment_transactions.find((payment) => payment.status === "approved")
      ?.provider_payment_id ?? "",
  );
  const refundable = item.payment_transactions.filter(
    (payment) =>
      payment.status === "approved" &&
      Number(payment.refunded_cents) < Number(payment.amount_cents),
  );
  const selectedPayment =
    refundable.find((payment) => payment.provider_payment_id === paymentId) ??
    refundable[0];
  const selectedPaymentId = selectedPayment?.provider_payment_id ?? "";
  const refundableCents = selectedPayment
    ? Number(selectedPayment.amount_cents) -
      Number(selectedPayment.refunded_cents)
    : 0;
  async function reconcile() {
    setBusy(true);
    await operation(async () => {
      await api(`/api/admin/donations/${item.id}/reconcile`, {});
      await refresh();
      await loadOpenRefunds();
    }, "Consulta ao provedor concluída.");
    setBusy(false);
  }
  async function sendRefund(event: React.FormEvent) {
    event.preventDefault();
    const amount = Math.round(Number(refund) * 100);
    if (
      !Number.isSafeInteger(amount) ||
      amount < 1 ||
      amount > refundableCents
    ) {
      toast.error(
        "Informe um valor dentro do saldo disponível para reembolso.",
      );
      return;
    }
    if (
      !window.confirm(
        `Solicitar ao Mercado Pago um reembolso de ${formatMoney(amount)} no pagamento ${selectedPaymentId}, da doação ${item.id}? Esta é uma operação financeira real.`,
      )
    )
      return;
    setBusy(true);
    await operation(async () => {
      const storageKey = `admin-refund:${item.id}:${selectedPaymentId}:${amount}`;
      const key = sessionStorage.getItem(storageKey) || crypto.randomUUID();
      sessionStorage.setItem(storageKey, key);
      try {
        const result = await api(refundUrl, {
          amount_cents: amount,
          idempotency_key: key,
          payment_id: selectedPaymentId,
        });
        await refresh();
        setRefund("");
        if (["approved", "completed"].includes(result.status))
          sessionStorage.removeItem(storageKey);
      } finally {
        await loadOpenRefunds();
      }
    }, "Reembolso enviado ao processador. Confira o status atualizado.");
    setBusy(false);
  }
  return (
    <article className="rounded-2xl border border-[#e0e5dc] bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs text-stone-500">
            {formatDate(item.created_at)} ·{" "}
            {item.method === "pix" ? "Pix" : "Checkout"}
            {!item.live_mode && " · TESTE"}
          </p>
          <h3 className="mt-2 text-xl font-semibold">
            {formatMoney(Number(item.amount_cents))}{" "}
            <span
              className={`ml-2 inline-block rounded-full px-3 py-1 align-middle text-[10px] ${item.status === "approved" ? "bg-[#e5efd9] text-[#446037]" : "bg-[#f4eee4] text-[#756249]"}`}
            >
              {donationStatuses[item.status] ?? item.status}
            </span>
          </h3>
          <p className="mt-3 break-all font-mono text-[11px] text-stone-500">
            {item.id}
          </p>
          <p className="mt-2 text-xs text-stone-500">
            {item.donor_name || "Nome não informado"} ·{" "}
            {item.donor_email || "E-mail não informado"}
            {item.is_anonymous ? " · Anônima publicamente" : ""}
          </p>
        </div>
        <button
          className="button button-secondary text-xs"
          disabled={busy}
          onClick={() => void reconcile()}
        >
          {busy ? "Consultando…" : "Conciliar com Mercado Pago"}
        </button>
      </div>
      <details className="mt-5 border-t border-[#edf0e8] pt-4">
        <summary className="cursor-pointer text-xs font-medium">
          Detalhes do processador e reembolso
        </summary>
        {item.payment_transactions.length ? (
          item.payment_transactions.map((payment) => (
            <div
              key={payment.provider_payment_id}
              className="mt-4 rounded-xl bg-[#f7f8f4] p-4 text-xs"
            >
              <p className="break-all font-mono">
                Pagamento {payment.provider_payment_id} ·{" "}
                {donationStatuses[payment.status] ?? payment.status}
              </p>
              <p className="mt-2 leading-6">
                Confirmado/original: {formatMoney(Number(payment.amount_cents))}{" "}
                · Reembolsado: {formatMoney(Number(payment.refunded_cents))} ·
                Taxas: {formatMoney(Number(payment.fee_cents))} · Líquido:{" "}
                {formatMoney(Number(payment.net_cents))}
              </p>
              <pre className="mt-3 max-h-48 overflow-auto whitespace-pre-wrap break-all text-[10px] text-stone-500">
                {JSON.stringify(payment.metadata, null, 2)}
              </pre>
            </div>
          ))
        ) : (
          <p className="mt-4 text-xs text-stone-500">
            Nenhum pagamento vinculado até o momento. Use a conciliação para
            consultar tentativas no provedor.
          </p>
        )}
        <button
          type="button"
          className="button button-secondary mt-4 text-xs"
          disabled={busy}
          onClick={() =>
            void operation(
              loadOpenRefunds,
              "Operações de reembolso carregadas.",
            )
          }
        >
          Ver operações pendentes de reembolso
        </button>
        {openRefunds?.length === 0 && (
          <p className="mt-3 text-xs">Nenhuma operação pendente.</p>
        )}
        {openRefunds?.map((refund) => (
          <div
            className="mt-3 rounded-xl bg-[#f7f8f4] p-3 text-xs"
            key={refund.id}
          >
            <p>
              {formatMoney(Number(refund.amount_cents))} · Estado do reembolso:{" "}
              {refund.status}
            </p>
            {refund.needs_review ? (
              <p className="mt-2">
                Envio ainda não confirmado. Verifique no Mercado Pago e não
                solicite outro reembolso.
              </p>
            ) : (
              <button
                type="button"
                className="button button-secondary mt-2 text-xs"
                disabled={busy}
                onClick={() =>
                  void resumeRefund(refund.id, !refund.provider_refund_id)
                }
              >
                {refund.provider_refund_id
                  ? "Consultar reembolso"
                  : "Retomar solicitação original"}
              </button>
            )}
          </div>
        ))}
        {refundable.length > 0 && (
          <form
            className="mt-5 grid items-end gap-3 sm:grid-cols-[1fr_150px_auto]"
            onSubmit={sendRefund}
          >
            <Field label="Pagamento para reembolsar">
              <select
                className="input min-w-0"
                required
                value={selectedPaymentId}
                onChange={(e) => setPaymentId(e.target.value)}
              >
                {refundable.map((payment) => (
                  <option
                    key={payment.provider_payment_id}
                    value={payment.provider_payment_id}
                  >
                    {payment.provider_payment_id}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Reembolso (R$)">
              <input
                type="number"
                className="input min-w-0"
                min="0.01"
                max={refundableCents / 100}
                step="0.01"
                required
                value={refund}
                onChange={(e) => setRefund(e.target.value)}
              />
            </Field>
            <button className="button button-secondary text-xs" disabled={busy}>
              Solicitar reembolso
            </button>
          </form>
        )}
      </details>
    </article>
  );
}
