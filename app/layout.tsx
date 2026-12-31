import type { Metadata } from "next";
import {SoundProvider} from "../components/audio/SoundProvider";
import {AudioDock} from "../components/audio/AudioDock";
import AudioGameBridge from "../components/game/AudioGameBridge";
import {GAME_SPEED} from "../game/time.mjs";
import {APP_VERSION,RELEASE_NAME} from "../lib/release";
import "./immersion.css";
import "./globals.css";
import "./field-guide.css";
import "./expedition.css";
import "./inventory-v25.css";
import "./cave-atmosphere.css";
import "./minecraft-polish-v264.css";
import "./progression-v271.css";
import "./expedition-v278.css";
import "./civilization.css";

export const metadata: Metadata = {
  title: `深矿小队 · ${RELEASE_NAME} v${APP_VERSION}`,
  description: `完整配乐与洞穴声景，在连续矿区中亲手探索。深矿小队 v${APP_VERSION} ${RELEASE_NAME}：营地、晶洞、遗迹与末地，每一处都有自己的声音。`,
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
    <html lang="zh-CN" style={{"--game-speed":GAME_SPEED} as React.CSSProperties}>
      <body className="antialiased"><SoundProvider><AudioGameBridge/>{children}<AudioDock/></SoundProvider></body>
    </html>
  );
}


