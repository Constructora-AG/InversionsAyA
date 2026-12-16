"use client";

import { useActionState, useMemo, useState } from "react";
import { enviarSinReiniciar } from "@/components/enviarSinReiniciar";
import { recalcularCredito } from "@/lib/finanzas/recalculo";
import type { CobroSeguro } from "@/lib/finanzas/motor";
import { COBRO_SEGURO, cop } from "@/lib/formato";
import { recalcularAccion, type EstadoPago } from "./acciones";

interface Props {
  credito: number;
  datos: {
    montoSolicitado: number; interes: number; seguro: number; cobroSeguro: CobroSeguro; mensual: boolean;
    corretaje: number; fianza: number; corretajeAnual: boolean; valorCuota: number; ultimaCuota: number;
    cuotasRestantes: number; saldoActual: number; pagos: { id: number; periodo: number; cuota: number }[];
  };
}

const aNum = (t: string) => {
  const s = t.trim().replace(/\s|\$/g, "");
  if (!s) return NaN;
  return Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
};

export function FormularioRecalculo({ credito, datos: d }: Props) {
  const [abierto, setAbierto] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [interes, setInteres] = useState(String(d.interes));
  const [seguro, setSeguro] = useState(String(d.seguro));
  const [cobro, setCobro] = useState(String(d.cobroSeguro));
  const [cuotas, setCuotas] = useState(String(d.cuotasRestantes));
  const [corretaje, setCorretaje] = useState(String(d.corretaje));
  const [fianza, setFianza] = useState(String(d.fianza));
  const [estado, enviar, enviando] = useActionState<EstadoPago, FormData>(recalcularAccion.bind(null, credito), {});

  const vista = useMemo(() => {
    const v = [aNum(interes), aNum(seguro), aNum(corretaje), aNum(fianza)];
    if (!v.every((x) => Number.isFinite(x) && x >= 0) || !(v[0] > 0) || v[3] >= 100) return { ok: false as const, mensaje: "Revise los valores." };
    return recalcularCredito({
      montoSolicitado: d.montoSolicitado, interes: v[0], seguro: v[1], cobroSeguro: Number(cobro) as CobroSeguro,
      corretaje: v[2], fianza: v[3], corretajeAnual: d.corretajeAnual, mensual: d.mensual,
      cuotasRestantes: Number(cuotas), pagos: d.pagos,
    });
  }, [interes, seguro, cobro, cuotas, corretaje, fianza, d]);

  const recalcular = (fd: FormData) => { setConfirmando(false); enviar(fd); };

  if (!abierto) {
    return (
      <button type="button" className="boton-sec w-full justify-center" onClick={() => setAbierto(true)}>
        Recalcular crédito
      </button>
    );
  }

  return (
    <form
      action={recalcular}
      onSubmit={enviarSinReiniciar(recalcular)}
      className="space-y-4 border-[1.5px] border-tinta bg-hoja p-5"
    >
      <div>
        <h2 className="cifra text-xl">Recalcular crédito</h2>
        <p className="mt-1 text-xs text-tinta-3">
          Reconstruye el crédito desde el inicio con los nuevos parámetros y los {d.ultimaCuota} pagos ya realizados. El valor pagado y la fecha de cada pago no cambian; sí su reparto y el saldo.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label><span className="rotulo">Tasa EA (%)</span><input name="interes" value={interes} onChange={(e) => setInteres(e.target.value)} inputMode="decimal" className="campo mt-1 text-right" /></label>
        <label><span className="rotulo">Cuotas restantes</span><input name="cuotas_restantes" value={cuotas} onChange={(e) => setCuotas(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className="campo mt-1 text-right" /></label>
        <label><span className="rotulo">Corretaje (%)</span><input name="corretaje" value={corretaje} onChange={(e) => setCorretaje(e.target.value)} inputMode="decimal" className="campo mt-1 text-right" /></label>
        <label><span className="rotulo">Fianza (%)</span><input name="fianza" value={fianza} onChange={(e) => setFianza(e.target.value)} inputMode="decimal" className="campo mt-1 text-right" /></label>
        <label className="col-span-2"><span className="rotulo">Cobro del seguro</span>
          <select name="cobro_seguro" value={cobro} onChange={(e) => setCobro(e.target.value)} className="campo mt-1">
            {[0, 1, 2].map((c) => <option key={c} value={c}>{COBRO_SEGURO[c]}</option>)}
          </select>
        </label>
        <label className="col-span-2"><span className="rotulo">{cobro === "2" ? "Seguro (monto fijo)" : "Seguro (por millón)"}</span><input name="seguro" value={seguro} onChange={(e) => setSeguro(e.target.value)} inputMode="decimal" className="campo mt-1 text-right" /></label>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-filete pt-3 text-sm">
        {vista.ok ? (
          <>
            <dt className="text-tinta-3">Cuota actual</dt><dd className="text-right tabular-nums">{cop(d.valorCuota)}</dd>
            <dt className="font-semibold">Nueva cuota</dt><dd className="text-right font-semibold tabular-nums">{cop(vista.nuevoValorCuota)}</dd>
            <dt className="text-tinta-3">Saldo actual</dt><dd className="text-right tabular-nums">{cop(d.saldoActual)}</dd>
            <dt className="font-semibold">Saldo recalculado</dt><dd className="text-right font-semibold tabular-nums">{cop(vista.saldoReconstruido)}</dd>
            <dt className="text-tinta-3">Nuevo pagaré</dt><dd className="text-right tabular-nums">{cop(vista.valorPagare)}</dd>
            <dt className="text-tinta-3">Plazo total</dt><dd className="text-right tabular-nums">{vista.nuevoTiempo} cuotas</dd>
          </>
        ) : (
          <dd className="col-span-2 text-xs text-terracota">{vista.mensaje}</dd>
        )}
      </dl>

      {confirmando ? (
        <div role="alertdialog" className="border-l-[3px] border-ocre bg-ocre-claro/60 p-3 text-sm">
          ¿Recalcular el crédito #{credito}? Se reescribirán la tabla de amortización y el desglose de los pagos.
          <div className="mt-3 flex gap-2">
            <button className="boton flex-1 justify-center" disabled={enviando}>Sí, recalcular</button>
            <button type="button" className="boton-sec flex-1 justify-center" onClick={() => setConfirmando(false)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <button type="button" className="boton flex-1 justify-center" disabled={!vista.ok || enviando} onClick={() => setConfirmando(true)}>
            {enviando ? "Recalculando…" : "Recalcular"}
          </button>
          <button type="button" className="boton-sec" onClick={() => setAbierto(false)}>Cerrar</button>
        </div>
      )}
      {estado.error && <p role="alert" className="text-xs text-terracota">{estado.error}</p>}
      {estado.ok && <p role="status" className="text-xs text-verde">{estado.mensaje}</p>}
    </form>
  );
}
