import React from "react";
import {
  AbsoluteFill,
  Img,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
  Easing,
} from "remotion";

// ---------------------------------------------------------------------------
// Brand
// ---------------------------------------------------------------------------
export const C = {
  bg1: "#06231B",
  bg2: "#0B3B2D",
  emerald: "#10B981",
  emeraldSoft: "#34D399",
  gold: "#FBBF24",
  cream: "#F4EFE6",
  white: "#FFFFFF",
  ink: "#0B1A16",
  red: "#F43F5E",
  wa: "#25D366",
  tg: "#2AABEE",
};
export const FONT = "'Plus Jakarta Sans', system-ui, sans-serif";
export const CONTACT_NUMBER = "+32 488 24 90 02";
export const WEBSITE = "cajamasterpos.com";

// Screenshots are 1170 x 2532 (iPhone-size viewport at 3x)
const SHOT_W = 1170;
const SHOT_H = 2532;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
export const useSpring = (delay = 0, config = { damping: 14, stiffness: 120, mass: 0.8 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config });
};

/** Fade in at the start and out at the end of a scene. */
const SceneFade: React.FC<{ duration: number; children: React.ReactNode }> = ({ duration, children }) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 8, duration - 8, duration], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>;
};

const Background: React.FC<{ light?: boolean }> = ({ light }) => {
  const frame = useCurrentFrame();
  const t = frame / 30;
  return (
    <AbsoluteFill
      style={{
        background: light
          ? `linear-gradient(160deg, ${C.cream} 0%, #E7F6EF 100%)`
          : `linear-gradient(165deg, ${C.bg2} 0%, ${C.bg1} 60%, #04140F 100%)`,
        overflow: "hidden",
      }}
    >
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            width: 700,
            height: 700,
            borderRadius: "50%",
            filter: "blur(120px)",
            opacity: light ? 0.35 : 0.28,
            background: i === 1 ? C.gold : C.emerald,
            left: 200 + Math.sin(t * 0.6 + i * 2) * 260 - (i === 2 ? 400 : 0),
            top: 300 + i * 520 + Math.cos(t * 0.5 + i) * 140,
          }}
        />
      ))}
    </AbsoluteFill>
  );
};

/** Text with *gold* highlighted words. */
export const Rich: React.FC<{ text: string; highlight?: string }> = ({ text, highlight = C.gold }) => (
  <>
    {text.split(/(\*[^*]+\*)/g).map((part, i) =>
      part.startsWith("*") ? (
        <span key={i} style={{ color: highlight }}>
          {part.slice(1, -1)}
        </span>
      ) : (
        <React.Fragment key={i}>{part}</React.Fragment>
      )
    )}
  </>
);

const Caption: React.FC<{ title: string; sub?: string; top?: number; dark?: boolean; size?: number }> = ({
  title,
  sub,
  top = 150,
  dark,
  size = 96,
}) => {
  const s = useSpring(2);
  const s2 = useSpring(10);
  return (
    <div style={{ position: "absolute", top, left: 70, right: 70, textAlign: "center", fontFamily: FONT }}>
      <div
        style={{
          fontSize: size,
          fontWeight: 800,
          lineHeight: 1.04,
          letterSpacing: -2,
          color: dark ? C.ink : C.white,
          transform: `translateY(${(1 - s) * 60}px)`,
          opacity: s,
          textShadow: dark ? "none" : "0 6px 30px rgba(0,0,0,0.35)",
        }}
      >
        <Rich text={title} highlight={dark ? "#059669" : C.gold} />
      </div>
      {sub && (
        <div
          style={{
            marginTop: 24,
            fontSize: 44,
            fontWeight: 600,
            lineHeight: 1.25,
            color: dark ? "#334155" : "rgba(255,255,255,0.86)",
            transform: `translateY(${(1 - s2) * 40}px)`,
            opacity: s2,
          }}
        >
          {sub}
        </div>
      )}
    </div>
  );
};

