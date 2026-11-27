import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { COBRO_SEGURO, cop, ESTADOS_SOLICITUD, fecha, pct, PERIODICIDAD, TIPOS_CUENTA } from "@/lib/formato";
import { Aviso, Dato, Encabezado, Sello } from "@/components/ui";
import { BotonAccion } from "@/components/BotonAccion";
import { anular, decidir } from "./acciones";

export const metadata: Metadata = { title: "Solicitud" };

interface Solicitud {
  consecutivo: number; estado: number; fecha_solicitud: string; fecha_revision: string | null;
  tipo_cliente: string; id_cliente: string; monto_solicitado: number; tiempo_meses: number; interes: number;
  corretaje: number; fianza: number; seguro: number; cobro_seguro: number; periodicidad: number; directo: number;
  valor_pagare: number; valor_cuota: number; valor_corretaje: number; valor_fianza: number; ingreso_promedio: number;
  cuenta: string; tipo_cuenta: number;
  banco: number; lineas_creditos: { nombre: string } | null;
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
      .select("*, lineas_creditos(nombre), pagadurias(nombre), clientes(cargo, terceros(nombre))")
      .eq("consecutivo", id)
      .maybeSingle(),
  ) as Solicitud | null;
  if (!s) notFound();

  const [planR, creditoR, bancoR] = await Promise.all([
    db().from("tablas_amortizacion").select("periodo, intereses, capital, amortizacion_cuota, saldo, seguro").eq("solicitud", id).order("periodo"),
    db().from("creditos").select("consecutivo, estado").eq("solicitud", id).maybeSingle(),
    db().from("bancos").select("nombre").eq("id", s.banco).maybeSingle(),
  ]);
  const banco = (ok(bancoR) as { nombre: string } | null)?.nombre;
  const plan = ok(planR) as { periodo: number; intereses: number; capital: number; amortizacion_cuota: number; saldo: number; seguro: number }[];
  const credito = ok(creditoR) as { consecutivo: number; estado: number } | null;

  const est = ESTADOS_SOLICITUD[s.estado];
  const decidible = s.estado === 0 || s.estado === 3;
  const anulable = s.estado !== 2 && s.estado !== 4 && (!credito || credito.estado < 2);
  const nombre = s.clientes?.terceros?.nombre ?? `${s.tipo_cliente} ${s.id_cliente}`;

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

      {creada && <div className="mb-8"><Aviso tono="verde">Solicitud guardada. Queda pendiente de aprobación.</Aviso></div>}

      <div className="grid gap-10 xl:grid-cols-[1fr_20rem]">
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
          {decidible && u.puede("solicitud_aprobacion") && (
            <div className="space-y-3 border-[1.5px] border-tinta bg-hoja p-5">
              <h2 className="cifra text-xl">Decisión</h2>
              <p className="text-xs text-tinta-3">Al aprobar se crea el crédito en estado Pendiente (documentos y desembolso).</p>
              <BotonAccion accion={decidir.bind(null, s.consecutivo, 1)} etiqueta="Aprobar y crear crédito" confirmar={`¿Aprobar la solicitud #${s.consecutivo} por ${cop(s.monto_solicitado)}?`} />
              {s.estado !== 3 && <BotonAccion accion={decidir.bind(null, s.consecutivo, 3)} etiqueta="Marcar en proceso" variante="secundario" />}
              <BotonAccion accion={decidir.bind(null, s.consecutivo, 2)} etiqueta="Rechazar" variante="peligro" confirmar={`¿Rechazar la solicitud #${s.consecutivo}? No se puede deshacer.`} />
            </div>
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
