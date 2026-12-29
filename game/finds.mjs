// Hand-drawn expedition finds are separate from the licensed source manifest.
export const finds = Object.freeze({
 swamp:'睡莲沼泽',poison_pot:'剧毒陶罐',glow_berries:'发光浆果',pointed_dripstone:'滴水石锥',
 flowering_azalea:'盛开的杜鹃花丛',resonant_amethyst:'共鸣紫水晶'
});
export const findTexture=kind=>Object.hasOwn(finds,kind)?`/assets/finds/${kind}.svg`:null;
export const findNotes=Object.freeze({
 swamp:'浅层雾沼的睡莲可清除全部中毒和灼烧，同时掉落两根木棍。',
 poison_pot:'雾沼和遗迹里藏着毒罐。破罐时损失一把随机镐，随后两次开采各额外损失一把。多罐叠加，睡莲解毒。',
 glow_berries:'繁茂洞穴的浆果会照出邻近八格的爆炸和陷阱风险，只有采到它的矿工能看见。',
 pointed_dripstone:'溶洞中的石锥会多消耗一次镐的耐久，裂缝中藏着两枚铁锭。',
 flowering_azalea:'雾沼和繁茂洞穴的杜鹃花根下藏着两至四根木棍和一支火把。',
 resonant_amethyst:'在晶洞挖到一枚共鸣紫水晶，整座晶洞中正在生长的晶簇就会成熟，所有人都可以采收。'
});
