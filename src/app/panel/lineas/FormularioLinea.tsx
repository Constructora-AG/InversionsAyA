"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { enviarSinReiniciar } from "@/components/enviarSinReiniciar";
import type { EstadoForm } from "@/lib/maestros/campos";

export interface ValoresLinea {
  nombre: string;
  interes: number;
  fianza: number;
  corretaje: number;
  corretaje_anual: number;
  seguro: number;
  cobro_seguro: number;
  minimo_prestamo: number;
  maximo_prestamo: number;
  plazo_minimo: number;
  plazo_maximo: number;
  periodicidad: number;
  directo: number;
}

const miles = (v: string | number) => {
  const d = String(v ?? "").replace(/\D/g, "");
  return d ? Number(d).toLocaleString("es-CO") : "";
};
const dec = (v: number | undefined) => (v === undefined ? "" : String(Number(v)));

export function FormularioLinea({
  accion,
  valores,
  usura,
  nuevo,
  soloLectura = false,
}: {
  accion: (prev: EstadoForm, form: FormData) => Promise<EstadoForm>;
  valores?: ValoresLinea;
  /** Tasa de usura vigente (% EA), para advertir; no bloquea, igual que el original. */
  usura: number | null;
  nuevo: boolean;
  soloLectura?: boolean;
}) {
  const [estado, enviar, enviando] = useActionState(accion, {});
  const [cobro, setCobro] = useState(String(valores?.cobro_seguro ?? 2));
  const [interes, setInteres] = useState(dec(valores?.interes));
  const [periodicidad, setPeriodicidad] = useState(String(valores?.periodicidad ?? 1));
  const sobreUsura = usura !== null && Number(interes.replace(",", ".")) > usura;
  const unidad = periodicidad === "0" ? "quincenas" : "meses";

  return (
    <form action={enviar} onSubmit={enviarSinReiniciar(enviar)} className="max-w-3xl space-y-8" noValidate>
      <fieldset disabled={soloLectura} className="grid gap-4 sm:grid-cols-2">
        <legend className="cifra mb-4 text-xl">Producto</legend>
        <label className="sm:col-span-2">
          <span className="rotulo">Nombre</span>
          <input name="nombre" defaultValue={valores?.nombre} required className="campo mt-1" />
        </label>
        <label>
          <span className="rotulo">Periodicidad de las cuotas</span>
          <select name="periodicidad" value={periodicidad} onChange={(e) => setPeriodicidad(e.target.value)} className="campo mt-1">
            <option value="1">Mensual</option>
            <option value="0">Quincenal</option>
          </select>
        </label>
        <label>
          <span className="rotulo">Forma de pago</span>
          <select name="directo" defaultValue={String(valores?.directo ?? 0)} className="campo mt-1">
            <option value="0">Libranza (descuento por nómina)</option>
            <option value="1">Pago directo</option>
          </select>
        </label>
      </fieldset>

      <fieldset disabled={soloLectura} className="grid gap-4 sm:grid-cols-3">
        <legend className="cifra mb-4 text-xl">Costos</legend>
        <label>
          <span className="rotulo">Tasa de interés anual (% EA)</span>
          <input name="interes" value={interes} onChange={(e) => setInteres(e.target.value)} inputMode="decimal" required className="campo mt-1 text-right tabular-nums" />
        </label>
        <label>
          <span className="rotulo">Fianza (%)</span>
          <input name="fianza" defaultValue={dec(valores?.fianza ?? 0)} inputMode="decimal" required className="campo mt-1 text-right tabular-nums" />
        </label>
        <label>
          <span className="rotulo">Corretaje (%)</span>
          <input name="corretaje" defaultValue={dec(valores?.corretaje ?? 0)} inputMode="decimal" required className="campo mt-1 text-right tabular-nums" />
        </label>
        <label className="sm:col-span-3">
          <span className="rotulo">¿El corretaje se cobra cada año?</span>
          <select name="corretaje_anual" defaultValue={String(valores?.corretaje_anual ?? 0)} className="campo mt-1">
            <option value="0">No, solo al originar el crédito</option>
            <option value="1">Sí, recarga sobre el saldo en cada aniversario</option>
          </select>
        </label>
        {sobreUsura && (
          <p className="text-sm text-terracota sm:col-span-3">
            La tasa supera la tasa de usura vigente ({usura!.toLocaleString("es-CO")} % EA). Puede guardarla, pero revise antes de usarla.
          </p>
        )}
      </fieldset>

      <fieldset disabled={soloLectura} className="grid gap-4 sm:grid-cols-2">
        <legend className="cifra mb-4 text-xl">Seguro</legend>
        <label>
          <span className="rotulo">Cobro del seguro</span>
          <select name="cobro_seguro" value={cobro} onChange={(e) => setCobro(e.target.value)} className="campo mt-1">
            <option value="0">En la cuota (tasa por millón)</option>
            <option value="1">Variable, prorrateado dentro del pagaré</option>
            <option value="2">Fijo, monto sumado al pagaré</option>
          </select>
        </label>
        <label>
          <span className="rotulo">{cobro === "2" ? "Valor del seguro ($)" : "Tasa del seguro (por millón)"}</span>
          <input name="seguro" defaultValue={dec(valores?.seguro ?? 0)} inputMode="decimal" required className="campo mt-1 text-right tabular-nums" />
        </label>
      </fieldset>

      <fieldset disabled={soloLectura} className="grid gap-4 sm:grid-cols-2">
        <legend className="cifra mb-4 text-xl">Montos y plazos</legend>
        <label>
          <span className="rotulo">Préstamo mínimo</span>
          <input
            name="minimo_prestamo"
            defaultValue={valores ? miles(Math.round(valores.minimo_prestamo)) : ""}
            onChange={(e) => (e.currentTarget.value = miles(e.currentTarget.value))}
            inputMode="numeric"
            required
            className="campo mt-1 text-right tabular-nums"
          />
        </label>
        <label>
          <span className="rotulo">Préstamo máximo</span>
          <input
            name="maximo_prestamo"
            defaultValue={valores ? miles(Math.round(valores.maximo_prestamo)) : ""}
            onChange={(e) => (e.currentTarget.value = miles(e.currentTarget.value))}
            inputMode="numeric"
            required
            className="campo mt-1 text-right tabular-nums"
          />
        </label>
        <label>
          <span className="rotulo">Plazo mínimo ({unidad})</span>
          <input name="plazo_minimo" defaultValue={valores?.plazo_minimo ?? 1} inputMode="numeric" required className="campo mt-1 text-right tabular-nums" />
        </label>
        <label>
          <span className="rotulo">Plazo máximo ({unidad})</span>
          <input name="plazo_maximo" defaultValue={valores?.plazo_maximo ?? ""} inputMode="numeric" required className="campo mt-1 text-right tabular-nums" />
        </label>
      </fieldset>

      {estado.error && <p role="alert" className="text-sm text-terracota">{estado.error}</p>}
      {estado.ok && <p role="status" className="text-sm text-verde">{estado.mensaje}</p>}

      <div className="flex items-center gap-3 border-t-[1.5px] border-tinta pt-5">
        {!soloLectura && (
          <button className="boton" disabled={enviando}>{enviando ? "Guardando…" : nuevo ? "Crear línea" : "Guardar cambios"}</button>
        )}
        <Link href="/panel/lineas" className="boton-sec">Volver</Link>
      </div>
      {!nuevo && !soloLectura && (
        <p className="text-xs text-tinta-3">
          Los cambios aplican a las solicitudes nuevas. Las solicitudes y créditos existentes conservan las condiciones con que se originaron.
        </p>
      )}
    </form>
  );
}
