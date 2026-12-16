"use client";

import { useActionState, useMemo, useState } from "react";
import { generarPlan, type CobroSeguro } from "@/lib/finanzas/motor";
import { planConExtraordinariasPactadas, type CuotaExtraordinaria } from "@/lib/finanzas/extraordinarias";
import { cop } from "@/lib/formato";
import { enviarSinReiniciar } from "@/components/enviarSinReiniciar";
import type { EstadoAccion } from "@/components/BotonAccion";
import { modificarSolicitud } from "./acciones";

interface Opcion { valor: string; nombre: string }
interface Props {
  consecutivo: number;
  estado: number;
  inicial: { monto: number; plazo: number; interes: number; seguro: number; banco: number; cuenta: string; tipoCuenta: number; corretaje: string; fianza: string; seguroTercero: string };
  fijos: { corretaje: number; fianza: number; cobroSeguro: CobroSeguro; mensual: boolean; corretajeAnual: boolean; minimo: number; maximo: number; plazoMinimo: number; plazoMaximo: number };
  /** Extraordinarias pactadas: la cuota se recalcula descontándolas (igual que al crear la solicitud). */
  pactadas?: { primera: string; extras: CuotaExtraordinaria[] } | null;
  bancos: { id: number; nombre: string }[];
  terceros: { corretaje: Opcion[]; fianza: Opcion[]; seguro: Opcion[] };
}

const digitos = (s: string) => s.replace(/\D/g, "");
const miles = (s: string) => (digitos(s) ? Number(digitos(s)).toLocaleString("es-CO") : "");
const aNum = (t: string) => {
  const s = t.trim();
  if (!s) return NaN;
  return Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/\.(?=\d{3}(\D|$))/g, ""));
};

const DECISIONES = {
  3: { etiqueta: "Guardar en proceso", clase: "boton-sec", confirmar: null as string | null },
  1: { etiqueta: "Aprobar y crear crédito", clase: "boton", confirmar: "¿Aprobar la solicitud con estas condiciones? Se crea el crédito en estado Pendiente." },
  2: { etiqueta: "Rechazar", clase: "boton-sec !border-terracota !text-terracota", confirmar: "¿Rechazar la solicitud? No se puede deshacer." },
} as const;

