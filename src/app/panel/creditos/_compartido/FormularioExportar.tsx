import { db, ok } from "@/lib/db";
import { hoyBogota } from "@/lib/formato";

/**
 * Formulario GET para descargar exportaciones por pagaduría y rango de fechas.
 * `fijos` viajan como campos ocultos; cada botón aporta un par nombre=valor (p. ej. formato=pdf).
 * Las descargas abren en otra pestaña.
 */
export async function FormularioExportar({
  accion,
  titulo,
  fijos = {},
  botones,
  conPagaduria = true,
  pagaduriaObligatoria = false,
  conFechas = true,
  extra,
}: {
  accion: string;
  titulo: string;
  fijos?: Record<string, string>;
  botones: { etiqueta: string; nombre?: string; valor?: string }[];
  conPagaduria?: boolean;
  pagaduriaObligatoria?: boolean;
  conFechas?: boolean;
  extra?: React.ReactNode;
}) {
  const pagadurias = conPagaduria
    ? (ok(await db().from("pagadurias").select("tipo, id, nombre").order("nombre")) as { tipo: string; id: string; nombre: string }[])
    : [];
  const hoy = hoyBogota();
  return (
    <form action={accion} method="get" target="_blank" className="flex flex-wrap items-end gap-3 border-t border-filete pt-3">
      <p className="w-full text-sm font-semibold">{titulo}</p>
      {Object.entries(fijos).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {conPagaduria && (
        <label className="min-w-56 flex-1">
          <span className="rotulo">Pagaduría</span>
          <select name="pagaduria" required={pagaduriaObligatoria} defaultValue="" className="campo mt-1">
            <option value="">{pagaduriaObligatoria ? "Seleccione…" : "Todas"}</option>
            {pagadurias.map((p) => (
              <option key={`${p.tipo}|${p.id}`} value={`${p.tipo}|${p.id}`}>{p.nombre}</option>
            ))}
          </select>
        </label>
      )}
      {conFechas && (
        <>
          <label><span className="rotulo">Desde</span><input type="date" name="desde" defaultValue={`${hoy.slice(0, 4)}-01-01`} className="campo mt-1" /></label>
          <label><span className="rotulo">Hasta</span><input type="date" name="hasta" defaultValue={hoy} className="campo mt-1" /></label>
        </>
      )}
      {extra}
      <div className="flex flex-wrap gap-2">
        {botones.map((b) => (
          <button key={b.etiqueta} className="boton-sec" {...(b.nombre ? { name: b.nombre, value: b.valor } : {})}>
            {b.etiqueta}
          </button>
        ))}
      </div>
    </form>
  );
}

/** Contenedor plegable para agrupar varias exportaciones. */
export function Exportaciones({ children }: { children: React.ReactNode }) {
  return (
    <details className="group mb-6 border border-filete bg-hoja/60 px-4 py-3">
      <summary className="cursor-pointer list-none text-sm font-semibold">
        <span className="mr-2 inline-block transition-transform group-open:rotate-90">›</span>
        Exportar e informes descargables
      </summary>
      <div className="mt-3 space-y-4">{children}</div>
    </details>
  );
}
