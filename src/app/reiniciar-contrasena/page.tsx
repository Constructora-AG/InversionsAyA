import type { Metadata } from "next";
import Link from "next/link";
import { FormularioRestablecer } from "@/app/olvide-contrasena/Formularios";

export const metadata: Metadata = { title: "Nueva contraseña" };

export default async function ReiniciarContrasena({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const valido = !!token && /^[A-Za-z0-9_-]{20,200}$/.test(token);
  return (
    <main className="grid min-h-dvh place-items-center p-8">
      <div className="w-full max-w-sm">
        <p className="rotulo mb-2">Inversiones y Soluciones A&amp;A</p>
        <h1 className="cifra mb-6 text-3xl">Nueva contraseña</h1>
        {valido ? (
          <FormularioRestablecer token={token!} />
        ) : (
          <div className="space-y-4">
            <p className="border-l-[3px] border-terracota bg-terracota-claro/60 px-4 py-3 text-sm">El enlace no es válido o está incompleto.</p>
            <Link href="/olvide-contrasena" className="enlace text-sm">Solicitar un enlace nuevo</Link>
          </div>
        )}
      </div>
    </main>
  );
}
