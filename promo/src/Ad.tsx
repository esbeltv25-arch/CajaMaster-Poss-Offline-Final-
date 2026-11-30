import React from "react";
import { AbsoluteFill, Audio, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig, Easing } from "remotion";
import timeline from "./ad-timeline.json";
import { C, FONT, Rich, Phone, Tap, Chip, WifiOff, ContactPill, WebPill } from "./Promo";

/**
 * Advertisement v2: Nano Banana scenes (with the real app composited on the
 * green screens) + real app close-ups, kinetic text, voice-over and music.
 * Timing comes from ad-timeline.json (scene lengths follow the voice-over).
 */
const FPS = 30;
type SceneKey = "hook" | "brand" | "sell" | "modes" | "offline" | "control" | "close" | "cta";
const S = Object.fromEntries(timeline.scenes.map((s) => [s.key, { from: Math.round(s.start * FPS), dur: Math.round(s.dur * FPS) }])) as Record<
  SceneKey,
  { from: number; dur: number }
>;
export const AD_DURATION = Math.ceil((timeline.total + 1) * FPS);

/** Full-bleed photo with a slow push-in («Ken Burns»). */
export const KenBurns: React.FC<{ src: string; from?: number; to?: number; ox?: string; oy?: string; dur: number; darken?: number; pos?: string }> = ({
  src,
  from = 1.0,
  to = 1.12,
  ox = "50%",
  oy = "50%",
  dur,
  darken = 0,
  pos = "50% 50%",
}) => {
  const f = useCurrentFrame();
  const s = interpolate(f, [0, dur], [from, to], { extrapolateRight: "clamp", easing: Easing.inOut(Easing.quad) });
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Img src={staticFile(src)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: pos, transform: `scale(${s})`, transformOrigin: `${ox} ${oy}` }} />
      {darken > 0 && <AbsoluteFill style={{ background: `rgba(0,0,0,${darken})` }} />}
    </AbsoluteFill>
  );
};

