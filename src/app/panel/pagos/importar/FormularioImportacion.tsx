"use client";

import { useActionState } from "react";
import Link from "next/link";
import { cop } from "@/lib/formato";
import { importarPagos, type EstadoImportacion } from "./acciones";

export function FormularioImportacion({ hoy }: { hoy: string }) {
  const [estado, enviar, enviando] = useActionState<EstadoImportacion, FormData>(importarPagos, {});

  return (
    <div className="space-y-8">
      <form action={enviar} className="grid max-w-3xl gap-4 border-[1.5px] border-tinta bg-hoja p-5 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
        <label>
          <span className="rotulo">Fecha de pago</span>
          <input type="date" name="fecha" defaultValue={hoy} max={hoy} required className="campo mt-1" />
        </label>
        <label>
          <span className="rotulo">Archivo de Excel (.xlsx, máx. 3,5 MB)</span>
          <input type="file" name="archivo" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required className="campo mt-1 file:mr-3 file:border-0 file:bg-papel-2 file:px-2 file:py-1" />
        </label>
        <button className="boton justify-center" disabled={enviando}>{enviando ? "Importando…" : "Importar pagos"}</button>
      </form>

      {estado.error && <p role="alert" className="text-sm text-terracota">{estado.error}</p>}

      {estado.resumen && (
        <section aria-labelledby="t-resultado">
          <h2 id="t-resultado" className="cifra mb-1 text-xl">{estado.resumen}</h2>
          <p className="mb-4 text-xs text-tinta-3">Las filas con error no se registraron; corríjalas y vuelva a importar solo esas filas.</p>
          <div className="overflow-x-auto">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Fila</th>
                  <th>Crédito</th>
                  <th className="num">Valor</th>
                  <th>Resultado</th>
                </tr>
              </thead>
              <tbody>
                {estado.filas?.map((f) => (
                  <tr key={f.fila}>
                    <td>{f.fila}</td>
                    <td>{f.ok ? <Link className="enlace font-mono text-xs" href={`/panel/creditos/${f.credito}`}>#{f.credito}</Link> : f.credito || "—"}</td>
                    <td className="num">{f.valor !== null ? cop(f.valor) : "—"}</td>
                    <td className={f.ok ? "text-verde" : "text-terracota"}>{f.mensaje}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
