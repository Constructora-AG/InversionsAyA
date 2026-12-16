import Link from "next/link";
import { db, ok } from "@/lib/db";
import { cop, fecha, num } from "@/lib/formato";
import { Cifra, Vacio } from "@/components/ui";

/** Resultado de resumen_mes() (migración 0073). */
interface ResumenDelMes {
  ini: string; fin: string;
  recaudo: number; pagos: number; capital: number; intereses: number; seguro: number;
  abonos: number; abonos_n: number; recaudo_q1: number; recaudo_q2: number;
  desembolsos: number; creditos_nuevos: number; solicitudes: number;
  cartera: number; cartera_capital: number; cartera_corretaje: number; cartera_fianza: number;
  activos: number; saldo_mora: number; en_mora: number;
  por_pagaduria: { pagaduria: string; recaudo: number; pagos: number; desembolsos: number; cartera: number; capital: number; corretaje: number; fianza: number; en_mora: number }[];
}

export const NOMBRES_MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const etiquetaMes = (ym: string) => `${NOMBRES_MES[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

/** Resumen de un mes: lo que pasó en el mes y la cartera al cierre. `mes` = AAAA-MM. */
export async function ResumenMes({ mes, enCurso }: { mes: string; enCurso: boolean }) {
  const r = ok(await db().rpc("resumen_mes", { p_mes: `${mes}-01` })) as ResumenDelMes;
  const pctMora = r.cartera > 0 ? (Number(r.saldo_mora) / Number(r.cartera)) * 100 : 0;
  const maxQ = Math.max(1, Number(r.recaudo_q1), Number(r.recaudo_q2));
  const cierre = enCurso ? `hoy, ${fecha(r.fin)}` : fecha(r.fin);
  const conFianza = Number(r.cartera_fianza) > 0;

  return (
    <>
      <section aria-label="Indicadores del mes" className="grid grid-cols-2 gap-x-4 gap-y-7 sm:gap-x-8 xl:grid-cols-4">
        <Cifra rotulo="Recaudo del mes" tono="verde" valor={cop(r.recaudo)}
          nota={`${num(r.pagos)} pagos${r.abonos_n ? ` · ${num(r.abonos_n)} abonos extra` : ""}`} />
        <Cifra rotulo="Desembolsos del mes" valor={cop(r.desembolsos)} nota={`${num(r.creditos_nuevos)} créditos nuevos · ${num(r.solicitudes)} solicitudes recibidas`} />
        <Cifra
          rotulo={`Cartera al cierre (${cierre})`}
          valor={cop(r.cartera)}
          nota={`Capital ${cop(r.cartera_capital)} · Corretaje ${cop(r.cartera_corretaje)}${conFianza ? ` · Fianza ${cop(r.cartera_fianza)}` : ""} · ${num(r.activos)} créditos con saldo`}
        />
        <Cifra rotulo="En mora al cierre" tono="terracota" valor={cop(r.saldo_mora)}
          nota={`${num(r.en_mora)} créditos · ${pctMora.toFixed(1)} % de la cartera`} />
      </section>

      <div className="mt-12 grid grid-cols-1 gap-12 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        <section aria-labelledby="t-desglose">
          <h2 id="t-desglose" className="cifra mb-1 text-xl">Recaudo del mes</h2>
          <p className="mb-5 text-xs text-tinta-3">Cómo se repartió lo pagado por los clientes.</p>
          <table className="tabla">
            <tbody>
              <tr><td>Capital</td><td className="num">{cop(r.capital)}</td></tr>
              <tr><td>Intereses</td><td className="num">{cop(r.intereses)}</td></tr>
              <tr><td>Seguro</td><td className="num">{cop(r.seguro)}</td></tr>
              <tr className="font-semibold"><td>Total recaudado</td><td className="num">{cop(r.recaudo)}</td></tr>
              {r.abonos_n > 0 && (
                <tr className="text-tinta-3"><td>Incluye abonos extraordinarios ({num(r.abonos_n)})</td><td className="num">{cop(r.abonos)}</td></tr>
              )}
            </tbody>
          </table>

          <h3 className="mt-8 mb-3 text-sm font-semibold">Por quincena</h3>
          <ol className="space-y-1.5">
            {([["Del 1 al 15", r.recaudo_q1], ["Del 16 al fin de mes", r.recaudo_q2]] as const).map(([rotulo, valor]) => (
              <li key={rotulo} className="grid grid-cols-[6.5rem_1fr_8rem] items-center sm:grid-cols-[9rem_1fr_8.5rem] gap-3 text-sm">
                <span className="text-tinta-3">{rotulo}</span>
                <span className="h-4 bg-papel-2" aria-hidden>
                  <span className="block h-full bg-verde" style={{ width: `${(Number(valor) / maxQ) * 100}%` }} />
                </span>
                <span className="text-right tabular-nums">{cop(valor)}</span>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="t-pag-mes">
          <h2 id="t-pag-mes" className="cifra mb-1 text-xl">Por pagaduría</h2>
          <p className="mb-5 text-xs text-tinta-3">
            Recaudo y desembolsos del mes; cartera y mora al cierre. La cartera se separa en capital y corretaje por cobrar{conFianza ? " (y fianza)" : ""}.
          </p>
          {r.por_pagaduria.length === 0 ? (
            <Vacio>Sin movimiento en este mes.</Vacio>
          ) : (
            <div className="overflow-x-auto">
              <table className="tabla">
                <thead>
                  <tr>
                    <th>Pagaduría</th>
                    <th className="num">Recaudo</th>
                    <th className="num">Desembolsos</th>
                    <th className="num">Capital</th>
                    <th className="num">Corretaje</th>
                    {conFianza && <th className="num">Fianza</th>}
                    <th className="num">Cartera al cierre</th>
                  </tr>
                </thead>
                <tbody>
                  {r.por_pagaduria.map((p) => (
                    <tr key={p.pagaduria}>
                      <td>
                        {p.pagaduria}
                        {p.en_mora > 0 && <span className="block text-xs text-terracota">{p.en_mora} en mora al cierre</span>}
                      </td>
                      <td className="num">
                        {cop(p.recaudo)}
                        {p.pagos > 0 && <span className="block text-xs text-tinta-3">{p.pagos} pagos</span>}
                      </td>
                      <td className="num">{cop(p.desembolsos)}</td>
                      <td className="num">{cop(p.capital)}</td>
                      <td className="num">{cop(p.corretaje)}</td>
                      {conFianza && <td className="num">{cop(p.fianza)}</td>}
                      <td className="num font-semibold">{cop(p.cartera)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <p className="mt-10 text-xs text-tinta-3">
        La cartera y la mora al cierre se reconstruyen con los pagos registrados hasta esa fecha (no incluye créditos anulados ni sin
        desembolsar). Para ver los pagos uno a uno, use <Link className="enlace" href={`/panel/pagos?desde=${r.ini}&hasta=${r.fin}`}>Pagos con este rango</Link>.
      </p>
    </>
  );
}
