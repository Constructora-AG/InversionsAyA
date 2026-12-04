import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { COBRO_SEGURO, cop, pct, PERIODICIDAD } from "@/lib/formato";
import { usuraVigente } from "@/lib/maestros/usura";
import { Aviso, Encabezado, Sello, Vacio } from "@/components/ui";
import Form from "next/form";
import { BotonFiltrar } from "@/components/BotonFiltrar";

export const metadata: Metadata = { title: "Líneas de crédito" };

interface Linea {
  id: number; nombre: string; interes: number; fianza: number; corretaje: number; corretaje_anual: number;
  seguro: number; cobro_seguro: number; minimo_prestamo: number; maximo_prestamo: number;
  plazo_minimo: number; plazo_maximo: number; periodicidad: number; directo: number;
}

export default async function Lineas({ searchParams }: { searchParams: Promise<{ q?: string; ok?: string }> }) {
  const u = await exigirUsuario("linea_credito_ver");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();

  let consulta = db().from("lineas_creditos").select("*");
  if (q) consulta = consulta.ilike("nombre", `%${q.replace(/[%_]/g, "")}%`);
  const [lineasR, relR, usura] = await Promise.all([
    consulta.order("nombre"),
    db().from("pagadurias_lineas_credito").select("linea_credito"),
    usuraVigente(),
  ]);
  const lineas = ok(lineasR) as Linea[];
  const usos = new Map<number, number>();
  for (const r of ok(relR) as { linea_credito: number }[]) usos.set(r.linea_credito, (usos.get(r.linea_credito) ?? 0) + 1);

  return (
    <>
      <Encabezado
        rotulo="Maestros"
        titulo="Líneas de crédito"
        acciones={
          <>
            <a href="/panel/lineas/exportar?formato=xlsx" download className="boton-sec">Excel</a>
            <a href="/panel/lineas/exportar?formato=pdf" target="_blank" rel="noopener" className="boton-sec">PDF</a>
            {u.puede("linea_credito_nuevo") && <Link href="/panel/lineas/nueva" className="boton">Nueva línea</Link>}
          </>
        }
      >
        Productos de crédito: tasa, costos, seguro, montos y plazos.
        {usura !== null && <> Tasa de usura vigente: <strong>{pct(usura)} EA</strong>.</>}
      </Encabezado>

      {sp.ok && <div className="mb-6"><Aviso tono="verde">{sp.ok}</Aviso></div>}

      <Form action="/panel/lineas" className="mb-6 flex flex-wrap items-end gap-3" role="search">
        <label className="min-w-64 flex-1">
          <span className="rotulo">Buscar</span>
          <input name="q" defaultValue={q} placeholder="Nombre de la línea" className="campo mt-1" />
        </label>
        <BotonFiltrar>Buscar</BotonFiltrar>
      </Form>

      {lineas.length === 0 ? (
        <Vacio>No hay líneas de crédito con esos criterios.</Vacio>
      ) : (
        <div className="overflow-x-auto">
          <table className="tabla">
            <thead>
              <tr>
                <th>Línea</th>
                <th className="num">Tasa EA</th>
                <th className="num">Corretaje</th>
                <th className="num">Fianza</th>
                <th>Seguro</th>
                <th className="num">Monto</th>
                <th className="num">Plazo</th>
                <th className="num">Pagadurías</th>
              </tr>
            </thead>
            <tbody>
              {lineas.map((l) => (
                <tr key={l.id}>
                  <td>
                    <Link href={`/panel/lineas/${l.id}`} className="hover:underline">{l.nombre}</Link>
                    <span className="block text-xs text-tinta-3">
                      {PERIODICIDAD[l.periodicidad]} · {Number(l.directo) === 1 ? "Pago directo" : "Libranza"}
                    </span>
                  </td>
                  <td className="num">
                    {pct(l.interes)}
                    {usura !== null && Number(l.interes) > usura && <span className="block"><Sello tono="terracota">Sobre usura</Sello></span>}
                  </td>
                  <td className="num">
                    {pct(l.corretaje)}
                    {Number(l.corretaje_anual) === 1 && <span className="block text-xs text-tinta-3">anual</span>}
                  </td>
                  <td className="num">{pct(l.fianza)}</td>
                  <td className="text-xs">
                    {Number(l.cobro_seguro) === 2 ? cop(l.seguro) : `${Number(l.seguro).toLocaleString("es-CO")} /millón`}
                    <span className="block text-tinta-3">{COBRO_SEGURO[l.cobro_seguro]}</span>
                  </td>
                  <td className="num text-xs">
                    {cop(l.minimo_prestamo)}
                    <span className="block">{cop(l.maximo_prestamo)}</span>
                  </td>
                  <td className="num text-xs">{l.plazo_minimo} – {l.plazo_maximo}</td>
                  <td className="num">{usos.get(l.id) ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
