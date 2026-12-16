import Link from "next/link";
import Form from "next/form";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { cop, fecha, hoyBogota, num } from "@/lib/formato";
import { Aviso, Cifra, Encabezado } from "@/components/ui";
import { SelectAutoEnvio } from "@/components/SelectAutoEnvio";
import { etiquetaMes, ResumenMes } from "./_resumen/ResumenMes";

interface Resumen {
  hoy: string;
  cartera: number;
  /** Saldo separado (0074): capital + corretaje + fianza = cartera. */
  cartera_capital: number;
  cartera_corretaje: number;
  cartera_fianza: number;
  activos: number;
  en_mora: number;
  saldo_mora: number;
  recaudo_mes: number;
  pagos_mes: number;
  desembolsos_mes: number;
  creditos_mes: number;
  solicitudes_pendientes: number;
  creditos_por_desembolsar: number;
  recaudo_meses: { mes: string; total: number; pagos: number }[];
  por_pagaduria: { pagaduria: string; creditos: number; saldo: number; en_mora: number; capital: number; corretaje: number; fianza: number }[];
  mas_atrasados: { credito: number; cliente: string; pagaduria: string; saldo: number; dias: number; ultimo_pago: string }[];
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** Meses AAAA-MM desde el primer desembolso hasta el mes en curso, del más reciente al más antiguo. */
async function mesesDisponibles(hoy: string): Promise<string[]> {
  const primero = ok(
    await db().from("creditos").select("fecha_desembolso").not("fecha_desembolso", "is", null).order("fecha_desembolso").limit(1).maybeSingle(),
  ) as { fecha_desembolso: string } | null;
  const desde = (primero?.fecha_desembolso ?? hoy).slice(0, 7);
  const meses: string[] = [];
  let [a, m] = hoy.slice(0, 7).split("-").map(Number);
  for (let i = 0; i < 240; i++) {
    const ym = `${a}-${String(m).padStart(2, "0")}`;
    meses.push(ym);
    if (ym <= desde) break;
    m -= 1;
    if (m === 0) { m = 12; a -= 1; }
  }
  return meses;
}

export default async function Resumen({ searchParams }: { searchParams: Promise<{ denegado?: string; mes?: string }> }) {
  const u = await exigirUsuario();
  const { denegado, mes: mesPedido } = await searchParams;
  const hoy = hoyBogota();
  const meses = await mesesDisponibles(hoy);
  // Vista por defecto: el resumen general al día. Con ?mes=AAAA-MM, el resumen de ese mes.
  const mesElegido = mesPedido && meses.includes(mesPedido) ? mesPedido : null;

  const selector = (
    <Form action="/panel" className="mb-10 flex flex-wrap items-end gap-3" role="search">
      <label className="min-w-64">
        <span className="rotulo">Ver resumen</span>
        <SelectAutoEnvio name="mes" defaultValue={mesElegido ?? ""} className="campo mt-1">
          <option value="">General (al día)</option>
          {meses.map((m) => (
            <option key={m} value={m}>{etiquetaMes(m)}{m === hoy.slice(0, 7) ? " (en curso)" : ""}</option>
          ))}
        </SelectAutoEnvio>
      </label>
      {mesElegido && <Link href="/panel" className="boton-sec">Volver al resumen general</Link>}
    </Form>
  );

  if (mesElegido) {
    return (
      <>
        <Encabezado rotulo="Resumen mensual" titulo={etiquetaMes(mesElegido).replace(/^./, (c) => c.toUpperCase())}>
          Movimiento del mes y estado de la cartera al cierre.
        </Encabezado>
        {denegado && <div className="mb-6"><Aviso tono="terracota">No tiene permiso para entrar a esa sección.</Aviso></div>}
        {selector}
        <ResumenMes mes={mesElegido} enCurso={mesElegido === hoy.slice(0, 7)} />
      </>
    );
  }

  const r = ok(await db().rpc("resumen_panel")) as Resumen;

  const maxRecaudo = Math.max(1, ...r.recaudo_meses.map((m) => Number(m.total)));
  const pctMora = r.cartera > 0 ? (Number(r.saldo_mora) / Number(r.cartera)) * 100 : 0;
  const conFianza = Number(r.cartera_fianza) > 0;
  const [anio, mes] = r.hoy.split("-").map(Number);

  return (
    <>
      <Encabezado rotulo={`Corte al ${fecha(r.hoy)}`} titulo={`Buen día, ${u.nombre.split(" ")[0] || u.usuario}`}>
        Estado de la cartera de créditos por libranza.
      </Encabezado>

      {denegado && <div className="mb-6"><Aviso tono="terracota">No tiene permiso para entrar a esa sección.</Aviso></div>}
      {selector}

      <section aria-label="Indicadores" className="grid grid-cols-2 gap-x-4 gap-y-7 sm:gap-x-8 xl:grid-cols-4">
        <Cifra
          rotulo="Cartera vigente"
          valor={cop(r.cartera)}
          nota={`Capital ${cop(r.cartera_capital)} · Corretaje ${cop(r.cartera_corretaje)}${Number(r.cartera_fianza) > 0 ? ` · Fianza ${cop(r.cartera_fianza)}` : ""} · ${num(r.activos)} créditos con saldo`}
        />
        <Cifra
          rotulo="En mora"
          tono="terracota"
          valor={cop(r.saldo_mora)}
          nota={`${num(r.en_mora)} créditos · ${pctMora.toFixed(1)} % de la cartera`}
        />
        <Cifra rotulo={`Recaudo ${MESES[mes - 1]} ${anio}`} tono="verde" valor={cop(r.recaudo_mes)} nota={`${num(r.pagos_mes)} pagos registrados`} />
        <Cifra rotulo={`Desembolsos ${MESES[mes - 1]}`} valor={cop(r.desembolsos_mes)} nota={`${num(r.creditos_mes)} créditos nuevos`} />
      </section>

      {(r.solicitudes_pendientes > 0 || r.creditos_por_desembolsar > 0) && (
        <div className="mt-8 flex flex-wrap gap-x-8 gap-y-2 border-y border-filete py-3 text-sm">
          <span className="rotulo self-center">Pendiente</span>
          {r.solicitudes_pendientes > 0 && (
            <Link href="/panel/solicitudes?estado=pendientes" className="enlace">
              {r.solicitudes_pendientes} solicitud(es) por revisar
            </Link>
          )}
          {r.creditos_por_desembolsar > 0 && (
            <Link href="/panel/creditos?estado=por-desembolsar" className="enlace">
              {r.creditos_por_desembolsar} crédito(s) por desembolsar
            </Link>
          )}
        </div>
      )}

      <div className="mt-12 grid grid-cols-1 gap-12 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section aria-labelledby="t-recaudo">
          <h2 id="t-recaudo" className="cifra mb-1 text-xl">Recaudo de los últimos 12 meses</h2>
          <p className="mb-5 text-xs text-tinta-3">Valor pagado por los clientes, por mes de pago. Haga clic en un mes para ver su resumen.</p>
          <ol className="space-y-1.5">
            {r.recaudo_meses.map((m) => {
              const [a, mm] = m.mes.split("-").map(Number);
              return (
                <li key={m.mes} className="grid grid-cols-[4.5rem_1fr_8.5rem] items-center gap-3 text-sm">
                  <Link href={`/panel?mes=${m.mes}`} className="enlace text-tinta-3">
                    {MESES[mm - 1]} {String(a).slice(2)}
                  </Link>
                  <span className="h-4 bg-papel-2" aria-hidden>
                    <span className="block h-full bg-verde" style={{ width: `${(Number(m.total) / maxRecaudo) * 100}%` }} />
                  </span>
                  <span className="text-right tabular-nums">{cop(m.total)}</span>
                </li>
              );
            })}
          </ol>
        </section>

        <section aria-labelledby="t-pagadurias">
          <h2 id="t-pagadurias" className="cifra mb-1 text-xl">Cartera por pagaduría</h2>
          <p className="mb-5 text-xs text-tinta-3">
            Créditos activos con saldo. El saldo se separa en capital y corretaje por cobrar{conFianza ? " (y fianza)" : ""}, en proporción a las cuotas que faltan.
          </p>
          <div className="overflow-x-auto">
          <table className="tabla">
            <thead>
              <tr>
                <th>Pagaduría</th>
                <th className="num">Créditos</th>
                <th className="num">Capital</th>
                <th className="num">Corretaje</th>
                {conFianza && <th className="num">Fianza</th>}
                <th className="num">Saldo</th>
              </tr>
            </thead>
            <tbody>
              {r.por_pagaduria.map((p) => (
                <tr key={p.pagaduria}>
                  <td>
                    {p.pagaduria}
                    {p.en_mora > 0 && <span className="block text-xs text-terracota">{p.en_mora} en mora</span>}
                  </td>
                  <td className="num">{p.creditos}</td>
                  <td className="num">{cop(p.capital)}</td>
                  <td className="num">{cop(p.corretaje)}</td>
                  {conFianza && <td className="num">{cop(p.fianza)}</td>}
                  <td className="num font-semibold">{cop(p.saldo)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </section>
      </div>

      {r.mas_atrasados.length > 0 && (
        <section aria-labelledby="t-atrasados" className="mt-14">
          <h2 id="t-atrasados" className="cifra mb-1 text-xl">Créditos con más días sin pago</h2>
          <p className="mb-5 text-xs text-tinta-3">
            Mora: más de 15 días (quincenal) o 31 días (mensual) desde el último pago registrado, o el plazo propio de la pagaduría si tiene uno (p. ej. ENSIS SECURITY, 60 días).
          </p>
          <div className="overflow-x-auto">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Crédito</th>
                  <th>Cliente</th>
                  <th>Último pago</th>
                  <th className="num">Días</th>
                  <th className="num">Saldo</th>
                </tr>
              </thead>
              <tbody>
                {r.mas_atrasados.map((c) => (
                  <tr key={c.credito}>
                    <td>
                      <Link className="enlace font-mono text-xs" href={`/panel/creditos/${c.credito}`}>
                        #{c.credito}
                      </Link>
                    </td>
                    <td>
                      {c.cliente}
                      <span className="block text-xs text-tinta-3">{c.pagaduria}</span>
                    </td>
                    <td>{fecha(c.ultimo_pago)}</td>
                    <td className="num text-terracota">{c.dias}</td>
                    <td className="num">{cop(c.saldo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
