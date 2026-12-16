"use client";

import Link from "next/link";
import { useActionState } from "react";
import { enviarSinReiniciar } from "@/components/enviarSinReiniciar";
import type { EstadoForm } from "@/lib/maestros/campos";

export interface ValoresCliente {
  id: string;
  nombre: string;
  direccion: string;
  telefono: string;
  email: string;
  pagaduria: string; // "tipo|id"
  cargo: string;
  ingreso_promedio: number;
  fecha_ingreso: string | null;
  retirado: number;
}

const miles = (v: string | number) => {
  const d = String(v ?? "").replace(/\D/g, "");
  return d ? Number(d).toLocaleString("es-CO") : "";
};

export function FormularioCliente({
  accion,
  valores,
  pagadurias,
  nuevo,
}: {
  accion: (prev: EstadoForm, form: FormData) => Promise<EstadoForm>;
  valores?: ValoresCliente;
  pagadurias: { tipo: string; id: string; nombre: string; activo: number }[];
  nuevo: boolean;
}) {
  const [estado, enviar, enviando] = useActionState(accion, {});

  return (
    <form action={enviar} onSubmit={enviarSinReiniciar(enviar)} className="max-w-3xl space-y-8" noValidate>
      <fieldset className="grid gap-4 sm:grid-cols-[8rem_1fr]">
        <legend className="cifra mb-4 text-xl">Identificación</legend>
        <label>
          <span className="rotulo">Tipo</span>
          <input value="CC" readOnly className="campo mt-1 bg-papel-2" aria-label="Tipo de documento" />
        </label>
        <label>
          <span className="rotulo">Cédula</span>
          <input
            name="id"
            defaultValue={valores?.id}
            readOnly={!nuevo}
            required
            inputMode="numeric"
            className={`campo mt-1 ${nuevo ? "" : "bg-papel-2"}`}
          />
        </label>
        <label className="sm:col-span-2">
          <span className="rotulo">Nombre completo</span>
          <input name="nombre" defaultValue={valores?.nombre} required className="campo mt-1 uppercase" />
        </label>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="cifra mb-4 text-xl">Empleo</legend>
        <label className="sm:col-span-2">
          <span className="rotulo">Pagaduría</span>
          <select name="pagaduria" defaultValue={valores?.pagaduria ?? ""} required className="campo mt-1">
            <option value="">Seleccione…</option>
            {pagadurias.map((p) => (
              <option key={`${p.tipo}|${p.id}`} value={`${p.tipo}|${p.id}`}>
                {p.nombre}
                {Number(p.activo) === 1 ? "" : " (inactiva)"}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="rotulo">Cargo</span>
          <input name="cargo" defaultValue={valores?.cargo} required className="campo mt-1" />
        </label>
        <label>
          <span className="rotulo">Ingreso promedio</span>
          <input
            name="ingreso_promedio"
            defaultValue={valores ? miles(Math.round(valores.ingreso_promedio)) : ""}
            onChange={(e) => (e.currentTarget.value = miles(e.currentTarget.value))}
            inputMode="numeric"
            required
            className="campo mt-1 text-right tabular-nums"
          />
        </label>
        <label>
          <span className="rotulo">Fecha de ingreso</span>
          <input type="date" name="fecha_ingreso" defaultValue={valores?.fecha_ingreso?.slice(0, 10) ?? ""} className="campo mt-1" />
        </label>
        <label>
          <span className="rotulo">Estado</span>
          <select name="retirado" defaultValue={String(valores?.retirado ?? 0)} className="campo mt-1">
            <option value="0">No retirado</option>
            <option value="1">Retirado</option>
          </select>
        </label>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="cifra mb-4 text-xl">Contacto</legend>
        <label className="sm:col-span-2">
          <span className="rotulo">Dirección</span>
          <input name="direccion" defaultValue={valores?.direccion} className="campo mt-1" />
        </label>
        <label>
          <span className="rotulo">Teléfono</span>
          <input name="telefono" defaultValue={valores?.telefono === "0" ? "" : valores?.telefono} inputMode="tel" className="campo mt-1" />
        </label>
        <label>
          <span className="rotulo">Correo electrónico</span>
          <input name="email" type="email" defaultValue={valores?.email} className="campo mt-1" />
        </label>
      </fieldset>

      {estado.error && <p role="alert" className="text-sm text-terracota">{estado.error}</p>}
      {estado.ok && <p role="status" className="text-sm text-verde">{estado.mensaje}</p>}

      <div className="flex items-center gap-3 border-t-[1.5px] border-tinta pt-5">
        <button className="boton" disabled={enviando}>{enviando ? "Guardando…" : nuevo ? "Crear cliente" : "Guardar cambios"}</button>
        <Link href="/panel/clientes" className="boton-sec">Volver</Link>
      </div>
    </form>
  );
}
