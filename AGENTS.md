# HY300 Remoto

Tauri 2 no Mac: preview + pad + teclado do projetor HY300 via ADB wireless. Identifier `com.gestaobem.hy300-remoto`. Repo público `puppe1990/hy300-remoto`. Vanilla `web/` (no TypeScript; public maps use JSDoc). Precisa do `adb` no PATH.

## Caveats

- Host padrão `192.168.15.4:3268`. Gravado em `host.json` no config dir do app.
- DNS sinkhole da LAN: `scripts/dnssink/` (`install.sh` / `update-hosts.sh` / `uninstall.sh`). Payload no HY300 em `/data/local/dnssink`. Não mexer em `daemon12138`. Testes do builder não falam com o projetor.
- Preview é `adb exec-out screencap` (raw RGBA, sem `-p`) a cada 500 ms, PNG no Mac. Um frame por vez; estoura em 4s. PNG no dispositivo (`-p`) leva 6–8s com vídeo ao vivo e o preview fica preto. `#preview-wrap` é `div` (não `<button>`). Toque no visor é `pointerdown` no wrap — recarregar `img.src` a cada frame cancela `click`. Mapeia com `object-fit: contain` (letterbox ignora) contra a caixa pintada (`tapTargetBox`). Janela 720×980.
- Roda no preview (e scroll de dois dedos) manda `input swipe` vertical: coalesce 50 ms, viagem 120–240 px, duração 200 ms. Letterbox ignora e zera o accum. `deltaX` fica de fora. Lock próprio, separado do screencap. Sem timeout extra no swipe.
- Modo Mouse (sessão, default off): botão **Mouse** no pad; visor deixa de mandar `input tap` e passa `input mouse motionevent MOVE|DOWN|UP` no mesmo `mapTap`. MOVE junta 50 ms e pula pixel repetido. Esc sai do modo e não manda BACK; Voltar do pad sempre BACK. Lock próprio, separado de screencap e swipe. Não grava o modo. Não mexe em `persist.sys.txcz.nfmouse` nem `daemon12138`.
- Trait `AdbDevice` / argv em `src-tauri/src/adb/mod.rs`; spawn+timeout em `adb/run.rs`. Testes não disparam o binário `adb` (só o caso do executável ausente e o timeout com um `sleep` fake).
- Feature `desktop` (default) liga Tauri. CI: `cargo test --lib --no-default-features`. `build.rs` chama `tauri_build` só com `CARGO_FEATURE_DESKTOP`. Doctest de `AdbDevice` não roda em `--lib`; cubra com `FakeAdb`.
- Mapas de tecla, tap, swipe, brilho, energia, lâmpada, home, volume e mouse duplicados em Rust e `web/js/*.mjs` — goldens iguais. Do not merge them.
- Status `ligado` é lâmpada/usuário, não ADB. IR power deixa o SoC no ar com `LegacyGlobalActions`; o pad lê `dumpsys window displays` (`mCurrentFocus`) e mostra `desligado`. Power do pad **não** manda KEYCODE_POWER (abre o desligar do Android; o segundo toque confirma e mata o DNS da casa). Power e Tela on/off escrevem Lcd_en+Lcd_power (0/255) e o LED bicolor do botão de ligar (`red`/`green`: on → verde 255 + vermelho 0; off → vermelho 255 + verde 0, com `chmod 666` e `trigger none`) via `adb shell sh -c`. Ligar também dá tap 640,80 se GlobalActions estiver na frente. Status combina GlobalActions **ou** GPIO 0 (`combinePower`). Não mexer em `daemon12138`.
- Brilho do pad: `persist.vendor.brightness.main` 0–100 passo 5 + `testgamma --brightness` (WB/gamma de `/system/bin/testgammatx.sh`). Não é keyevent. Não mexer em `daemon12138`.
- Home do pad (e KeyH) lança `com.lifetv.app/.CasaActivity` via `am start -n`. KEYCODE_HOME (3) é ignorado pela config TXCZ e pelo QuickShare. Dual `home.mjs`/`home.rs`. Command `send_home`.
- Vol ± do pad (e −/+) usam `cmd media_session volume --stream 3 --show --adj lower|raise`. Slider 0–15 usa `--get` / `--set INDEX`. `input keyevent` 24/25 não mexe no STREAM_MUSIC neste build. Dual `volume.mjs`/`volume.rs`. Commands `send_volume` / `get_volume` / `set_volume`. KEYCODES 24/25 ficam como golden AOSP. Sem fileira ◀◀ áudio ▶▶.
- Áudio do HY300: HAL estéreo 48 kHz/16-bit sobre codec dummy (0 controles de mixer); alto-falante único = mono acústico. `screenrecord` deste build não tem `--audio`; `tinycap` no pcm0c sai mudo (não é loopback). `r_submix` existe e `app_process` como root (`su 0`, uid 0) captura `REMOTE_SUBMIX` (testado 18/12/2026: PCM estéreo com sinal, correlação L/R 0,6). `GET /stream/audio` transmite PCM estéreo s16le 48 kHz (`audio/L16; rate=48000; channels=2`, headers `x-audio-rate`/`x-audio-channels`/`x-audio-format`, `cache-control: no-store`; não-GET = 405; fechar o cliente destrói a captura). `scripts/remoto-web/audio/AudioCapture.java` (fonte) compila para `hy300-audio.jar` via `scripts/remoto-web/audio/build.sh` (`ANDROID_JAR` ou `android-34.jar` do `hy300-remoto-kotlin/.tools`); o servidor empurra o jar para `/data/local/tmp/hy300-audio.jar` a cada conexão e roda `adb exec-out su 0 app_process -Xverify:none -Djava.class.path=... /system/bin AudioCapture` (`-Xverify:none` corta ~1,5 s do boot ART; sem ele a primeira amostra leva ~5–6 s, com ele ~4,5 s). A captura injeta silêncio em tempo real quando o projetor está mudo (mantém o stream vivo e detecta pipe fechado). O stream sai em estéreo cru (sem downmix: o alto-falante do projetor é mono acústico, mas o celular recebe L/R). `SPK_CRL` (LED, brightness 0/255) liga/desliga o amplificador. Volume do dispositivo não entra na captura.
- Ícone: `src-tauri/app-icon.png` → `./node_modules/.bin/tauri icon src-tauri/app-icon.png -o src-tauri/icons`. README mostra `docs/icon.png`. `tauri dev` não recarrega o Dock — reinicie depois de mudar o icns.
- Local: `npm run dev`. Gate: `npm run ci`.
- Remoto web (`scripts/remoto-web/`): `npm run web` sobe HTTP em `0.0.0.0:18770`, serve `web/` e `POST /invoke/<cmd>` (injeta `window.__TAURI__.core.invoke` no `index.html`) usando `CliAdb` sobre o `adb` CLI. O app Android `com.gestaobem.hy300remoto` é um WebView de `http://192.168.15.3:18770/`. No Termux, `phone/start.sh` sobe o servidor em `127.0.0.1:18770` + `watch.sh`; o watcher detecta o controle em primeiro plano, liga o `http_proxy` global, recria a activity uma vez se ela continuar na frente e limpa o proxy quando o usuário sai da tela do controle. `phone/stop.sh` mata watcher+servidor e limpa o proxy; `phone/boot.sh` (sem abrir o app) serve de hook de boot. Porta 18770, screencap raw com timeout 4s, PNG via `zlib` do Node. `POST /invoke/discover_host` acha o HY300 na LAN: tenta o host salvo, depois varre a /24 local na porta 3268 e confirma `ro.product.model=rk3326_sgo` via `CliAdb.deviceModel` antes de gravar `host.json`. `GET /stream/preview` devolve H.264 640×360 contínuo (`screenrecord --output-format=h264 --bit-rate 2000000 --time-limit 175 --size 640x360 -`, reiniciado no fim e morto ao fechar o cliente) com headers `x-frame-width`/`x-frame-height`; `POST /invoke/get_power` devolve `on`/`off` combinando foco e lâmpada. `GET /stream/audio` transmite o áudio do projetor (ver caveat de áudio). Testes usam runner/probe/modelo/spawn de captura fake, nunca `adb` real.

