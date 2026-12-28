/**
 * 青花瓷蝴蝶：一套精致 SVG 资产，两处复用。
 * variant="porcelain" 钴蓝渐变 + 白卷草纹（自进化信蝶）
 * variant="white"     纯白剪影 + 淡青花纹（品牌 / 首页 hero）
 */
export function ButterflyArt({
  size = 40,
  variant = "porcelain",
}: {
  size?: number;
  variant?: "porcelain" | "white";
}) {
  const porcelain = variant === "porcelain";
  const upFill = porcelain ? "url(#bfUp)" : "#ffffff";
  const downFill = porcelain ? "url(#bfDown)" : "#ffffff";
  const bodyFill = porcelain ? "#1e3670" : "#ffffff";
  const veinStroke = porcelain ? "rgba(255,255,255,.6)" : "rgba(39,70,144,.28)";
  const veinSoft = porcelain ? "rgba(255,255,255,.38)" : "rgba(39,70,144,.18)";
  const dotFill = porcelain ? "rgba(255,255,255,.8)" : "rgba(39,70,144,.3)";
  const edge = porcelain ? "rgba(30,54,112,.35)" : "rgba(255,255,255,0)";

  const wingUp =
    "M23.4 20.8 C19.5 11.5, 10.5 5.8, 6.2 8.6 C2.6 11, 4.6 17.2, 10.6 20.4 C7.2 21.2, 5.2 23.6, 6.2 26.2 C7.3 29, 12.8 28.6, 17.4 25.4 C20.6 23.2, 22.6 21.8, 23.4 20.8 Z";
  const wingDown =
    "M23.2 23.6 C19.8 25.4, 15 27.6, 14.6 31.4 C14.3 34.6, 17.8 36, 20.4 33.6 C22.2 31.9, 23 27.8, 23.2 23.6 Z";

  const LeftWing = (
    <>
      <path d={wingUp} fill={upFill} stroke={edge} strokeWidth=".6" opacity=".96" />
      <path d={wingDown} fill={downFill} stroke={edge} strokeWidth=".6" opacity=".9" />
      {/* 卷草纹脉 */}
      <path
        d="M7.5 10.5 C11 12.5, 16 16.5, 20 21.5"
        fill="none"
        stroke={veinStroke}
        strokeWidth=".9"
        strokeLinecap="round"
      />
      <path
        d="M6 15 C9.5 16.5, 13.5 19, 16.5 23"
        fill="none"
        stroke={veinSoft}
        strokeWidth=".7"
        strokeLinecap="round"
      />
      <path
        d="M16 29 C18 30.5, 20 32, 21.5 33.5"
        fill="none"
        stroke={veinSoft}
        strokeWidth=".7"
        strokeLinecap="round"
      />
      {/* 瓷点 */}
      <circle cx="9.5" cy="12.5" r="1" fill={dotFill} />
      <circle cx="13.5" cy="16.5" r=".9" fill={dotFill} />
      <circle cx="17.5" cy="20.5" r=".8" fill={dotFill} />
      <circle cx="17.5" cy="31.5" r=".8" fill={dotFill} />
      <circle cx="7.8" cy="9.8" r="1.7" fill={dotFill} opacity=".45" />
    </>
  );

  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden style={{ display: "block" }}>
      {porcelain && (
        <defs>
          <linearGradient id="bfUp" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#274690" />
            <stop offset="1" stopColor="#6f9bd8" />
          </linearGradient>
          <linearGradient id="bfDown" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#35549e" />
            <stop offset="1" stopColor="#8fb4e2" />
          </linearGradient>
        </defs>
      )}
      <g className="wl">{LeftWing}</g>
      <g className="wr">
        <g transform="translate(48,0) scale(-1,1)">{LeftWing}</g>
      </g>
      {/* 触角 */}
      <path
        d="M23.2 15 C21.5 12.2, 20 10.8, 18.3 10.2"
        fill="none"
        stroke={bodyFill}
        strokeWidth=".9"
        strokeLinecap="round"
      />
      <path
        d="M24.8 15 C26.5 12.2, 28 10.8, 29.7 10.2"
        fill="none"
        stroke={bodyFill}
        strokeWidth=".9"
        strokeLinecap="round"
      />
      <circle cx="18.3" cy="10.2" r=".95" fill={bodyFill} />
      <circle cx="29.7" cy="10.2" r=".95" fill={bodyFill} />
      {/* 头与腹 */}
      <circle cx="24" cy="16.3" r="1.9" fill={bodyFill} />
      <path d="M24 17.5 C22.4 19.5, 22.2 27, 24 31 C25.8 27, 25.6 19.5, 24 17.5 Z" fill={bodyFill} />
      {porcelain && (
        <>
          <path
            d="M22.9 21.5 H25.1 M22.7 24.5 H25.3 M23 27.5 H25"
            stroke="#4a6cb8"
            strokeWidth=".5"
            strokeLinecap="round"
          />
          <circle cx="23.4" cy="15.8" r=".5" fill="rgba(255,255,255,.7)" />
        </>
      )}
    </svg>
  );
}
