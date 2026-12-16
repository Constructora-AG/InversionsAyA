import type { Metadata } from "next";
import { exigirUsuario } from "@/lib/auth/usuario";
import { db, ok } from "@/lib/db";
import { Encabezado } from "@/components/ui";
import { BotonAccion } from "@/components/BotonAccion";
import { FormularioConfiguracion, type DatosConfig } from "./Formulario";
import { probarCorreo } from "./acciones";

export const metadata: Metadata = { title: "Configuración" };

export default async function Configuracion() {
  const u = await exigirUsuario("admin");
  const c = ok(
    await db()
      .from("configuracion")
      .select("nombre, nit, direccion, telefono, email, pagina_web, enviar_a, servidor_email, puerto_salida_email, ssl_email, usuario_email, password_email")
      .limit(1)
      .maybeSingle(),
  ) as (Omit<DatosConfig, "smtp"> & Omit<NonNullable<DatosConfig["smtp"]>, "tieneClave" | "claveEnVariable"> & { password_email: string }) | null;

  // La contraseña SMTP nunca sale del servidor: solo se indica si existe.
  const d: DatosConfig = {
    nombre: c?.nombre ?? "", nit: c?.nit ?? "", direccion: c?.direccion ?? "", telefono: c?.telefono ?? "",
    email: c?.email ?? "", pagina_web: c?.pagina_web ?? "", enviar_a: c?.enviar_a ?? "",
    smtp: u.esSuperadmin
      ? {
          servidor_email: c?.servidor_email ?? "", puerto_salida_email: Number(c?.puerto_salida_email ?? 465), ssl_email: Number(c?.ssl_email ?? 1),
          usuario_email: c?.usuario_email ?? "", tieneClave: !!c?.password_email, claveEnVariable: !!process.env.SMTP_PASSWORD,
        }
      : null,
  };

  return (
    <>
      <Encabezado rotulo="Administración" titulo="Configuración">Datos de la empresa y del correo saliente.</Encabezado>
      <div className="grid grid-cols-1 gap-10 xl:grid-cols-[1fr_18rem]">
        <FormularioConfiguracion d={d} />
        <aside className="border border-filete p-5 xl:self-start">
          <h2 className="cifra mb-2 text-lg">Probar correo</h2>
          <p className="mb-3 text-xs text-tinta-3">Envía un correo de prueba al buzón de solicitudes con la configuración guardada.</p>
          <BotonAccion accion={probarCorreo} etiqueta="Enviar correo de prueba" variante="secundario" />
        </aside>
      </div>
    </>
  );
}
