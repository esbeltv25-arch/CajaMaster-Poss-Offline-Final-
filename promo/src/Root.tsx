import { Composition } from "remotion";
import { Promo, PROMO_DURATION } from "./Promo";
import { Ad, AD_DURATION } from "./Ad";
import "@fontsource/plus-jakarta-sans/500.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/plus-jakarta-sans/800.css";

export const RemotionRoot = () => (
  <>
    {/* Vertical: WhatsApp status, TikTok, Instagram/Facebook Reels, Telegram */}
    <Composition id="PromoVertical" component={Promo} durationInFrames={PROMO_DURATION} fps={30} width={1080} height={1920} />
    {/* Ad v2 with Nano Banana scenes, voice-over and music: A = female voice + «son», B = male voice + «moderno» */}
    <Composition id="AnuncioA" component={Ad} durationInFrames={AD_DURATION} fps={30} width={1080} height={1920} defaultProps={{ audio: "ad/mix_A.mp3" }} />
    <Composition id="AnuncioB" component={Ad} durationInFrames={AD_DURATION} fps={30} width={1080} height={1920} defaultProps={{ audio: "ad/mix_B.mp3" }} />
  </>
);
