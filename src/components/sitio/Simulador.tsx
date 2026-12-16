"use client";

import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from "react";
import { generarPlan, type CobroSeguro } from "@/lib/finanzas/motor";
import { EscenarioAnillo } from "./EscenarioAnillo";

/** Evento que dispara la lista de empresas para preconfigurar el simulador. */
export const EVENTO_EMPRESA = "aya:empresa";
import type { PagaduriaPortal } from "@/lib/portal/datos";
import { enviarSolicitud, prepararSubida, verificarCliente } from "@/lib/portal/acciones";

const pesos = (v: number) => `$${Math.round(v).toLocaleString("es-CO")}`;
const MAX_ARCHIVOS = 5;
const MAX_BYTES = 1.5 * 1024 * 1024;

/** Paso del deslizador de monto según el rango de la línea. */
function pasoMonto(min: number, max: number) {
  const r = max - min;
  return r > 20_000_000 ? 100_000 : r > 5_000_000 ? 50_000 : 10_000;
}

/** Plazo con el que abre el simulador: la mitad del máximo de la línea, dentro de su rango. */
function plazoInicial(l: { plazo_minimo: number; plazo_maximo: number }) {
  return Math.min(Math.max(Math.round(l.plazo_maximo / 2), l.plazo_minimo), l.plazo_maximo);
}

function porcentaje(v: number, min: number, max: number) {
  return max > min ? `${((v - min) / (max - min)) * 100}%` : "0%";
}

