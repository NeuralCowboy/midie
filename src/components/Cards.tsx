"use client";

import { useEffect, useRef, useState } from "react";
import type { Itinerary } from "@/lib/planner";
import type { Museum } from "@/lib/museum-data";
import { museumImg, relicImg, spotImg } from "@/lib/media";
import { pingEvolve, sendSignal } from "./evolve";

const TYPE_ICON: Record<string, string> = {
  museum: "🏛️",
  spot: "📍",
  food: "🍜",
  experience: "🎐",
};

/** 城市主题：卡片顶线 / 印章 / 强调色随城市变化 */
const CITY_META: Record<string, { cls: string; seal: string }> = {
  北京: { cls: "city-beijing", seal: "京" },
  西安: { cls: "city-xian", seal: "秦" },
  苏州: { cls: "city-suzhou", seal: "蘇" },
  长沙: { cls: "city-changsha", seal: "湘" },
  上海: { cls: "city-shanghai", seal: "滬" },
};
function cityMeta(city?: string) {
  return (city && CITY_META[city]) || { cls: "", seal: "蝶" };
}

function Photo({ src, alt, cls = "img-banner" }: { src?: string; alt: string; cls?: string }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return null;
  return <img className={cls} src={src} alt={alt} loading="lazy" onError={() => setBad(true)} />;
}

