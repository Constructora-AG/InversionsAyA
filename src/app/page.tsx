import Link from "next/link";

// Portada provisional: la landing pública con simulador la reemplaza.
export default function Inicio() {
  return (
    <main className="grid min-h-dvh place-items-center p-8">
      <div className="text-center">
        <p className="cifra text-4xl">Inversiones y Soluciones A&amp;A</p>
        <Link href="/login" className="enlace mt-4 inline-block">Ingreso al panel</Link>
      </div>
    </main>
  );
}
