/**
 * Esqueletos de carga (loading.tsx). Imitan la estructura de las páginas del panel
 * para que, al llegar los datos, la página no salte. Server components: sin JavaScript.
 */

export function Barra({ className = "" }: { className?: string }) {
  return <span className={`block rounded-sm bg-papel-2 ${className}`} />;
}

/** Contenedor común: anuncia la carga a lectores de pantalla y pulsa si el usuario lo permite. */
function Cargando({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div role="status" aria-busy="true" className="motion-safe:animate-pulse">
      <span className="sr-only">{etiqueta}</span>
      {children}
    </div>
  );
}

export function EsqueletoEncabezado({ conRegreso = false }: { conRegreso?: boolean }) {
  return (
    <>
      {conRegreso && <Barra className="mb-3 h-4 w-24" />}
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b-[1.5px] border-tinta pb-5">
        <div className="min-w-0 space-y-3">
          <Barra className="h-3 w-32" />
          <Barra className="h-9 w-64 max-w-full" />
          <Barra className="h-4 w-80 max-w-full" />
        </div>
        <Barra className="h-9 w-32" />
      </header>
    </>
  );
}

export function EsqueletoTabla({ filas = 8, columnas = 5 }: { filas?: number; columnas?: number }) {
  return (
    <div className="border-t-[1.5px] border-tinta">
      {Array.from({ length: filas }, (_, i) => (
        <div key={i} className="flex gap-4 border-b border-filete py-3">
          {Array.from({ length: columnas }, (_, j) => (
            <Barra key={j} className={`h-4 ${j === 0 ? "w-2/12" : "flex-1"}`} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Páginas de lista y genéricas del panel: encabezado, barra de filtros y tabla. */
export function EsqueletoPagina() {
  return (
    <Cargando etiqueta="Cargando…">
      <EsqueletoEncabezado />
      <div className="mb-6 flex flex-wrap items-end gap-3">
        {["w-56", "w-40", "w-40"].map((w, i) => (
          <div key={i} className="space-y-2">
            <Barra className="h-3 w-16" />
            <Barra className={`h-10 ${w}`} />
          </div>
        ))}
        <Barra className="h-10 w-24" />
      </div>
      <EsqueletoTabla />
    </Cargando>
  );
}

/** Fichas de detalle (solicitud, cliente): datos en grilla y una sección con tabla. */
export function EsqueletoFicha() {
  return (
    <Cargando etiqueta="Cargando la ficha…">
      <EsqueletoEncabezado conRegreso />
      <div className="mb-10 grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="space-y-2">
            <Barra className="h-3 w-20" />
            <Barra className="h-5 w-28" />
          </div>
        ))}
      </div>
      <Barra className="mb-4 h-6 w-48" />
      <EsqueletoTabla filas={5} />
    </Cargando>
  );
}
