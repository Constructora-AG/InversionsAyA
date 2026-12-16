"use client";

import { useActionState, useMemo, useState } from "react";
import { diasEntre, registrarPago, tasaParaDias, type CobroSeguro } from "@/lib/finanzas/motor";
import { proyectarTrasAbono } from "@/lib/finanzas/extraordinarias";
import { valorParaCancelar, valorSugerido } from "@/lib/finanzas/proyeccion";
import { cop } from "@/lib/formato";
import { enviarSinReiniciar } from "@/components/enviarSinReiniciar";
import { registrarPagoAccion, type EstadoPago } from "./acciones";

interface Props {
  credito: number;
  saldoAnterior: number;
  periodoAnterior: number;
  fechaUltimoPago: string;
  interesEA: number;
  cobroSeguro: CobroSeguro;
  seguro: number;
  hoy: string;
  /** Cuota vigente (solicitudes.valor_cuota) y plazo total, para los abonos extraordinarios. */
  valorCuota: number;
  tiempoMeses: number;
  mensual: boolean;
  /** Línea con corretaje anual y su porcentaje: el abono recalcula el recargo del aniversario (provisional). */
  corretajeAnual: boolean;
  corretaje: number;
  /** El crédito tiene extraordinarias pactadas: al abonar se mantienen la cuota y el plazo. */
  conPactadas: boolean;
  /** El abono extraordinario recalcula el plazo: requiere el permiso de recálculo. */
  puedeAbonar: boolean;
  /** Abonos extraordinarios ya registrados: no cuentan en el número de cuota visible. */
  abonosPrevios: number;
}

const aNumero = (t: string) => {
  const s = t.trim().replace(/\s|\$/g, "");
  if (!s) return NaN;
  return Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/\.(?=\d{3}(\D|$))/g, ""));
};

/**
 * El resultado vive aquí y los campos en un componente aparte: al registrar un pago los campos se
 * montan de nuevo con los datos del siguiente (key), y el mensaje no se puede perder con ellos.
 */
export function FormularioPago(p: Props) {
  const accion = registrarPagoAccion.bind(null, p.credito);
  const [estado, enviar, enviando] = useActionState<EstadoPago, FormData>(accion, {});

  return (
    <form action={enviar} onSubmit={enviarSinReiniciar(enviar)} className="border-[1.5px] border-tinta bg-hoja p-5">
      <h2 className="cifra text-xl">Registrar pago</h2>
      <p className="mt-1 text-xs text-tinta-3">
        El interés se cobra por los días transcurridos desde el último pago, a la tasa efectiva anual del crédito.
      </p>
      {estado.ok && <p role="status" className="mt-4 text-sm text-verde">{estado.mensaje}</p>}
      <CamposPago key={p.periodoAnterior} {...p} estado={estado} enviando={enviando} />
    </form>
  );
}

