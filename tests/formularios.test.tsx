/** Comportamiento del envío de formularios. Sin navegador: se revisa el HTML del servidor y la lógica pura. */
import type { FormEvent } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { enviarSinReiniciar, vaciarContrasenas } from "@/components/enviarSinReiniciar";
import { FormularioPago } from "@/app/panel/creditos/[id]/FormularioPago";
import { FormularioSistema } from "@/app/panel/sistema/Formulario";
import { FormularioEdicion } from "@/app/panel/solicitudes/[id]/FormularioEdicion";

vi.mock("@/app/panel/creditos/[id]/acciones", () => ({ registrarPagoAccion: async () => ({}) }));
vi.mock("@/app/panel/sistema/acciones", () => ({ guardarSistema: async () => ({}) }));
vi.mock("@/app/panel/solicitudes/[id]/acciones", () => ({ modificarSolicitud: async () => ({}) }));

describe("enviar antes de que cargue el JavaScript", () => {
  // Sin action, el navegador recarga la página con los datos en la URL y no guarda nada.
  const conAction = /<form[^>]* action="/;

  it("registrar pago", () => {
    expect(renderToString(
      <FormularioPago credito={1} saldoAnterior={1_000_000} periodoAnterior={1} fechaUltimoPago="2026-11-30" interesEA={24} cobroSeguro={2} seguro={0}
        hoy="2026-12-15" valorCuota={150_000} tiempoMeses={12} mensual={false} corretajeAnual={false} corretaje={0} conPactadas={false} puedeAbonar abonosPrevios={0} />,
    )).toMatch(conAction);
  });

  it("estado del sistema", () => {
    expect(renderToString(
      <FormularioSistema e={{ bloqueado: false, titulo_bloqueo: "", mensaje_bloqueo: "", aviso_activo: false, aviso_tipo: "info", aviso_mensaje: "" }} />,
    )).toMatch(conAction);
  });

  it("revisión de una solicitud", () => {
    expect(renderToString(
      <FormularioEdicion consecutivo={1} estado={0} bancos={[]} terceros={{ corretaje: [], fianza: [], seguro: [] }}
        inicial={{ monto: 1_000_000, plazo: 12, interes: 24, seguro: 0, banco: 0, cuenta: "", tipoCuenta: 0, corretaje: "", fianza: "", seguroTercero: "" }}
        fijos={{ corretaje: 0, fianza: 0, cobroSeguro: 2, mensual: true, corretajeAnual: false, minimo: 1, maximo: 9_000_000, plazoMinimo: 1, plazoMaximo: 24 }} />,
    )).toMatch(conAction);
  });
});

describe("contraseñas del formulario", () => {
  const formulario = () => {
    const clave = { value: "ficticia" };
    return { clave, elemento: { querySelectorAll: () => [clave] } as unknown as HTMLFormElement };
  };
  afterEach(() => vi.unstubAllGlobals());

  it("se conservan al enviar y tras un error; se vacían solo si se guardó", () => {
    const { clave, elemento } = formulario();
    vi.stubGlobal("FormData", class { append() {} });
    vi.stubGlobal("HTMLButtonElement", class {});
    const enviar = vi.fn();
    enviarSinReiniciar(enviar)({ preventDefault: () => {}, currentTarget: elemento, nativeEvent: {} } as unknown as FormEvent<HTMLFormElement>);
    expect(enviar).toHaveBeenCalledOnce();
    expect(clave.value).toBe("ficticia");
    vaciarContrasenas(elemento, {});
    expect(clave.value).toBe("ficticia");
    vaciarContrasenas(elemento, { ok: true });
    expect(clave.value).toBe("");
  });
});
