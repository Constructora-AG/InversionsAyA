import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/usuario";
import { asistenteConfigurado } from "@/lib/asistente/motor";
import { Aviso, Encabezado } from "@/components/ui";
import { listarConversaciones } from "./acciones";
import { ChatAsistente } from "./ChatAsistente";

export const metadata: Metadata = { title: "Asistente IA" };

export default async function Asistente() {
  const u = await exigirUsuario();
  if (!u.esSuperadmin) redirect("/panel?denegado=1");
  const configurado = asistenteConfigurado();
  const conversaciones = configurado ? await listarConversaciones() : [];

  return (
    <>
      <Encabezado rotulo="Cartera" titulo="Asistente IA">
        Pregunte en lenguaje natural por créditos, pagos, mora, clientes, pagadurías o solicitudes, o pida un informe. Responde con
        los datos de la plataforma (solo lectura) y puede mostrar las consultas que hizo.
      </Encabezado>
      {!configurado ? (
        <Aviso tono="ocre">
          El asistente aún no está activo: falta configurar la variable de entorno ANTHROPIC_API_KEY en el servidor.
        </Aviso>
      ) : (
        <ChatAsistente conversacionesIniciales={conversaciones} />
      )}
    </>
  );
}
