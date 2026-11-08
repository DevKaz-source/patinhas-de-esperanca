import Link from "next/link";
import { PawPrint } from "lucide-react";
export default function NotFound() {
  return (
    <main
      id="conteudo"
      className="container-shell flex min-h-[90vh] flex-col items-center justify-center text-center"
    >
      <PawPrint size={55} strokeWidth={1.2} className="mb-7 text-[#7d9665]" />
      <p className="eyebrow mb-4 text-muted-foreground">
        404 / Fora do caminho
      </p>
      <h1 className="section-title">
        Esta patinha foi
        <br />
        por outro caminho.
      </h1>
      <p className="my-6 max-w-sm text-sm leading-7 text-muted-foreground">
        A página que você procurou não está aqui. A nossa corrente de cuidado
        continua na campanha.
      </p>
      <Link href="/" className="button button-primary">
        Voltar para a campanha
      </Link>
    </main>
  );
}
