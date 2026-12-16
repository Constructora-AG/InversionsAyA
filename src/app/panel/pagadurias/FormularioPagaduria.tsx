"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { enviarSinReiniciar } from "@/components/enviarSinReiniciar";
import type { EstadoForm } from "@/lib/maestros/campos";
import { PERIODICIDAD } from "@/lib/formato";
import { DIAS_GRACIA_MORA } from "@/lib/creditos/mora";

export interface ValoresPagaduria {
  tipo: string;
  id: string;
  nombre: string;
  direccion: string;
  telefono: string;
  email: string;
  ciudad: string;
  activo: number;
  diasGraciaMora: number | null;
  lineas: number[];
}

const TIPOS: Record<string, string> = { NIT: "NIT", CC: "Cédula", TI: "Tarjeta de identidad", CE: "Cédula de extranjería" };

export function FormularioPagaduria({
  accion,
  valores,
  lineas,
  nuevo,
  soloLectura = false,
}: {
  accion: (prev: EstadoForm, form: FormData) => Promise<EstadoForm>;
  valores?: ValoresPagaduria;
  lineas: { id: number; nombre: string; periodicidad: number; interes: number }[];
  nuevo: boolean;
  soloLectura?: boolean;
}) {
  const [estado, enviar, enviando] = useActionState(accion, {});
  const [marcadas, setMarcadas] = useState<Set<number>>(new Set(valores?.lineas ?? []));

  const alternar = (id: number) =>
    setMarcadas((m) => {
      const n = new Set(m);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <form action={enviar} onSubmit={enviarSinReiniciar(enviar)} className="max-w-3xl space-y-8" noValidate>
      <fieldset disabled={soloLectura} className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <legend className="cifra mb-4 text-xl">Identificación</legend>
        <label>
          <span className="rotulo">Tipo de documento</span>
          {nuevo ? (
            <select name="tipo" defaultValue={valores?.tipo ?? "NIT"} className="campo mt-1">
              {Object.entries(TIPOS).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
            </select>
          ) : (
            <>
              <input type="hidden" name="tipo" value={valores?.tipo} />
              <input value={TIPOS[valores?.tipo ?? ""] ?? valores?.tipo} readOnly className="campo mt-1 bg-papel-2" />
            </>
          )}
        </label>
        <label>
          <span className="rotulo">Identificación</span>
          <input name="id" defaultValue={valores?.id} readOnly={!nuevo} required className={`campo mt-1 ${nuevo ? "" : "bg-papel-2"}`} />
        </label>
        <label className="sm:col-span-2">
          <span className="rotulo">Nombre o razón social</span>
          <input name="nombre" defaultValue={valores?.nombre} required className="campo mt-1" />
        </label>
        <label>
          <span className="rotulo">Estado</span>
          <select name="activo" defaultValue={String(valores?.activo ?? 1)} className="campo mt-1">
            <option value="1">Activa</option>
            <option value="0">Inactiva</option>
          </select>
        </label>
        <label>
          <span className="rotulo">Plazo de mora (días)</span>
          <input
            name="dias_gracia_mora"
            type="number"
            min={1}
            max={365}
            step={1}
            inputMode="numeric"
            defaultValue={valores?.diasGraciaMora ?? ""}
            placeholder="General"
            className="campo mt-1"
          />
          <span className="mt-1 block text-xs text-tinta-3">
            Días sin pago antes de que un crédito de esta pagaduría entre en mora. Vacío = plazo general: {DIAS_GRACIA_MORA.quincenal} días quincenal, {DIAS_GRACIA_MORA.mensual} mensual.
          </span>
        </label>
      </fieldset>

      <fieldset disabled={soloLectura} className="grid gap-4 sm:grid-cols-2">
        <legend className="cifra mb-4 text-xl">Contacto</legend>
        <label className="sm:col-span-2">
          <span className="rotulo">Dirección</span>
          <input name="direccion" defaultValue={valores?.direccion} className="campo mt-1" />
        </label>
        <label>
          <span className="rotulo">Ciudad</span>
          <input name="ciudad" defaultValue={valores?.ciudad} className="campo mt-1" />
        </label>
        <label>
          <span className="rotulo">Teléfono</span>
          <input name="telefono" defaultValue={valores?.telefono} inputMode="tel" className="campo mt-1" />
        </label>
        <label className="sm:col-span-2">
          <span className="rotulo">Correo electrónico</span>
          <input name="email" type="email" maxLength={50} defaultValue={valores?.email} className="campo mt-1" />
        </label>
      </fieldset>

      <fieldset disabled={soloLectura}>
        <legend className="cifra mb-1 text-xl">Líneas de crédito habilitadas</legend>
        <p className="mb-4 text-xs text-tinta-3">
          Solo estas líneas se ofrecen a los clientes de la pagaduría (panel y portal). {marcadas.size} seleccionada(s).
        </p>
        <ul className="grid gap-x-6 sm:grid-cols-2">
          {lineas.map((l) => (
            <li key={l.id} className="border-b border-filete">
              <label className="flex cursor-pointer items-start gap-3 py-2 text-sm">
                <input
                  type="checkbox"
                  name="lineas"
                  value={l.id}
                  checked={marcadas.has(l.id)}
                  onChange={() => alternar(l.id)}
                  className="mt-0.5 size-4 accent-verde"
                />
                <span>
                  {l.nombre}
                  <span className="block text-xs text-tinta-3">
                    {PERIODICIDAD[l.periodicidad]} · {Number(l.interes).toLocaleString("es-CO")} % EA
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      {estado.error && <p role="alert" className="text-sm text-terracota">{estado.error}</p>}
      {estado.ok && <p role="status" className="text-sm text-verde">{estado.mensaje}</p>}

      <div className="flex items-center gap-3 border-t-[1.5px] border-tinta pt-5">
        {!soloLectura && (
          <button className="boton" disabled={enviando}>{enviando ? "Guardando…" : nuevo ? "Crear pagaduría" : "Guardar cambios"}</button>
        )}
        <Link href="/panel/pagadurias" className="boton-sec">Volver</Link>
      </div>
    </form>
  );
}
