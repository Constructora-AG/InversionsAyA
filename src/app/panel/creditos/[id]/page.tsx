import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import type { CobroSeguro } from "@/lib/finanzas/motor";
import { COBRO_SEGURO, cop, ESTADOS_CREDITO, fecha, hoyBogota, pct, PERIODICIDAD, TIPOS_CUENTA } from "@/lib/formato";
import { Aviso, Dato, Encabezado, Sello } from "@/components/ui";
import { BotonAccion } from "@/components/BotonAccion";
import { desembolsar, marcarDocumentosRecibidos } from "./acciones";
import { FormularioPago } from "./FormularioPago";

export const metadata: Metadata = { title: "Crédito" };

interface Credito {
  consecutivo: number; solicitud: number; estado: number; fecha: string; fecha_desembolso: string | null;
  cliente: string; tipo_cliente: string; id_cliente: string; pagaduria: string; linea: string;
  monto_solicitado: number; valor_pagare: number; valor_cuota: number; tiempo_meses: number;
  periodicidad: number; directo: number; interes: number; cobro_seguro: number; seguro: number;
  saldo: number | null; fecha_ultimo_pago: string | null; periodo_ultimo_pago: number | null;
  dias_sin_pago: number | null; en_mora: boolean;
}
interface FilaPlan { periodo: number; intereses: number; capital: number; amortizacion_cuota: number; saldo: number; seguro: number }
interface Pago { id: number; periodo: number; fecha: string; intereses: number; capital: number; seguro: number; amortizacion_cuota: number; saldo: number; interes: number }