/** Phone mockup showing a real screenshot. */
export const Phone: React.FC<{
  src: string;
  width?: number;
  x?: number;
  y?: number;
  rotate?: number;
  delay?: number;
  crossTo?: string;
  crossAt?: number;
  children?: React.ReactNode;
}> = ({ src, width = 600, x = 540, y = 640, rotate = 0, delay = 4, crossTo, crossAt = 60, children }) => {
  const frame = useCurrentFrame();
  const s = useSpring(delay, { damping: 16, stiffness: 90, mass: 1 });
  const bezel = 18;
  const screenW = width - bezel * 2;
  const screenH = (screenW * SHOT_H) / SHOT_W;
  const cross = crossTo ? interpolate(frame, [crossAt, crossAt + 10], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 0;
  const float = Math.sin(frame / 22) * 6;
  return (
    <div
      style={{
        position: "absolute",
        left: x - width / 2,
        top: y + (1 - s) * 500 + float,
        width,
        height: screenH + bezel * 2,
        borderRadius: 78,
        background: "linear-gradient(145deg, #1f2937, #030712)",
        padding: bezel,
        boxShadow: "0 50px 120px rgba(0,0,0,0.55), 0 0 0 3px rgba(255,255,255,0.08) inset",
        transform: `rotate(${rotate}deg) scale(${0.9 + s * 0.1})`,
        opacity: Math.min(1, s * 1.4),
      }}
    >
      <div style={{ position: "relative", width: screenW, height: screenH, borderRadius: 62, overflow: "hidden", background: C.cream }}>
        <Img src={staticFile(src)} style={{ width: "100%", height: "100%", objectFit: "cover", position: "absolute" }} />
        {crossTo && (
          <Img src={staticFile(crossTo)} style={{ width: "100%", height: "100%", objectFit: "cover", position: "absolute", opacity: cross }} />
        )}
        {/* camera notch */}
        <div style={{ position: "absolute", top: 16, left: "50%", marginLeft: -60, width: 120, height: 34, borderRadius: 20, background: "#030712" }} />
        {children && (
          <div style={{ position: "absolute", inset: 0 }}>
            {React.Children.map(children, (c) => (React.isValidElement(c) ? React.cloneElement(c as any, { scale: screenW / SHOT_W }) : c))}
          </div>
        )}
      </div>
    </div>
  );
};

/** Finger tap ripple at a point of the screenshot (in screenshot pixels). */
export const Tap: React.FC<{ at: number; px: number; py: number; scale?: number }> = ({ at, px, py, scale = 0.5 }) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [at, at + 16], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.quad) });
  if (frame < at || frame > at + 18) return null;
  const size = 90 + p * 140;
  return (
    <div
      style={{
        position: "absolute",
        left: px * scale - size / 2,
        top: py * scale - size / 2,
        width: size,
        height: size,
        borderRadius: "50%",
        border: `8px solid ${C.gold}`,
        background: "rgba(251,191,36,0.25)",
        opacity: 1 - p,
      }}
    />
  );
};