export function FormularioEdicion({ consecutivo, estado, inicial, fijos, bancos, terceros, pactadas }: Props) {
  const [monto, setMonto] = useState(String(Math.round(inicial.monto)));
  const [plazo, setPlazo] = useState(String(inicial.plazo));
  const [interes, setInteres] = useState(String(inicial.interes).replace(".", ","));
  const [seguro, setSeguro] = useState(String(inicial.seguro).replace(".", ","));
  const [banco, setBanco] = useState(String(inicial.banco || 0));
  const [cuenta, setCuenta] = useState(inicial.cuenta);
  const [confirmar, setConfirmar] = useState<1 | 2 | null>(null);
  const [estadoAccion, enviar, enviando] = useActionState<EstadoAccion, FormData>(modificarSolicitud.bind(null, consecutivo), {});

  const m = Number(digitos(monto));
  const p = Number(plazo);
  const i = aNum(interes);
  const sg = aNum(seguro);
  const validacion = useMemo(() => {
    if (!m || m < fijos.minimo || m > fijos.maximo) return `El monto debe estar entre ${cop(fijos.minimo)} y ${cop(fijos.maximo)}.`;
    if (!Number.isInteger(p) || p < fijos.plazoMinimo || p > fijos.plazoMaximo) return `El plazo debe estar entre ${fijos.plazoMinimo} y ${fijos.plazoMaximo} cuotas.`;
    if (!(i > 0) || i >= 100) return "La tasa no es válida.";
    if (!Number.isFinite(sg) || sg < 0) return "El seguro no es válido.";
    return null;
  }, [m, p, i, sg, fijos]);

  const plan = useMemo(
    () => (validacion ? null : generarPlan({ monto: m, plazo: p, interesEA: i, corretaje: fijos.corretaje, fianza: fijos.fianza, seguro: sg, cobroSeguro: fijos.cobroSeguro, mensual: fijos.mensual, corretajeAnual: fijos.corretajeAnual })),
    [validacion, m, p, i, sg, fijos],
  );
  const conExtras = useMemo(() => {
    if (!plan || !pactadas?.extras.length) return null;
    return planConExtraordinariasPactadas(
      { monto: m, plazo: p, interesEA: i, corretaje: fijos.corretaje, fianza: fijos.fianza, seguro: sg, cobroSeguro: fijos.cobroSeguro, mensual: fijos.mensual, corretajeAnual: fijos.corretajeAnual },
      pactadas.primera,
      pactadas.extras,
    );
  }, [plan, pactadas, m, p, i, sg, fijos]);
  const guardar = (fd: FormData) => { setConfirmar(null); enviar(fd); };
  const faltaCuenta = banco === "0" || !cuenta.trim();

  return (
    <form action={guardar} onSubmit={enviarSinReiniciar(guardar)} className="space-y-4 border-[1.5px] border-tinta bg-hoja p-5">
      <div>
        <h2 className="cifra text-xl">Revisión y decisión</h2>
        <p className="mt-1 text-xs text-tinta-3">
          Puede ajustar las condiciones antes de decidir. Corretaje ({fijos.corretaje} %), fianza ({fijos.fianza} %) y forma de cobro del seguro se mantienen de la solicitud.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="col-span-2"><span className="rotulo">Monto solicitado</span>
          <input name="monto" value={miles(monto)} onChange={(e) => setMonto(e.target.value)} inputMode="numeric" className="campo mt-1 text-right tabular-nums" /></label>
        <label><span className="rotulo">Plazo ({fijos.mensual ? "meses" : "quincenas"})</span>
          <input name="plazo" value={plazo} onChange={(e) => setPlazo(digitos(e.target.value))} inputMode="numeric" className="campo mt-1 text-right" /></label>
        <label><span className="rotulo">Tasa EA (%)</span>
          <input name="interes" value={interes} onChange={(e) => setInteres(e.target.value)} inputMode="decimal" className="campo mt-1 text-right" /></label>
        <label className="col-span-2"><span className="rotulo">{fijos.cobroSeguro === 2 ? "Seguro (monto fijo)" : "Seguro (por millón)"}</span>
          <input name="seguro" value={seguro} onChange={(e) => setSeguro(e.target.value)} inputMode="decimal" className="campo mt-1 text-right" /></label>
      </div>

      <fieldset className="grid gap-3 border-t border-filete pt-3">
        <legend className="rotulo mb-1">Terceros</legend>
        {(["corretaje", "fianza", "seguro"] as const).map((rol) => (
          <label key={rol}><span className="rotulo">{rol === "corretaje" ? "Corretaje" : rol === "fianza" ? "Fianza" : "Seguro"}</span>
            <select name={`tercero_${rol}`} defaultValue={rol === "corretaje" ? inicial.corretaje : rol === "fianza" ? inicial.fianza : inicial.seguroTercero} className="campo mt-1">
              {terceros[rol].map((t) => <option key={t.valor} value={t.valor}>{t.nombre}</option>)}
            </select>
          </label>
        ))}
      </fieldset>

      <fieldset className="grid grid-cols-2 gap-3 border-t border-filete pt-3">
        <legend className="rotulo mb-1">Cuenta de desembolso</legend>
        <label className="col-span-2"><span className="rotulo">Banco</span>
          <select name="banco" value={banco} onChange={(e) => setBanco(e.target.value)} className="campo mt-1">
            <option value="0">No aplica</option>
            {bancos.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
          </select></label>
        <label><span className="rotulo">Tipo</span>
          <select name="tipo_cuenta" defaultValue={String(inicial.tipoCuenta)} className="campo mt-1">
            <option value="0">No aplica</option><option value="1">Ahorros</option><option value="2">Corriente</option>
          </select></label>
        <label><span className="rotulo">Número</span>
          <input name="cuenta" value={cuenta} onChange={(e) => setCuenta(e.target.value)} inputMode="numeric" className="campo mt-1" /></label>
      </fieldset>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 border-t border-filete pt-3 text-sm">
        {plan ? (
          <>
            <dt className="font-semibold">Cuota</dt>
            <dd className="text-right font-semibold tabular-nums">{cop(conExtras?.ok ? conExtras.plan.valorCuota : plan.valorCuota)}</dd>
            {conExtras?.ok && <dd className="col-span-2 text-right text-xs text-tinta-3">con las extraordinarias pactadas; sin ellas {cop(plan.valorCuota)}</dd>}
            {conExtras && !conExtras.ok && <dd className="col-span-2 text-xs text-terracota">Extraordinarias pactadas: {conExtras.mensaje}</dd>}
            <dt className="text-tinta-3">Valor del pagaré</dt><dd className="text-right tabular-nums">{cop(plan.valorPagare)}</dd>
            <dt className="text-tinta-3">Corretaje</dt><dd className="text-right tabular-nums">{cop(plan.valorCorretaje)}</dd>
            <dt className="text-tinta-3">Fianza</dt><dd className="text-right tabular-nums">{cop(plan.valorFianza)}</dd>
            <dt className="text-tinta-3">Total intereses</dt><dd className="text-right tabular-nums">{cop(plan.totalIntereses)}</dd>
          </>
        ) : (
          <dd className="col-span-2 text-xs text-ocre">{validacion}</dd>
        )}
      </dl>

      {confirmar ? (
        <div role="alertdialog" className={`border-l-[3px] p-3 text-sm ${confirmar === 2 ? "border-terracota bg-terracota-claro/60" : "border-verde bg-verde-claro/60"}`}>
          {DECISIONES[confirmar].confirmar}
          <div className="mt-3 flex gap-2">
            <button name="decision" value={confirmar} className={`${confirmar === 2 ? "boton !bg-terracota" : "boton"} flex-1 justify-center`} disabled={enviando}>Sí, confirmar</button>
            <button type="button" className="boton-sec flex-1 justify-center" onClick={() => setConfirmar(null)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <div className="grid gap-2">
          <button type="button" className="boton justify-center" disabled={!plan || enviando || faltaCuenta} onClick={() => setConfirmar(1)}>
            {DECISIONES[1].etiqueta}
          </button>
          {faltaCuenta && <p className="text-xs text-tinta-3">Para aprobar, indique banco y número de cuenta.</p>}
          <button name="decision" value="3" className="boton-sec justify-center" disabled={!plan || enviando}>
            {enviando ? "Guardando…" : estado === 3 ? "Guardar cambios (en proceso)" : DECISIONES[3].etiqueta}
          </button>
          <button type="button" className={`${DECISIONES[2].clase} justify-center`} disabled={!plan || enviando} onClick={() => setConfirmar(2)}>
            {DECISIONES[2].etiqueta}
          </button>
        </div>
      )}
      {estadoAccion.error && <p role="alert" className="text-xs text-terracota">{estadoAccion.error}</p>}
      {estadoAccion.ok && <p role="status" className="text-xs text-verde">{estadoAccion.mensaje}</p>}
    </form>
  );
}
