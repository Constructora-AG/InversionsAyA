"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { enviarSinReiniciar } from "@/components/enviarSinReiniciar";
import { generarPlan, type CobroSeguro } from "@/lib/finanzas/motor";
import { COBRO_SEGURO, cop, fecha, pct, PERIODICIDAD } from "@/lib/formato";
import { buscarCliente, crearSolicitud, type ClienteEncontrado, type EstadoSolicitud } from "./acciones";
import { BuscadorClientes } from "@/components/BuscadorClientes";
import { planConExtraordinariasPactadas } from "@/lib/finanzas/extraordinarias";
import { EditorExtraordinarias, extrasCompletas, parametrosExtras, type ExtraEditable } from "./EditorExtraordinarias";

const soloDigitos = (s: string) => s.replace(/\D/g, "");
const miles = (s: string) => (soloDigitos(s) ? Number(soloDigitos(s)).toLocaleString("es-CO") : "");

export function FormularioSolicitud({ bancos }: { bancos: { id: number; nombre: string }[] }) {
  const [tipo, setTipo] = useState("CC");
  const [identificacion, setIdentificacion] = useState("");
  const [cliente, setCliente] = useState<ClienteEncontrado | null>(null);
  const [errorBusqueda, setErrorBusqueda] = useState<string | null>(null);
  const [buscando, iniciarBusqueda] = useTransition();

  const [lineaId, setLineaId] = useState<number | null>(null);
  const [monto, setMonto] = useState("");
  const [plazo, setPlazo] = useState("");
  const [primeraCuota, setPrimeraCuota] = useState("");
  const [extras, setExtras] = useState<ExtraEditable[]>([]);

  const [estado, enviar, enviando] = useActionState<EstadoSolicitud, FormData>(crearSolicitud, {});

  const linea = cliente?.lineas.find((l) => l.id === lineaId) ?? null;
  const montoN = Number(soloDigitos(monto));
  const plazoN = Number(plazo);

  const validacion = useMemo(() => {
    if (!linea) return null;
    if (!montoN) return "Escriba el monto.";
    if (montoN < linea.minimo_prestamo || montoN > linea.maximo_prestamo)
      return `El monto debe estar entre ${cop(linea.minimo_prestamo)} y ${cop(linea.maximo_prestamo)}.`;
    if (!plazoN) return "Escriba el plazo.";
    if (!Number.isInteger(plazoN) || plazoN < linea.plazo_minimo || plazoN > linea.plazo_maximo)
      return `El plazo debe estar entre ${linea.plazo_minimo} y ${linea.plazo_maximo} cuotas.`;
    return null;
  }, [linea, montoN, plazoN]);

  const plan = useMemo(() => {
    if (!linea || validacion) return null;
    return generarPlan({
      monto: montoN, plazo: plazoN, interesEA: linea.interes, corretaje: linea.corretaje, fianza: linea.fianza,
      seguro: linea.seguro, cobroSeguro: linea.cobro_seguro as CobroSeguro, mensual: linea.periodicidad !== 0,
      corretajeAnual: linea.corretaje_anual === 1,
    });
  }, [linea, validacion, montoN, plazoN]);

  // Plan con las cuotas extraordinarias pactadas (se guardan con la solicitud): la cuota se calcula
  // descontándolas, igual en todo el plazo.
  const simulacion = useMemo(() => {
    const completas = extrasCompletas(extras);
    if (!plan || !linea || !completas.length) return null;
    if (!primeraCuota) return { ok: false as const, mensaje: "Escriba la fecha de la primera cuota para ubicar las extraordinarias." };
    return planConExtraordinariasPactadas(
      {
        monto: montoN, plazo: plazoN, interesEA: linea.interes, corretaje: linea.corretaje, fianza: linea.fianza,
        seguro: linea.seguro, cobroSeguro: linea.cobro_seguro as CobroSeguro, mensual: linea.periodicidad !== 0,
        corretajeAnual: linea.corretaje_anual === 1,
      },
      primeraCuota,
      completas,
    );
  }, [plan, linea, extras, primeraCuota, montoN, plazoN]);
  const sim = simulacion?.ok ? simulacion.plan : null;
  // Con extraordinarias inválidas la previsualización saldría sin ellas, como si las incluyera.
  const simulacionInvalida = simulacion !== null && !simulacion.ok;

  /** Parámetros comunes de la previsualización en PDF y Excel. */
  function urlPrevisualizacion(ruta: string, form: HTMLFormElement) {
    const fd = new FormData(form);
    const q = new URLSearchParams([
      ["linea", String(linea!.id)],
      ["monto", String(montoN)],
      ["plazo", String(plazoN)],
      ["tipo", cliente!.tipo],
      ["id", cliente!.id],
      ["banco", String(fd.get("banco") ?? 0)],
      ["cuenta", String(fd.get("cuenta") ?? "")],
      ["tipo_cuenta", String(fd.get("tipo_cuenta") ?? 0)],
      ...(sim ? parametrosExtras(primeraCuota, extras) : []),
    ]);
    return `${ruta}?${q}`;
  }

  function buscar(tipoBuscado = tipo, idBuscado = identificacion) {
    setErrorBusqueda(null);
    setCliente(null);
    setLineaId(null);
    iniciarBusqueda(async () => {
      const r = await buscarCliente(tipoBuscado, idBuscado);
      if (r.error) setErrorBusqueda(r.error);
      if (r.cliente) {
        setCliente(r.cliente);
        if (r.cliente.lineas.length === 1) setLineaId(r.cliente.lineas[0].id);
      }
    });
  }

  return (
    <div className="space-y-10">
      {/* 1. Cliente */}
      <section aria-labelledby="t-cliente">
        <h2 id="t-cliente" className="cifra mb-4 text-xl"><span className="text-tinta-3">1 ·</span> Cliente</h2>
        <div className="flex flex-wrap items-end gap-3">
          <label>
            <span className="rotulo">Tipo</span>
            <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="campo mt-1 w-24">
              <option>CC</option>
              <option>CE</option>
              <option>PA</option>
            </select>
          </label>
          <div className="min-w-56 flex-1">
            <BuscadorClientes
              valor={identificacion}
              alCambiar={setIdentificacion}
              alElegir={(c) => {
                setTipo(c.tipo);
                buscar(c.tipo, c.id);
              }}
              autoFocus
            />
          </div>
          <button type="button" onClick={() => buscar()} disabled={buscando || !identificacion} className="boton-sec">
            {buscando ? "Buscando…" : "Buscar cliente"}
          </button>
        </div>
        {errorBusqueda && <p role="alert" className="mt-3 text-sm text-terracota">{errorBusqueda}</p>}

        {cliente && (
          <div className="mt-5 border-l-[3px] border-verde bg-hoja px-4 py-3">
            <p className="font-semibold">{cliente.nombre}</p>
            <p className="text-sm text-tinta-2">
              {cliente.pagaduria} · {cliente.cargo} · ingreso promedio {cop(cliente.ingreso_promedio)}
            </p>
            <ul className="mt-2 space-y-1 text-xs">
              {cliente.solicitudPendiente && <li className="text-terracota">Ya tiene la solicitud #{cliente.solicitudPendiente} pendiente; no se puede crear otra.</li>}
              {cliente.moroso === 1 && <li className="text-terracota">Cliente marcado como moroso.</li>}
              {cliente.retirado === 1 && <li className="text-terracota">Cliente marcado como retirado de la pagaduría.</li>}
              {cliente.con_credito === 1 && <li className="text-ocre">Tiene un crédito vigente.</li>}
              {cliente.lineas.length === 0 && <li className="text-terracota">Su pagaduría no tiene líneas de crédito habilitadas.</li>}
            </ul>
          </div>
        )}
      </section>

      {cliente && !cliente.solicitudPendiente && cliente.lineas.length > 0 && (
        <form action={enviar} onSubmit={enviarSinReiniciar(enviar)} className="space-y-10">
          <input type="hidden" name="tipo_cliente" value={cliente.tipo} />
          <input type="hidden" name="id_cliente" value={cliente.id} />

          {/* 2. Condiciones */}
          <section aria-labelledby="t-condiciones">
            <h2 id="t-condiciones" className="cifra mb-4 text-xl"><span className="text-tinta-3">2 ·</span> Condiciones</h2>
            <div className="grid gap-4 md:grid-cols-[2fr_1fr_1fr]">
              <label>
                <span className="rotulo">Línea de crédito</span>
                <select name="linea" value={lineaId ?? ""} onChange={(e) => setLineaId(Number(e.target.value) || null)} required className="campo mt-1">
                  <option value="">Seleccione…</option>
                  {cliente.lineas.map((l) => (
                    <option key={l.id} value={l.id}>{l.nombre}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="rotulo">Monto solicitado</span>
                <input name="monto" value={miles(monto)} onChange={(e) => setMonto(e.target.value)} inputMode="numeric" required className="campo mt-1 text-right tabular-nums" />
              </label>
              <label>
                <span className="rotulo">Plazo ({linea?.periodicidad === 0 ? "quincenas" : "meses"})</span>
                <input name="plazo" value={plazo} onChange={(e) => setPlazo(soloDigitos(e.target.value))} inputMode="numeric" required className="campo mt-1 text-right tabular-nums" />
              </label>
            </div>

            {linea && (
              <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
                <div><dt className="rotulo">Tasa EA</dt><dd>{pct(linea.interes)}</dd></div>
                <div><dt className="rotulo">Corretaje</dt><dd>{pct(linea.corretaje)}{linea.corretaje_anual ? " anual" : ""}</dd></div>
                <div><dt className="rotulo">Fianza</dt><dd>{pct(linea.fianza)}</dd></div>
                <div><dt className="rotulo">Seguro</dt><dd>{linea.cobro_seguro === 2 ? cop(linea.seguro) : `${linea.seguro.toLocaleString("es-CO")} /millón`}</dd><dd className="text-xs text-tinta-3">{COBRO_SEGURO[linea.cobro_seguro]}</dd></div>
                <div><dt className="rotulo">Monto</dt><dd className="text-xs">{cop(linea.minimo_prestamo)} – {cop(linea.maximo_prestamo)}</dd></div>
                <div><dt className="rotulo">Plazo</dt><dd className="text-xs">{linea.plazo_minimo} – {linea.plazo_maximo} · {PERIODICIDAD[linea.periodicidad]}</dd></div>
              </dl>
            )}
            {linea && validacion && (monto || plazo) && <p className="mt-3 text-sm text-ocre">{validacion}</p>}
          </section>

          {/* 3. Plan */}
          {plan && (
            <section aria-labelledby="t-plan">
              <h2 id="t-plan" className="cifra mb-4 text-xl"><span className="text-tinta-3">3 ·</span> Plan de pagos</h2>
              <dl className="mb-5 grid grid-cols-2 gap-6 border-y-[1.5px] border-tinta py-4 sm:grid-cols-5">
                <div><dt className="rotulo">Cuota</dt><dd className="cifra mt-1 text-2xl text-verde">{cop(sim?.valorCuota ?? plan.valorCuota)}</dd></div>
                <div><dt className="rotulo">Valor del pagaré</dt><dd className="cifra mt-1 text-2xl">{cop(plan.valorPagare)}</dd></div>
                <div><dt className="rotulo">Corretaje</dt><dd className="cifra mt-1 text-2xl">{cop(plan.valorCorretaje)}</dd></div>
                <div><dt className="rotulo">Fianza</dt><dd className="cifra mt-1 text-2xl">{cop(plan.valorFianza)}</dd></div>
                <div><dt className="rotulo">Total intereses</dt><dd className="cifra mt-1 text-2xl">{cop(plan.totalIntereses)}</dd></div>
              </dl>

              <EditorExtraordinarias
                mensual={linea!.periodicidad !== 0}
                primera={primeraCuota}
                alCambiarPrimera={setPrimeraCuota}
                extras={extras}
                alCambiarExtras={setExtras}
              />
              {simulacion && !simulacion.ok && <p role="alert" className="mb-4 text-sm text-terracota">{simulacion.mensaje}</p>}
              {/* Lo que se guarda: solo extraordinarias completas y con un plan válido. */}
              <input type="hidden" name="primera_cuota" value={sim ? primeraCuota : ""} />
              <input type="hidden" name="extraordinarias" value={sim ? JSON.stringify(extrasCompletas(extras)) : "[]"} />
              {sim && (
                <dl className="mb-5 grid grid-cols-2 gap-4 border-l-[3px] border-ocre bg-ocre-claro/40 px-4 py-3 text-sm sm:grid-cols-4">
                  <div><dt className="rotulo">Cuota con extraordinarias</dt><dd className="mt-1 font-semibold">{cop(sim.valorCuota)} <span className="font-normal text-tinta-3">(sin ellas {cop(sim.cuotaSinExtras ?? plan.valorCuota)})</span></dd></div>
                  <div><dt className="rotulo">Plazo</dt><dd className="mt-1 font-semibold">{sim.cuotas} cuotas <span className="font-normal text-tinta-3">sin cambio</span></dd></div>
                  <div><dt className="rotulo">Total extraordinarias</dt><dd className="mt-1 font-semibold">{cop(sim.totalExtraordinarias)}</dd></div>
                  <div><dt className="rotulo">Intereses</dt><dd className="mt-1 font-semibold">{cop(sim.totalIntereses)} <span className="font-normal text-verde">(−{cop(plan.totalIntereses - sim.totalIntereses)})</span></dd></div>
                </dl>
              )}

              <div className="max-h-[26rem] overflow-auto border border-filete">
                {sim ? (
                  <table className="tabla">
                    <thead className="sticky top-0 bg-papel">
                      <tr>
                        <th>Cuota</th>
                        <th>Fecha</th>
                        <th className="num">Valor</th>
                        <th className="num">Intereses</th>
                        <th className="num">Seguro</th>
                        <th className="num">Capital</th>
                        <th className="num">Saldo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sim.filas.map((f, i) => f.tipo === "extraordinaria" ? (
                        <tr key={`e${i}`} className="bg-ocre-claro/60 font-semibold">
                          <td className="text-xs uppercase tracking-wide text-ocre">Extraordinaria</td>
                          <td>{fecha(f.fecha)}</td>
                          <td className="num">{cop(f.cuota)}</td>
                          <td className="num">—</td>
                          <td className="num">—</td>
                          <td className="num">{cop(f.capital)}</td>
                          <td className="num">{cop(f.saldo)}</td>
                        </tr>
                      ) : (
                        <tr key={`c${f.periodo}`}>
                          <td>{f.periodo}</td>
                          <td>{f.fecha ? fecha(f.fecha) : "—"}</td>
                          <td className="num">{f.periodo ? cop(f.cuota) : "—"}</td>
                          <td className="num">{f.periodo ? cop(f.intereses) : "—"}</td>
                          <td className="num">{f.periodo ? cop(f.seguro) : "—"}</td>
                          <td className="num">{f.periodo ? cop(f.capital) : "—"}</td>
                          <td className="num">{cop(f.saldo)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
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
                    {plan.tabla.map((f) => (
                      <tr key={f.periodo}>
                        <td>{f.periodo}</td>
                        <td className="num">{f.periodo ? cop(f.cuota) : "—"}</td>
                        <td className="num">{f.periodo ? cop(f.intereses) : "—"}</td>
                        <td className="num">{f.periodo ? cop(f.seguro) : "—"}</td>
                        <td className="num">{f.periodo ? cop(f.capital) : "—"}</td>
                        <td className="num">{cop(f.saldo)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                )}
              </div>
            </section>
          )}

          {/* 4. Desembolso */}
          {plan && (
            <section aria-labelledby="t-desembolso">
              <h2 id="t-desembolso" className="cifra mb-4 text-xl"><span className="text-tinta-3">4 ·</span> Cuenta de desembolso</h2>
              <div className="grid gap-4 md:grid-cols-3">
                <label>
                  <span className="rotulo">Banco</span>
                  <select name="banco" defaultValue="0" className="campo mt-1">
                    <option value="0">No aplica</option>
                    {bancos.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
                  </select>
                </label>
                <label>
                  <span className="rotulo">Tipo de cuenta</span>
                  <select name="tipo_cuenta" defaultValue="1" className="campo mt-1">
                    <option value="0">No aplica</option>
                    <option value="1">Ahorros</option>
                    <option value="2">Corriente</option>
                  </select>
                </label>
                <label>
                  <span className="rotulo">Número de cuenta</span>
                  <input name="cuenta" inputMode="numeric" className="campo mt-1" />
                </label>
              </div>
            </section>
          )}

          {estado.error && <p role="alert" className="text-sm text-terracota">{estado.error}</p>}
          <div className="flex items-center gap-4 border-t-[1.5px] border-tinta pt-5">
            <button
              className="boton"
              disabled={!plan || enviando || simulacionInvalida}
              title={simulacionInvalida ? "Corrija las cuotas extraordinarias o quítelas para guardar" : undefined}
            >
              {enviando ? "Guardando…" : "Guardar solicitud"}
            </button>
            <button
              type="button"
              className="boton-sec"
              disabled={!plan || !linea || !cliente || simulacionInvalida}
              title={simulacionInvalida ? "Corrija las cuotas extraordinarias para previsualizar" : undefined}
              onClick={(e) => window.open(urlPrevisualizacion("/panel/solicitudes/previsualizacion", e.currentTarget.form!), "_blank", "noopener")}
            >
              Previsualizar PDF
            </button>
            <button
              type="button"
              className="boton-sec"
              disabled={!plan || !linea || !cliente || simulacionInvalida}
              title={simulacionInvalida ? "Corrija las cuotas extraordinarias para previsualizar" : undefined}
              onClick={(e) => window.open(urlPrevisualizacion("/panel/solicitudes/previsualizacion/xlsx", e.currentTarget.form!), "_blank", "noopener")}
            >
              Previsualizar Excel
            </button>
            <p className="text-xs text-tinta-3">Queda en estado Pendiente para su aprobación.</p>
          </div>

          {plan && linea && cliente && (
            <nav aria-label="Documentos para firmar" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
              <span className="rotulo">Documentos para firmar</span>
              {([
                ["pagare", "Pagaré y carta de instrucciones (Word)"],
                ["contrato", "Contrato de libranza (Word)"],
                ["libranza", "Libranza (Excel)"],
              ] as const).map(([doc, etiqueta]) => (
                <a
                  key={doc}
                  className="enlace"
                  target="_blank"
                  rel="noopener"
                  href={`/panel/solicitudes/documentos?${new URLSearchParams([
                    ["doc", doc], ["linea", String(linea.id)], ["monto", String(montoN)], ["plazo", String(plazoN)], ["tipo", cliente.tipo], ["id", cliente.id],
                    // Con extraordinarias pactadas, la libranza lleva la cuota reducida.
                    ...(sim ? parametrosExtras(primeraCuota, extras) : []),
                  ])}`}
                >
                  {etiqueta}
                </a>
              ))}
            </nav>
          )}
        </form>
      )}
    </div>
  );
}
