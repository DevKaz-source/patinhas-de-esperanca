import Link from "next/link";
import { LoginForm } from "@/components/admin/login-form";
export default function LoginPage() {
  return (
    <main
      id="conteudo"
      className="grid min-h-screen place-items-center bg-[#f6f4ec] px-5 py-16"
    >
      <div className="w-full max-w-md rounded-3xl border border-[#dfe5dc] bg-white p-8 shadow-sm">
        <Link href="/" className="text-sm font-semibold text-[#476c56]">
          ← Patinhas de Esperança
        </Link>
        <p className="mt-10 text-xs font-semibold uppercase tracking-[.2em] text-[#596b55]">
          Área restrita
        </p>
        <h1 className="mt-3 text-3xl font-semibold text-[#263e31]">
          Cuidar também é organizar.
        </h1>
        <p className="mb-8 mt-4 text-sm leading-6 text-stone-600">
          Entre com sua conta autorizada para acompanhar a campanha e manter
          tudo transparente.
        </p>
        <LoginForm />
      </div>
    </main>
  );
}
