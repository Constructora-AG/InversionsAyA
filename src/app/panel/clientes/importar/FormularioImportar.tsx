"use client";

import { useActionState } from "react";
import { importarClientes, type EstadoImportacion } from "../acciones";

export function FormularioImportar({ pagadurias, inicial }: { pagadurias: { tipo: string; id: string; nombre: string }[]; inicial?: string }) {
  const [estado, enviar, enviando] = useActionState<EstadoImportacion, FormData>(importarClientes, {});

  return (
    <div className="max-w-3xl space-y-8">
      <form action={enviar} className="space-y-5 border-[1.5px] border-tinta bg-hoja p-5">
        <label className="block">
          <span className="rotulo">Pagaduría de los clientes</span>
          <select name="pagaduria" defaultValue={inicial ?? ""} required className="campo mt-1">
            <option value="">Seleccione…</option>
            {pagadurias.map((p) => (
              <option key={`${p.tipo}|${p.id}`} value={`${p.tipo}|${p.id}`}>{p.nombre}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="rotulo">Archivo Excel (.xlsx, máximo 3,5 MB)</span>
          <input
            type="file"
            name="archivo"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            required
            className="campo mt-1 file:mr-3 file:border-0 file:bg-tinta file:px-3 file:py-1 file:text-papel"
          />
        </label>
        <button className="boton" disabled={enviando}>{enviando ? "Importando…" : "Importar clientes"}</button>
      </form>

      {estado.error && <p role="alert" className="border-l-[3px] border-terracota bg-terracota-claro/60 px-4 py-3 text-sm">{estado.error}</p>}

      {estado.mensaje && (
        <section aria-live="polite" className="space-y-4">
          <p className={`border-l-[3px] px-4 py-3 text-sm ${estado.errores?.length ? "border-ocre bg-ocre-claro/60" : "border-verde bg-verde-claro/60"}`}>
            {estado.mensaje}.
          </p>
          {!!estado.errores?.length && (
            <table className="tabla">
              <thead>
                <tr>
                  <th>Fila</th>
                  <th>Problema</th>
                </tr>
              </thead>
              <tbody>
                {estado.errores.map((e, i) => (
                  <tr key={i}>
                    <td className="font-mono text-xs">{e.fila}</td>
                    <td className="text-sm">{e.mensaje}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </div>
  );
}
