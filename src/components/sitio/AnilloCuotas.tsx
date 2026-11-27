"use client";

/**
 * "El anillo de cuotas": el anillo del logo de A&A hecho con el crédito simulado.
 * Una columna de monedas por cuota, repartidas sobre el anillo. Cada columna tiene
 * monedas rojas (intereses, abajo) y doradas (abono a capital, arriba): al recorrer
 * el anillo el rojo se encoge y el dorado crece, que es exactamente la amortización.
 * En el centro, las dos flechas del logo.
 *
 * Rendimiento: una sola malla instanciada para todas las monedas, DPR acotado,
 * el bucle se detiene fuera de pantalla y respeta "reducir movimiento".
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { ContactShadows, Environment, Float, Lightformer, OrbitControls, Sparkles } from "@react-three/drei";
import * as THREE from "three";

export interface CuotaAnillo {
  periodo: number;
  cuota: number;
  intereses: number;
  seguro: number;
  capital: number;
  saldo: number;
}

const ORO = new THREE.Color("#d4a53c");
const ORO_CLARO = new THREE.Color("#f0c862");
const ROJO = new THREE.Color("#e2483a");
const ROJO_CLARO = new THREE.Color("#ff7563");

const MAX_COLUMNAS = 60;
const MAX_MONEDAS = 18;
const ARCO = (300 / 360) * Math.PI * 2; // el anillo del logo es abierto
const INICIO = (-120 / 360) * Math.PI * 2; // la abertura queda abajo a la izquierda
const GROSOR = 0.07;
const SEPARACION = 0.012;

interface Props {
  cuotas: CuotaAnillo[];
  /** Cuota de referencia para escalar la altura (la más alta posible de la línea). */
  cuotaReferencia: number;
  activa: number | null;
  alActivar: (periodo: number | null) => void;
  reducido: boolean;
  tactil: boolean;
}

/* ───────────────────────── Monedas ───────────────────────── */

function Monedas({ cuotas, cuotaReferencia, activa, alActivar, reducido }: Omit<Props, "tactil">) {
  const malla = useRef<THREE.InstancedMesh>(null);
  const n = Math.min(cuotas.length, MAX_COLUMNAS);
  const radio = 2.35 + Math.min(n, 48) * 0.022;
  const radioMoneda = Math.max(0.1, Math.min(0.24, ((radio * ARCO) / Math.max(n, 1)) * 0.4));

  // Distribución objetivo de cada columna: cuántas monedas rojas y doradas.
  const objetivo = useMemo(() => {
    return cuotas.slice(0, MAX_COLUMNAS).map((c) => {
      const total = Math.max(3, Math.min(MAX_MONEDAS, Math.round(5 + 13 * Math.sqrt(Math.max(c.cuota, 0) / Math.max(cuotaReferencia, 1)))));
      const parteInteres = c.cuota > 0 ? (c.intereses + c.seguro) / c.cuota : 0;
      const rojas = Math.min(total - 1, Math.max(c.intereses > 0 ? 1 : 0, Math.round(total * parteInteres)));
      return { total, rojas };
    });
  }, [cuotas, cuotaReferencia]);

  // Estado animado por instancia (columna × ranura).
  const estado = useRef({
    y: new Float32Array(MAX_COLUMNAS * MAX_MONEDAS),
    visible: new Uint8Array(MAX_COLUMNAS * MAX_MONEDAS),
    angulo: new Float32Array(MAX_COLUMNAS).fill(INICIO),
    escala: new Float32Array(MAX_COLUMNAS * MAX_MONEDAS),
  });
  const auxiliar = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);

  useFrame((_, delta) => {
    const m = malla.current;
    if (!m) return;
    const e = estado.current;
    const k = reducido ? 1 : 1 - Math.pow(0.0008, delta); // suavizado independiente de los FPS
    const kCaida = reducido ? 1 : 1 - Math.pow(0.02, delta);

    for (let c = 0; c < MAX_COLUMNAS; c++) {
      const enUso = c < n;
      const anguloObjetivo = INICIO + (n > 1 ? (c / (n - 1)) * ARCO : ARCO / 2);
      if (enUso) e.angulo[c] += (anguloObjetivo - e.angulo[c]) * k;
      const elevada = activa === c + 1 ? 0.28 : 0;
      const { total, rojas } = enUso ? objetivo[c] : { total: 0, rojas: 0 };
      const x = Math.cos(e.angulo[c]) * radio;
      const z = Math.sin(e.angulo[c]) * radio;

      for (let s = 0; s < MAX_MONEDAS; s++) {
        const i = c * MAX_MONEDAS + s;
        const visible = s < total;
        const yObjetivo = s * (GROSOR + SEPARACION) + GROSOR / 2 + elevada;
        if (visible && !e.visible[i]) {
          // Moneda nueva: cae desde arriba, escalonada.
          e.y[i] = reducido ? yObjetivo : yObjetivo + 2.4 + s * 0.12 + c * 0.015;
          e.escala[i] = reducido ? 1 : 0.001;
        }
        e.visible[i] = visible ? 1 : 0;
        e.y[i] += (yObjetivo - e.y[i]) * kCaida;
        e.escala[i] += ((visible ? 1 : 0) - e.escala[i]) * k;
        const esc = e.escala[i] < 0.01 ? 0 : e.escala[i] * (activa === c + 1 ? 1.06 : 1);

        auxiliar.position.set(x, e.y[i], z);
        auxiliar.rotation.set(0, -e.angulo[c], 0);
        auxiliar.scale.set(esc, esc, esc);
        auxiliar.updateMatrix();
        m.setMatrixAt(i, auxiliar.matrix);

        const esRoja = s < rojas;
        if (activa === c + 1) color.copy(esRoja ? ROJO_CLARO : ORO_CLARO);
        else color.copy(esRoja ? ROJO : ORO);
        m.setColorAt(i, color);
      }
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });

  const geometria = useMemo(() => new THREE.CylinderGeometry(radioMoneda, radioMoneda, GROSOR, 40, 1), [radioMoneda]);
  useEffect(() => () => geometria.dispose(), [geometria]);

  const columnaDe = (ev: ThreeEvent<PointerEvent | MouseEvent>) =>
    ev.instanceId === undefined ? null : Math.floor(ev.instanceId / MAX_MONEDAS) + 1;

  return (
    <instancedMesh
      ref={malla}
      args={[geometria, undefined, MAX_COLUMNAS * MAX_MONEDAS]}
      onPointerMove={(ev) => {
        ev.stopPropagation();
        const c = columnaDe(ev);
        if (c && c <= n) alActivar(c);
      }}
      onPointerOut={() => alActivar(null)}
      onClick={(ev) => {
        ev.stopPropagation();
        const c = columnaDe(ev);
        if (c && c <= n) alActivar(c);
      }}
    >
      <meshStandardMaterial metalness={0.92} roughness={0.28} envMapIntensity={1.2} />
    </instancedMesh>
  );
}

