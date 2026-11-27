import type { Metadata } from "next";
import { Big_Shoulders, Courier_Prime, Hanken_Grotesk } from "next/font/google";
import "./sitio.css";

const display = Big_Shoulders({ subsets: ["latin"], variable: "--f-display", axes: ["opsz"], display: "swap" });
const cuerpo = Hanken_Grotesk({ subsets: ["latin"], variable: "--f-cuerpo", display: "swap" });
const impreso = Courier_Prime({ subsets: ["latin"], weight: ["400", "700"], variable: "--f-impreso", display: "swap" });

const descripcion =
  "Créditos por libranza para empleados de empresas con convenio. Simula tu cuota y envía tu solicitud en línea; la cuota se descuenta de tu nómina.";

export const metadata: Metadata = {
  title: { absolute: "A&A Inversiones · Créditos por libranza" },
  description: descripcion,
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    locale: "es_CO",
    siteName: "Inversiones y Soluciones A&A",
    title: "Créditos por libranza · A&A Inversiones",
    description: descripcion,
    images: [{ url: "/logo.png", width: 512, height: 512, alt: "Inversiones y Soluciones A&A" }],
  },
};

export default function LayoutSitio({ children }: { children: React.ReactNode }) {
  return <div className={`sitio ${display.variable} ${cuerpo.variable} ${impreso.variable}`}>{children}</div>;
}
