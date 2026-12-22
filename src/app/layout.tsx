import type { Metadata } from "next";
import "./globals.css";
import AppShell from "@/components/AppShell";

export const metadata: Metadata = {
  title: "迷蝶 MiDie · 会做梦的文旅智能伙伴",
  description: "行程规划 · 博物馆深度内容 · 自进化记忆 · 每晚做梦",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <div className="ambient" />
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
