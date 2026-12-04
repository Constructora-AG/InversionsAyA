/**
 * Esqueleto de la ficha del crédito: se muestra de inmediato al navegar mientras
 * llegan los datos de la base (Next.js envuelve page.tsx en un <Suspense>).
 * Imita la estructura de page.tsx para que la página no salte al cargar.
 */
function Barra({ className = "" }: { className?: string }) {
  return <span className={`block rounded-sm bg-papel-2 ${className}`} />;
}

export default function CargandoCredito() {
  return (
    <div role="status" aria-busy="true" className="motion-safe:animate-pulse">
      <span className="sr-only">Cargando el crédito…</span>

      <Barra className="mb-3 h-4 w-24" />

      <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b-[1.5px] border-tinta pb-5">
        <div className="min-w-0 space-y-3">
          <Barra className="h-3 w-48" />
          <Barra className="h-9 w-72 max-w-full" />
          <Barra className="h-4 w-60 max-w-full" />
        </div>
        <Barra className="h-6 w-24" />
      </header>

      <div className="-mt-4 mb-8 flex flex-wrap gap-x-5 gap-y-2">
        {["w-32", "w-24", "w-24", "w-28", "w-28"].map((w, i) => (
          <Barra key={i} className={`h-4 ${w}`} />
        ))}
      </div>

      <div className="grid gap-10 xl:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-12">
          <div className="grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 12 }, (_, i) => (
              <div key={i} className="space-y-2">
                <Barra className="h-3 w-20" />
                <Barra className={i === 0 ? "h-7 w-32" : "h-5 w-28"} />
              </div>
            ))}
          </div>

          <div>
            <Barra className="mb-4 h-6 w-48" />
            <div className="border-t-[1.5px] border-tinta">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="flex gap-4 border-b border-filete py-3">
                  <Barra className="h-4 w-10" />
                  <Barra className="h-4 flex-1" />
                  <Barra className="h-4 flex-1" />
                  <Barra className="h-4 flex-1" />
                </div>
              ))}
            </div>
          </div>
        </div>

        <aside className="xl:self-start">
          <div className="space-y-4 border-[1.5px] border-tinta bg-hoja p-5">
            <Barra className="h-6 w-40" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Barra className="h-10" />
              <Barra className="h-10" />
            </div>
            <Barra className="h-28" />
            <Barra className="h-10" />
          </div>
        </aside>
      </div>
    </div>
  );
}
