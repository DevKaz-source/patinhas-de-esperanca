export default function Loading() {
  return (
    <main
      id="conteudo"
      aria-busy="true"
      aria-label="Carregando campanha"
      className="container-shell py-20"
    >
      <div className="grid gap-14 md:grid-cols-2">
        <div className="space-y-6">
          <div className="skeleton h-7 w-48" />
          <div className="skeleton h-40 w-full" />
          <div className="skeleton h-20 w-4/5" />
          <div className="skeleton h-12 w-52" />
        </div>
        <div className="skeleton h-96 w-full !rounded-[90px_90px_24px_24px]" />
      </div>
      <div className="skeleton mt-16 h-32 w-full" />
    </main>
  );
}
