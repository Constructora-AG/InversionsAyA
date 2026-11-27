import type { Metadata } from "next";
import { FormularioSolicitud } from "./Formularios";

export const metadata: Metadata = { title: "Recuperar contraseña" };

export default function OlvideContrasena() {
  return (
    <main className="grid min-h-dvh place-items-center p-8">
      <div className="w-full max-w-sm">
        <p className="rotulo mb-2">Inversiones y Soluciones A&amp;A</p>
        <h1 className="cifra mb-1 text-3xl">Recuperar contraseña</h1>
        <p className="mb-8 text-sm text-tinta-3">Le enviaremos un enlace al correo registrado en su usuario.</p>
        <FormularioSolicitud />
      </div>
    </main>
  );
}
