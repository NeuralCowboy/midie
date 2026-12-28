import { ButterflyArt } from "./ButterflyArt";

/** 品牌 / hero 用的纯白青花蝶 */
export function Butterfly({ size = 21 }: { size?: number }) {
  return <ButterflyArt size={size} variant="white" />;
}
