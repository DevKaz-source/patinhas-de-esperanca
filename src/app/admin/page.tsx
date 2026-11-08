import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/auth";
import { getAdminSnapshot } from "@/lib/admin/data";
import { AdminPanel } from "@/components/admin/admin-panel";
import { isSupabaseConfigured } from "@/lib/supabase/config";
export const dynamic = "force-dynamic";
export default async function AdminPage() {
  if (
    !isSupabaseConfigured() ||
    !(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY)
  )
    return (
      <main id="conteudo" className="mx-auto max-w-2xl px-6 py-24">
        <p className="eyebrow">Configuração inicial</p>
        <h1 className="mt-4 text-4xl font-semibold">Seu painel começa aqui.</h1>
        <p className="mt-6 leading-7 text-stone-600">
          Configure as variáveis do Supabase no arquivo .env.local, aplique as
          migrations e autorize a conta administradora conforme o README. O
          acesso administrativo será habilitado depois dessa configuração.
        </p>
        <Link href="/" className="button button-primary mt-8 inline-flex">
          Voltar à campanha
        </Link>
      </main>
    );
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  return (
    <AdminPanel
      initial={await getAdminSnapshot()}
      email={admin.user.email ?? ""}
    />
  );
}
