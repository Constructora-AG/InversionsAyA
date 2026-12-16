import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { salir } from "@/app/login/actions";
import { usuarioActual } from "@/lib/auth/usuario";
import { estadoSistema } from "@/lib/bloqueo";

export const metadata: Metadata = { title: "Servicio suspendido", robots: { index: false } };

/**
 * Sistema bloqueado: solo el superadmin (proveedor) entra al panel; es quien desbloquea. exigirUsuario
 * trae aquí a los demás, desde cualquier página o acción. Está fuera de /panel para no crear un ciclo.
 */
export default async function Suspendido() {
  const u = await usuarioActual();
  if (!u) redirect("/login");
  if (!u.suspendido) redirect("/panel");
  const sistema = await estadoSistema();

  return (
    <main className="grid min-h-dvh place-items-center bg-papel p-8">
      <div className="max-w-lg border-t-[3px] border-terracota pt-6 text-center">
        <p className="rotulo mb-3">Inversiones y Soluciones A&amp;A</p>
        <h1 className="cifra text-3xl">{sistema.titulo_bloqueo}</h1>
        {sistema.mensaje_bloqueo && <p className="mt-4 whitespace-pre-line text-tinta-2">{sistema.mensaje_bloqueo}</p>}
        <form action={salir} className="mt-8">
          <button className="boton-sec">Cerrar sesión</button>
        </form>
      </div>
    </main>
  );
}
