# Sources and third-party components

## Save decoder

Watchkeeper uses [ooz-wasm 2.0.0](https://www.npmjs.com/package/ooz-wasm/v/2.0.0) by Alexander Drozdov, licensed under GPL-3.0-or-later. See [the license text](LICENSE), [the upstream source at the 2.0.0 version change](https://github.com/SnosMe/ooz-wasm/tree/ebed828) and the underlying [ooz project](https://github.com/powzix/ooz).

The Node viewer imports the npm package. For the Windows build, `desktop/parser/build.cjs` extracts the unmodified WebAssembly payload from that package and embeds it in the generated parser. Watchkeeper supplies the JavaScript host in `desktop/parser/browser.in.js`. The lockfile pins the npm archive. The build also checks the WebAssembly SHA-256 digest.

```text
be3ceea0fc7b4a9ea24715781ea55de9645964a8f2347a1b06c0c859a2eb4bcd
```

The source tree excludes the downloaded package and generated binary payload. To inspect or rebuild the decoder, use the upstream repository with its C++ files, headers and CMake configuration. The upstream build uses Emscripten and CMake. Run these commands from a separate checkout of [ooz-wasm](https://github.com/SnosMe/ooz-wasm).

```text
git checkout ebed828
emcmake cmake -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build
```

The [decoder verification run](https://github.com/DirtNasty1/Watchkeeper/actions/runs/49715287036) reproduced all 92,143 bytes with Emscripten 3.1.48 and upstream commit `ebed82851988add824e092dc4db320c8fa39aaca`. The release workflow repeats that check and includes the corresponding source and rebuild instructions in `ooz-wasm-2.0.0-source.zip`.

## Windows viewer and mod loader

Microsoft .NET Framework, Visual Studio, [WebView2](https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution) and [UE4SS](https://github.com/UE4SS-RE/RE-UE4SS) are external components under their respective terms. The source distribution includes the installer code and build scripts. It excludes compiled installers, Microsoft DLLs, UE4SS binaries, game assets and player files.

The Windows installer and update ZIP include WebView2 SDK files and their notices. Players who need the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) obtain it from Microsoft.

### UE4SS 4.0.0

Setup embeds the original [UE4SS_v4.0.0.zip](https://github.com/UE4SS-RE/RE-UE4SS/releases/download/v4.0.0/UE4SS_v4.0.0.zip) from [UE4SS-RE](https://github.com/UE4SS-RE/RE-UE4SS/releases/tag/v4.0.0), with its [MIT license](https://github.com/UE4SS-RE/RE-UE4SS/blob/v4.0.0/LICENSE) and copyright notice (2022 Narknon). The build and Setup both check SHA-256 `251ad0d1381a241750e036f5918cbf2b5d7ec58ebc608cb2dd09d459d0c81e45`.

For optional game features, Setup keeps existing loaders intact. On a clean installation, the player must opt in before Setup writes the loader, its license (`ue4ss/LICENSE`), settings, UEHelpers and backend metadata. Setup selects Unreal Engine 5.8, enables the object array cache and keeps debug consoles disabled. Credit to dmgvol for the [TLC configuration reference](https://www.nexusmods.com/thelastcaretaker/mods/4). Watchkeeper enables its own selected mods and leaves the shared loader installed after removal.

## Chart and quest references

The chart is rendered by the viewer. Coordinates and route suggestions are approximate. [ports.js](ports.js) lists the specific pages consulted for locations, depths, quest names and steps. Reference sites include [The Last Caretaker Tools](https://thelastcaretakergame.org/guides/map-locations), [TH.GL](https://thelastcaretaker.th.gl/guides/Human%20Seed), [the community wiki](https://thelastcaretaker.wiki.gg/wiki/Seed_Vaults), [Steam Discussions](https://steamcommunity.com/app/1783560/discussions/0/572668060972064913/), [the community story guide](https://thelastcaretaker.ru/en/story/) and [Update 7 news](https://thelastcaretaker.game/news/2026-12-02-the-last-caretaker-update-7-sends-players-across-a-frozen-sea-into-what-humanity-left-behind/). Referenced material retains its own terms.

## Before distributing a compiled build

Keep the license and credit notices. Provide the matching Watchkeeper source and build scripts, including access to the corresponding source for the exact embedded decoder. Verify the upstream revision and keep that source available alongside each download. Check the redistribution terms for the WebView2 SDK files and include all applicable notices. Keep game files and personal data out of every package. Include UE4SS only in Setup, with the complete upstream license. Keep the Windows update ZIP and source ZIP free of loader binaries.
