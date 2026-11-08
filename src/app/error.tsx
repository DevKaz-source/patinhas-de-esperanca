"use client";
import { TriangleAlert } from "lucide-react";
export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main
      id="conteudo"
      className="container-shell flex min-h-[85vh] flex-col items-center justify-center text-center"
    >
      <TriangleAlert
        size={40}
        strokeWidth={1.4}
        className="mb-6 text-[#b77d59]"
      />
      <h1 className="section-title">Precisamos de um instante.</h1>
      <p className="my-6 max-w-sm text-sm leading-7 text-muted-foreground">
        Não foi possível carregar esta página. Tente novamente em alguns
        instantes.
      </p>
      <button className="button button-primary" onClick={reset}>
        Tentar novamente
      </button>
    </main>
  );
}
