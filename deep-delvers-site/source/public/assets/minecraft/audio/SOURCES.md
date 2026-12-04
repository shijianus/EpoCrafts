# Minecraft 原版声音来源与重建

本目录为 Minecraft Java Edition 1.21.4 官方分发的原始声音文件，不是 Bedrock 样例中的声音，也不是合成音效。所有 OGG 保留官方字节，来源、散列、文件长度和原版事件名在 `manifest.json` 中逐项记录。

## 固定来源链

- 官方版本清单：https://piston-meta.mojang.com/mc/game/version_manifest_v2.json
- 版本元数据：https://piston-meta.mojang.com/v1/packages/c88775961e316f2be09859c54e13017660ee7770/1.21.4.json
- 官方资源索引：https://piston-meta.mojang.com/v1/packages/480d8ec8280fe619ae1df49dbe1da6f3a1849c7b/19.json
- 原版声音定义：https://resources.download.minecraft.net/04/046b51113a9c1b83b385549a54b53bef94636015

## 使用方式

`torch-place` 对应 `block.wood.place`，用于本游戏火把部署的木质反馈；不声称原版存在独立的火把声音。新增场景使用对应事件，如紫水晶采集、矿车、旋风人、沼骸、试炼密室、末影之眼与附魔台。网页对原样本控制音量、声像和播放速度，声音文件未修改。

所有声音随完整源码 ZIP 提供；运行时只请求本站 `/assets/minecraft/audio/`。`python3 public/assets/minecraft/audio/prepare-audio.py` 可以校验或从固定的官方内容寻址 URL 恢复缺失文件。

## 逐项来源

### 石头开采 · `stone-break`

- 原版事件：`block.stone.break`
- 来源：https://resources.download.minecraft.net/4e/4ec831592ae2bcbac1b4047a9f9f72a2de5ca834
- 资源键：`minecraft/sounds/dig/stone1.ogg`
- SHA-256：`0f066e00a6bc068038713c66075b24fd033816b5c2f5162ef6d747b87e324a14`
- 大小：7434 字节；时长：0.497 秒。

### 爆炸 · `explosion`

- 原版事件：`entity.generic.explode`
- 来源：https://resources.download.minecraft.net/fa/fa85b9e7e54c36c9f9d0249ca739444b5e3bb66c
- 资源键：`minecraft/sounds/random/explode1.ogg`
- SHA-256：`f5951a4f5ece95d595398c3519ab26044c359bc088a0f0684ee6f1b14c02ebc0`
- 大小：23161 字节；时长：2.5 秒。

### 苦力怕引信嘶声 · `creeper-fuse`

- 原版事件：`entity.creeper.primed`
- 来源：https://resources.download.minecraft.net/b9/b9a550ba1e028c027557572aeb928b760864efe4
- 资源键：`minecraft/sounds/random/fuse.ogg`
- SHA-256：`3ce4f8c898d0b388c42e435eb6f71e23bab23dfb51c066ff255b0695b2ebf0f5`
- 大小：28874 字节；时长：2.831 秒。

### 流水 · `water`

- 原版事件：`block.water.ambient`
- 来源：https://resources.download.minecraft.net/e7/e75c6077b1bfa4a791d62d9951d6e8891757ad1c
- 资源键：`minecraft/sounds/liquid/water.ogg`
- SHA-256：`cdc26a6a2c6bdbb60404a961d3448f46dd90c55658e21d0ce648e777f53ad2ef`
- 大小：30275 字节；时长：2.578 秒。

### 岩浆 · `lava`

- 原版事件：`block.lava.ambient`
- 来源：https://resources.download.minecraft.net/fa/fac082b27d0637fec11f0f150c440a44b13afa8a
- 资源键：`minecraft/sounds/liquid/lava.ogg`
- SHA-256：`3529dee31c41aea99cafbaa5c3b0fce2cd6fcbc30a6c2beabf43cab3ec3c54e2`
- 大小：66851 字节；时长：8.182 秒。

### 幽匿感测体 · `sculk-sensor`

- 原版事件：`block.sculk_sensor.clicking`
- 来源：https://resources.download.minecraft.net/a3/a33ec641bf3173dda6d8c48d08516e4df9776a4e
- 资源键：`minecraft/sounds/block/sculk_sensor/sculk_clicking1.ogg`
- SHA-256：`77dda738dc281e72fd9bd5d6cec147359f18589803d57d49764957902146c893`
- 大小：10998 字节；时长：1.295 秒。