function CamposPago(p: Props & { estado: EstadoPago; enviando: boolean }) {
  const { estado, enviando } = p;
  const [fecha, setFecha] = useState(p.hoy);
  // null = el usuario no ha escrito un valor: se propone el que corresponda a la fecha elegida.
  const [valorEscrito, setValorEscrito] = useState<string | null>(null);
  const sugerido = valorSugerido({
    valorCuota: p.valorCuota, saldo: p.saldoAnterior, fechaUltimoPago: p.fechaUltimoPago,
    fecha: fecha > p.fechaUltimoPago ? fecha : p.fechaUltimoPago, interesEA: p.interesEA, cobroSeguro: p.cobroSeguro, seguro: p.seguro,
  });
  const valor = valorEscrito ?? String(sugerido);
  const [verSaldo, setVerSaldo] = useState(false);
  const [extraordinario, setExtraordinario] = useState(false);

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

  const cuotasPendientes = Math.max(1, p.tiempoMeses - p.periodoAnterior);
  // Cómo quedarían las cuotas restantes si el pago se marca como abono extraordinario.
  const abono = useMemo(() => {
    if (!extraordinario || !vista.ok || vista.terminado) return null;
    return proyectarTrasAbono({
      saldo: vista.saldo, periodoAbono: vista.periodo, cuotasPendientes, valorCuota: p.valorCuota,
      interesEA: p.interesEA, mensual: p.mensual, seguro: p.seguro, cobroSeguro: p.cobroSeguro,
      corretajeAnual: p.corretajeAnual ? { porcentaje: p.corretaje, cuotasPagadas: Math.max(0, p.periodoAnterior - p.abonosPrevios) } : null,
      mantenerPlazo: p.conPactadas,
    });
  }, [extraordinario, vista, cuotasPendientes, p]);

  return (
    <>
      <input type="hidden" name="periodo_anterior" value={p.periodoAnterior} />
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="rotulo">Fecha del pago</span>
          <input type="date" name="fecha" value={fecha} min={p.fechaUltimoPago} max={p.hoy} onChange={(e) => setFecha(e.target.value)} required className="campo mt-1" />
        </label>
        <label className="block">
          <span className="rotulo">Valor pagado</span>
          <input name="valor" inputMode="decimal" value={valor} onChange={(e) => setValorEscrito(e.target.value)} required className="campo mt-1 text-right tabular-nums" />
        </label>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-filete pt-4 text-sm">
        {vista.ok ? (
          <>
            <dt className="text-tinta-3">Cuota n.º</dt>
            <dd className="text-right tabular-nums">
              {extraordinario ? <span className="text-xs font-semibold uppercase tracking-wide text-ocre">Extraordinaria</span> : vista.periodo - p.abonosPrevios}
            </dd>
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
                <button type="button" className="underline" onClick={() => setValorEscrito(String(saldoHoy.total))}>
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

      {p.puedeAbonar && <fieldset className="mt-5 border-t border-filete pt-4">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="extraordinario" value="1" checked={extraordinario} onChange={(e) => setExtraordinario(e.target.checked)}
            className="mt-1" />
          <span>
            <span className="font-semibold">Abono extraordinario</span>
            <span className="block text-xs text-tinta-3">
              {p.conPactadas
                ? "Extraordinaria pactada: la cuota ya la descontaba, así que la cuota y el plazo se mantienen."
                : "Pago adicional a capital. No reemplaza ninguna cuota ni cambia su valor: el crédito termina antes."}
              {p.corretajeAnual && " Este crédito cobra corretaje anual: por ahora el recargo del aniversario se calcula sobre el saldo después del abono."}
            </span>
          </span>
        </label>
        {extraordinario && (
          <div className="mt-3 space-y-2 pl-6 text-sm">
            {vista.ok && vista.terminado && <p className="text-xs text-verde">Este pago salda el crédito: no hay cuotas que recalcular.</p>}
            {abono && !abono.ok && <p className="text-xs text-terracota">{abono.mensaje}</p>}
            {abono?.ok && (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                <dt className="text-tinta-3">Cuota</dt>
                <dd className="text-right tabular-nums">
                  {cop(abono.valorCuota)}{" "}
                  <span className="text-tinta-3">{Math.abs(abono.valorCuota - p.valorCuota) < 1 ? "(sin cambio)" : `(antes ${cop(p.valorCuota)})`}</span>
                </dd>
                <dt className="text-tinta-3">Cuotas restantes</dt>
                <dd className="text-right tabular-nums">{cuotasPendientes} → <strong>{abono.cuotasRestantes}</strong></dd>
                <dd className="col-span-2 text-tinta-3">
                  El abono aparece como fila «Extraordinaria», sin número; las cuotas siguen su numeración.
                </dd>
              </dl>
            )}
          </div>
        )}
      </fieldset>}

      {estado.error && <p role="alert" className="mt-4 text-sm text-terracota">{estado.error}</p>}
      {estado.repetido && (
        <label className="mt-3 flex items-start gap-2 text-sm">
          <input type="checkbox" name="confirmar_repetido" value="1" className="mt-1 accent-terracota" />
          Confirmo que es otro pago distinto, con la misma fecha y el mismo valor.
        </label>
      )}

      <button className="boton mt-5 w-full justify-center" disabled={enviando || !vista.ok}>
        {enviando ? "Registrando…" : "Registrar pago"}
      </button>
    </>
  );
}
