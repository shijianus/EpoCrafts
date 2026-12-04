# Game artwork

All current game world textures, item icons and entity models are under `minecraft/`, sourced from the pinned Mojang Bedrock Samples commit listed in `minecraft/SOURCES.md` and `minecraft/manifest.json`. Original upstream files are retained byte-for-byte. Browser display derivatives (TGA-to-PNG conversion, documented alpha handling, exact UV portrait extraction and normalized model JSON) are separately marked with processing provenance; these are not substitute artwork.

Original artwork © Mojang AB. The game's MIT code license does not apply to it. See the retained upstream `minecraft/LICENSE.md`. Pixel Perfection and Kenney artwork from v2.0 have been removed.

Procedural UI borders, lighting, movement and rendering code are project code. Original fluid strips are displayed with CSS frame animation. Entity skins are mapped onto the original model geometry and are not replaced by generic icons.

Audio is a separate pinned official Minecraft Java 1.21.4 source set, documented in `minecraft/audio/SOURCES.md` and `minecraft/audio/manifest.json`. It is not claimed to come from the Bedrock artwork commit.