/* ───────────────────────── Anillo base ───────────────────────── */

function Anillo({ n }: { n: number }) {
  const radio = 2.35 + Math.min(n, 48) * 0.022;
  return (
    <mesh rotation={[Math.PI / 2, 0, INICIO]} position={[0, -0.02, 0]}>
      <torusGeometry args={[radio, 0.06, 20, 160, ARCO]} />
      <meshStandardMaterial color="#3a3733" metalness={0.85} roughness={0.35} />
    </mesh>
  );
}

/* ───────────────────────── Flechas del logo ───────────────────────── */

/** Flecha curva del logo: banda que sube en arco y remata en punta. */
function formaFlecha(ancho: number, curva: number): THREE.Shape {
  const p0 = new THREE.Vector2(-1.25, -0.95);
  const p1 = new THREE.Vector2(0.3 + curva, -1.0);
  const p2 = new THREE.Vector2(0.5, 0.78);
  const curvaC = new THREE.QuadraticBezierCurve(p0, p1, p2);
  const puntos = curvaC.getPoints(40);
  const izquierda: THREE.Vector2[] = [];
  const derecha: THREE.Vector2[] = [];
  puntos.forEach((p, i) => {
    const t = curvaC.getTangent(i / (puntos.length - 1));
    const normal = new THREE.Vector2(-t.y, t.x);
    const w = (ancho / 2) * (0.35 + 0.65 * (i / (puntos.length - 1))); // la cola es más delgada
    izquierda.push(p.clone().addScaledVector(normal, w));
    derecha.push(p.clone().addScaledVector(normal, -w));
  });
  const fin = puntos[puntos.length - 1];
  const tFin = curvaC.getTangent(1);
  const nFin = new THREE.Vector2(-tFin.y, tFin.x);
  const forma = new THREE.Shape();
  forma.moveTo(derecha[0].x, derecha[0].y);
  derecha.forEach((p) => forma.lineTo(p.x, p.y));
  forma.lineTo(fin.x - nFin.x * ancho * 1.05, fin.y - nFin.y * ancho * 1.05);
  forma.lineTo(fin.x + tFin.x * ancho * 1.6, fin.y + tFin.y * ancho * 1.6);
  forma.lineTo(fin.x + nFin.x * ancho * 1.05, fin.y + nFin.y * ancho * 1.05);
  [...izquierda].reverse().forEach((p) => forma.lineTo(p.x, p.y));
  forma.closePath();
  return forma;
}