export function ItineraryCard({ id, it }: { id: string; it: Itinerary }) {
  const meta = cityMeta(it.city);
  const [open, setOpen] = useState<string | null>(null);
  const pinged = useRef(false);

  useEffect(() => {
    if (pinged.current) return;
    pinged.current = true;
    const t = setTimeout(() => {
      sendSignal({ kind: "dwell", item: it.title, city: it.city, type: "itinerary" });
      pingEvolve();
    }, 2500);
    return () => clearTimeout(t);
  }, [it.title, it.city]);

  function toggle(title: string, type: string) {
    setOpen((v) => (v === title ? null : title));
    if (open !== title) {
      sendSignal({ kind: "expand", item: title, city: it.city, type });
      pingEvolve();
    }
  }

  return (
    <div className={`card ${meta.cls}`}>
      <h3>
        🦋 {it.title}
        <span className="seal">{meta.seal}</span>
      </h3>
      <div className="sub">{it.summary}</div>
      <a style={{color:"var(--accent, #466d61)"}} href={"/trips?id="+encodeURIComponent(id)}>核验行程 · 锁定与调整 →</a>
      {it.dayPlans.map((d) => (
        <div className="day-block" key={d.day}>
          <div className="day-head">
            <span className="day-badge">Day {d.day}</span>
            <span className="day-theme">{d.theme}</span>
          </div>
          {d.items.map((item) => (
            <div key={item.time + item.title}>
              <button className="plan-item plan-btn" onClick={() => toggle(item.title, item.type)}>
                <span className="time">{item.time}</span>
                <div className="info">
                  <div className="name">
                    {TYPE_ICON[item.type] || "📍"} {item.title}
                    <span style={{ color: "var(--text-faint)", fontSize: 11, fontWeight: 400 }}>
                      {" "}
                      · {item.duration}
                    </span>
                  </div>
                  <div className="tip">{item.tip}</div>
                </div>
                <span className="plan-arrow">{open === item.title ? "−" : "+"}</span>
              </button>
              {open === item.title && (
                <div className="plan-expand">
                  <Photo src={spotImg(item.title) || museumImg(item.museum_slug || "")} alt={item.title} />
                  <p>{item.tip}</p>
                  <div className="expand-note">
                    {item.museum_slug
                      ? "馆内还有文物故事，去对话里问我「XX 有什么看点」即可展开 🏛️"
                      : "点开后迷蝶会记住你对这类地方的喜欢 ✨"}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      ))}
      <div className="sub" style={{ marginTop: 10 }}>
        点开任一安排看实景与细节——你停留过的地方，迷蝶会悄悄记住 🦋
      </div>
    </div>
  );
}

export function MuseumCard({ m }: { m: Museum }) {
  const meta = cityMeta(m.city);
  const [full, setFull] = useState(false);

  function toggleFull() {
    const next = !full;
    setFull(next);
    if (next) {
      sendSignal({ kind: "expand", item: m.name, city: m.city, type: "museum" });
      pingEvolve();
    }
  }

  return (
    <div className={`card ${meta.cls}`}>
      <h3>
        🏛️ {m.name}
        <span style={{ fontSize: 11.5, color: "var(--text-faint)", fontWeight: 400 }}>{m.city}</span>
        <span className="seal">{meta.seal}</span>
      </h3>
      <Photo src={museumImg(m.slug)} alt={m.name} cls="img-banner img-hero" />
      <div className="sub">{m.intro}</div>
      <div className="museum-tags">
        {m.tags.map((t) => (
          <span className="mtag" key={t}>
            {t}
          </span>
        ))}
      </div>
      <div className="relic">
        <b>{m.relics[0].name}</b>
        <span className="era">{m.relics[0].era}</span>
        <p>{m.relics[0].story}</p>
        <div className="fact">💡 {m.relics[0].fact}</div>
        {!!relicImg(m.relics[0].name) && (
          <Photo src={relicImg(m.relics[0].name)} alt={m.relics[0].name} cls="img-banner img-relic" />
        )}
      </div>
      {full &&
        m.relics.slice(1).map((r) => (
          <div className="relic" key={r.name}>
            <b>{r.name}</b>
            <span className="era">{r.era}</span>
            <p>{r.story}</p>
            <div className="fact">💡 {r.fact}</div>
            {!!relicImg(r.name) && <Photo src={relicImg(r.name)} alt={r.name} cls="img-banner img-relic" />}
          </div>
        ))}
      {full && (
        <>
          {m.routes.map((r) => (
            <div className="route-line" key={r.name}>
              <b>{r.name}</b>（{r.duration}）：{r.stops.join(" → ")}
            </div>
          ))}
          <div className="route-line" style={{ color: "var(--text-faint)" }}>
            📌 {m.tips.join("；")}
          </div>
        </>
      )}
      <button className="expand-btn" onClick={toggleFull}>
        {full ? "收起 ▲" : `展开 ${m.relics.length} 件文物故事与参观路线 ▼`}
      </button>
    </div>
  );
}

export interface ChatCard {
  type: string;
  [k: string]: unknown;
}

/** 联网实拍照片卡片（任意实体） */
export function PhotosCard({ title, photos }: { title: string; photos: { url: string; title?: string }[] }) {
  return (
    <div className="card photos-card">
      <h3>📷 {title}</h3>
      <div className="photos-grid">
        {photos.map((p, i) => (
          <figure key={i}>
            <img
              src={p.url}
              alt={p.title || title}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={(e) => ((e.target as HTMLImageElement).parentElement!.style.display = "none")}
            />
            {p.title && <figcaption>{p.title}</figcaption>}
          </figure>
        ))}
      </div>
    </div>
  );
}

interface TrainT {
  trainNo: string;
  from: string;
  to: string;
  dep: string;
  arr: string;
  dur: string;
  buy: boolean;
  seats: { label: string; val: string }[];
  prices?: { label: string; price: string }[];
}

/** 实时车次卡片（数据来自 12306 官网余票接口） */
export function TrainsCard({
  from,
  to,
  date,
  trains,
}: {
  from: string;
  to: string;
  date: string;
  trains: TrainT[];
}) {
  return (
    <div className="card trains-card">
      <h3>
        🚄 {from} → {to} <span className="tdate">{date} · 12306 实时</span>
      </h3>
      {trains.length ? (
        <div className="trains-rows">
          {trains.map((t) => (
            <div className="train-row" key={t.trainNo}>
              <b className="tno">{t.trainNo}</b>
              <span className="ttime">
                {t.dep} {t.from} → {t.arr} {t.to}
              </span>
              <span className="tdur">{t.dur}</span>
              <span className="tseats">
                {t.seats.slice(0, 3).map((s) => (
                  <i key={s.label}>
                    {s.label} {s.val}
                  </i>
                ))}
                {!t.seats.length && <i className="nost">候补</i>}
                {t.prices?.slice(0, 3).map((p) => (
                  <i className="price" key={p.label}>
                    {p.label} ¥{p.price}
                  </i>
                ))}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="tempty">没查到直达车次，可以换个日期或考虑中转/飞机/汽车。</p>
      )}
      <div className="tnote">余票实时变动，购票前以 12306 官网为准。</div>
    </div>
  );
}

export function CardView({ card }: { card: ChatCard }) {
  if (card.type === "itinerary")
    return <ItineraryCard id={String(card.id)} it={card.itinerary as Itinerary} />;
  if (card.type === "museum") return <MuseumCard m={card.museum as Museum} />;
  if (card.type === "trains")
    return (
      <TrainsCard
        from={String(card.from || "")}
        to={String(card.to || "")}
        date={String(card.date || "")}
        trains={(card.trains || []) as TrainT[]}
      />
    );
  if (card.type === "photos")
    return (
      <PhotosCard
        title={String(card.title || "")}
        photos={(card.photos || []) as { url: string; title?: string }[]}
      />
    );
  if (card.type === "memory_saved") return <span className="mem-chip">✨ 已记住：{String(card.text)}</span>;
  return null;
}