### 木质放置反馈 · `torch-place`

- 原版事件：`block.wood.place`
- 来源：https://resources.download.minecraft.net/ef/ef59a7ee4163d8b06fcda67e356ffe717756adda
- 资源键：`minecraft/sounds/dig/wood1.ogg`
- SHA-256：`313dbced391ecb42a63c85bc874b7fa226215acabadf5069e223dff6c5ebad99`
- 大小：7283 字节；时长：0.497 秒。

### 物品拾取 · `item-pickup`

- 原版事件：`entity.item.pickup`
- 来源：https://resources.download.minecraft.net/d6/d6ae1c04d0a7376a33d1df12e1b8057cfbab6bc2
- 资源键：`minecraft/sounds/random/pop.ogg`
- SHA-256：`4ddf491e1b736a9711cd76590ba70b203136d7ea1d5134a42088e58daccf3951`
- 大小：4487 字节；时长：0.171 秒。

### 玩家强攻击 · `attack`

- 原版事件：`entity.player.attack.strong`
- 来源：https://resources.download.minecraft.net/99/999bdf382687457820f934783e6ef38dc01c508b
- 资源键：`minecraft/sounds/entity/player/attack/strong1.ogg`
- SHA-256：`ea49515b4f731c4864412a2b37a9951cb9f20d06432e4ef212bb93af5cc5398d`
- 大小：5577 字节；时长：0.18 秒。

### 紫水晶簇采集 · `amethyst-harvest`

- 原版事件：`block.amethyst_cluster.break`
- 来源：https://resources.download.minecraft.net/e1/e1740d184c200975ba50bda28b8095a782670b7d
- 资源键：`minecraft/sounds/block/amethyst_cluster/break1.ogg`
- SHA-256：`3f3f0a1b26db049f00bc7613316cd49725e186ed5e258761f1f4becfb04a3b53`
- 大小：16963 字节；时长：1.655 秒。

### 紫水晶共鸣 · `amethyst-resonate`

- 原版事件：`block.amethyst_block.resonate`
- 来源：https://resources.download.minecraft.net/a1/a135be46d5b8875428a50206ebf21925b4d4ead2
- 资源键：`minecraft/sounds/block/amethyst/resonate1.ogg`
- SHA-256：`3206aaa64f8c17ffbfe51de5a9b58b3662fe415abe26d20a026636f6226fc6ae`
- 大小：14475 字节；时长：1.64 秒。

### 矿车行驶 · `minecart-roll`

- 原版事件：`entity.minecart.riding`
- 来源：https://resources.download.minecraft.net/18/1838caa64fbc7b6ac410af7ce816352d7909ad68
- 资源键：`minecraft/sounds/minecart/base.ogg`
- SHA-256：`7a144aa9a852446a6e9041360509a10df5439b568e1d7ed3e3219020110de687`
- 大小：16727 字节；时长：1.935 秒。

### 试炼密室低鸣 · `trial-ambient`

- 原版事件：`block.trial_spawner.ambient`
- 来源：https://resources.download.minecraft.net/39/39143ab7c257c5b1138448103fecf73c8e001fa5
- 资源键：`minecraft/sounds/block/trial_spawner/ambient1.ogg`
- SHA-256：`37568d9af94196915ecdbf7d1c8d775984e327ac1b720aa4ed5b2a2f5ff2be6e`
- 大小：25400 字节；时长：2.635 秒。

### 旋风人蓄力 · `breeze-charge`

- 原版事件：`entity.breeze.charge`
- 来源：https://resources.download.minecraft.net/c5/c57dce9bbf07003810a36c0f790cb130bee8030e
- 资源键：`minecraft/sounds/mob/breeze/charge1.ogg`
- SHA-256：`984396d4e138ae88b7f79041bdd7651a83606d9b5812a43776f45ccd169ad8f8`
- 大小：7913 字节；时长：0.49 秒。

### 沼骸低吟 · `bogged-ambient`

- 原版事件：`entity.bogged.ambient`
- 来源：https://resources.download.minecraft.net/d4/d43522bbc17961e2c76834554595efe60ef7e16c
- 资源键：`minecraft/sounds/mob/bogged/ambient1.ogg`
- SHA-256：`7c1564c35d11b429f41e08dce2cac4184e2a54e8c2a23c65386d46f12f45bd8a`
- 大小：12716 字节；时长：0.645 秒。

### 末影之眼嵌入 · `portal-eye`

