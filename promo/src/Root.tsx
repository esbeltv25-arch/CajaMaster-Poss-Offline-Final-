import { Composition } from "remotion";
import { Promo, PROMO_DURATION } from "./Promo";
import "@fontsource/plus-jakarta-sans/500.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/plus-jakarta-sans/800.css";

export const RemotionRoot = () => (
  <>
    {/* Vertical: WhatsApp status, TikTok, Instagram/Facebook Reels, Telegram */}
    <Composition id="PromoVertical" component={Promo} durationInFrames={PROMO_DURATION} fps={30} width={1080} height={1920} />
  </>
);
