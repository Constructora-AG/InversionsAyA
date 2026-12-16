"use client";

import Link from "next/link";
import { useActionState } from "react";
import { enviarSinReiniciar } from "@/components/enviarSinReiniciar";
import type { EstadoForm } from "@/lib/maestros/campos";

export interface ValoresTercero {
  tipo: string;
  id: string;
  nombre: string;
  direccion: string;
  telefono: string;
  email: string;
  activo: number;
}

const TIPOS: Record<string, string> = { NIT: "NIT", CC: "Cédula", TI: "Tarjeta de identidad", CE: "Cédula de extranjería" };

export function FormularioTercero({
  accion,
  valores,
  nuevo,
  rol,
  soloLectura = false,
}: {
  accion: (prev: EstadoForm, form: FormData) => Promise<EstadoForm>;
  valores?: ValoresTercero;
  nuevo: boolean;
  rol: string;
  soloLectura?: boolean;
}) {
  const [estado, enviar, enviando] = useActionState(accion, {});

  return (
    <form action={enviar} onSubmit={enviarSinReiniciar(enviar)} className="max-w-2xl space-y-8" noValidate>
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
            <option value="1">Activo</option>
            <option value="0">Inactivo</option>
          </select>
        </label>
      </fieldset>

      <fieldset disabled={soloLectura} className="grid gap-4 sm:grid-cols-2">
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
        {!soloLectura && (
          <button className="boton" disabled={enviando}>{enviando ? "Guardando…" : nuevo ? "Crear tercero" : "Guardar cambios"}</button>
        )}
        <Link href={`/panel/terceros?rol=${rol}`} className="boton-sec">Volver</Link>
      </div>
    </form>
  );
}
