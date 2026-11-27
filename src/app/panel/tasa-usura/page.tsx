import type { Metadata } from "next";
import { exigirUsuario } from "@/lib/auth/usuario";
import { historialUsura, obtenerInfoUsura, tasaTexto } from "@/lib/usura";
import { MESES_LARGOS } from "@/lib/informes/fechas";
import { Aviso, Cifra, Encabezado, Vacio } from "@/components/ui";
import { BotonAccion } from "@/components/BotonAccion";
import { actualizarDesdeWeb, capear, guardarManual } from "./acciones";

export const metadata: Metadata = { title: "Tasa de usura" };

const fechaHora = (ts: string | null) =>
  ts ? new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" }).format(new Date(ts.replace(" ", "T") + "Z")) : "—";

export default async function TasaUsura() {
  await exigirUsuario("admin");
  const [info, historial] = await Promise.all([obtenerInfoUsura(), historialUsura()]);

  return (
    <>
      <Encabezado rotulo="Administración" titulo="Tasa de usura">
        Tope legal de interés. Se consulta en larepublica.co y se actualiza sola cada 30 días.
      </Encabezado>

      <section className="mb-10 grid grid-cols-2 gap-8 lg:grid-cols-3">
        <Cifra rotulo="Tasa vigente (EA)" valor={info.tasa > 0 ? tasaTexto(info.tasa) : "—"} tono="verde" />
        <Cifra rotulo="Última actualización" valor={fechaHora(info.fecha)} nota={info.fecha ? `hace ${info.diasDesde} día(s)` : undefined} />
      </section>
      {info.diasDesde >= 30 && <div className="mb-8"><Aviso>La tasa tiene más de 30 días: actualícela desde la web o manualmente.</Aviso></div>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="border-[1.5px] border-tinta bg-hoja p-5">
          <h2 className="cifra mb-2 text-xl">Desde la web</h2>
          <p className="mb-4 text-xs text-tinta-3">Consulta la tasa publicada en larepublica.co.</p>
          <BotonAccion accion={actualizarDesdeWeb} etiqueta="Actualizar desde la web" />
        </div>
        <div className="border-[1.5px] border-tinta bg-hoja p-5">
          <h2 className="cifra mb-2 text-xl">Manual</h2>
          <BotonAccion accion={guardarManual} etiqueta="Guardar tasa" variante="secundario">
            <label className="block"><span className="rotulo">Tasa EA (%)</span><input name="tasa" inputMode="decimal" required className="campo mt-1" placeholder="28,30" /></label>
          </BotonAccion>
        </div>
        <div className="border-[1.5px] border-tinta bg-hoja p-5">
          <h2 className="cifra mb-2 text-xl">Aplicar a las líneas</h2>
          <p className="mb-3 text-xs text-tinta-3">Fija el interés de TODAS las líneas de crédito en este valor. Vacío = tasa vigente.</p>
          <BotonAccion accion={capear} etiqueta="Aplicar a todas las líneas" variante="peligro" confirmar="¿Fijar el interés de todas las líneas de crédito en este valor? Afecta las solicitudes nuevas.">
            <label className="block"><span className="rotulo">Tasa EA (%)</span><input name="tasa" inputMode="decimal" className="campo mt-1" placeholder={info.tasa ? String(info.tasa).replace(".", ",") : ""} /></label>
          </BotonAccion>
        </div>
      </div>

      <section className="mt-12">
        <h2 className="cifra mb-4 text-xl">Historial mensual</h2>
        {historial.length === 0 ? <Vacio>Sin historial.</Vacio> : (
          <table className="tabla max-w-2xl">
            <thead><tr><th>Mes</th><th className="num">Tasa</th><th>Fuente</th></tr></thead>
            <tbody>
              {historial.map((h) => (
                <tr key={`${h.anio}-${h.mes}`}>
                  <td>{MESES_LARGOS[h.mes - 1]} {h.anio}</td>
                  <td className="num">{tasaTexto(Number(h.tasa))}</td>
                  <td>{h.fuente === "manual" ? "Manual" : "Web"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
