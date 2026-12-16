import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirInformes, pagaduriasFiltro } from "@/lib/informes/datos";
import { buscarInforme } from "@/lib/informes/catalogo";
import { armarInforme, formatear, sumar, type Parametros, type TablaInforme } from "@/lib/informes/armado";
import { Cifra, Encabezado, Vacio } from "@/components/ui";
import Form from "next/form";
import { BotonFiltrar } from "@/components/BotonFiltrar";

export const metadata: Metadata = { title: "Informe" };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function Tabla({ t }: { t: TablaInforme<any> }) {
  if (t.filas.length === 0) return <Vacio>{t.vacio ?? "Sin datos."}</Vacio>;
  const cuerpo = (
    <div className="overflow-x-auto">
      <table className="tabla">
        <thead>
          <tr>
            {t.columnas.map((c) => (
              <th key={c.titulo} className={c.tipo && c.tipo !== "texto" && c.tipo !== "fecha" ? "num" : ""}>{c.titulo}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {t.filas.map((f, i) => (
            <tr key={i}>
              {t.columnas.map((c) => {
                const texto = formatear(c.valor(f), c.tipo);
                const href = c.enlace?.(f);
                const tono = c.tono?.(f);
                return (
                  <td key={c.titulo} className={`${c.tipo && c.tipo !== "texto" && c.tipo !== "fecha" ? "num" : ""} ${tono === "terracota" ? "text-terracota" : tono === "verde" ? "text-verde" : ""}`}>
                    {href ? <Link href={href} className="enlace">{texto}</Link> : texto}
                  </td>
                );
              })}
            </tr>
          ))}
          {t.totales && (
            <tr className="font-semibold">
              {t.columnas.map((c, i) => (
                <td key={c.titulo} className={`border-t-[1.5px] border-tinta ${c.tipo && c.tipo !== "texto" ? "num" : ""}`}>
                  {i === 0 ? "TOTAL" : t.totales!.includes(c.titulo) ? formatear(sumar(t, c), c.tipo) : ""}
                </td>
              ))}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
  return t.plegable ? (
    <details>
      <summary className="boton-sec cursor-pointer list-none">Ver {t.filas.length} filas</summary>
      <div className="mt-4">{cuerpo}</div>
    </details>
  ) : (
    cuerpo
  );
}

export default async function Informe({ params, searchParams }: { params: Promise<{ informe: string }>; searchParams: Promise<Parametros> }) {
  await exigirInformes();
  const { informe } = await params;
  const sp = await searchParams;
  const def = buscarInforme(informe);
  if (!def) notFound();
  const [inf, pagadurias] = await Promise.all([armarInforme(informe, sp), def.filtros.includes("pagaduria") ? pagaduriasFiltro() : Promise.resolve([])]);
  if (!inf) notFound();

  const q = new URLSearchParams(Object.entries(sp).filter(([, v]) => !!v) as [string, string][]);
  const exportar = (formato: string) => `/panel/informes/${informe}/exportar?${new URLSearchParams({ ...Object.fromEntries(q), formato })}`;

  return (
    <>
      <p className="mb-3 text-sm"><Link href="/panel/informes" className="enlace">← Informes</Link></p>
      <Encabezado
        rotulo="Informe"
        titulo={inf.titulo}
        acciones={
          <>
            <a href={exportar("pdf")} className="boton-sec" target="_blank" rel="noopener">PDF</a>
            <a href={exportar("excel")} className="boton-sec">Excel</a>
          </>
        }
      >
        {inf.subtitulo}
      </Encabezado>

      {def.filtros.length > 0 && (
        <Form action={`/panel/informes/${informe}`} className="mb-8 flex flex-wrap items-end gap-3">
          {def.filtros.includes("meses") && (
            <label>
              <span className="rotulo">Meses</span>
              <select name="meses" defaultValue={sp.meses ?? "6"} className="campo mt-1">
                {[3, 6, 12, 24, 48].map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
          )}
          {def.filtros.includes("rango") && (
            <>
              <label><span className="rotulo">Desde</span><input type="date" name="fi" defaultValue={sp.fi} className="campo mt-1" /></label>
              <label><span className="rotulo">Hasta</span><input type="date" name="ff" defaultValue={sp.ff} className="campo mt-1" /></label>
            </>
          )}
          {def.filtros.includes("pagaduria") && (
            <label className="min-w-64">
              <span className="rotulo">Pagaduría</span>
              <select name="pag" defaultValue={sp.pag ?? ""} className="campo mt-1">
                <option value="">Todas</option>
                {pagadurias.map((p) => <option key={`${p.tipo}|${p.id}`} value={`${p.tipo}|${p.id}`}>{p.nombre}</option>)}
              </select>
            </label>
          )}
          {def.filtros.includes("mes") && (
            <label><span className="rotulo">Mes</span><input type="month" name="mes" defaultValue={sp.mes} className="campo mt-1" /></label>
          )}
          {def.filtros.includes("dias") && (
            <label>
              <span className="rotulo">Próximos</span>
              <select name="dias" defaultValue={sp.dias ?? "30"} className="campo mt-1">
                {[7, 15, 30, 60, 90].map((d) => <option key={d} value={d}>{d} días</option>)}
              </select>
            </label>
          )}
          <BotonFiltrar>Aplicar</BotonFiltrar>
        </Form>
      )}

      {inf.cifras.length > 0 && (
        <section className="mb-12 grid grid-cols-2 gap-x-4 gap-y-7 sm:gap-x-8 xl:grid-cols-4">
          {inf.cifras.map((c) => <Cifra key={c.rotulo} rotulo={c.rotulo} valor={c.valor} nota={c.nota} tono={c.tono} />)}
        </section>
      )}

      <div className="space-y-12">
        {inf.tablas.map((t, i) => (
          <section key={i}>
            {t.titulo && <h2 className="cifra mb-1 text-xl">{t.titulo}</h2>}
            {t.nota && <p className="mb-4 text-xs text-tinta-3">{t.nota}</p>}
            <Tabla t={t} />
          </section>
        ))}
      </div>

      {inf.notas.length > 0 && (
        <ul className="mt-10 space-y-1 border-t border-filete pt-4 text-xs text-tinta-3">
          {inf.notas.map((n) => <li key={n}>{n}</li>)}
        </ul>
      )}
    </>
  );
}
