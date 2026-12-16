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

This identifies the upstream version change. A byte-for-byte reproduction of the npm binary with a particular Emscripten version has not been verified.

## Windows viewer and mod loader

Microsoft .NET Framework, Visual Studio, [WebView2](https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution) and [UE4SS](https://github.com/UE4SS-RE/RE-UE4SS) are external components under their respective terms. No installer, Microsoft DLLs, UE4SS binaries, game assets or player files accompany this source distribution.

## Chart and quest references

The chart is rendered by the viewer. Coordinates and route suggestions are approximate. [ports.js](ports.js) lists the specific pages consulted for locations, depths, quest names and steps. Reference sites include [The Last Caretaker Tools](https://thelastcaretakergame.org/guides/map-locations), [TH.GL](https://thelastcaretaker.th.gl/guides/Human%20Seed), [the community wiki](https://thelastcaretaker.wiki.gg/wiki/Seed_Vaults), [Steam Discussions](https://steamcommunity.com/app/1783560/discussions/0/572668060972064913/), [the community story guide](https://thelastcaretaker.ru/en/story/) and [Update 7 news](https://thelastcaretaker.game/news/2026-12-02-the-last-caretaker-update-7-sends-players-across-a-frozen-sea-into-what-humanity-left-behind/). Referenced material retains its own terms.

## Before distributing a compiled build

Keep the license and credit notices. Provide the matching Watchkeeper source and build scripts, including access to the corresponding source for the exact embedded decoder. Verify the upstream revision and keep that source available alongside each download. Check the redistribution terms for the WebView2 SDK files and include all applicable notices. Keep game files, third-party loaders and personal data out of the package.
