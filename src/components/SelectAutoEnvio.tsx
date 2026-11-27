"use client";

/** <select> que envía su formulario GET al cambiar (sin botón extra). */
export function SelectAutoEnvio(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}