/** Scene wrapper: quick zoom-punch + fade at the cut. */
export const Cut: React.FC<{ dur: number; children: React.ReactNode; last?: boolean }> = ({ dur, children, last }) => {
  const f = useCurrentFrame();
  const inP = interpolate(f, [0, 7], [0, 1], { extrapolateRight: "clamp" });
  const outP = last ? 1 : interpolate(f, [dur - 6, dur], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const punch = interpolate(f, [0, 7], [1.06, 1], { extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  return <AbsoluteFill style={{ opacity: Math.min(inP, outP), transform: `scale(${punch})` }}>{children}</AbsoluteFill>;
};

/** Words appear one by one with a spring. */
export const Kinetic: React.FC<{ text: string; top: number; size?: number; delay?: number; color?: string; shadow?: boolean }> = ({
  text,
  top,
  size = 104,
  delay = 0,
  color = C.white,
  shadow = true,
}) => {
  const f = useCurrentFrame();
  const words = text.split(" ");
  return (
    <div
      style={{
        position: "absolute",
        top,
        left: 60,
        right: 60,
        textAlign: "center",
        fontFamily: FONT,
        fontWeight: 800,
        fontSize: size,
        lineHeight: 1.06,
        letterSpacing: -2.5,
        color,
        textShadow: shadow ? "0 6px 28px rgba(0,0,0,0.65), 0 2px 6px rgba(0,0,0,0.5)" : "none",
      }}
    >
      {words.map((w, i) => {
        const s = spring({ frame: f - delay - i * 3, fps: FPS, config: { damping: 12, stiffness: 170, mass: 0.6 } });
        return (
          <span key={i} style={{ display: "inline-block", marginRight: size * 0.24, opacity: s, transform: `translateY(${(1 - s) * 50}px) scale(${0.85 + s * 0.15})` }}>
            <Rich text={w} />
          </span>
        );
      })}
    </div>
  );
};

export const Badge: React.FC<{ text: string; top: number; delay: number; bg?: string; color?: string }> = ({ text, top, delay, bg = C.gold, color = C.ink }) => {
  const f = useCurrentFrame();
  const s = spring({ frame: f - delay, fps: FPS, config: { damping: 9, stiffness: 200, mass: 0.6 } });
  return (
    <div style={{ position: "absolute", top, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
      <div
        style={{
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: 52,
          color,
          background: bg,
          padding: "14px 40px",
          borderRadius: 999,
          transform: `scale(${s})`,
          boxShadow: "0 18px 50px rgba(0,0,0,0.45)",
        }}
      >
        {text}
      </div>
    </div>
  );
};

export const TopShade: React.FC<{ h?: number; strength?: number }> = ({ h = 900, strength = 0.75 }) => (
  <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: h, background: `linear-gradient(180deg, rgba(0,0,0,${strength}) 0%, rgba(0,0,0,0) 100%)` }} />
);

// ---------------------------------------------------------------------------
const Hook: React.FC = () => {
  const f = useCurrentFrame();
  const stamp = spring({ frame: f - 108, fps: FPS, config: { damping: 8, stiffness: 220, mass: 0.6 } });
  return (
    <AbsoluteFill>
      <KenBurns src="ad/fachada.jpg" dur={S.hook.dur} from={1.05} to={1.22} ox="70%" oy="60%" />
      <TopShade h={1100} strength={0.82} />
      <Kinetic text="¿Todavía cuadras la caja con *libreta* y *calculadora?*" top={200} size={100} delay={4} />
      <div style={{ position: "absolute", top: 760, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 50, fontSize: 150 }}>
        {["📒", "🧮", "✏️"].map((e, i) => {
          const s = spring({ frame: f - 40 - i * 6, fps: FPS, config: { damping: 9, stiffness: 160 } });
          return (
            <span key={e} style={{ display: "inline-block", transform: `scale(${s}) rotate(${Math.sin(f / 8 + i) * 10}deg)`, filter: "drop-shadow(0 10px 20px rgba(0,0,0,.5))" }}>
              {e}
            </span>
          );
        })}
      </div>
      {f >= 108 && (
        <div style={{ position: "absolute", top: 1120, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
          <div
            style={{
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: 110,
              color: C.white,
              background: C.red,
              padding: "16px 60px",
              borderRadius: 28,
              transform: `rotate(-6deg) scale(${0.3 + stamp * 0.7})`,
              boxShadow: "0 24px 70px rgba(244,63,94,0.55)",
            }}
          >
            ¡Se acabó!
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};

const Brand: React.FC = () => {
  const f = useCurrentFrame();
  const flash = interpolate(f, [0, 10], [0.9, 0], { extrapolateRight: "clamp" });
  const s = spring({ frame: f - 6, fps: FPS, config: { damping: 12, stiffness: 120 } });
  return (
    <AbsoluteFill>
      <KenBurns src="ad/c-heroe-caja.jpg" dur={S.brand.dur} from={1.1} to={1.0} oy="62%" />
      <TopShade h={560} strength={0.7} />
      <div style={{ position: "absolute", top: 120, left: 0, right: 0, textAlign: "center", fontFamily: FONT, opacity: s, transform: `translateY(${(1 - s) * -40}px)` }}>
        <div style={{ fontSize: 120, fontWeight: 800, color: C.white, letterSpacing: -4, textShadow: "0 8px 30px rgba(0,0,0,.6)" }}>
          Caja<span style={{ color: C.gold }}>Master</span> POS
        </div>
        <div style={{ marginTop: 10, fontSize: 48, fontWeight: 700, color: "rgba(255,255,255,0.92)", textShadow: "0 4px 16px rgba(0,0,0,.6)" }}>
          El punto de venta en tu teléfono
        </div>
      </div>
      <AbsoluteFill style={{ background: C.white, opacity: flash }} />
    </AbsoluteFill>
  );
};

const Sell: React.FC = () => {
  const half = Math.round(S.sell.dur * 0.48);
  return (
    <AbsoluteFill>
      <KenBurns src="ad/bg-marca.jpg" dur={S.sell.dur} from={1.0} to={1.15} />
      <Kinetic text="Vende en *segundos*" top={140} size={90} delay={2} />
      <Phone src="shots/02-caja-carrito.png" crossTo="shots/04-cobro.png" crossAt={half} y={410} width={660} delay={2}>
        <Tap at={20} px={218} py={965} />
        <Tap at={34} px={635} py={2032} />
        <Tap at={48} px={218} py={1511} />
      </Phone>
      <Sequence from={half}>
        <div style={{ position: "absolute", top: 290, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 14, flexWrap: "wrap", padding: "0 40px", zIndex: 5 }}>
          {["💵 Efectivo", "📲 Transfermóvil", "EnZona"].map((c, i) => (
            <Chip key={c} label={c} delay={i * 5} color={i === 0 ? C.gold : "rgba(0,0,0,0.55)"} textColor={i === 0 ? C.ink : C.white} size={40} />
          ))}
        </div>
      </Sequence>
      <Sequence from={half + 22}>
        <Badge text="CUP · USD · EUR · MLC" top={1680} delay={0} />
      </Sequence>
    </AbsoluteFill>
  );
};

/** Tablet and desktop modes: the real app in the wide layout on the Nano Banana tablet and laptop. */
const Modes: React.FC = () => {
  const half = Math.round(S.modes.dur * 0.5);
  return (
    <AbsoluteFill>
      <Sequence durationInFrames={half}>
        <Cut dur={half}>
          <KenBurns src="ad/c-tablet.jpg" dur={half} from={1.12} to={1.32} ox="42%" oy="62%" />
          <TopShade h={900} strength={0.8} />
          <Kinetic text="En la *tableta*…" top={170} size={104} delay={2} />
          <Badge text="📱 Modo tableta" top={420} delay={10} />
        </Cut>
      </Sequence>
      <Sequence from={half}>
        <Cut dur={S.modes.dur - half} last>
          <KenBurns src="ad/c-laptop.jpg" dur={S.modes.dur - half} from={1.15} to={1.35} ox="64%" oy="60%" />
          <TopShade h={900} strength={0.8} />
          <Kinetic text="…o en el *ordenador*" top={170} size={104} delay={0} />
          <Badge text="💻 Modo escritorio" top={420} delay={8} />
        </Cut>
      </Sequence>
    </AbsoluteFill>
  );
};

const Offline: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill>
      <KenBurns src="ad/c-vela.jpg" dur={S.offline.dur} from={1.05} to={1.2} ox="55%" oy="55%" />
      <TopShade h={800} strength={0.7} />
      <div style={{ position: "absolute", top: 110, left: 0, right: 0, display: "flex", justifyContent: "center", transform: `scale(${1 + Math.sin(f / 5) * 0.05})` }}>
        <WifiOff size={170} />
      </div>
      <Kinetic text="Funciona *sin* *internet*" top={300} size={104} delay={2} />
      <Sequence from={Math.round(S.offline.dur * 0.42)}>
        <Badge text="🕯️ Incluso en un apagón" top={1660} delay={0} bg="rgba(0,0,0,0.7)" color={C.gold} />
      </Sequence>
    </AbsoluteFill>
  );
};

const Control: React.FC = () => {
  const half = Math.round(S.control.dur * 0.45);
  return (
    <AbsoluteFill>
      <KenBurns src="ad/bg-marca.jpg" dur={S.control.dur} from={1.15} to={1.0} />
      <Sequence durationInFrames={half}>
        <Kinetic text="Controla *inventario* y *gastos*" top={120} size={96} delay={2} />
      </Sequence>
      <Sequence from={half}>
        <Kinetic text="Pregúntale a la *IA* cómo vender más" top={120} size={90} delay={0} />
      </Sequence>
      <Phone src="shots/05-stock.png" crossTo="shots/09-ia.png" crossAt={half} y={460} width={640} delay={2} />
    </AbsoluteFill>
  );
};

const Close: React.FC = () => (
  <AbsoluteFill>
    <KenBurns src="ad/c-cierre.jpg" dur={S.close.dur} from={1.05} to={1.6} ox="49%" oy="73%" />
    <TopShade h={900} strength={0.78} />
    <Kinetic text="Cierre de caja *listo* en un toque" top={150} size={100} delay={2} />
    <Sequence from={Math.round(S.close.dur * 0.4)}>
      <Badge text="✅ Sin libreta · Sin errores" top={640} delay={0} />
    </Sequence>
  </AbsoluteFill>
);

export const Cta: React.FC = () => {
  const s = spring({ frame: useCurrentFrame(), fps: FPS, config: { damping: 12, stiffness: 120 } });
  const s2 = spring({ frame: useCurrentFrame() - 40, fps: FPS, config: { damping: 12, stiffness: 120 } });
  return (
    <AbsoluteFill>
      <KenBurns src="ad/bg-marca.jpg" dur={S.cta.dur} from={1.1} to={1.0} darken={0.3} />
      <AbsoluteFill style={{ alignItems: "center", fontFamily: FONT, textAlign: "center" }}>
        <div style={{ marginTop: 190, transform: `scale(${s})` }}>
          <Img src={staticFile("logo.svg")} style={{ width: 230, height: 230, borderRadius: 54, boxShadow: "0 20px 60px rgba(0,0,0,.5)" }} />
        </div>
        <div style={{ marginTop: 40, fontSize: 108, fontWeight: 800, color: C.white, letterSpacing: -3, lineHeight: 1.04, padding: "0 50px", opacity: s }}>
          Activa Caja<span style={{ color: C.gold }}>Master</span> <span style={{ color: C.gold }}>hoy</span>
        </div>
        <div style={{ marginTop: 22, fontSize: 46, fontWeight: 600, color: "rgba(255,255,255,0.9)", padding: "0 90px", opacity: s }}>
          Escríbenos y empieza a vender mejor
        </div>
        <div style={{ marginTop: 70, display: "flex", flexDirection: "column", gap: 34, alignItems: "center" }}>
          <ContactPill kind="wa" delay={14} />
          <ContactPill kind="tg" delay={22} />
          <WebPill delay={30} />
        </div>
        <div
          style={{
            marginTop: 56,
            fontSize: 40,
            fontWeight: 700,
            color: C.white,
            background: "rgba(0,0,0,0.35)",
            border: "2px dashed rgba(251,191,36,0.75)",
            borderRadius: 30,
            padding: "20px 40px",
            maxWidth: 880,
            opacity: s2,
          }}
        >
          📲 Envíanos el <span style={{ color: C.gold }}>ID</span> de tu app y te la activamos
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const SCENES: [SceneKey, React.FC][] = [
  ["hook", Hook],
  ["brand", Brand],
  ["sell", Sell],
  ["modes", Modes],
  ["offline", Offline],
  ["control", Control],
  ["close", Close],
  ["cta", Cta],
];

export const Ad: React.FC<{ audio: string }> = ({ audio }) => (
  <AbsoluteFill style={{ background: C.bg1 }}>
    {SCENES.map(([key, Scene]) => {
      const last = key === "cta";
      const dur = last ? AD_DURATION - S[key].from : S[key].dur;
      return (
        <Sequence key={key} from={S[key].from} durationInFrames={dur}>
          <Cut dur={dur} last={last}>
            <Scene />
          </Cut>
        </Sequence>
      );
    })}
    <Audio src={staticFile(audio)} />
  </AbsoluteFill>
);
