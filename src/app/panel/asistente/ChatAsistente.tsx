"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import type { EventoAsistente, MensajeChat, Paso } from "@/lib/asistente/motor";
import type { Conversacion } from "@/lib/asistente/conversaciones";
import { abrirConversacion, eliminarConversacion, listarConversaciones } from "./acciones";

const SUGERENCIAS = [
  "¿Cómo está la cartera hoy? Saldo vigente, cuánto está en mora y las 5 pagadurías con más mora.",
  "Informe del recaudo de este mes comparado con el mes anterior, por pagaduría.",
  "¿Qué créditos llevan más días de mora? Muestra los 10 primeros con cliente, pagaduría y saldo.",
  "¿Cuánto se desembolsó este año por línea de crédito y cuántos créditos fueron?",
];

type Linea = EventoAsistente | { tipo: "fin"; id: string; titulo: string; respuesta: string; pasos: Paso[] } | { tipo: "error"; error: string };

/** Lo que se ve mientras el asistente trabaja: texto que va llegando y consultas hechas o en curso. */
interface EnCurso { texto: string; hechas: Paso[]; actual: string | null }

const fechaCorta = (iso: string) => new Date(iso).toLocaleDateString("es-CO", { day: "2-digit", month: "short" });

export function ChatAsistente({ conversacionesIniciales, compacto = false }: { conversacionesIniciales?: Conversacion[]; compacto?: boolean }) {
  const [convs, setConvs] = useState<Conversacion[]>(conversacionesIniciales ?? []);
  const [id, setId] = useState<string | null>(null);
  const [mensajes, setMensajes] = useState<MensajeChat[]>([]);
  const [texto, setTexto] = useState("");
  const [error, setError] = useState("");
  const [verPasos, setVerPasos] = useState<number | null>(null);
  const [enCurso, setEnCurso] = useState<EnCurso | null>(null);
  const fin = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const pensando = enCurso !== null;

  const recargarLista = async () => setConvs(await listarConversaciones());

  // En el botón flotante la lista se carga al abrirlo.
  useEffect(() => {
    if (!conversacionesIniciales) void listarConversaciones().then(setConvs).catch(() => {});
  }, [conversacionesIniciales]);

  useEffect(() => {
    fin.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [mensajes, enCurso]);

  const nueva = () => {
    setId(null);
    setMensajes([]);
    setError("");
    setTexto("");
    area.current?.focus();
  };

  const abrir = async (cid: string) => {
    if (pensando) return;
    setError("");
    const m = await abrirConversacion(cid);
    if (!m) {
      setError("No se encontró la conversación.");
      return;
    }
    setId(cid);
    setMensajes(m);
    setVerPasos(null);
  };

  const eliminar = async (c: Conversacion) => {
    if (!window.confirm(`¿Eliminar la conversación «${c.titulo}»?`)) return;
    await eliminarConversacion(c.id);
    if (c.id === id) nueva();
    await recargarLista();
  };

  const enviar = async (msg?: string) => {
    const m = (msg ?? texto).trim();
    if (!m || pensando) return;
    setTexto("");
    setError("");
    setMensajes((prev) => [...prev, { role: "user", content: m, at: new Date().toISOString() }]);
    setEnCurso({ texto: "", hechas: [], actual: null });

    const fallar = (e: string) => {
      setError(e);
      setMensajes((prev) => prev.slice(0, -1));
      setTexto(m);
    };

    try {
      const res = await fetch("/panel/asistente/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, mensaje: m }),
      });
      if (!res.ok || !res.body) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        fallar(j.error ?? "No se pudo contactar al asistente.");
        return;
      }
      const lector = res.body.getReader();
      const decodificador = new TextDecoder();
      let pendiente = "";
      let terminado = false;
      while (!terminado) {
        const { value, done } = await lector.read();
        if (done) break;
        pendiente += decodificador.decode(value, { stream: true });
        const lineas = pendiente.split("\n");
        pendiente = lineas.pop() ?? "";
        for (const l of lineas) {
          if (!l.trim()) continue;
          const ev = JSON.parse(l) as Linea;
          if (ev.tipo === "texto") setEnCurso((e) => e && { ...e, texto: e.texto + ev.texto });
          else if (ev.tipo === "turno") setEnCurso((e) => e && { ...e, texto: "" });
          else if (ev.tipo === "consulta") setEnCurso((e) => e && { ...e, actual: ev.proposito });
          else if (ev.tipo === "paso") setEnCurso((e) => e && { ...e, hechas: [...e.hechas, ev.paso], actual: null });
          else if (ev.tipo === "error") {
            fallar(ev.error);
            terminado = true;
          } else if (ev.tipo === "fin") {
            setId(ev.id);
            setMensajes((prev) => [...prev, { role: "assistant", content: ev.respuesta, pasos: ev.pasos, at: new Date().toISOString() }]);
            terminado = true;
            void recargarLista();
          }
        }
      }
      if (!terminado) fallar("La conexión con el asistente se cortó antes de terminar. Intente de nuevo.");
    } catch {
      fallar("No se pudo contactar al asistente. Revise la conexión e intente de nuevo.");
    } finally {
      setEnCurso(null);
    }
  };

  const listaConversaciones = compacto ? (
    convs.length > 0 && (
      <select className="campo !w-auto max-w-[14rem] !py-1 text-xs" value={id ?? ""} onChange={(e) => e.target.value && void abrir(e.target.value)} aria-label="Conversaciones anteriores">
        <option value="">Conversaciones anteriores…</option>
        {convs.map((c) => (
          <option key={c.id} value={c.id}>{fechaCorta(c.updated_at)} · {c.titulo}</option>
        ))}
      </select>
    )
  ) : (
    <ul className="max-h-40 space-y-1 overflow-auto text-sm lg:max-h-[60vh]">
      {convs.map((c) => (
        <li key={c.id} className={`flex items-start gap-2 border-l-2 px-2 py-1.5 ${c.id === id ? "border-verde bg-hoja" : "border-transparent hover:bg-hoja"}`}>
          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => void abrir(c.id)}>
            <span className="block truncate">{c.titulo || "Conversación"}</span>
            <span className="text-xs text-tinta-3">{fechaCorta(c.updated_at)}</span>
          </button>
          <button type="button" className="text-tinta-3 hover:text-terracota" aria-label={`Eliminar la conversación «${c.titulo}»`} onClick={() => void eliminar(c)}>×</button>
        </li>
      ))}
      {convs.length === 0 && <li className="px-2 text-xs text-tinta-3">Aún no hay conversaciones.</li>}
    </ul>
  );

  const chat = (
    <section className={`flex min-w-0 flex-col ${compacto ? "h-full" : ""}`}>
      <div className={compacto ? "min-h-0 flex-1 space-y-4 overflow-y-auto pr-1" : "min-h-[40vh] space-y-5"}>
        {mensajes.length === 0 && !pensando && (
          <div className="border border-dashed border-filete p-5">
            <p className="cifra text-lg">¿Qué necesita saber hoy?</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {(compacto ? SUGERENCIAS.slice(0, 2) : SUGERENCIAS).map((s) => (
                <button key={s} type="button" className="border border-filete bg-hoja px-3 py-2 text-left text-xs hover:border-verde" onClick={() => void enviar(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {mensajes.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
            <div className={m.role === "user" ? "max-w-[85%] whitespace-pre-wrap bg-verde-claro px-4 py-3 text-sm" : "min-w-0 border-l-2 border-tinta pl-4 text-sm"}>
              {m.role === "user" ? m.content : <Markdown texto={m.content} />}
              {m.role === "assistant" && (
                <div className="mt-3 flex flex-wrap gap-3 text-xs">
                  {m.pasos && m.pasos.length > 0 && (
                    <button type="button" className="enlace" onClick={() => setVerPasos(verPasos === i ? null : i)}>
                      {verPasos === i ? "Ocultar consultas" : `Ver consultas (${m.pasos.length})`}
                    </button>
                  )}
                  <button type="button" className="enlace" onClick={() => void navigator.clipboard?.writeText(m.content)}>Copiar</button>
                </div>
              )}
              {verPasos === i && m.pasos && (
                <div className="mt-3 space-y-2">
                  {m.pasos.map((p, k) => (
                    <details key={k} open={Boolean(p.error)} className="border border-filete bg-hoja px-3 py-2 text-xs">
                      <summary className="cursor-pointer">
                        {k + 1}. {p.proposito || "Consulta"} <span className="text-tinta-3">· {p.error ? "error" : `${p.filas} filas`}</span>
                      </summary>
                      <pre className="mt-2 overflow-x-auto whitespace-pre-wrap font-mono">{p.sql}</pre>
                      {p.error && <p className="mt-1 text-terracota">{p.error}</p>}
                    </details>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {enCurso && (
          <div className="min-w-0 border-l-2 border-filete pl-4 text-sm" aria-live="polite">
            {(enCurso.hechas.length > 0 || enCurso.actual) && (
              <ul className="mb-2 space-y-0.5 text-xs text-tinta-3">
                {enCurso.hechas.map((p, k) => (
                  <li key={k}>✓ {p.proposito || "Consulta"} {p.error ? <span className="text-terracota">(error)</span> : `· ${p.filas} filas`}</li>
                ))}
                {enCurso.actual && <li className="text-tinta-2">… {enCurso.actual}</li>}
              </ul>
            )}
            {enCurso.texto ? <Markdown texto={enCurso.texto} /> : !enCurso.actual && <p className="text-tinta-3">Pensando…</p>}
          </div>
        )}
        {error && <p role="alert" className="text-sm text-terracota">{error}</p>}
        <div ref={fin} />
      </div>

      <div className={`${compacto ? "mt-3" : "sticky bottom-0 mt-6"} flex items-end gap-3 border-t-[1.5px] border-tinta bg-papel pt-3`}>
        <label className="flex-1">
          <span className="sr-only">Pregunta</span>
          <textarea
            ref={area}
            rows={2}
            className="campo"
            placeholder={compacto ? "Escriba su pregunta…" : "Escriba su pregunta o pida un informe (Enter envía, Mayús+Enter salta de línea)"}
            value={texto}
            disabled={pensando}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void enviar();
              }
            }}
          />
        </label>
        <button type="button" className="boton" disabled={pensando || !texto.trim()} onClick={() => void enviar()}>
          {pensando ? "…" : "Enviar"}
        </button>
      </div>
    </section>
  );

  if (compacto) {
    return (
      <div className="flex h-full flex-col">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button type="button" className="boton-sec !py-1 text-xs" onClick={nueva} disabled={pensando}>Nueva</button>
          {listaConversaciones}
        </div>
        <div className="min-h-0 flex-1">{chat}</div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[15rem_1fr]">
      <aside className="space-y-3">
        <button type="button" className="boton w-full" onClick={nueva} disabled={pensando}>Nueva conversación</button>
        {listaConversaciones}
      </aside>
      {chat}
    </div>
  );
}

// ── Markdown mínimo: títulos, listas, tablas, código, negrita, cursiva y enlaces internos ──

/** Solo enlaces a páginas del panel: cualquier otra URL se muestra como texto. */
const esEnlaceInterno = (url: string) => /^\/panel\/[\w\-./%?=&]*$/.test(url) && !url.includes("..");

function enLinea(s: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\)|(?<!\w)_[^_\n]+_(?!\w))/g;
  let ultimo = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(s))) {
    if (m.index > ultimo) out.push(s.slice(ultimo, m.index));
    const t = m[0];
    if (t.startsWith("**")) out.push(<strong key={k++}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith("`")) out.push(<code key={k++} className="font-mono text-xs">{t.slice(1, -1)}</code>);
    else if (t.startsWith("[")) {
      const [, etiqueta, url] = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(t) ?? [];
      out.push(esEnlaceInterno(url ?? "") ? <Link key={k++} href={url} className="enlace">{etiqueta}</Link> : etiqueta);
    } else out.push(<em key={k++}>{t.slice(1, -1)}</em>);
    ultimo = m.index + t.length;
  }
  if (ultimo < s.length) out.push(s.slice(ultimo));
  return out;
}

const esNumero = (c: string) => /^[\s$%.,\d+-]+$/.test(c) && /\d/.test(c);

function Markdown({ texto }: { texto: string }) {
  const lineas = texto.replace(/\r/g, "").split("\n");
  const nodos: ReactNode[] = [];
  let i = 0;
  let k = 0;
  while (i < lineas.length) {
    const ln = lineas[i];
    if (/^```/.test(ln)) {
      i++;
      const buf: string[] = [];
      while (i < lineas.length && !/^```/.test(lineas[i])) buf.push(lineas[i++]);
      i++;
      nodos.push(<pre key={k++} className="my-2 overflow-x-auto bg-hoja p-3 font-mono text-xs">{buf.join("\n")}</pre>);
      continue;
    }
    if (/^\|/.test(ln)) {
      const filas: string[][] = [];
      while (i < lineas.length && /^\|/.test(lineas[i])) {
        const c = lineas[i].replace(/^\||\|$/g, "").split("|").map((x) => x.trim());
        if (!c.every((x) => /^:?-{2,}:?$/.test(x))) filas.push(c);
        i++;
      }
      if (filas.length) {
        nodos.push(
          <div key={k++} className="my-3 overflow-x-auto">
            <table className="tabla">
              <thead><tr>{filas[0].map((c, j) => <th key={j} className={esNumero(c) ? "num" : undefined}>{enLinea(c)}</th>)}</tr></thead>
              <tbody>{filas.slice(1).map((f, r) => <tr key={r}>{f.map((c, j) => <td key={j} className={esNumero(c) ? "num" : undefined}>{enLinea(c)}</td>)}</tr>)}</tbody>
            </table>
          </div>,
        );
      }
      continue;
    }
    const titulo = /^(#{1,4})\s+(.*)/.exec(ln);
    if (titulo) {
      const nivel = titulo[1].length;
      nodos.push(<p key={k++} className={nivel <= 2 ? "cifra mt-4 mb-1 text-lg" : "mt-3 mb-1 font-semibold"}>{enLinea(titulo[2])}</p>);
      i++;
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(ln)) {
      const ordenada = /^\s*\d+\./.test(ln);
      const items: string[] = [];
      while (i < lineas.length && /^\s*([-*]|\d+\.)\s+/.test(lineas[i])) items.push(lineas[i++].replace(/^\s*([-*]|\d+\.)\s+/, ""));
      const Lista = ordenada ? "ol" : "ul";
      nodos.push(
        <Lista key={k++} className={`my-2 space-y-1 pl-5 ${ordenada ? "list-decimal" : "list-disc"}`}>
          {items.map((t, j) => <li key={j}>{enLinea(t)}</li>)}
        </Lista>,
      );
      continue;
    }
    if (!ln.trim()) {
      i++;
      continue;
    }
    nodos.push(<p key={k++} className="my-2 leading-relaxed">{enLinea(ln)}</p>);
    i++;
  }
  return <Fragment>{nodos}</Fragment>;
}
