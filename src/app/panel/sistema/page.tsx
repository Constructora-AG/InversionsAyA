import type { Metadata } from "next";
import { exigirUsuario } from "@/lib/auth/usuario";
import { estadoSistema } from "@/lib/bloqueo";
import { Encabezado, Sello } from "@/components/ui";
import { FormularioSistema } from "./Formulario";

export const metadata: Metadata = { title: "Estado del sistema" };

export default async function Sistema() {
  await exigirUsuario("superadmin");
  const e = await estadoSistema();
  return (
    <>
      <Encabezado
        rotulo="Sistema · Solo superadmin"
        titulo="Estado del sistema"
        acciones={<Sello tono={e.bloqueado ? "terracota" : "verde"}>{e.bloqueado ? "Bloqueado" : "Operando"}</Sello>}
      />
      <FormularioSistema e={e} />
    </>
  );
}
