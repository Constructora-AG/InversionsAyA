import { startTransition, useEffect, useRef, type FormEvent } from "react";

/**
 * Manejador `onSubmit` para formularios que se quedan en pantalla después de guardar.
 *
 * Con `<form action={...}>` React 19 reinicia el formulario al terminar la acción: los `select`, las
 * casillas y los textos vuelven al valor con que cargó la página, y un segundo guardado deshace el
 * primero. Enviando desde `onSubmit` el formulario conserva lo que el usuario dejó.
 *
 * El formulario debe llevar TAMBIÉN `action` con la misma función: si se envía antes de que cargue el
 * JavaScript, sin él el navegador recarga la página, no guarda nada y deja los datos en la URL.
 * Si tiene contraseñas, use además useVaciarContrasenas.
 */
export function enviarSinReiniciar(enviar: (form: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    // Botón usado para enviar (p. ej. name="decision"): FormData no lo incluye por su cuenta.
    const boton = (e.nativeEvent as SubmitEvent).submitter;
    if (boton instanceof HTMLButtonElement && boton.name) datos.append(boton.name, boton.value);
    startTransition(() => enviar(datos));
  };
}

/**
 * Vacía las contraseñas solo si la acción terminó bien. Tras un error se conservan: vacía significa «no
 * cambiarla», y el siguiente envío diría que todo se guardó sin haber cambiado la contraseña.
 */
export function vaciarContrasenas(formulario: Pick<HTMLFormElement, "querySelectorAll"> | null, estado: { ok?: boolean }) {
  if (!estado.ok) return;
  formulario?.querySelectorAll<HTMLInputElement>('input[type="password"]').forEach((i) => { i.value = ""; });
}

/** `ref` para el formulario: aplica vaciarContrasenas después de cada envío. */
export function useVaciarContrasenas(estado: { ok?: boolean }) {
  const formulario = useRef<HTMLFormElement>(null);
  useEffect(() => vaciarContrasenas(formulario.current, estado), [estado]);
  return formulario;
}