- 原版事件：`block.end_portal_frame.fill`
- 来源：https://resources.download.minecraft.net/4a/4a005d06d7684a38172f6cc763470e28b511c012
- 资源键：`minecraft/sounds/block/end_portal/eyeplace1.ogg`
- SHA-256：`d7c9e0de4dec48e151c9174e8ed6fc5044f29c6aa2f9a4b2cbfbad9e00094a3a`
- 大小：12547 字节；时长：1.399 秒。

### 末地传送门开启 · `portal-open`

- 原版事件：`block.end_portal.spawn`
- 来源：https://resources.download.minecraft.net/26/26cd0eda5615a02f1954de91dbf03d30670c031a
- 资源键：`minecraft/sounds/block/end_portal/endportal.ogg`
- SHA-256：`f6c4eb6e228acf5fe98848ebd23b2ad1a6354b0a1762f86786c4966dcb68de65`
- 大小：72318 字节；时长：7.067 秒。

### 附魔台 · `enchant-table`

- 原版事件：`block.enchantment_table.use`
- 来源：https://resources.download.minecraft.net/81/81fb73a754948f5d3f66972eb8404c12caf3d440
- 资源键：`minecraft/sounds/block/enchantment_table/enchant1.ogg`
- SHA-256：`8481f7c1d8b1af21dfa455ae1a6b150b1e8081cb27db1df33173db50e43eb5f9`
- 大小：14724 字节；时长：1.701 秒。

### 宝箱开启 · `chest-open`

- 原版事件：`block.chest.open`
- 来源：https://resources.download.minecraft.net/fd/fdb64434f50c1443b516f45547f62f64c9f0b3c4
- 资源键：`minecraft/sounds/block/chest/open.ogg`
- SHA-256：`89901dca52c49914c957fa44737163d393795f69c82d503dda76da9a9ed8345f`
- 大小：9355 字节；时长：0.515 秒。

### 洞穴回响 · `cave-air`

- 原版事件：`ambient.cave`
- 来源：https://resources.download.minecraft.net/10/1058cf72714c48b154e7883cb9d7ec918e0816b3
- 资源键：`minecraft/sounds/ambient/cave/cave1.ogg`
- SHA-256：`086721797a2ddcf6ba4b75cb9787a5340f10a5f73190f1310e4d80b3c7d29fb7`
- 大小：36376 字节；时长：3.5 秒。

### 凝灰岩破裂 · `tuff-break`

- 原版事件：`block.tuff.break`
- 来源：https://resources.download.minecraft.net/b7/b7b9a8feb18573e4ee4f34f81b72339ce1846050
- 资源键：`minecraft/sounds/block/tuff/break1.ogg`
- SHA-256：`d23b5e9d27a09a11d47ec3d1d64452b3a92dd73bf683a41526dd95cfa593294d`
- 大小：7174 字节；时长：0.347 秒。

### 铜块破裂 · `copper-break`

- 原版事件：`block.copper.break`
- 来源：https://resources.download.minecraft.net/09/0971e38c31ca3d8a73cf0c4e4f8e1181bac82cf7
- 资源键：`minecraft/sounds/block/copper/break1.ogg`
- SHA-256：`0d5542c213e479cfbfd70f61bdf2c89ec0a03add68433058da4d82bfbe0acda8`
- 大小：8648 字节；时长：0.688 秒。

### 方解石破裂 · `calcite-break`

- 原版事件：`block.calcite.break`
- 来源：https://resources.download.minecraft.net/cf/cfd6b4db63ffaec9614d80d56fe2927f8aedab43
- 资源键：`minecraft/sounds/block/calcite/break1.ogg`
- SHA-256：`481d57e03ed530b5eabf4ee32df7baaf89f59aab97cac4bc9480dd789263c467`
- 大小：8267 字节；时长：1.024 秒。

### 远古残骸破裂 · `debris-break`

- 原版事件：`block.ancient_debris.break`
- 来源：https://resources.download.minecraft.net/80/80192b06c08980d15a933ee0aa1c7eba5bd9c110
- 资源键：`minecraft/sounds/block/ancient_debris/break1.ogg`
- SHA-256：`7641be001e386b46599bdf50be1969a2fe3a223ba840f7de9356ff818f237b18`
- 大小：8447 字节；时长：0.503 秒。

## 权利说明

Minecraft 音频资源 © Mojang AB / Microsoft。原始权利保留；不是 CC0、CC-BY 或项目代码许可所覆盖的自由素材。本项目非 Mojang 或 Microsoft 官方产品。来源公开和校验记录不构成额外的许可授予。