export const Chip: React.FC<{ label: string; delay: number; color?: string; textColor?: string; size?: number }> = ({
  label,
  delay,
  color = "rgba(255,255,255,0.12)",
  textColor = C.white,
  size = 40,
}) => {
  const s = useSpring(delay, { damping: 10, stiffness: 160, mass: 0.6 });
  return (
    <div
      style={{
        padding: "16px 30px",
        borderRadius: 999,
        background: color,
        border: "2px solid rgba(255,255,255,0.18)",
        color: textColor,
        fontFamily: FONT,
        fontWeight: 800,
        fontSize: size,
        transform: `scale(${s})`,
        whiteSpace: "nowrap",
      }}
    >
      {label}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Icons (simple drawings, no brand logos)
// ---------------------------------------------------------------------------
const ChatIcon: React.FC<{ size?: number; color?: string }> = ({ size = 64, color = C.white }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path
      d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3Z"
      stroke={color}
      strokeWidth={2}
      strokeLinejoin="round"
    />
    <path d="M8.5 9.5c.3 2.6 3.4 5.7 6 6l1.3-1.5-2-1-1 .8a5 5 0 0 1-2.6-2.6l.8-1-1-2-1.5 1.3Z" fill={color} />
  </svg>
);
const PlaneIcon: React.FC<{ size?: number; color?: string }> = ({ size = 64, color = C.white }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M21.5 3.5 2.8 10.7c-.8.3-.8 1.4 0 1.7l4.6 1.6 1.8 5.6c.2.7 1.1.9 1.6.4l2.6-2.5 4.7 3.4c.6.4 1.4.1 1.6-.6l3-15.5c.2-.9-.6-1.6-1.2-1.3Z" fill={color} />
    <path d="m7.4 14 10-7.4-7.8 8.6" stroke={C.tg} strokeWidth={1.4} strokeLinejoin="round" />
  </svg>
);
export const WifiOff: React.FC<{ size?: number }> = ({ size = 200 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={C.gold} strokeWidth={2} strokeLinecap="round">
    <path d="M2 8.8a15 15 0 0 1 4.2-2.6M9.6 5.1A15 15 0 0 1 22 8.8" />
    <path d="M5 12.9a10 10 0 0 1 3.6-2.2M14 10.6a10 10 0 0 1 5 2.3" />
    <path d="M8.5 16.4a5 5 0 0 1 7 0" />
    <circle cx="12" cy="20" r="1" fill={C.gold} />
    <path d="M3 3l18 18" stroke={C.red} strokeWidth={2.4} />
  </svg>
);

// ---------------------------------------------------------------------------
// Scenes
// ---------------------------------------------------------------------------
const SceneHook: React.FC = () => {
  const frame = useCurrentFrame();
  const lines = ["¿Todavía cuadras", "la caja con", "*libreta y calculadora?*"];
  const stamp = useSpring(62, { damping: 8, stiffness: 200, mass: 0.6 });
  return (
    <AbsoluteFill>
      <Background />
      <div style={{ position: "absolute", top: 330, left: 60, right: 60, textAlign: "center", fontFamily: FONT }}>
        {lines.map((l, i) => {
          const s = spring({ frame: frame - i * 9, fps: 30, config: { damping: 13, stiffness: 140 } });
          return (
            <div
              key={i}
              style={{ fontSize: 112, fontWeight: 800, color: C.white, lineHeight: 1.08, letterSpacing: -3, opacity: s, transform: `translateY(${(1 - s) * 80}px)` }}
            >
              <Rich text={l} />
            </div>
          );
        })}
        <div style={{ marginTop: 80, fontSize: 190, display: "flex", justifyContent: "center", gap: 60 }}>
          {["📒", "🧮", "✏️"].map((e, i) => (
            <span key={e} style={{ display: "inline-block", transform: `translateY(${Math.sin(frame / 7 + i) * 18}px) rotate(${Math.sin(frame / 9 + i) * 10}deg)` }}>
              {e}
            </span>
          ))}
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          top: 1320,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          opacity: frame >= 62 ? 1 : 0,
        }}
      >
        <div
          style={{
            fontFamily: FONT,
            fontWeight: 800,
            fontSize: 96,
            color: C.white,
            background: C.red,
            padding: "18px 56px",
            borderRadius: 26,
            transform: `rotate(-6deg) scale(${0.4 + stamp * 0.6})`,
            boxShadow: "0 20px 60px rgba(244,63,94,0.45)",
          }}
        >
          ¡Se acabó!
        </div>
      </div>
    </AbsoluteFill>
  );
};

const SceneBrand: React.FC = () => {
  const s = useSpring(0, { damping: 11, stiffness: 120, mass: 0.8 });
  const s2 = useSpring(12);
  const frame = useCurrentFrame();
  const glow = 0.5 + Math.sin(frame / 6) * 0.15;
  return (
    <AbsoluteFill>
      <Background />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", fontFamily: FONT, textAlign: "center" }}>
        <div style={{ transform: `scale(${s})`, filter: `drop-shadow(0 0 ${60 * glow}px rgba(16,185,129,0.8))` }}>
          <Img src={staticFile("logo.svg")} style={{ width: 360, height: 360, borderRadius: 80 }} />
        </div>
        <div style={{ marginTop: 60, fontSize: 132, fontWeight: 800, color: C.white, letterSpacing: -4, opacity: s2, transform: `translateY(${(1 - s2) * 40}px)` }}>
          Caja<span style={{ color: C.gold }}>Master</span> POS
        </div>
        <div style={{ marginTop: 26, fontSize: 52, fontWeight: 600, color: "rgba(255,255,255,0.88)", opacity: s2, padding: "0 80px" }}>
          El punto de venta para tu negocio en el móvil
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const SceneSell: React.FC = () => (
  <AbsoluteFill>
    <Background />
    <Caption title="Vende en *segundos*" sub="Toca el producto y cobra. Así de fácil." />
    <Phone src="shots/01-caja-vacia.png" crossTo="shots/02-caja-carrito.png" crossAt={78} y={560}>
      <Tap at={30} px={218} py={965} />
      <Tap at={48} px={635} py={2032} />
      <Tap at={64} px={218} py={1511} />
    </Phone>
  </AbsoluteFill>
);

const ScenePay: React.FC = () => (
  <AbsoluteFill>
    <Background />
    <Caption title="Cobra *como quieras*" sub="Efectivo, Transfermóvil, EnZona o mixto" />
    <div style={{ position: "absolute", top: 470, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 18 }}>
      {["CUP", "USD", "EUR", "MLC"].map((c, i) => (
        <Chip key={c} label={c} delay={16 + i * 5} color={i === 0 ? C.gold : "rgba(255,255,255,0.12)"} textColor={i === 0 ? C.ink : C.white} />
      ))}
    </div>
    <Phone src="shots/04-cobro.png" y={620} width={580} />
  </AbsoluteFill>
);

const SceneOffline: React.FC = () => {
  const frame = useCurrentFrame();
  const pulse = 1 + Math.sin(frame / 5) * 0.05;
  return (
    <AbsoluteFill>
      <Background />
      <div style={{ position: "absolute", top: 170, left: 0, right: 0, display: "flex", justifyContent: "center", transform: `scale(${pulse})` }}>
        <WifiOff size={230} />
      </div>
      <Caption title="Funciona *sin internet*" sub="Si se va la conexión, tu negocio sigue vendiendo" top={430} />
      <Phone src="shots/03-ticket.png" y={830} width={520} rotate={-4} />
    </AbsoluteFill>
  );
};

const SceneStock: React.FC = () => (
  <AbsoluteFill>
    <Background />
    <Caption title="Controla tu *inventario*" sub="Te avisa cuando un producto se está acabando" />
    <Phone src="shots/05-stock.png" y={560} />
  </AbsoluteFill>
);

const SceneReports: React.FC = () => (
  <AbsoluteFill>
    <Background />
    <Caption title="Cierre de caja e *informes PDF*" sub="Cuadre diario e informe IPV en un toque" size={88} />
    <Phone src="shots/06-cierre.png" crossTo="shots/07-ipve.png" crossAt={70} y={600} width={580} />
  </AbsoluteFill>
);

const SceneSync: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill>
      <Background />
      <Caption title="Varios teléfonos, *una sola caja*" sub="Tus vendedores sincronizados entre sí" size={88} />
      <Phone src="shots/02-caja-carrito.png" x={330} y={720} width={470} rotate={-7} delay={4} />
      <Phone src="shots/05-stock.png" x={750} y={720} width={470} rotate={7} delay={10} />
      {/* sync badge */}
      <div
        style={{
          position: "absolute",
          left: 540 - 85,
          top: 1180,
          width: 170,
          height: 170,
          borderRadius: "50%",
          background: C.gold,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 100,
          fontWeight: 800,
          color: C.ink,
          boxShadow: "0 20px 60px rgba(251,191,36,0.55)",
          transform: `rotate(${frame * 4}deg)`,
          fontFamily: FONT,
        }}
      >
        ⇄
      </div>
    </AbsoluteFill>
  );
};

const SceneAI: React.FC = () => {
  const frame = useCurrentFrame();
  const bars = [0, 1, 2, 3, 4];
  return (
    <AbsoluteFill>
      <Background />
      <Caption title="Pregúntale a tu *negocio*" sub="Un analista con Inteligencia Artificial que hasta te lee la respuesta" />
      <Phone src="shots/09-ia.png" y={640} width={580} />
      {/* speaker waves */}
      <div style={{ position: "absolute", right: 70, top: 700, display: "flex", gap: 10, alignItems: "center" }}>
        <span style={{ fontSize: 80 }}>🔊</span>
        {bars.map((b) => (
          <div key={b} style={{ width: 14, borderRadius: 7, background: C.gold, height: 30 + Math.abs(Math.sin(frame / 4 + b)) * 70 }} />
        ))}
      </div>
    </AbsoluteFill>
  );
};

const SceneMore: React.FC = () => {
  const items = [
    ["🔒", "Vendedores con PIN"],
    ["🧾", "Tickets e impresora"],
    ["💱", "Tasas del día"],
    ["🛵", "Control de envíos"],
    ["☁️", "Copias de seguridad"],
    ["📘", "Manual incluido"],
  ];
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill>
      <Background />
      <Caption title="Y *mucho más*" top={220} size={110} />
      <div style={{ position: "absolute", top: 520, left: 70, right: 70, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 30 }}>
        {items.map(([e, t], i) => {
          const s = spring({ frame: frame - 8 - i * 5, fps: 30, config: { damping: 12, stiffness: 150 } });
          return (
            <div
              key={t}
              style={{
                background: "rgba(255,255,255,0.08)",
                border: "2px solid rgba(255,255,255,0.14)",
                borderRadius: 40,
                padding: "40px 28px",
                textAlign: "center",
                fontFamily: FONT,
                transform: `scale(${s})`,
              }}
            >
              <div style={{ fontSize: 100 }}>{e}</div>
              <div style={{ marginTop: 14, fontSize: 44, fontWeight: 800, color: C.white, lineHeight: 1.15 }}>{t}</div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

export const ContactPill: React.FC<{ kind: "wa" | "tg"; delay: number }> = ({ kind, delay }) => {
  const s = useSpring(delay, { damping: 11, stiffness: 140, mass: 0.7 });
  const frame = useCurrentFrame();
  const pulse = kind === "wa" ? 1 + Math.max(0, Math.sin(frame / 6)) * 0.03 : 1;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 28,
        background: kind === "wa" ? C.wa : C.tg,
        borderRadius: 999,
        padding: "26px 54px 26px 36px",
        transform: `scale(${s * pulse})`,
        boxShadow: `0 20px 60px ${kind === "wa" ? "rgba(37,211,102,0.45)" : "rgba(42,171,238,0.45)"}`,
      }}
    >
      <div style={{ width: 96, height: 96, borderRadius: "50%", background: "rgba(255,255,255,0.18)", display: "flex", alignItems: "center", justifyContent: "center" }}>
        {kind === "wa" ? <ChatIcon size={64} /> : <PlaneIcon size={60} />}
      </div>
      <div style={{ fontFamily: FONT, color: C.white, textAlign: "left" }}>
        <div style={{ fontSize: 34, fontWeight: 700, opacity: 0.92 }}>{kind === "wa" ? "WhatsApp" : "Telegram"}</div>
        <div style={{ fontSize: 60, fontWeight: 800, letterSpacing: -1 }}>{CONTACT_NUMBER}</div>
      </div>
    </div>
  );
};

/** The website address, under the WhatsApp/Telegram pills. */
export const WebPill: React.FC<{ delay: number }> = ({ delay }) => {
  const s = useSpring(delay, { damping: 11, stiffness: 140, mass: 0.7 });
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 22,
        background: C.gold,
        color: C.ink,
        borderRadius: 999,
        padding: "20px 50px 20px 30px",
        transform: `scale(${s})`,
        boxShadow: "0 20px 60px rgba(251,191,36,0.45)",
        fontFamily: FONT,
      }}
    >
      <div style={{ fontSize: 62 }}>🌐</div>
      <div style={{ fontSize: 66, fontWeight: 800, letterSpacing: -1.5 }}>{WEBSITE}</div>
    </div>
  );
};

