"use client";

export interface ExtraEditable {
  clave: number;
  fecha: string;
  /** Texto tal como se escribe (con puntos de miles). */
  valor: string;
}

const soloDigitos = (s: string) => s.replace(/\D/g, "");
const miles = (s: string) => (soloDigitos(s) ? Number(soloDigitos(s)).toLocaleString("es-CO") : "");

/**
 * Cuotas extraordinarias pactadas en una solicitud nueva. Los campos no tienen `name`: el
 * formulario envía la lista completa en campos ocultos (ver FormularioSolicitud), ya validada.
 */
export function EditorExtraordinarias({
  mensual,
  primera,
  alCambiarPrimera,
  extras,
  alCambiarExtras,
}: {
  mensual: boolean;
  primera: string;
  alCambiarPrimera: (v: string) => void;
  extras: ExtraEditable[];
  alCambiarExtras: (v: ExtraEditable[]) => void;
}) {
  const cambiar = (clave: number, cambio: Partial<ExtraEditable>) =>
    alCambiarExtras(extras.map((x) => (x.clave === clave ? { ...x, ...cambio } : x)));
  const agregar = () => alCambiarExtras([...extras, { clave: Math.max(0, ...extras.map((x) => x.clave)) + 1, fecha: "", valor: "" }]);

  return (
    <div className="mb-5 border border-filete bg-hoja p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">Cuotas extraordinarias <span className="font-normal text-tinta-3">(opcional)</span></h3>
        <button type="button" className="boton-sec !py-1 text-sm" onClick={agregar}>+ Agregar extraordinaria</button>
      </div>
      <p className="mt-1 text-xs text-tinta-3">
        Pagos adicionales a capital en una fecha exacta. No reemplazan ninguna cuota ni cambian su valor: el crédito termina antes.
        Se guardan con la solicitud como extraordinarias pactadas y salen en el plan, en el PDF y en el Excel. Al recibir cada una,
        se registra en el crédito como «Abono extraordinario».
      </p>

      {extras.length > 0 && (
        <div className="mt-4 space-y-3">
          <label className="block max-w-xs">
            <span className="rotulo">Fecha de la primera cuota</span>
            <input type="date" value={primera} onChange={(e) => alCambiarPrimera(e.target.value)} className="campo mt-1" />
            <span className="mt-1 block text-xs text-tinta-3">
              {mensual ? "Último día de un mes." : "Día 15 o último día de un mes."} Sirve para ubicar cada extraordinaria entre las cuotas.
            </span>
          </label>

          <table className="tabla max-w-xl">
            <thead>
              <tr>
                <th>Fecha</th>
                <th className="num">Valor</th>
                <th><span className="sr-only">Quitar</span></th>
              </tr>
            </thead>
            <tbody>
              {extras.map((x, i) => (
                <tr key={x.clave}>
                  <td>
                    <input type="date" aria-label={`Fecha de la extraordinaria ${i + 1}`} value={x.fecha}
                      onChange={(e) => cambiar(x.clave, { fecha: e.target.value })} className="campo !py-1" />
                  </td>
                  <td>
                    <input aria-label={`Valor de la extraordinaria ${i + 1}`} inputMode="numeric" value={miles(x.valor)}
                      onChange={(e) => cambiar(x.clave, { valor: e.target.value })} className="campo !py-1 text-right tabular-nums" />
                  </td>
                  <td>
                    <button type="button" className="enlace text-sm" onClick={() => alCambiarExtras(extras.filter((y) => y.clave !== x.clave))}>
                      Quitar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Extraordinarias completas (con fecha y valor), listas para el motor. */
export function extrasCompletas(extras: ExtraEditable[]) {
  return extras.map((x) => ({ fecha: x.fecha, valor: Number(soloDigitos(x.valor)) })).filter((x) => x.fecha && x.valor > 0);
}

/** Parámetros de URL de la previsualización: primera=AAAA-MM-DD&extra=fecha,valor (repetido). */
export function parametrosExtras(primera: string, extras: ExtraEditable[]): [string, string][] {
  const completas = extrasCompletas(extras);
  if (!completas.length) return [];
  return [["primera", primera], ...completas.map((x) => ["extra", `${x.fecha},${x.valor}`] as [string, string])];
}
