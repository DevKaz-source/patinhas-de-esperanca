import "server-only";
import { createServerSupabase } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { AppError } from "@/lib/security";

export type AdminRecord = {
  user_id: string;
  role: "owner" | "editor";
  active: boolean;
};

export async function getAdmin() {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createServerSupabase();
  // getUser revalidates with Auth; do not trust the cookie's decoded session.
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  const { data: admin, error: adminError } = await supabase
    .from("admin_users")
    .select("user_id,role,active")
    .eq("user_id", user.id)
    .eq("active", true)
    .maybeSingle();
  if (adminError || !admin) return null;
  return { user, admin: admin as AdminRecord, supabase };
}

export async function requireAdmin(role: "owner" | "editor" = "editor") {
  if (!isSupabaseConfigured())
    throw new AppError(
      503,
      "Configure o Supabase para acessar a administração.",
      "NOT_CONFIGURED",
    );
  const context = await getAdmin();
  if (!context)
    throw new AppError(
      401,
      "Sua sessão expirou ou não tem acesso administrativo.",
      "UNAUTHORIZED",
    );
  if (role === "owner" && context.admin.role !== "owner")
    throw new AppError(
      403,
      "Esta operação exige acesso de responsável.",
      "FORBIDDEN",
    );
  return context;
}
