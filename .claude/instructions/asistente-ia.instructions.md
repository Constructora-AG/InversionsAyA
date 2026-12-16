---
description: "Seguridad y control del Asistente IA y de cualquier función que use un modelo de lenguaje."
applyTo: "src/lib/asistente/**, src/app/panel/asistente/**, supabase/migrations/*asistente*.sql"
---

# Asistente IA

- **La salida del modelo no es confiable.** Trátala como texto de un usuario: valídala antes de usarla en SQL, en la pantalla o
  en una acción.
- **Los datos tampoco.** Un nombre o una dirección guardados pueden contener instrucciones. Van al modelo como datos
  (resultado de herramienta), nunca dentro del mensaje de sistema.
- **Menor privilegio en la base.** El acceso se limita con los permisos de un rol que solo lee las vistas del esquema `asistente`.
  Una lista de palabras prohibidas es una capa adicional, no la barrera principal.
- **Solo lectura.** Cualquier herramienta que escriba, envíe o borre necesita confirmación de la persona en cada uso.
- **Herramientas en lista cerrada**, con esquema estricto y argumentos verificados en el servidor.
- **Si una verificación falla, se niega.** No reintentes con menos controles.
- **Topes** de pasos, filas, tokens y tiempo por pregunta; registra el consumo por usuario.
- No expongas en las vistas contraseñas, secretos MFA, API keys, configuración ni bitácora.
- Muestra la respuesta como texto o Markdown sin HTML, con enlaces solo a rutas internas e imágenes externas bloqueadas.
- Las conversaciones se filtran siempre por el usuario de la sesión.
- Prueba los controles con intentos de evasión cada vez que cambien, con datos ficticios.

---

_Adaptado de `agent-safety` y `security-and-owasp` (sección AI/LLM), de [github/awesome-copilot](https://github.com/github/awesome-copilot) (licencia MIT, © GitHub, Inc.), commit `09282f2`._