function Flechas({ reducido }: { reducido: boolean }) {
  const grupo = useRef<THREE.Group>(null);
  const [oro, rojo] = useMemo(() => {
    const opciones = { depth: 0.18, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.035, bevelSegments: 5, curveSegments: 24 };
    const a = new THREE.ExtrudeGeometry(formaFlecha(0.36, 0.05), opciones);
    const b = new THREE.ExtrudeGeometry(formaFlecha(0.46, -0.12), opciones);
    a.center();
    b.center();
    return [a, b];
  }, []);
  useEffect(() => () => { oro.dispose(); rojo.dispose(); }, [oro, rojo]);

  // Se mece de frente (no gira de canto) para que siempre se lea como el logo.
  useFrame(({ clock }) => {
    if (grupo.current && !reducido) grupo.current.rotation.y = Math.sin(clock.elapsedTime * 0.45) * 0.55;
  });

  return (
    <Float speed={reducido ? 0 : 1.4} rotationIntensity={reducido ? 0 : 0.25} floatIntensity={reducido ? 0 : 0.6}>
      <group ref={grupo} position={[0, 1.35, 0]} scale={0.95}>
        <mesh geometry={oro} position={[-0.32, -0.12, -0.05]}>
          <meshStandardMaterial color="#d4a53c" metalness={1} roughness={0.22} envMapIntensity={1.4} />
        </mesh>
        <mesh geometry={rojo} position={[0.3, 0.08, 0.06]} scale={1.12}>
          <meshStandardMaterial color="#b3261e" metalness={0.9} roughness={0.25} envMapIntensity={1.3} />
        </mesh>
      </group>
    </Float>
  );
}

/* ───────────────────────── Encuadre ───────────────────────── */

/** Ajusta la distancia de la cámara para que el anillo completo quepa en el ancho disponible. */
function Encuadre({ n }: { n: number }) {
  const { camera, size } = useThree();
  useEffect(() => {
    const radio = 2.35 + Math.min(n, 48) * 0.022;
    const anchoEscena = (radio + 0.55) * 2; // anillo + monedas + margen
    const aspecto = size.width / Math.max(size.height, 1);
    const fov = ((camera as THREE.PerspectiveCamera).fov * Math.PI) / 180;
    const porAncho = anchoEscena / 2 / (Math.tan(fov / 2) * aspecto);
    const porAlto = 4.6 / Math.tan(fov / 2) / 2;
    const d = Math.max(porAncho, porAlto) * 1.04;
    camera.position.normalize().multiplyScalar(d);
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height, n]);
  return null;
}

/* ───────────────────────── Escena ───────────────────────── */

function Escena(p: Props) {
  const n = Math.min(p.cuotas.length, MAX_COLUMNAS);
  return (
    <>
      <color attach="background" args={["#24221f"]} />
      <fog attach="fog" args={["#24221f", 13, 26]} />
      <ambientLight intensity={0.25} />
      <directionalLight position={[4, 7, 3]} intensity={1.6} />

      {/* Luces de estudio para los reflejos metálicos (sin archivos externos). */}
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={3} position={[0, 5, -3]} scale={[10, 3, 1]} color="#fff3da" />
        <Lightformer form="rect" intensity={1.6} position={[-5, 1, 1]} rotation-y={Math.PI / 2} scale={[6, 2, 1]} color="#f4e3b5" />
        <Lightformer form="rect" intensity={1.2} position={[5, 2, 2]} rotation-y={-Math.PI / 2} scale={[6, 2, 1]} color="#ffffff" />
        <Lightformer form="ring" intensity={2} position={[0, 3, 5]} scale={2.5} color="#d4a53c" />
      </Environment>

      <Encuadre n={n} />
      <group position={[0, -0.9, 0]}>
        <Anillo n={n} />
        <Monedas cuotas={p.cuotas} cuotaReferencia={p.cuotaReferencia} activa={p.activa} alActivar={p.alActivar} reducido={p.reducido} />
        <Flechas reducido={p.reducido} />
        <ContactShadows position={[0, -0.04, 0]} opacity={0.55} scale={11} blur={2.6} far={4} resolution={512} color="#000000" />
        {!p.reducido && <Sparkles count={40} scale={[7, 4, 7]} position={[0, 1.6, 0]} size={2.2} speed={0.25} color="#f0c862" opacity={0.7} />}
      </group>

      <OrbitControls
        enabled={!p.tactil}
        enablePan={false}
        enableZoom={false}
        autoRotate={!p.reducido && p.activa === null}
        autoRotateSpeed={0.55}
        minPolarAngle={Math.PI * 0.2}
        maxPolarAngle={Math.PI * 0.42}
        target={[0, -0.95, 0]}
      />
    </>
  );
}

/* ───────────────────────── Lienzo ───────────────────────── */

export default function AnilloCuotas(props: Props) {
  const contenedor = useRef<HTMLDivElement>(null);
  const [enPantalla, setEnPantalla] = useState(true);

  // Detiene el render cuando el anillo no se ve (ahorra batería en celulares).
  useEffect(() => {
    const el = contenedor.current;
    if (!el) return;
    const obs = new IntersectionObserver(([e]) => setEnPantalla(e.isIntersecting), { rootMargin: "120px" });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <div ref={contenedor} className="absolute inset-0" style={{ touchAction: props.tactil ? "pan-y" : "none" }}>
      <Canvas
        dpr={[1, 1.75]}
        frameloop={enPantalla ? "always" : "never"}
        camera={{ position: [0, 4.6, 8.8], fov: 36 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        aria-hidden
      >
        <Escena {...props} />
      </Canvas>
    </div>
  );
}
