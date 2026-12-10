import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { cop, fecha, num } from "@/lib/formato";
import { Aviso, Cifra, Encabezado } from "@/components/ui";

interface Resumen {
  hoy: string;
  cartera: number;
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
  por_pagaduria: { pagaduria: string; creditos: number; saldo: number; en_mora: number }[];
  mas_atrasados: { credito: number; cliente: string; pagaduria: string; saldo: number; dias: number; ultimo_pago: string }[];
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export default async function Resumen({ searchParams }: { searchParams: Promise<{ denegado?: string }> }) {
  const u = await exigirUsuario();
  const { denegado } = await searchParams;
  const r = ok(await db().rpc("resumen_panel")) as Resumen;

  const maxRecaudo = Math.max(1, ...r.recaudo_meses.map((m) => Number(m.total)));
  const pctMora = r.cartera > 0 ? (Number(r.saldo_mora) / Number(r.cartera)) * 100 : 0;
  const [anio, mes] = r.hoy.split("-").map(Number);

  return (
    <>
      <Encabezado rotulo={`Corte al ${fecha(r.hoy)}`} titulo={`Buen día, ${u.nombre.split(" ")[0] || u.usuario}`}>
        Estado de la cartera de créditos por libranza.
      </Encabezado>

      {denegado && <div className="mb-6"><Aviso tono="terracota">No tiene permiso para entrar a esa sección.</Aviso></div>}

      <section aria-label="Indicadores" className="grid grid-cols-2 gap-x-8 gap-y-7 lg:grid-cols-4">
        <Cifra rotulo="Cartera vigente" valor={cop(r.cartera)} nota={`${num(r.activos)} créditos con saldo`} />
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

      <div className="mt-12 grid gap-12 xl:grid-cols-[1.35fr_1fr]">
        <section aria-labelledby="t-recaudo">
          <h2 id="t-recaudo" className="cifra mb-1 text-xl">Recaudo de los últimos 12 meses</h2>
          <p className="mb-5 text-xs text-tinta-3">Valor pagado por los clientes, por mes de pago.</p>
          <ol className="space-y-1.5">
            {r.recaudo_meses.map((m) => {
              const [a, mm] = m.mes.split("-").map(Number);
              return (
                <li key={m.mes} className="grid grid-cols-[4.5rem_1fr_8.5rem] items-center gap-3 text-sm">
                  <span className="text-tinta-3">
                    {MESES[mm - 1]} {String(a).slice(2)}
                  </span>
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
          <p className="mb-5 text-xs text-tinta-3">Créditos activos con saldo.</p>
          <table className="tabla">
            <thead>
              <tr>
                <th>Pagaduría</th>
                <th className="num">Créditos</th>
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
                  <td className="num">{cop(p.saldo)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      {r.mas_atrasados.length > 0 && (
        <section aria-labelledby="t-atrasados" className="mt-14">
          <h2 id="t-atrasados" className="cifra mb-1 text-xl">Créditos con más días sin pago</h2>
          <p className="mb-5 text-xs text-tinta-3">
            Mora: más de 15 días (quincenal) o 31 días (mensual) desde el último pago registrado, o el plazo propio de la pagaduría si tiene uno (p. ej. ENSIS SECURITY, 60 días).
          </p>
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
        </section>
      )}
    </>
  );
}
