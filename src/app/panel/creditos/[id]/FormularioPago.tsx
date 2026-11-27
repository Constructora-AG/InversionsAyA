"use client";

import { useActionState, useMemo, useState } from "react";
import { registrarPago, type CobroSeguro } from "@/lib/finanzas/motor";
import { cop } from "@/lib/formato";
import { registrarPagoAccion, type EstadoPago } from "./acciones";

interface Props {
  credito: number;
  saldoAnterior: number;
  periodoAnterior: number;
  fechaUltimoPago: string;
  interesEA: number;
  cobroSeguro: CobroSeguro;
  seguro: number;
  cuotaSugerida: number;
  hoy: string;
}

const aNumero = (t: string) => {
  const s = t.trim().replace(/\s|\$/g, "");
  if (!s) return NaN;
  return Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/\.(?=\d{3}(\D|$))/g, ""));
};

export function FormularioPago(p: Props) {
  const accion = registrarPagoAccion.bind(null, p.credito);
  const [estado, enviar, enviando] = useActionState<EstadoPago, FormData>(accion, {});
  const [fecha, setFecha] = useState(p.hoy);
  const [valor, setValor] = useState(String(Math.round(p.cuotaSugerida)));

  const vista = useMemo(
    () =>
      registrarPago({
        saldoAnterior: p.saldoAnterior,
        periodoAnterior: p.periodoAnterior,
        fechaUltimoPago: p.fechaUltimoPago,
        fecha,
        valor: aNumero(valor),
        interesEA: p.interesEA,
        cobroSeguro: p.cobroSeguro,
        seguro: p.seguro,
      }),
    [fecha, valor, p],
  );

  return (
    <form action={enviar} className="border-[1.5px] border-tinta bg-hoja p-5">
      <h2 className="cifra text-xl">Registrar pago</h2>
      <p className="mt-1 text-xs text-tinta-3">
        El interés se cobra por los días transcurridos desde el último pago, a la tasa efectiva anual del crédito.
      </p>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="rotulo">Fecha del pago</span>
          <input type="date" name="fecha" value={fecha} min={p.fechaUltimoPago} max={p.hoy} onChange={(e) => setFecha(e.target.value)} required className="campo mt-1" />
        </label>
        <label className="block">
          <span className="rotulo">Valor pagado</span>
          <input name="valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} required className="campo mt-1 text-right tabular-nums" />
        </label>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-filete pt-4 text-sm">
        {vista.ok ? (
          <>
            <dt className="text-tinta-3">Cuota n.º</dt>
            <dd className="text-right tabular-nums">{vista.periodo}</dd>
            <dt className="text-tinta-3">Días desde el último pago</dt>
            <dd className="text-right tabular-nums">{vista.dias}</dd>
            <dt className="text-tinta-3">Intereses</dt>
            <dd className="text-right tabular-nums">{cop(vista.intereses)}</dd>
            {vista.seguro > 0 && (
              <>
                <dt className="text-tinta-3">Seguro</dt>
                <dd className="text-right tabular-nums">{cop(vista.seguro)}</dd>
              </>
            )}
            <dt className="text-tinta-3">Abono a capital</dt>
            <dd className="text-right tabular-nums">{cop(vista.capital)}</dd>
            <dt className="font-semibold">Saldo después del pago</dt>
            <dd className="text-right font-semibold tabular-nums">{cop(vista.saldo)}</dd>
            {vista.terminado && (
              <dd className="col-span-2 text-xs text-verde">Con este pago el crédito queda saldado.</dd>
            )}
          </>
        ) : (
          <dd className="col-span-2 text-xs text-terracota">{vista.mensaje}</dd>
        )}
      </dl>

      {estado.error && <p role="alert" className="mt-4 text-sm text-terracota">{estado.error}</p>}
      {estado.ok && <p role="status" className="mt-4 text-sm text-verde">{estado.mensaje}</p>}

      <button className="boton mt-5 w-full justify-center" disabled={enviando || !vista.ok}>
        {enviando ? "Registrando…" : "Registrar pago"}
      </button>
    </form>
  );
}