const SceneCTA: React.FC = () => {
  const s = useSpring(0);
  const s3 = useSpring(40);
  return (
    <AbsoluteFill>
      <Background />
      <AbsoluteFill style={{ alignItems: "center", fontFamily: FONT, textAlign: "center" }}>
        <div style={{ marginTop: 170, transform: `scale(${s})` }}>
          <Img src={staticFile("logo.svg")} style={{ width: 210, height: 210, borderRadius: 50 }} />
        </div>
        <div style={{ marginTop: 40, fontSize: 104, fontWeight: 800, color: C.white, letterSpacing: -3, lineHeight: 1.05, padding: "0 60px", opacity: s }}>
          Activa Caja<span style={{ color: C.gold }}>Master</span> <span style={{ color: C.gold }}>hoy</span>
        </div>
        <div style={{ marginTop: 26, fontSize: 46, fontWeight: 600, color: "rgba(255,255,255,0.88)", padding: "0 90px", lineHeight: 1.25, opacity: s }}>
          Escríbenos y te ayudamos a ponerla en marcha en tu negocio
        </div>
        <div style={{ marginTop: 70, display: "flex", flexDirection: "column", gap: 34, alignItems: "center" }}>
          <ContactPill kind="wa" delay={16} />
          <ContactPill kind="tg" delay={24} />
          <WebPill delay={32} />
        </div>
        <div
          style={{
            marginTop: 60,
            fontSize: 40,
            fontWeight: 700,
            color: C.white,
            background: "rgba(255,255,255,0.1)",
            border: "2px dashed rgba(251,191,36,0.7)",
            borderRadius: 30,
            padding: "22px 40px",
            maxWidth: 880,
            lineHeight: 1.3,
            opacity: s3,
            transform: `translateY(${(1 - s3) * 30}px)`,
          }}
        >
          📲 Envíanos el <span style={{ color: C.gold }}>ID</span> que aparece en la app y te la activamos
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------
const SCENES: [React.FC, number][] = [
  [SceneHook, 105],
  [SceneBrand, 90],
  [SceneSell, 150],
  [ScenePay, 120],
  [SceneOffline, 105],
  [SceneStock, 120],
  [SceneReports, 150],
  [SceneSync, 120],
  [SceneAI, 150],
  [SceneMore, 120],
  [SceneCTA, 210],
];
export const PROMO_DURATION = SCENES.reduce((a, [, d]) => a + d, 0);

export const Promo: React.FC = () => {
  let from = 0;
  return (
    <AbsoluteFill style={{ background: C.bg1 }}>
      {SCENES.map(([Scene, duration], i) => {
        const start = from;
        from += duration;
        const last = i === SCENES.length - 1;
        return (
          <Sequence key={i} from={start} durationInFrames={duration}>
            {last ? <Scene /> : <SceneFade duration={duration}><Scene /></SceneFade>}
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