export default async function DetalleCredito({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigirUsuario("credito_ver");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();

  const c = ok(await db().from("v_creditos").select("*").eq("consecutivo", id).maybeSingle()) as Credito | null;
  if (!c) notFound();

  const [solicitud, plan, pagos] = await Promise.all([
    db().from("solicitudes").select("corretaje, fianza, valor_corretaje, valor_fianza, banco, cuenta, tipo_cuenta").eq("consecutivo", c.solicitud).maybeSingle(),
    db().from("tablas_amortizacion").select("periodo, intereses, capital, amortizacion_cuota, saldo, seguro").eq("solicitud", c.solicitud).order("periodo"),
    db().from("pagos").select("id, periodo, fecha, intereses, capital, seguro, amortizacion_cuota, saldo, interes").eq("credito", id).order("periodo"),
  ]);
  const s = ok(solicitud) as { corretaje: number; fianza: number; valor_corretaje: number; valor_fianza: number; banco: number; cuenta: string; tipo_cuenta: number } | null;
  const banco = s?.banco ? ((ok(await db().from("bancos").select("nombre").eq("id", s.banco).maybeSingle()) as { nombre: string } | null)?.nombre ?? null) : null;
  const filasPlan = ok(plan) as FilaPlan[];
  const filasPagos = ok(pagos) as Pago[];

  const est = ESTADOS_CREDITO[c.estado];
  const activo = [2, 3, 4].includes(c.estado);
  const ultimoPago = filasPagos.at(-1);
  const pagado = filasPagos.reduce((a, p) => a + Number(p.amortizacion_cuota), 0);
  const unidad = c.periodicidad === 0 ? "quincenas" : "meses";

  return (
    <>
      <p className="mb-3 text-sm">
        <Link href="/panel/creditos" className="enlace">← Créditos</Link>
      </p>
      <Encabezado
        rotulo={`Crédito #${c.consecutivo} · Solicitud #${c.solicitud}`}
        titulo={c.cliente}
        acciones={
          <>
            {c.en_mora && <Sello tono="terracota">En mora · {c.dias_sin_pago} días</Sello>}
            <Sello tono={est?.tono ?? "gris"}>{est?.nombre ?? c.estado}</Sello>
          </>
        }
      >
        {c.tipo_cliente} {c.id_cliente} · {c.pagaduria}
      </Encabezado>

      <div className="grid gap-10 xl:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-12">
          <section aria-label="Condiciones">
            <dl className="grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
              <Dato rotulo="Saldo actual">
                <span className="cifra text-2xl">{c.saldo !== null ? cop(c.saldo) : "—"}</span>
              </Dato>
              <Dato rotulo="Cuota" nota={PERIODICIDAD[c.periodicidad]}>{cop(c.valor_cuota)}</Dato>
              <Dato rotulo="Avance" nota={`de ${c.tiempo_meses} ${unidad}`}>{c.periodo_ultimo_pago ?? 0} {(c.periodo_ultimo_pago ?? 0) === 1 ? "cuota pagada" : "cuotas pagadas"}</Dato>
              <Dato rotulo="Total pagado">{cop(pagado)}</Dato>
              <Dato rotulo="Monto desembolsado">{cop(c.monto_solicitado)}</Dato>
              <Dato rotulo="Valor del pagaré">{cop(c.valor_pagare)}</Dato>
              <Dato rotulo="Tasa" nota="efectiva anual">{pct(c.interes)}</Dato>
              <Dato rotulo="Línea" nota={c.directo ? "Pago directo" : "Libranza"}>{c.linea}</Dato>
              {s && (
                <>
                  <Dato rotulo="Corretaje" nota={pct(s.corretaje)}>{cop(s.valor_corretaje)}</Dato>
                  <Dato rotulo="Fianza" nota={pct(s.fianza)}>{cop(s.valor_fianza)}</Dato>
                </>
              )}
              <Dato rotulo="Seguro" nota={COBRO_SEGURO[c.cobro_seguro]}>
                {c.cobro_seguro === 2 ? cop(c.seguro) : `${Number(c.seguro).toLocaleString("es-CO")} por millón`}
              </Dato>
              <Dato rotulo="Desembolso">{c.estado >= 2 && c.estado !== 6 ? fecha(c.fecha_desembolso) : "Pendiente"}</Dato>
              {banco && s && (
                <Dato rotulo="Cuenta de desembolso" nota={TIPOS_CUENTA[s.tipo_cuenta]}>
                  {banco} · {s.cuenta}
                </Dato>
              )}
            </dl>
          </section>

          <section aria-labelledby="t-pagos">
            <h2 id="t-pagos" className="cifra mb-4 text-xl">Pagos registrados</h2>
            {filasPagos.length === 0 ? (
              <Aviso>Este crédito aún no tiene desembolso registrado.</Aviso>
            ) : (
              <div className="overflow-x-auto">
                <table className="tabla">
                  <thead>
                    <tr>
                      <th>Cuota</th>
                      <th>Fecha</th>
                      <th className="num">Valor pagado</th>
                      <th className="num">Intereses</th>
                      <th className="num">Seguro</th>
                      <th className="num">Capital</th>
                      <th className="num">Saldo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filasPagos.map((p) => (
                      <tr key={p.id}>
                        <td className="text-xs">{p.periodo === 0 ? <span className="rotulo">Desembolso</span> : p.periodo}</td>
                        <td>{fecha(p.fecha)}</td>
                        <td className="num">{p.periodo === 0 ? "—" : cop(p.amortizacion_cuota)}</td>
                        <td className="num">{p.periodo === 0 ? "—" : cop(p.intereses)}</td>
                        <td className="num">{p.periodo === 0 ? "—" : cop(p.seguro)}</td>
                        <td className="num">{p.periodo === 0 ? "—" : cop(p.capital)}</td>
                        <td className="num font-semibold">{cop(p.saldo)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section aria-labelledby="t-plan">
            <h2 id="t-plan" className="cifra mb-1 text-xl">Plan de pagos original</h2>
            <p className="mb-4 text-xs text-tinta-3">Tabla de amortización calculada al originar la solicitud (sistema francés, cuota fija).</p>
            <details className="group">
              <summary className="boton-sec cursor-pointer list-none">
                <span className="group-open:hidden">Ver las {filasPlan.length - 1} cuotas</span>
                <span className="hidden group-open:inline">Ocultar plan</span>
              </summary>
              <div className="mt-4 overflow-x-auto">
                <table className="tabla">
                  <thead>
                    <tr>
                      <th>Cuota</th>
                      <th className="num">Cuota</th>
                      <th className="num">Intereses</th>
                      <th className="num">Seguro</th>
                      <th className="num">Capital</th>
                      <th className="num">Saldo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filasPlan.map((f) => (
                      <tr key={f.periodo} className={ultimoPago && f.periodo <= ultimoPago.periodo && f.periodo > 0 ? "text-tinta-3" : ""}>
                        <td>{f.periodo}</td>
                        <td className="num">{f.periodo === 0 ? "—" : cop(f.amortizacion_cuota)}</td>
                        <td className="num">{f.periodo === 0 ? "—" : cop(f.intereses)}</td>
                        <td className="num">{f.periodo === 0 ? "—" : cop(f.seguro)}</td>
                        <td className="num">{f.periodo === 0 ? "—" : cop(f.capital)}</td>
                        <td className="num">{cop(f.saldo)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </section>
        </div>

        <aside className="xl:sticky xl:top-8 xl:self-start">
          {c.estado === 0 || c.estado === 1 ? (
            <div className="space-y-4 border-[1.5px] border-tinta bg-hoja p-5">
              <h2 className="cifra text-xl">Antes del desembolso</h2>
              <ol className="space-y-1 text-sm">
                <li className={c.estado >= 1 ? "text-tinta-3 line-through" : "font-semibold"}>1. Recibir documentos firmados</li>
                <li className={c.estado === 1 ? "font-semibold" : "text-tinta-3"}>2. Desembolsar {cop(c.monto_solicitado)}</li>
              </ol>
              {c.estado === 0 &&
                (u.puede("credito_documento_recibido") ? (
                  <BotonAccion accion={marcarDocumentosRecibidos.bind(null, c.consecutivo)} etiqueta="Marcar documentos recibidos" confirmar="¿Confirma que recibió el pagaré y los documentos firmados?" />
                ) : (
                  <p className="text-xs text-tinta-3">Su usuario no puede marcar documentos recibidos.</p>
                ))}
              {c.estado === 1 &&
                (u.puede("credito_desembolso") ? (
                  <BotonAccion
                    accion={desembolsar.bind(null, c.consecutivo)}
                    etiqueta="Registrar desembolso"
                    confirmar={`¿Registrar el desembolso de ${cop(c.monto_solicitado)}? El crédito quedará activo con saldo ${cop(c.valor_pagare)}.`}
                  >
                    <label className="block">
                      <span className="rotulo">Fecha del desembolso</span>
                      <input type="date" name="fecha" defaultValue={hoyBogota()} max={hoyBogota()} required className="campo mt-1" />
                    </label>
                  </BotonAccion>
                ) : (
                  <p className="text-xs text-tinta-3">Su usuario no puede registrar desembolsos.</p>
                ))}
            </div>
          ) : activo && ultimoPago && u.puede("pago_nuevo") ? (
            <FormularioPago
              credito={c.consecutivo}
              saldoAnterior={Number(ultimoPago.saldo)}
              periodoAnterior={ultimoPago.periodo}
              fechaUltimoPago={ultimoPago.fecha}
              interesEA={Number(c.interes)}
              cobroSeguro={Number(c.cobro_seguro) as CobroSeguro}
              seguro={Number(c.seguro)}
              cuotaSugerida={Math.min(Number(c.valor_cuota), Number(ultimoPago.saldo))}
              hoy={hoyBogota()}
            />
          ) : (
            <Aviso tono={c.estado === 5 ? "verde" : "ocre"}>
              {c.estado === 5
                ? "Crédito terminado: el saldo está en cero."
                : !activo
                  ? `No se registran pagos en estado «${est?.nombre}».`
                  : "Su usuario no tiene permiso para registrar pagos."}
            </Aviso>
          )}
        </aside>
      </div>
    </>
  );
}
