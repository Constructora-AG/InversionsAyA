import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { COBRO_SEGURO, cop, ESTADOS_SOLICITUD, fecha, pct, PERIODICIDAD, TIPOS_CUENTA } from "@/lib/formato";
import { Aviso, Dato, Encabezado, Sello } from "@/components/ui";
import { BotonAccion } from "@/components/BotonAccion";
import { anular } from "./acciones";
import { FormularioEdicion } from "./FormularioEdicion";
import type { CobroSeguro } from "@/lib/finanzas/motor";
import { cargarPactadas, simularPactadas } from "@/lib/solicitudes/extraordinarias";

export const metadata: Metadata = { title: "Solicitud" };

interface Solicitud {
  consecutivo: number; estado: number; fecha_solicitud: string; fecha_revision: string | null;
  tipo_cliente: string; id_cliente: string; monto_solicitado: number; tiempo_meses: number; interes: number;
  corretaje: number; fianza: number; seguro: number; cobro_seguro: number; periodicidad: number; directo: number;
  valor_pagare: number; valor_cuota: number; valor_corretaje: number; valor_fianza: number; ingreso_promedio: number;
  cuenta: string; tipo_cuenta: number; primera_cuota: string | null;
  tipo_corretaje: string; id_corretaje: string; tipo_fianza: string; id_fianza: string; tipo_seguro: string; id_seguro: string;
  banco: number; lineas_creditos: { nombre: string; minimo_prestamo: number; maximo_prestamo: number; plazo_minimo: number; plazo_maximo: number; corretaje_anual: number } | null;
  pagadurias: { nombre: string } | null; clientes: { cargo: string; terceros: { nombre: string } | null } | null;
}

