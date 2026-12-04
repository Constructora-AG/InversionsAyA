"use client";

import { useActionState, useMemo, useState } from "react";
import { diasEntre, registrarPago, tasaParaDias, type CobroSeguro } from "@/lib/finanzas/motor";
import { valorParaCancelar } from "@/lib/finanzas/proyeccion";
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
  const [verSaldo, setVerSaldo] = useState(false);

  /** Saldo para cancelar a la fecha elegida: capital pendiente + intereses causados
   *  por los días corridos desde el último pago (sin intereses de cuotas futuras). */
  const saldoHoy = useMemo(() => {
    if (!fecha || fecha < p.fechaUltimoPago) return null;
    const dias = diasEntre(p.fechaUltimoPago, fecha);
    const intereses = p.saldoAnterior * tasaParaDias(p.interesEA / 100, dias);
    const seguro = p.cobroSeguro === 0 ? (p.saldoAnterior * p.seguro) / 1_000_000 : 0;
    const total = valorParaCancelar({
      saldo: p.saldoAnterior, fechaUltimoPago: p.fechaUltimoPago, fecha, interesEA: p.interesEA, cobroSeguro: p.cobroSeguro, seguro: p.seguro,
    });
    return { dias, intereses, seguro, total };
  }, [fecha, p]);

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

      <div className="mt-5 border-t border-filete pt-4">
        <button type="button" className="boton-sec w-full justify-center" onClick={() => setVerSaldo((v) => !v)} aria-expanded={verSaldo}>
          Calcular saldo
        </button>
        {verSaldo &&
          (saldoHoy ? (
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <dt className="text-tinta-3">Saldo de capital</dt>
              <dd className="text-right tabular-nums">{cop(p.saldoAnterior)}</dd>
              <dt className="text-tinta-3">Intereses al {fecha} ({saldoHoy.dias} días)</dt>
              <dd className="text-right tabular-nums">{cop(saldoHoy.intereses)}</dd>
              {saldoHoy.seguro > 0 && (
                <>
                  <dt className="text-tinta-3">Seguro</dt>
                  <dd className="text-right tabular-nums">{cop(saldoHoy.seguro)}</dd>
                </>
              )}
              <dt className="font-semibold">Saldo total a la fecha</dt>
              <dd className="text-right font-semibold tabular-nums">{cop(saldoHoy.total)}</dd>
              <dd className="col-span-2 text-xs text-tinta-3">
                Incluye solo los intereses causados hasta la fecha del pago; no incluye intereses de cuotas futuras.{" "}
                <button type="button" className="underline" onClick={() => setValor(String(saldoHoy.total))}>
                  Usar como valor pagado
                </button>
              </dd>
              <dd className="col-span-2">
                <a className="enlace text-sm" href={`/panel/creditos/${p.credito}/liquidacion?fecha=${fecha}`} target="_blank" rel="noopener">
                  Descargar liquidación con historial de pagos (PDF)
                </a>
              </dd>
            </dl>
          ) : (
            <p className="mt-3 text-xs text-terracota">Elija una fecha igual o posterior al último pago ({p.fechaUltimoPago}).</p>
          ))}
      </div>

      {estado.error && <p role="alert" className="mt-4 text-sm text-terracota">{estado.error}</p>}
      {estado.ok && <p role="status" className="mt-4 text-sm text-verde">{estado.mensaje}</p>}

      <button className="boton mt-5 w-full justify-center" disabled={enviando || !vista.ok}>
        {enviando ? "Registrando…" : "Registrar pago"}
      </button>
    </form>
  );
}
