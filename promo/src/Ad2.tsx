import React from "react";
import { AbsoluteFill, Audio, Sequence, interpolate, spring, staticFile, useCurrentFrame } from "remotion";
import timeline from "./ad2-timeline.json";
import { C, Phone } from "./Promo";
import { KenBurns, Cut, Kinetic, Badge, TopShade, Cta } from "./Ad";

/**
 * Advertisement 2 («gestión del negocio»): expenses and RIG, reports on laptop/tablet,
 * several synced devices, PIN lock and the AI analyst. Same visual language as Ad.tsx.
 */
const FPS = 30;
type Key = "hook" | "brand" | "gastos" | "reports" | "sync" | "secure" | "ai" | "cta";
const S = Object.fromEntries(timeline.scenes.map((s) => [s.key, { from: Math.round(s.start * FPS), dur: Math.round(s.dur * FPS) }])) as Record<
  Key,
  { from: number; dur: number }
>;
export const AD2_DURATION = Math.ceil((timeline.total + 1) * FPS);

const Hook: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill>
      <KenBurns src="ad/fachada.jpg" dur={S.hook.dur} from={1.22} to={1.05} ox="40%" oy="55%" />
      <TopShade h={1100} strength={0.82} />
      <Kinetic text="¿Sabes cuánto *gana* tu negocio *cada* *mes?*" top={210} size={100} delay={3} />
      <div style={{ position: "absolute", top: 820, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 60, fontSize: 150 }}>
        {["🤔", "💸"].map((e, i) => {
          const s = spring({ frame: f - 30 - i * 8, fps: FPS, config: { damping: 9, stiffness: 160 } });
          return (
            <span key={e} style={{ display: "inline-block", transform: `scale(${s}) rotate(${Math.sin(f / 9 + i) * 8}deg)`, filter: "drop-shadow(0 10px 20px rgba(0,0,0,.5))" }}>
              {e}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

const Brand: React.FC = () => {
  const f = useCurrentFrame();
  const flash = interpolate(f, [0, 10], [0.9, 0], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill>
      <KenBurns src="ad/c-heroe-caja.jpg" dur={S.brand.dur} from={1.1} to={1.0} oy="62%" />
      <TopShade h={560} strength={0.7} />
      <Kinetic text="Con *CajaMaster* lo sabes al momento" top={120} size={84} delay={4} />
      <AbsoluteFill style={{ background: C.white, opacity: flash }} />
    </AbsoluteFill>
  );
};

const Gastos: React.FC = () => {
  const half = Math.round(S.gastos.dur * 0.45);
  return (
    <AbsoluteFill>
      <KenBurns src="ad/bg-marca.jpg" dur={S.gastos.dur} from={1.0} to={1.15} />
      <Sequence durationInFrames={half}>
        <Kinetic text="Anota tus *gastos*" top={130} size={100} delay={2} />
      </Sequence>
      <Sequence from={half}>
        <Kinetic text="Registro de *Ingresos* y *Gastos*" top={120} size={84} delay={0} />
        <Badge text="🏛️ Impuestos calculados" top={1690} delay={14} />
      </Sequence>
      <Phone src="shots/10-gastos.png" crossTo="shots/11-rig.png" crossAt={half} y={430} width={640} delay={2} />
    </AbsoluteFill>
  );
};

const Reports: React.FC = () => {
  const half = Math.round(S.reports.dur * 0.5);
  return (
    <AbsoluteFill>
      <Sequence durationInFrames={half}>
        <Cut dur={half}>
          <KenBurns src="ad/c-laptop-ipve.jpg" dur={half} from={1.15} to={1.4} ox="64%" oy="60%" />
          <TopShade h={900} strength={0.8} />
          <Kinetic text="Informes en *PDF* y *Excel*" top={170} size={100} delay={2} />
          <Badge text="💻 En el ordenador" top={430} delay={10} />
        </Cut>
      </Sequence>
      <Sequence from={half}>
        <Cut dur={S.reports.dur - half} last>
          <KenBurns src="ad/c-tablet-ipve.jpg" dur={S.reports.dur - half} from={1.12} to={1.32} ox="42%" oy="62%" />
          <TopShade h={900} strength={0.8} />
          <Kinetic text="…en la *tableta* o el *teléfono*" top={170} size={92} delay={0} />
          <Badge text="📱 Donde tú quieras" top={430} delay={8} />
        </Cut>
      </Sequence>
    </AbsoluteFill>
  );
};

/** Split screen: the same ticket on the tablet and on the laptop at the same time. */
const Sync: React.FC = () => {
  const f = useCurrentFrame();
  const s = spring({ frame: f - 12, fps: FPS, config: { damping: 10, stiffness: 140 } });
  const half = (src: string, top: number, oy: string, ox: string, z0: number, z1: number, pos = "50% 50%") => (
    <div style={{ position: "absolute", left: 0, right: 0, top, height: 960, overflow: "hidden" }}>
      <KenBurns src={src} dur={S.sync.dur} from={z0} to={z1} ox={ox} oy={oy} pos={pos} />
    </div>
  );
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      {half("ad/c-tablet.jpg", 0, "64%", "42%", 1.45, 1.6)}
      {half("ad/c-laptop.jpg", 960, "45%", "64%", 1.55, 1.7, "50% 76%")}
      <div style={{ position: "absolute", left: 0, right: 0, top: 955, height: 10, background: C.gold }} />
      <TopShade h={520} strength={0.85} />
      <Kinetic text="Varios equipos, *una* *sola* *caja*" top={110} size={88} delay={2} />
      <div
        style={{
          position: "absolute",
          left: 540 - 95,
          top: 960 - 95,
          width: 190,
          height: 190,
          borderRadius: "50%",
          background: C.gold,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 110,
          fontWeight: 800,
          color: C.ink,
          boxShadow: "0 20px 60px rgba(251,191,36,0.6)",
          transform: `scale(${s}) rotate(${f * 3}deg)`,
        }}
      >
        ⇄
      </div>
      <Sequence from={Math.round(S.sync.dur * 0.35)}>
        <Badge text="Lo que vende uno, lo ven todos" top={1790} delay={0} bg="rgba(0,0,0,0.75)" color={C.gold} />
      </Sequence>
    </AbsoluteFill>
  );
};

const Secure: React.FC = () => (
  <AbsoluteFill>
    <KenBurns src="ad/c-vela-lock.jpg" dur={S.secure.dur} from={1.1} to={1.3} ox="57%" oy="52%" />
    <TopShade h={800} strength={0.75} />
    <Kinetic text="Cada vendedor con su *PIN*" top={170} size={100} delay={2} />
    <Sequence from={Math.round(S.secure.dur * 0.4)}>
      <Badge text="🔒 Tu caja, siempre segura" top={1680} delay={0} bg="rgba(0,0,0,0.75)" color={C.gold} />
    </Sequence>
  </AbsoluteFill>
);

const Ai: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill>
      <KenBurns src="ad/c-heroe-ia.jpg" dur={S.ai.dur} from={1.0} to={1.12} oy="60%" />
      <TopShade h={600} strength={0.75} />
      <Kinetic text="La *IA* te explica tus números" top={120} size={90} delay={2} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 1660, display: "flex", justifyContent: "center", gap: 12, alignItems: "center" }}>
        <span style={{ fontSize: 70 }}>🔊</span>
        {[0, 1, 2, 3, 4, 5].map((b) => (
          <div key={b} style={{ width: 16, borderRadius: 8, background: C.gold, height: 30 + Math.abs(Math.sin(f / 4 + b)) * 70 }} />
        ))}
        <span style={{ marginLeft: 16, fontFamily: "'Plus Jakarta Sans', sans-serif", fontWeight: 800, fontSize: 46, color: C.white, textShadow: "0 4px 16px rgba(0,0,0,.7)" }}>
          Hasta en voz alta
        </span>
      </div>
    </AbsoluteFill>
  );
};

const SCENES: [Key, React.FC][] = [
  ["hook", Hook],
  ["brand", Brand],
  ["gastos", Gastos],
  ["reports", Reports],
  ["sync", Sync],
  ["secure", Secure],
  ["ai", Ai],
  ["cta", Cta],
];

export const Ad2: React.FC<{ audio: string }> = ({ audio }) => (
  <AbsoluteFill style={{ background: C.bg1 }}>
    {SCENES.map(([key, Scene]) => {
      const last = key === "cta";
      const dur = last ? AD2_DURATION - S[key].from : S[key].dur;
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