## Code style

- Functions: 4-20 lines. Split if longer.
- Files: under 500 lines. Split by responsibility.
- One thing per function, one responsibility per module (SRP).
- Names: specific and unique. Avoid `data`, `handler`, `Manager`.
  Prefer names that return <5 grep hits in the codebase.
- Types: explicit. No `any`. JS public APIs get JSDoc; Rust public APIs get rustdoc.
- Dual key/tap/swipe/brightness/power/lamp/home/volume/mouse maps are the allowed duplication. Extract anything else.
- Early returns over nested ifs. Max 2 levels of indentation for control flow.
- Exception messages must include the offending value and expected shape.

## Comments

- Keep intent/provenance comments. Don't strip them on refactor.
- Write WHY, not WHAT. Skip `// increment counter` above `i++`.
- Docstrings on public functions: intent + one usage example.
- Reference issue numbers / commit SHAs when a line exists because
  of a specific bug or upstream constraint.

## Tests

- Tests run with a single command: `npm test`
  (`node --test test/*.test.mjs` + `cargo test --manifest-path src-tauri/Cargo.toml --lib --no-default-features --quiet`).
- Every new function gets a test. Bug fixes get a regression test.
- Maps and host: `@faker-js/faker` (JS) and crate `fake` (Rust). Named `FakeAdb` for I/O. Do not talk to the projector.
- Tests must be F.I.R.S.T: fast, independent, repeatable,
  self-validating, timely.

