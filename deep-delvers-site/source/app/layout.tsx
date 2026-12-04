import type { Metadata } from "next";
import "./globals.css";
import "./field-guide.css";

export const metadata: Metadata = {
  title: "深矿小队 · 绿宝石远征",
  description: "共享矿区里的挖矿博弈。用火把判断TNT风险，合成镐子、交易补给、探索下界与末地，及时带着绿宝石撤离。",
  icons: {
    icon: "/assets/minecraft/items/iron_pickaxe.png",
    shortcut: "/assets/minecraft/items/iron_pickaxe.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased">{children}</body>
    </html>
  );
}
