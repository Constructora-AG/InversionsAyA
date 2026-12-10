import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import type { CobroSeguro } from "@/lib/finanzas/motor";
import { COBRO_SEGURO, cop, ESTADOS_CREDITO, fecha, hoyBogota, pct, PERIODICIDAD, TIPOS_CUENTA } from "@/lib/formato";
import { Aviso, Dato, Encabezado, Sello } from "@/components/ui";
import { BotonAccion } from "@/components/BotonAccion";
import { desembolsar, eliminarPago, marcarDocumentosRecibidos, reabrirAccion, saldarAccion } from "./acciones";
import { ESTADO_SALDADO, esResidual, SALDO_RESIDUAL_MAXIMO, saldoBajo } from "@/lib/creditos/saldado";
import { datosRecalculo } from "./datos";
import { FormularioPago } from "./FormularioPago";
import { FormularioRecalculo } from "./FormularioRecalculo";
import { numerarCuotas } from "@/lib/creditos/abonos";

export const metadata: Metadata = { title: "Crédito" };

interface Credito {
  consecutivo: number; solicitud: number; estado: number; fecha: string; fecha_desembolso: string | null;
  cliente: string; tipo_cliente: string; id_cliente: string; pagaduria: string; linea: string;
  monto_solicitado: number; valor_pagare: number; valor_cuota: number; tiempo_meses: number;
  periodicidad: number; directo: number; interes: number; cobro_seguro: number; seguro: number; linea_credito: number;
  saldo: number | null; fecha_ultimo_pago: string | null; periodo_ultimo_pago: number | null;
  dias_sin_pago: number | null; en_mora: boolean; dias_mora: number | null;
}
interface FilaPlan { periodo: number; intereses: number; capital: number; amortizacion_cuota: number; saldo: number; seguro: number }
interface Pago { id: number; periodo: number; fecha: string; intereses: number; capital: number; seguro: number; amortizacion_cuota: number; saldo: number; interes: number; extraordinario: boolean }