export default async function DetalleSolicitud({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ creada?: string }> }) {
  const u = await exigirUsuario("solicitud_ver");
  const id = Number((await params).id);
  const { creada } = await searchParams;
  if (!Number.isInteger(id)) notFound();

  const s = ok(
    await db()
      .from("solicitudes")
      .select("*, lineas_creditos(nombre, minimo_prestamo, maximo_prestamo, plazo_minimo, plazo_maximo, corretaje_anual), pagadurias(nombre), clientes(cargo, terceros(nombre))")
      .eq("consecutivo", id)
      .maybeSingle(),
  ) as Solicitud | null;
  if (!s) notFound();

  const [planR, creditoR, bancoR, pactadas] = await Promise.all([
    db().from("tablas_amortizacion").select("periodo, intereses, capital, amortizacion_cuota, saldo, seguro").eq("solicitud", id).order("periodo"),
    db().from("creditos").select("consecutivo, estado").eq("solicitud", id).maybeSingle(),
    db().from("bancos").select("nombre").eq("id", s.banco).maybeSingle(),
    cargarPactadas(id),
  ]);
  const banco = (ok(bancoR) as { nombre: string } | null)?.nombre;
  const plan = ok(planR) as { periodo: number; intereses: number; capital: number; amortizacion_cuota: number; saldo: number; seguro: number }[];
  const credito = ok(creditoR) as { consecutivo: number; estado: number } | null;
  // Antes del desembolso el plan con las pactadas se calcula con las condiciones actuales (pueden haberse
  // modificado); después, el crédito lleva sus propios abonos y el plan vigente está en su ficha.
  const simulacion = pactadas.length && (!credito || credito.estado < 2)
    ? simularPactadas(s, Number(s.lineas_creditos?.corretaje_anual) === 1, pactadas)
    : null;

  const est = ESTADOS_SOLICITUD[s.estado];
  const decidible = s.estado === 0 || s.estado === 3;
  const anulable = s.estado !== 2 && s.estado !== 4 && (!credito || credito.estado < 2);
  const nombre = s.clientes?.terceros?.nombre ?? `${s.tipo_cliente} ${s.id_cliente}`;
  const editable = decidible && u.puede("solicitud_aprobacion") && s.lineas_creditos;

  // Opciones de terceros por rol (activos + el asignado actualmente).
  const opcionesTerceros = async (rol: "corretaje" | "fianza" | "seguro", actual: string) => {
    const filas = ok(await db().from(`terceros_${rol}`).select("tipo, id, activo, terceros(nombre)")) as { tipo: string; id: string; activo: number; terceros: { nombre: string } | null }[];
    return filas
      .filter((t) => Number(t.activo) === 1 || `${t.tipo}|${t.id}` === actual)
      .map((t) => ({ valor: `${t.tipo}|${t.id}`, nombre: t.id === "0" ? "Ninguno" : `${t.terceros?.nombre ?? ""} (${t.tipo} ${t.id})` }))
      .sort((a, b) => (a.nombre === "Ninguno" ? -1 : b.nombre === "Ninguno" ? 1 : a.nombre.localeCompare(b.nombre)));
  };
  const [tCorretaje, tFianza, tSeguro, bancos] = editable
    ? await Promise.all([
        opcionesTerceros("corretaje", `${s.tipo_corretaje}|${s.id_corretaje}`),
        opcionesTerceros("fianza", `${s.tipo_fianza}|${s.id_fianza}`),
        opcionesTerceros("seguro", `${s.tipo_seguro}|${s.id_seguro}`),
        db().from("bancos").select("id, nombre").order("nombre").then((r) => ok(r) as { id: number; nombre: string }[]),
      ])
    : [[], [], [], []];

  return (
    <>
      <p className="mb-3 text-sm"><Link href="/panel/solicitudes" className="enlace">← Solicitudes</Link></p>
      <Encabezado
        rotulo={`Solicitud #${s.consecutivo} · ${fecha(s.fecha_solicitud)}`}
        titulo={nombre}
        acciones={<Sello tono={est?.tono ?? "gris"}>{est?.nombre ?? s.estado}</Sello>}
      >
        {s.tipo_cliente} {s.id_cliente} · {s.pagadurias?.nombre} · {s.clientes?.cargo}
      </Encabezado>

      <nav aria-label="Documentos de la solicitud" className="-mt-4 mb-8 flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <span className="rotulo self-center">Documentos</span>
        <a className="enlace" href={`/panel/solicitudes/${s.consecutivo}/pdf`} target="_blank" rel="noopener">Solicitud y plan (PDF)</a>
        <a className="enlace" href={`/panel/solicitudes/${s.consecutivo}/xlsx`}>Plan (Excel)</a>
      </nav>

      {creada && <div className="mb-8"><Aviso tono="verde">Solicitud guardada. Queda pendiente de aprobación.</Aviso></div>}

      <div className="grid grid-cols-1 gap-10 xl:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-12">
          <dl className="grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
            <Dato rotulo="Monto solicitado"><span className="cifra text-2xl">{cop(s.monto_solicitado)}</span></Dato>
            <Dato rotulo="Cuota" nota={`${s.tiempo_meses} cuotas · ${PERIODICIDAD[s.periodicidad]}`}>{cop(s.valor_cuota)}</Dato>
            <Dato rotulo="Valor del pagaré">{cop(s.valor_pagare)}</Dato>
            <Dato rotulo="Línea" nota={s.directo ? "Pago directo" : "Libranza"}>{s.lineas_creditos?.nombre}</Dato>
            <Dato rotulo="Tasa" nota="efectiva anual">{pct(s.interes)}</Dato>
            <Dato rotulo="Corretaje" nota={pct(s.corretaje)}>{cop(s.valor_corretaje)}</Dato>
            <Dato rotulo="Fianza" nota={pct(s.fianza)}>{cop(s.valor_fianza)}</Dato>
            <Dato rotulo="Seguro" nota={COBRO_SEGURO[s.cobro_seguro]}>
              {s.cobro_seguro === 2 ? cop(s.seguro) : `${Number(s.seguro).toLocaleString("es-CO")} por millón`}
            </Dato>
            <Dato rotulo="Ingreso promedio">{cop(s.ingreso_promedio)}</Dato>
            <Dato rotulo="Cuenta de desembolso" nota={TIPOS_CUENTA[s.tipo_cuenta]}>
              {banco ? `${banco} · ${s.cuenta}` : "No aplica"}
            </Dato>
            <Dato rotulo="Revisión">{fecha(s.fecha_revision)}</Dato>
            {credito && (
              <Dato rotulo="Crédito"><Link className="enlace" href={`/panel/creditos/${credito.consecutivo}`}>#{credito.consecutivo}</Link></Dato>
            )}
          </dl>

          {pactadas.length > 0 && (
            <section aria-labelledby="t-pactadas">
              <h2 id="t-pactadas" className="cifra mb-1 text-xl">Cuotas extraordinarias pactadas</h2>
              <p className="mb-4 text-xs text-tinta-3">
                Pagos adicionales a capital en fechas exactas. La cuota se calcula descontándolas y es igual en todo el plazo. Al recibir cada una se registra
                en el crédito como «Abono extraordinario». Primera cuota: {fecha(s.primera_cuota)}.
              </p>
              <table className="tabla max-w-md">
                <thead>
                  <tr><th>Fecha</th><th className="num">Valor</th></tr>
                </thead>
                <tbody>
                  {pactadas.map((x) => (
                    <tr key={x.fecha}><td>{fecha(x.fecha)}</td><td className="num">{cop(x.valor)}</td></tr>
                  ))}
                </tbody>
              </table>
              {simulacion?.ok && (
                <p className="mt-3 text-sm">
                  Con las extraordinarias (total pactado {cop(simulacion.plan.totalExtraordinarias)}) la cuota es de{" "}
                  <strong>{cop(simulacion.plan.valorCuota)}</strong> en las {simulacion.plan.cuotas} cuotas, en vez de{" "}
                  {cop(simulacion.plan.cuotaSinExtras ?? s.valor_cuota)}. El PDF de la solicitud incluye el plan con ellas.
                </p>
              )}
              {simulacion && !simulacion.ok && (
                <div className="mt-3">
                  <Aviso tono="ocre">Con las condiciones actuales de la solicitud las extraordinarias pactadas no se pueden ubicar en el plan: {simulacion.mensaje}</Aviso>
                </div>
              )}
            </section>
          )}

          <section aria-labelledby="t-plan">
            <h2 id="t-plan" className="cifra mb-4 text-xl">Plan de pagos</h2>
            <div className="max-h-[30rem] overflow-auto border border-filete">
              <table className="tabla">
                <thead className="sticky top-0 bg-papel">
                  <tr>
                    <th>Cuota</th>
                    <th className="num">Valor</th>
                    <th className="num">Intereses</th>
                    <th className="num">Seguro</th>
                    <th className="num">Capital</th>
                    <th className="num">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.map((f) => (
                    <tr key={f.periodo}>
                      <td>{f.periodo}</td>
                      <td className="num">{f.periodo ? cop(f.amortizacion_cuota) : "—"}</td>
                      <td className="num">{f.periodo ? cop(f.intereses) : "—"}</td>
                      <td className="num">{f.periodo ? cop(f.seguro) : "—"}</td>
                      <td className="num">{f.periodo ? cop(f.capital) : "—"}</td>
                      <td className="num">{cop(f.saldo)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <aside className="space-y-6 xl:sticky xl:top-8 xl:self-start">
          {editable && s.lineas_creditos && (
            <FormularioEdicion
              key={`${s.monto_solicitado}-${s.tiempo_meses}-${s.interes}-${s.estado}`}
              consecutivo={s.consecutivo}
              estado={s.estado}
              inicial={{
                monto: Number(s.monto_solicitado), plazo: Number(s.tiempo_meses), interes: Number(s.interes), seguro: Number(s.seguro),
                banco: Number(s.banco), cuenta: s.cuenta ?? "", tipoCuenta: Number(s.tipo_cuenta),
                corretaje: `${s.tipo_corretaje}|${s.id_corretaje}`, fianza: `${s.tipo_fianza}|${s.id_fianza}`, seguroTercero: `${s.tipo_seguro}|${s.id_seguro}`,
              }}
              fijos={{
                corretaje: Number(s.corretaje), fianza: Number(s.fianza), cobroSeguro: Number(s.cobro_seguro) as CobroSeguro,
                mensual: Number(s.periodicidad) !== 0, corretajeAnual: Number(s.lineas_creditos.corretaje_anual) === 1,
                minimo: Number(s.lineas_creditos.minimo_prestamo), maximo: Number(s.lineas_creditos.maximo_prestamo),
                plazoMinimo: Number(s.lineas_creditos.plazo_minimo), plazoMaximo: Number(s.lineas_creditos.plazo_maximo),
              }}
              pactadas={pactadas.length && s.primera_cuota ? { primera: s.primera_cuota, extras: pactadas } : null}
              bancos={bancos as { id: number; nombre: string }[]}
              terceros={{ corretaje: tCorretaje as { valor: string; nombre: string }[], fianza: tFianza as { valor: string; nombre: string }[], seguro: tSeguro as { valor: string; nombre: string }[] }}
            />
          )}
          {anulable && u.puede("solicitud_anulacion") && (
            <div className="border border-filete p-5">
              <p className="mb-3 text-xs text-tinta-3">Anular deja la solicitud{credito ? " y su crédito" : ""} sin efecto. Solo es posible antes del desembolso.</p>
              <BotonAccion accion={anular.bind(null, s.consecutivo)} etiqueta="Anular solicitud" variante="peligro" confirmar={`¿Anular la solicitud #${s.consecutivo}?`} />
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