export function Simulador({
  pagadurias,
  bloqueado,
  mensajeBloqueo,
  enLinea,
  correoContacto,
  encabezado,
}: {
  pagadurias: PagaduriaPortal[];
  bloqueado: boolean;
  mensajeBloqueo: string;
  /** Envío en línea con documentos (activo salvo PORTAL_SOLICITUD_EN_LINEA=0); si no, se ofrece el contacto por correo. */
  enLinea: boolean;
  correoContacto: string;
  /** Título y bajada del hero, que van sobre los controles. */
  encabezado?: React.ReactNode;
}) {
  const id = useId();
  const [clavePag, setClavePag] = useState(pagadurias[0]?.clave ?? "");
  const pag = pagadurias.find((p) => p.clave === clavePag) ?? pagadurias[0];
  const [lineaId, setLineaId] = useState(pag?.lineas[0]?.id ?? 0);
  const linea = pag?.lineas.find((l) => l.id === lineaId) ?? pag?.lineas[0];

  const l0 = pag?.lineas[0];
  const montoInicial = l0 ? Math.min(Math.max(2_000_000, l0.minimo_prestamo), l0.maximo_prestamo) : 2_000_000;
  const [monto, setMonto] = useState(montoInicial);
  const [plazo, setPlazo] = useState(l0 ? plazoInicial(l0) : 12);
  const [textoMonto, setTextoMonto] = useState(montoInicial.toLocaleString("es-CO"));

  /** Al cambiar de línea, ajusta monto y plazo a sus rangos. */
  function aplicarLinea(nueva: PagaduriaPortal["lineas"][number] | undefined) {
    if (!nueva) return;
    setLineaId(nueva.id);
    const m = Math.min(Math.max(monto, nueva.minimo_prestamo), nueva.maximo_prestamo);
    setMonto(m);
    setTextoMonto(m.toLocaleString("es-CO"));
    // Si cambia la periodicidad, el número no significa lo mismo (quincenas ↔ meses): se reinicia.
    const mismaPeriodicidad = linea?.periodicidad === nueva.periodicidad;
    setPlazo(mismaPeriodicidad ? Math.min(Math.max(plazo, nueva.plazo_minimo), nueva.plazo_maximo) : plazoInicial(nueva));
  }

  const plan = useMemo(() => {
    if (!linea) return null;
    return generarPlan({
      monto, plazo, interesEA: linea.interes, corretaje: linea.corretaje, fianza: linea.fianza, seguro: linea.seguro,
      cobroSeguro: linea.cobro_seguro as CobroSeguro, mensual: linea.periodicidad !== 0, corretajeAnual: linea.corretaje_anual === 1,
    });
  }, [linea, monto, plazo]);

  /** Cuota del monto máximo de la línea en este plazo: escala la altura de las columnas del anillo. */
  const cuotaReferencia = useMemo(() => {
    if (!linea) return 1;
    return generarPlan({
      monto: linea.maximo_prestamo, plazo, interesEA: linea.interes, corretaje: linea.corretaje, fianza: linea.fianza,
      seguro: linea.seguro, cobroSeguro: linea.cobro_seguro as CobroSeguro, mensual: linea.periodicidad !== 0, corretajeAnual: linea.corretaje_anual === 1,
    }).valorCuota;
  }, [linea, plazo]);

  // La lista "Empresas con convenio" puede elegir la empresa del simulador.
  const elegirEmpresa = useEffectEvent((clave: string) => {
    const p = pagadurias.find((x) => x.clave === clave);
    if (!p) return;
    setClavePag(clave);
    aplicarLinea(p.lineas[0]);
  });
  useEffect(() => {
    const alElegir = (ev: Event) => elegirEmpresa((ev as CustomEvent<string>).detail);
    window.addEventListener(EVENTO_EMPRESA, alElegir);
    return () => window.removeEventListener(EVENTO_EMPRESA, alElegir);
  }, []);

  const [solicitando, setSolicitando] = useState(false);
  const solicitudRef = useRef<HTMLDivElement>(null);

  if (!pag || !linea || !plan) {
    return (
      <>
        {encabezado}
        <p className="s-aviso mt-10" data-tono="error">
          En este momento no hay líneas de crédito disponibles en línea. Escríbenos y te atendemos.
        </p>
      </>
    );
  }

  const quincenal = linea.periodicidad === 0;
  const unidad = quincenal ? "quincenas" : "meses";
  const paso = pasoMonto(linea.minimo_prestamo, linea.maximo_prestamo);

  function cambiarMontoTexto(t: string) {
    const digitos = t.replace(/\D/g, "").slice(0, 10);
    setTextoMonto(digitos ? Number(digitos).toLocaleString("es-CO") : "");
    if (digitos) setMonto(Number(digitos));
  }
  function confirmarMonto() {
    const m = Math.min(Math.max(monto || linea!.minimo_prestamo, linea!.minimo_prestamo), linea!.maximo_prestamo);
    setMonto(m);
    setTextoMonto(m.toLocaleString("es-CO"));
  }

  const montoFueraDeRango = monto < linea.minimo_prestamo || monto > linea.maximo_prestamo;

  return (
    <>
      <div className="s-simulador" id="simulador">
        <div className="s-sim-izq min-w-0">
        {encabezado}
        {/* Controles */}
        <form className="mt-10 min-w-0 space-y-7" onSubmit={(e) => e.preventDefault()} aria-label="Simulador de crédito">
          <div className="grid gap-5 sm:grid-cols-2 [&>*]:min-w-0">
            <label className="s-control" htmlFor={`${id}-pag`}>
              <span className="s-rotulo">Empresa donde trabajas</span>
              <select
                id={`${id}-pag`}
                className="s-select"
                value={clavePag}
                onChange={(e) => {
                  setClavePag(e.target.value);
                  aplicarLinea(pagadurias.find((p) => p.clave === e.target.value)?.lineas[0]);
                }}
              >
                {pagadurias.map((p) => (
                  <option key={p.clave} value={p.clave}>{p.nombre}</option>
                ))}
              </select>
            </label>
            <label className="s-control" htmlFor={`${id}-lin`}>
              <span className="s-rotulo">Línea de crédito</span>
              <select id={`${id}-lin`} className="s-select" value={linea.id} onChange={(e) => aplicarLinea(pag.lineas.find((l) => l.id === Number(e.target.value)))}>
                {pag.lineas.map((l) => (
                  <option key={l.id} value={l.id}>{l.nombre}</option>
                ))}
              </select>
            </label>
          </div>

          <div>
            <label className="s-rotulo" htmlFor={`${id}-monto`}>¿Cuánto necesitas?</label>
            <div className="s-monto">
              <span className="s-display" aria-hidden>$</span>
              <input
                id={`${id}-monto`}
                inputMode="numeric"
                value={textoMonto}
                onChange={(e) => cambiarMontoTexto(e.target.value)}
                onBlur={confirmarMonto}
                aria-describedby={`${id}-monto-rango`}
                className="s-display"
              />
            </div>
            <input
              type="range"
              className="s-rango mt-3"
              aria-label="Monto del crédito"
              min={linea.minimo_prestamo}
              max={linea.maximo_prestamo}
              step={paso}
              value={Math.min(Math.max(monto, linea.minimo_prestamo), linea.maximo_prestamo)}
              style={{ ["--p" as string]: porcentaje(monto, linea.minimo_prestamo, linea.maximo_prestamo) }}
              onChange={(e) => {
                setMonto(Number(e.target.value));
                setTextoMonto(Number(e.target.value).toLocaleString("es-CO"));
              }}
            />
            <p id={`${id}-monto-rango`} className={`flex justify-between text-sm ${montoFueraDeRango ? "text-[var(--oro)]" : "text-[#a49d8f]"}`}>
              <span>Desde {pesos(linea.minimo_prestamo)}</span>
              <span>Hasta {pesos(linea.maximo_prestamo)}</span>
            </p>
          </div>

          <div>
            <label className="s-rotulo" htmlFor={`${id}-plazo`}>¿En cuántas cuotas?</label>
            <p className="s-plazo-valor s-display" aria-live="polite">
              {plazo} <span className="text-[1.4rem] font-semibold text-[#bdb6a8]">{plazo === 1 ? unidad.slice(0, -1) : unidad}</span>
            </p>
            <input
              id={`${id}-plazo`}
              type="range"
              className="s-rango mt-1"
              min={linea.plazo_minimo}
              max={linea.plazo_maximo}
              step={1}
              value={plazo}
              style={{ ["--p" as string]: porcentaje(plazo, linea.plazo_minimo, linea.plazo_maximo) }}
              onChange={(e) => setPlazo(Number(e.target.value))}
            />
            <p className="flex justify-between text-sm text-[#a49d8f]">
              <span>{linea.plazo_minimo} {linea.plazo_minimo === 1 ? unidad.slice(0, -1) : unidad}</span>
              <span>{linea.plazo_maximo} {unidad}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <button
              type="button"
              className="s-boton"
              disabled={montoFueraDeRango}
              onClick={() => {
                setSolicitando(true);
                setTimeout(() => solicitudRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
              }}
            >
              Solicitar este crédito
            </button>
            <p className="text-sm text-[#a49d8f]">Simulación informativa, sujeta a estudio de crédito.</p>
          </div>
        </form>

        </div>

        {/* Anillo 3D + volante de pago */}
        <div className="s-sim-der min-w-0">
        <EscenarioAnillo tabla={plan.tabla} cuotaReferencia={cuotaReferencia} quincenal={quincenal} />
        <Volante
          empresa={pag.nombre}
          linea={linea.nombre}
          quincenal={quincenal}
          monto={monto}
          plazo={plazo}
          tasa={linea.interes}
          plan={plan}
        />
        </div>
      </div>

      {solicitando && !enLinea && (
        <div ref={solicitudRef} className="scroll-mt-6">
          <SolicitudPorCorreo
            correo={correoContacto}
            empresa={pag.nombre}
            lineaNombre={linea.nombre}
            monto={monto}
            plazo={plazo}
            unidad={unidad}
            cuota={plan.valorCuota}
            onCerrar={() => setSolicitando(false)}
          />
        </div>
      )}
      {solicitando && enLinea && (
        <div ref={solicitudRef} className="scroll-mt-6">
          <Solicitud
            clavePag={pag.clave}
            empresa={pag.nombre}
            lineaId={linea.id}
            lineaNombre={linea.nombre}
            monto={monto}
            plazo={plazo}
            unidad={unidad}
            cuota={plan.valorCuota}
            bloqueado={bloqueado}
            mensajeBloqueo={mensajeBloqueo}
            onCerrar={() => setSolicitando(false)}
          />
        </div>
      )}
    </>
  );
}

function Volante({
  empresa,
  linea,
  quincenal,
  monto,
  plazo,
  tasa,
  plan,
}: {
  empresa: string;
  linea: string;
  quincenal: boolean;
  monto: number;
  plazo: number;
  tasa: number;
  plan: ReturnType<typeof generarPlan>;
}) {
  const [verPlan, setVerPlan] = useState(false);
  const clave = `${monto}-${plazo}-${linea}`;
  return (
    <aside aria-label="Resultado de la simulación" className="s-volante-envoltura min-w-0">
      <div className="s-volante s-impreso">
        <div className="s-volante-cab">
          <p className="text-[0.72rem] font-bold tracking-[0.14em]">VOLANTE DE PAGO · SIMULACIÓN</p>
          <p className="mt-1 truncate text-[0.8rem]" title={empresa}>{empresa}</p>
          <p className="text-[0.8rem]">PERIODO: {quincenal ? "QUINCENAL" : "MENSUAL"}</p>
        </div>
        <span className="s-sello" aria-hidden>LIBRANZA</span>

        <div className="s-descuento" aria-live="polite">
          <p className="text-[0.78rem] uppercase tracking-wider text-[#57534b]">
            Descuento {quincenal ? "quincenal" : "mensual"} · Libranza A&amp;A
          </p>
          <p key={clave} className="s-cifra s-display s-impresion mt-1">{pesos(plan.valorCuota)}</p>
          <p className="mt-1 text-[0.8rem] text-[#57534b]">
            {plazo === 1 ? "en una sola cuota" : `durante ${plazo} ${quincenal ? "quincenas" : "meses"}`}
          </p>
        </div>

        <dl>
          <div className="s-fila"><dt>Recibes en tu cuenta</dt><dd>{pesos(monto)}</dd></div>
          <div className="s-fila"><dt>Valor del pagaré</dt><dd>{pesos(plan.valorPagare)}</dd></div>
          <div className="s-fila"><dt>Total a pagar</dt><dd>{pesos(plan.totalCuotas)}</dd></div>
          <div className="s-fila"><dt>Tasa efectiva anual</dt><dd>{tasa.toLocaleString("es-CO", { minimumFractionDigits: 2 })} %</dd></div>
          <div className="s-fila"><dt>Línea</dt><dd className="max-w-[60%] truncate" title={linea}>{linea}</dd></div>
        </dl>

        <div className="px-5 pt-3">
          <button type="button" className="text-[0.82rem] font-bold underline underline-offset-4" aria-expanded={verPlan} onClick={() => setVerPlan((v) => !v)}>
            {verPlan ? "Ocultar plan de pagos" : `Ver las ${plan.tabla.length - 1} cuotas`}
          </button>
          {verPlan && (
            <div className="mt-3 max-h-72 overflow-auto border-t border-dashed border-[#9db8aa]">
              <table className="w-full text-[0.78rem]">
                <thead className="sticky top-0 bg-white">
                  <tr className="text-left text-[#57534b]">
                    <th className="py-1.5 font-normal">N.º</th>
                    <th className="py-1.5 text-right font-normal">Cuota</th>
                    <th className="py-1.5 text-right font-normal">Interés</th>
                    <th className="py-1.5 text-right font-normal">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.tabla.slice(1).map((f) => (
                    <tr key={f.periodo} className="border-t border-[#eceae4]">
                      <td className="py-1">{f.periodo}</td>
                      <td className="py-1 text-right tabular-nums">{pesos(f.cuota)}</td>
                      <td className="py-1 text-right tabular-nums">{pesos(f.intereses)}</td>
                      <td className="py-1 text-right tabular-nums">{pesos(f.saldo)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <p className="px-5 pt-4 text-[0.72rem] leading-snug text-[#7b766c]">
          Valores aproximados con las condiciones vigentes de la línea. Incluyen corretaje, fianza y seguro según la línea.
        </p>
      </div>
    </aside>
  );
}

function SolicitudPorCorreo({
  correo,
  empresa,
  lineaNombre,
  monto,
  plazo,
  unidad,
  cuota,
  onCerrar,
}: {
  correo: string;
  empresa: string;
  lineaNombre: string;
  monto: number;
  plazo: number;
  unidad: string;
  cuota: number;
  onCerrar: () => void;
}) {
  const asunto = `Solicitud de crédito · ${pesos(monto)} en ${plazo} ${unidad}`;
  const cuerpo = [
    "Hola, quiero solicitar este crédito:",
    "",
    `Empresa: ${empresa}`,
    `Línea: ${lineaNombre}`,
    `Monto: ${pesos(monto)}`,
    `Plazo: ${plazo} ${unidad}`,
    `Cuota aproximada: ${pesos(cuota)}`,
    "",
    "Mi nombre:",
    "Mi cédula:",
    "Mi celular:",
    "",
    "Adjunto: cédula, paz y salvo, dos últimos volantes de pago y certificación bancaria (PDF).",
  ].join("\n");
  const enlace = `mailto:${correo}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;
  return (
    <section className="mt-14 rounded-2xl bg-white p-6 text-[var(--carbon)] shadow-[0_30px_60px_-30px_#000a] sm:p-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="s-display text-[2.4rem] font-extrabold sm:text-[3rem]">Envía tu solicitud</h2>
          <p className="mt-1 text-[var(--humo)]">{pesos(monto)} · {plazo} {unidad} · {lineaNombre}</p>
        </div>
        <button type="button" onClick={onCerrar} className="text-sm font-bold underline underline-offset-4">Cambiar la simulación</button>
      </div>
      <p className="mt-6 max-w-2xl text-lg">
        Escríbenos a <b>{correo}</b> con tu nombre, cédula y celular, y adjunta en PDF tu cédula, paz y salvo, tus dos últimos
        volantes de pago y la certificación de tu cuenta bancaria. Ya dejamos lista la información de esta simulación.
      </p>
      <a href={enlace} className="s-boton mt-6">Escribir con mi simulación</a>
    </section>
  );
}

interface ArchivoSel {
  archivo: File;
  clave: string;
}

function Solicitud({
  clavePag,
  empresa,
  lineaId,
  lineaNombre,
  monto,
  plazo,
  unidad,
  cuota,
  bloqueado,
  mensajeBloqueo,
  onCerrar,
}: {
  clavePag: string;
  empresa: string;
  lineaId: number;
  lineaNombre: string;
  monto: number;
  plazo: number;
  unidad: string;
  cuota: number;
  bloqueado: boolean;
  mensajeBloqueo: string;
  onCerrar: () => void;
}) {
  const id = useId();
  const [cedula, setCedula] = useState("");
  const [nombre, setNombre] = useState("");
  const [verificado, setVerificado] = useState<{ cedula: string; nombre: string; pag: string } | null>(null);
  const [verificando, setVerificando] = useState(false);
  const [errorCedula, setErrorCedula] = useState<string | null>(null);

  const [archivos, setArchivos] = useState<ArchivoSel[]>([]);
  const [errorArchivos, setErrorArchivos] = useState<string | null>(null);
  const [arrastrando, setArrastrando] = useState(false);
  const [trampa, setTrampa] = useState("");

  const [estado, setEstado] = useState<"editando" | "enviando" | "enviado">("editando");
  const [progreso, setProgreso] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [mensajeFinal, setMensajeFinal] = useState("");

  // Si cambia la empresa, la cédula o el nombre, la verificación anterior ya no vale.
  const vigente = verificado && verificado.pag === clavePag && verificado.cedula === cedula && verificado.nombre === nombre.trim() ? verificado : null;
  const listoParaVerificar = cedula.length >= 5 && nombre.trim().includes(" ");

  async function verificar() {
    if (!listoParaVerificar || verificando) return;
    setErrorCedula(null);
    setVerificando(true);
    try {
      const datos = { cedula, nombre: nombre.trim(), pag: clavePag };
      const r = await verificarCliente(datos.pag, datos.cedula, datos.nombre);
      if (r.ok) setVerificado(datos);
      else {
        setVerificado(null);
        setErrorCedula(r.mensaje);
      }
    } catch {
      setErrorCedula("No pudimos verificar en este momento. Intenta de nuevo.");
    } finally {
      setVerificando(false);
    }
  }

  async function agregar(lista: FileList | null) {
    if (!lista) return;
    setErrorArchivos(null);
    const nuevos: ArchivoSel[] = [];
    for (const f of Array.from(lista)) {
      if (archivos.length + nuevos.length >= MAX_ARCHIVOS) {
        setErrorArchivos(`Puedes adjuntar hasta ${MAX_ARCHIVOS} archivos.`);
        break;
      }
      const cabecera = new Uint8Array(await f.slice(0, 5).arrayBuffer());
      const esPdf = String.fromCharCode(...cabecera) === "%PDF-";
      if (!esPdf) {
        setErrorArchivos(`«${f.name}» no es un PDF. Guarda o escanea el documento en formato PDF.`);
        continue;
      }
      if (f.size > MAX_BYTES) {
        setErrorArchivos(`«${f.name}» pesa ${(f.size / 1024 / 1024).toFixed(1)} MB; el máximo es 1,5 MB por archivo.`);
        continue;
      }
      nuevos.push({ archivo: f, clave: `${f.name}-${f.size}-${f.lastModified}` });
    }
    setArchivos((a) => [...a, ...nuevos.filter((n) => !a.some((x) => x.clave === n.clave))]);
  }

  async function enviar() {
    setError(null);
    if (!vigente) return setError("Primero confirma tu cédula.");
    if (archivos.length === 0) return setError("Adjunta al menos un documento en PDF.");
    setEstado("enviando");
    try {
      setProgreso("Preparando la subida de tus documentos…");
      const prep = await prepararSubida(archivos.map((a) => a.archivo.size));
      if (!prep.ok) throw new Error(prep.mensaje);
      for (const [i, destino] of prep.destinos.entries()) {
        setProgreso(`Subiendo documento ${i + 1} de ${prep.destinos.length}…`);
        const r = await fetch(destino.url, {
          method: "PUT",
          headers: { "Content-Type": "application/pdf", "x-upsert": "false" },
          body: archivos[i].archivo,
        });
        if (!r.ok) throw new Error(`No pudimos subir «${archivos[i].archivo.name}». Revisa tu conexión e intenta de nuevo.`);
      }
      setProgreso("Enviando tu solicitud…");
      const r = await enviarSolicitud({
        pagaduria: clavePag,
        linea: lineaId,
        cedula: vigente.cedula,
        nombre: vigente.nombre,
        monto,
        plazo,
        carpeta: prep.carpeta,
        archivos: prep.destinos.map((d) => d.ruta),
        sitio_web: trampa,
      });
      if (!r.ok) throw new Error(r.mensaje);
      setMensajeFinal(r.mensaje);
      setEstado("enviado");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos enviar tu solicitud. Intenta de nuevo.");
      setEstado("editando");
    }
  }

  if (estado === "enviado") {
    return (
      <section className="mt-14 rounded-2xl bg-white p-6 text-[var(--carbon)] sm:p-10" aria-live="polite">
        <p className="s-display text-[2.6rem] font-extrabold text-[#2f7d58]">Solicitud enviada</p>
        <p className="mt-3 max-w-xl text-lg">{mensajeFinal}</p>
        <p className="mt-2 text-[var(--humo)]">
          {pesos(monto)} en {plazo} {unidad} · cuota aproximada de {pesos(cuota)} · {empresa}
        </p>
        <button type="button" className="s-boton-sec mt-6" onClick={onCerrar}>Hacer otra simulación</button>
      </section>
    );
  }

  return (
    <section aria-labelledby={`${id}-t`} className="mt-14 rounded-2xl bg-white p-6 text-[var(--carbon)] shadow-[0_30px_60px_-30px_#000a] sm:p-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id={`${id}-t`} className="s-display text-[2.4rem] font-extrabold sm:text-[3rem]">Envía tu solicitud</h2>
          <p className="mt-1 text-[var(--humo)]">
            {pesos(monto)} · {plazo} {unidad} · {lineaNombre}
          </p>
        </div>
        <button type="button" onClick={onCerrar} className="text-sm font-bold underline underline-offset-4">Cambiar la simulación</button>
      </div>

      {bloqueado ? (
        <p className="s-aviso mt-6" data-tono="error">{mensajeBloqueo || "Por ahora no estamos recibiendo solicitudes en línea."}</p>
      ) : (
        <div className="mt-8 grid gap-10 lg:grid-cols-2">
          {/* Cédula */}
          <div>
            <h3 className="text-lg font-bold">1. Confirma que eres tú</h3>
            <p className="mt-1 text-[0.95rem] text-[var(--humo)]">Usamos tu cédula y tu nombre para confirmar que trabajas en {empresa}.</p>
            <label htmlFor={`${id}-nombre`} className="sr-only">Primer nombre y primer apellido</label>
            <input
              id={`${id}-nombre`}
              className="s-campo mt-4 w-full"
              autoComplete="name"
              placeholder="Primer nombre y primer apellido"
              maxLength={120}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), verificar())}
            />
            <div className="mt-2 flex gap-2">
              <label htmlFor={`${id}-cc`} className="sr-only">Número de cédula</label>
              <input
                id={`${id}-cc`}
                className="s-campo"
                inputMode="numeric"
                autoComplete="off"
                placeholder="Número de cédula"
                value={cedula}
                onChange={(e) => setCedula(e.target.value.replace(/\D/g, "").slice(0, 12))}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), verificar())}
              />
              <button type="button" className="s-boton-sec shrink-0" onClick={verificar} disabled={verificando || !listoParaVerificar}>
                {verificando ? "Verificando…" : "Verificar"}
              </button>
            </div>
            <div aria-live="polite" className="mt-3">
              {vigente && <p className="s-aviso" data-tono="ok">Listo: tus datos coinciden con {empresa}.</p>}
              {errorCedula && <p className="s-aviso" data-tono="error">{errorCedula}</p>}
            </div>
          </div>

          {/* Documentos */}
          <div>
            <h3 className="text-lg font-bold">2. Adjunta tus documentos</h3>
            <p className="mt-1 text-[0.95rem] text-[var(--humo)]">
              Cédula, paz y salvo, tus dos últimos volantes de pago y la certificación de tu cuenta bancaria. En PDF, hasta 5 archivos de 1,5 MB.
            </p>
            <label
              className="s-zona mt-4"
              data-arrastrando={arrastrando ? "1" : "0"}
              onDragOver={(e) => {
                e.preventDefault();
                setArrastrando(true);
              }}
              onDragLeave={() => setArrastrando(false)}
              onDrop={(e) => {
                e.preventDefault();
                setArrastrando(false);
                agregar(e.dataTransfer.files);
              }}
            >
              <input type="file" accept="application/pdf,.pdf" multiple className="sr-only" onChange={(e) => { agregar(e.target.files); e.target.value = ""; }} />
              <span className="block font-bold">Elegir archivos PDF</span>
              <span className="mt-1 block text-sm text-[var(--humo)]">o arrástralos aquí · {archivos.length}/{MAX_ARCHIVOS}</span>
            </label>
            {errorArchivos && <p className="s-aviso mt-3" data-tono="error" role="alert">{errorArchivos}</p>}
            {archivos.length > 0 && (
              <ul className="mt-3 divide-y divide-[var(--linea)] rounded-xl border border-[var(--linea)]">
                {archivos.map((a) => (
                  <li key={a.clave} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[0.95rem]">
                    <span className="min-w-0 truncate">{a.archivo.name}</span>
                    <span className="flex shrink-0 items-center gap-3 text-sm text-[var(--humo)]">
                      {(a.archivo.size / 1024).toFixed(0)} KB
                      <button type="button" className="font-bold text-[var(--rojo)] underline underline-offset-2" onClick={() => setArchivos((l) => l.filter((x) => x.clave !== a.clave))} aria-label={`Quitar ${a.archivo.name}`}>
                        Quitar
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Trampa para bots */}
          <div className="s-trampa" aria-hidden="true">
            <label>Sitio web <input tabIndex={-1} autoComplete="off" value={trampa} onChange={(e) => setTrampa(e.target.value)} /></label>
          </div>

          <div className="border-t border-[var(--linea)] pt-6 lg:col-span-2">
            {error && <p className="s-aviso mb-4" data-tono="error" role="alert">{error}</p>}
            <div className="flex flex-wrap items-center gap-4">
              <button type="button" className="s-boton" onClick={enviar} disabled={estado === "enviando" || !vigente || archivos.length === 0}>
                {estado === "enviando" ? "Enviando…" : "Enviar solicitud"}
              </button>
              <p className="text-sm text-[var(--humo)]" aria-live="polite">
                {estado === "enviando" ? progreso : "Al enviar, autorizas el tratamiento de tus datos para estudiar tu crédito."}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