export default async function DetalleCredito({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigirUsuario("credito_ver");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();

  const c = ok(await db().from("v_creditos").select("*").eq("consecutivo", id).maybeSingle()) as Credito | null;
  if (!c) notFound();

  const [solicitud, plan, pagos, lineaCredito, pactadasR] = await Promise.all([
    db().from("solicitudes").select("corretaje, fianza, valor_corretaje, valor_fianza, banco, cuenta, tipo_cuenta").eq("consecutivo", c.solicitud).maybeSingle(),
    db().from("tablas_amortizacion").select("periodo, intereses, capital, amortizacion_cuota, saldo, seguro").eq("solicitud", c.solicitud).order("periodo"),
    db().from("pagos").select("id, periodo, fecha, intereses, capital, seguro, amortizacion_cuota, saldo, interes, extraordinario").eq("credito", id).order("periodo"),
    db().from("lineas_creditos").select("corretaje_anual").eq("id", c.linea_credito).maybeSingle(),
    db().from("solicitudes_extraordinarias").select("fecha, valor").eq("solicitud", c.solicitud).order("fecha"),
  ]);
  const pactadas = (ok(pactadasR) as { fecha: string; valor: number }[]).map((x) => ({ fecha: x.fecha, valor: Number(x.valor) }));
  const s = ok(solicitud) as { corretaje: number; fianza: number; valor_corretaje: number; valor_fianza: number; banco: number; cuenta: string; tipo_cuenta: number } | null;
  const banco = s?.banco ? ((ok(await db().from("bancos").select("nombre").eq("id", s.banco).maybeSingle()) as { nombre: string } | null)?.nombre ?? null) : null;
  const filasPlan = ok(plan) as FilaPlan[];
  const filasPagos = ok(pagos) as Pago[];
  const corretajeAnual = Number((ok(lineaCredito) as { corretaje_anual: number } | null)?.corretaje_anual) === 1;
  // Abonos extraordinarios: fila aparte, sin número; las cuotas se numeran sin contarlos.
  const abonos = new Set(filasPagos.filter((x) => x.extraordinario).map((x) => x.id));
  const numeroDePago = numerarCuotas(filasPagos);
  const periodosAbono = new Set(filasPagos.filter((x) => abonos.has(x.id)).map((x) => x.periodo));
  const numeroDePeriodo = (periodo: number) => periodo - [...periodosAbono].filter((x) => x < periodo).length;
  const cuotasPagadas = Math.max(0, (c.periodo_ultimo_pago ?? 0) - periodosAbono.size);
  const cuotasTotales = Number(c.tiempo_meses) - periodosAbono.size;

  const est = ESTADOS_CREDITO[c.estado];
  const saldado = c.estado === ESTADO_SALDADO;
  // Residuo: saldo bajo con todas las cuotas pagadas (se oculta y se salda solo). Saldo bajo con
  // cuotas pendientes: se sigue cobrando, pero el cargo autorizado puede saldarlo a mano.
  const residual = esResidual(c.estado, c.saldo, c.periodo_ultimo_pago, Number(c.tiempo_meses));
  const bajo = saldoBajo(c.estado, c.saldo);
  const activo = [2, 3, 4].includes(c.estado);
  const ultimoPago = filasPagos.at(-1);
  const pagado = filasPagos.reduce((a, p) => a + Number(p.amortizacion_cuota), 0);
  const unidad = c.periodicidad === 0 ? "quincenas" : "meses";
  const puedeRecalcular = u.puede("credito_desembolso") && c.estado >= 2 && c.estado !== 6 && c.estado !== ESTADO_SALDADO;
  const recalculo = puedeRecalcular ? await datosRecalculo(id) : null;
  const verPagos = u.puede("pago_ver") || u.puede("credito_ver");
  const base = `/panel/creditos/${c.consecutivo}`;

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
            {c.en_mora && <Sello tono="terracota">En mora · {c.dias_mora} {c.dias_mora === 1 ? "día" : "días"}</Sello>}
            <Sello tono={est?.tono ?? "gris"}>{est?.nombre ?? c.estado}</Sello>
          </>
        }
      >
        {c.tipo_cliente} {c.id_cliente} · {c.pagaduria}
      </Encabezado>

      <nav aria-label="Documentos del crédito" className="-mt-4 mb-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <span className="rotulo">Documentos</span>
        <a className="enlace" href={`/panel/solicitudes/${c.solicitud}/pdf`} target="_blank" rel="noopener">Solicitud y plan (PDF)</a>
        <a className="enlace" href={`/panel/solicitudes/${c.solicitud}/xlsx`}>Plan (Excel)</a>
        {filasPagos.length > 0 && verPagos && (
          <>
            <a className="enlace" href={`${base}/pagos-pdf`} target="_blank" rel="noopener">Pagos (PDF)</a>
            <a className="enlace" href={`${base}/pagos-xlsx`}>Pagos (Excel)</a>
            <a className="enlace" href={`${base}/proyeccion`} target="_blank" rel="noopener">Proyección (PDF)</a>
            <a className="enlace" href={`${base}/proyeccion-xlsx`}>Proyección (Excel)</a>
          </>
        )}
        {(c.estado === 5 || c.estado === ESTADO_SALDADO) && <a className="enlace" href={`${base}/paz-y-salvo`} target="_blank" rel="noopener">Paz y salvo (PDF)</a>}
        {activo && filasPagos.length > 0 && verPagos && (
          <form action={`${base}/liquidacion`} method="get" target="_blank" className="flex items-center gap-2">
            <label className="flex items-center gap-2">
              <span className="text-tinta-3">Liquidación al</span>
              <input type="date" name="fecha" defaultValue={hoyBogota()} required className="campo !w-auto !py-1 text-sm" />
            </label>
            <button className="boton-sec !py-1">PDF</button>
          </form>
        )}
      </nav>

      <div className="grid gap-10 xl:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-12">
          <section aria-label="Condiciones">
            <dl className="grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
              <Dato rotulo="Saldo actual" nota={saldado ? `Residuo de ${cop(c.saldo ?? 0)} dado por pagado` : residual ? "Saldo residual" : undefined}>
                <span className="cifra text-2xl">{saldado ? cop(0) : c.saldo !== null ? cop(c.saldo) : "—"}</span>
              </Dato>
              <Dato rotulo="Cuota" nota={PERIODICIDAD[c.periodicidad]}>{cop(c.valor_cuota)}</Dato>
              <Dato rotulo="Avance" nota={`de ${cuotasTotales} ${unidad}${periodosAbono.size ? ` · ${periodosAbono.size} ${periodosAbono.size === 1 ? "abono" : "abonos"} extra` : ""}`}>{cuotasPagadas} {cuotasPagadas === 1 ? "cuota pagada" : "cuotas pagadas"}</Dato>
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
            ) : filasPagos.every((p) => p.periodo === 0) ? (
              <Aviso>Aún no hay pagos registrados. Saldo desde el desembolso: {cop(filasPagos[0].saldo)}.</Aviso>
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
                      <th><span className="sr-only">Acciones</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filasPagos.map((p, i) => p.periodo === 0 ? null : (
                      <tr key={p.id} className={abonos.has(p.id) ? "bg-ocre-claro/60 font-semibold" : ""}>
                        <td className={abonos.has(p.id) ? "border-l-4 border-ocre text-[0.6875rem] uppercase tracking-wide text-ocre" : "text-xs"}>
                          {abonos.has(p.id) ? "Extraordinaria" : numeroDePago.get(p.id)}
                        </td>
                        <td>{fecha(p.fecha)}</td>
                        <td className="num">{p.periodo === 0 ? "—" : cop(p.amortizacion_cuota)}</td>
                        <td className="num">{p.periodo === 0 ? "—" : cop(p.intereses)}</td>
                        <td className="num">{p.periodo === 0 ? "—" : cop(p.seguro)}</td>
                        <td className="num">{p.periodo === 0 ? "—" : cop(p.capital)}</td>
                        <td className="num font-semibold">{cop(p.saldo)}</td>
                        <td className="whitespace-nowrap text-xs">
                          {p.periodo > 0 && verPagos && (
                            <a className="enlace" href={`/panel/pagos/${p.id}/comprobante`} target="_blank" rel="noopener">Comprobante</a>
                          )}
                          {p.periodo > 0 && i === filasPagos.length - 1 && u.puede("pago_nuevo") && !saldado && (
                            <div className="mt-2 w-40">
                              <BotonAccion
                                accion={eliminarPago.bind(null, c.consecutivo, p.id)}
                                etiqueta="Eliminar pago"
                                variante="peligro"
                                confirmar={abonos.has(p.id)
                                  ? `¿Eliminar el abono extraordinario de ${cop(p.amortizacion_cuota)}? El saldo vuelve a ${cop(filasPagos[i - 1]?.saldo ?? 0)}. El plazo que se acortó NO vuelve solo: use «Recalcular crédito» después.`
                                  : `¿Eliminar el pago de la cuota ${numeroDePago.get(p.id)} por ${cop(p.amortizacion_cuota)}? El saldo vuelve a ${cop(filasPagos[i - 1]?.saldo ?? 0)}.`}
                              />
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {pactadas.length > 0 && (
            <section aria-labelledby="t-pactadas">
              <h2 id="t-pactadas" className="cifra mb-1 text-xl">Cuotas extraordinarias pactadas</h2>
              <p className="mb-4 text-xs text-tinta-3">
                Acordadas en la solicitud: la cuota del crédito ya se calculó descontándolas. Cuando se reciba cada una, regístrela
                como «Abono extraordinario»: la cuota y el plazo se mantienen.
              </p>
              <table className="tabla max-w-md">
                <thead>
                  <tr><th>Fecha</th><th className="num">Valor</th></tr>
                </thead>
                <tbody>
                  {pactadas.map((x) => (
                    <tr key={x.fecha}>
                      <td>{fecha(x.fecha)}</td>
                      <td className="num">{cop(x.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-tinta-3">
                Total pactado: {cop(pactadas.reduce((t, x) => t + x.valor, 0))} · Abonos extraordinarios registrados: {abonos.size}
              </p>
            </section>
          )}

          <section aria-labelledby="t-plan">
            <h2 id="t-plan" className="cifra mb-1 text-xl">Plan de pagos</h2>
            <p className="mb-4 text-xs text-tinta-3">
              Tabla de amortización calculada al originar la solicitud (sistema francés, cuota fija). Se actualiza si se recalcula el crédito
              o se registra un abono extraordinario.
            </p>
            <details className="group">
              <summary className="boton-sec cursor-pointer list-none">
                <span className="group-open:hidden">Ver las {filasPlan.length - 1 - periodosAbono.size} cuotas</span>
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
                    {filasPlan.map((f) => periodosAbono.has(f.periodo) ? (
                      <tr key={f.periodo} className="bg-ocre-claro/60 font-semibold">
                        <td className="border-l-4 border-ocre text-[0.6875rem] uppercase tracking-wide text-ocre">Extraordinaria</td>
                        <td className="num">{cop(f.amortizacion_cuota)}</td>
                        <td className="num">{cop(f.intereses)}</td>
                        <td className="num">{cop(f.seguro)}</td>
                        <td className="num">{cop(f.capital)}</td>
                        <td className="num">{cop(f.saldo)}</td>
                      </tr>
                    ) : (
                      <tr key={f.periodo} className={ultimoPago && f.periodo <= ultimoPago.periodo && f.periodo > 0 ? "text-tinta-3" : ""}>
                        <td>{numeroDePeriodo(f.periodo)}</td>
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
              key={ultimoPago.id}
              credito={c.consecutivo}
              saldoAnterior={Number(ultimoPago.saldo)}
              periodoAnterior={ultimoPago.periodo}
              fechaUltimoPago={ultimoPago.fecha}
              interesEA={Number(c.interes)}
              cobroSeguro={Number(c.cobro_seguro) as CobroSeguro}
              seguro={Number(c.seguro)}
              cuotaSugerida={Math.min(Number(c.valor_cuota), Number(ultimoPago.saldo))}
              hoy={hoyBogota()}
              abonosPrevios={periodosAbono.size}
              valorCuota={Number(c.valor_cuota)}
              tiempoMeses={Number(c.tiempo_meses)}
              mensual={Number(c.periodicidad) !== 0}
              corretajeAnual={corretajeAnual}
              corretaje={Number(s?.corretaje ?? 0)}
              conPactadas={pactadas.length > 0}
              puedeAbonar={u.puede("credito_desembolso")}
            />
          ) : (
            <Aviso tono={c.estado === 5 || saldado ? "verde" : "ocre"}>
              {c.estado === 5
                ? "Crédito terminado: el saldo está en cero."
                : saldado
                  ? `Crédito saldado: el residuo de ${cop(c.saldo ?? 0)} se dio por pagado. No genera intereses ni mora.`
                : !activo
                  ? `No se registran pagos en estado «${est?.nombre}».`
                  : "Su usuario no tiene permiso para registrar pagos."}
            </Aviso>
          )}
          {bajo && (
            <div className="mt-6 space-y-3 border-l-[3px] border-ocre bg-ocre-claro/40 px-4 py-3 text-sm">
              {residual ? (
                <p>
                  <strong>Saldo residual de {cop(c.saldo ?? 0)}.</strong> Ya se pagaron todas las cuotas del plan: el crédito no aparece en pagos,
                  informes ni exportaciones y se puede dar por pagado.
                </p>
              ) : (
                <p>
                  <strong>Saldo de {cop(c.saldo ?? 0)}</strong> (${SALDO_RESIDUAL_MAXIMO.toLocaleString("es-CO")} o menos), pero aún quedan cuotas del plan:
                  es un pago pendiente y se sigue cobrando. Solo márquelo como saldado si la empresa decide condonarlo.
                </p>
              )}
              {u.puede("credito_desembolso") && (
                <BotonAccion
                  accion={saldarAccion.bind(null, c.consecutivo)}
                  etiqueta="Marcar como saldado"
                  variante="secundario"
                  confirmar={`¿Dar por pagado el crédito #${c.consecutivo}? El residuo de ${cop(c.saldo ?? 0)} se condona: el crédito deja de generar intereses y mora y se puede expedir el paz y salvo.`}
                />
              )}
            </div>
          )}
          {saldado && u.puede("credito_desembolso") && (
            <div className="mt-4">
              <BotonAccion
                accion={reabrirAccion.bind(null, c.consecutivo)}
                etiqueta="Reabrir crédito"
                variante="secundario"
                confirmar={`¿Reabrir el crédito #${c.consecutivo}? Vuelve a su estado anterior y el residuo de ${cop(c.saldo ?? 0)} vuelve a estar a cargo del cliente.`}
              />
            </div>
          )}
          {recalculo && recalculo.pagos.length > 0 && (
            <div className="mt-6">
              <FormularioRecalculo key={`${ultimoPago?.id}-${c.valor_cuota}`} credito={c.consecutivo} datos={recalculo} />
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