## Dependencies

- Inject dependencies through constructor/parameter, not global/import.
- Wrap the `adb` binary behind `AdbDevice`. `CliAdb` is the CLI; tests use `FakeAdb`.
- Centralize config (hosts, model names, feature flags) — one source of truth. Default host lives in `host.rs` / `host.mjs`.

## Structure

- Follow Tauri 2: `src-tauri/` crate, `web/` frontend, `test/*.test.mjs`.
- `adb/mod.rs` trait+argv+CliAdb+FakeAdb; `adb/run.rs` spawn/timeout; `adb/raw.rs` Android 12 RGBA header → PNG; `keys.rs` / `tap.rs` / `host.rs` / `preview.rs` / `swipe.rs` / `brightness.rs` / `power.rs` / `lamp.rs` / `home.rs` / `volume.rs` / `mouse.rs` duals of `web/js/*.mjs`; `main.rs` Tauri commands + `AdbSession`. Trait `AdbDevice` inclui `lamp_read`/`lamp_write`, `go_home`, `volume_adj`/`volume_get`/`volume_set` e `mouse`. Command `set_lamp` / `toggle_power` / `send_home` / `send_volume` / `get_volume` / `set_volume` / `send_mouse`.
- `scripts/remoto-web/`: `adb-argv` (argv espelhando `adb/mod.rs`), `adb-cli`, `run` (spawn+timeout), `frame` (raw→PNG), `config` (`host.json`), `commands`, `discover` (varredura /24 + TCP 3268 + modelo `rk3326_sgo`), `stream` (`PreviewStream` H.264 via `screenrecord` em loop), `audio` (`AudioStream` PCM via `AudioCapture`/`hy300-audio.jar`), `audio/AudioCapture.java` + `audio/build.sh`, `bridge` (`/invoke`, `discover_host`, `get_power`), `http` (estáticos, `/stream/preview`, `/stream/audio`, proxy, CONNECT), `server`, `start` (CLI), `phone/` (`start.sh`/`stop.sh`/`watch.sh`/`boot.sh`).
- Prefer small focused modules over god files.

## Formatting

- Prettier (`.prettierrc.json`), ESLint, `cargo fmt`. Don't discuss style.
- `npm run ci` = format:check + lint + test.

## Logging

- No observability logger.

## Defensive programming

- Timeout: `SCREENCAP_TIMEOUT` 4s on raw `screencap` only. Do not add retries, circuit breakers, or rate limits. Do not bring back `screencap -p`.
