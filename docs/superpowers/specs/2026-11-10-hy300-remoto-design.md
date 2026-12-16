# HY300 Remoto

Desktop Tauri 2 no Mac que controla o projetor HY300 na LAN via ADB wireless. Preview da tela + pad + teclado.

Data: 2026-11-10  
Pasta: `produtos/hy300-remoto`

## Objetivo

Do Mac, na mesma Wi-Fi, ver a tela do HY300 (~1–2 fps) e mandar D-pad / OK / voltar / home / volume / power, além de toque no preview. Um aparelho só. Testes não falam com o projetor.

## Fora do v1

- Descoberta mDNS / lista de ADB na LAN
- Swipe / arraste
- scrcpy / H.264
- Mandar mídia (DLNA / AirPlay)
- Protocolo Android TV Remote (PIN)
- ADB em Rust puro (sem o CLI `adb`)
- Root, instalar APK, shell livre

## Stack

Cópia do ram-bar / hid-tester:

- Tauri 2, `web/` vanilla (sem TypeScript, sem React)
- Lógica em `src-tauri/src/*.rs` atrás da feature `desktop` (default). Ubuntu CI: `cargo test --lib --no-default-features`
- TDD: `node --test test/*.test.mjs` + `@faker-js/faker`; `cargo test --lib --no-default-features` + crate `fake`
- `npm test` = os dois. `npm run ci` = format:check + lint + test
- UI em português. Identifiers em inglês (`up`, `host`, `keyevent`)
- Bundle `com.gestaobem.hy300-remoto`. Precisa do `adb` no PATH (já está neste Mac)

## Host

- Padrão: `192.168.15.4:3268` (serial ADB wireless do HY300)
- Gravado em JSON `{ "host": "…" }` no diretório de config do app
- Campo na UI para mudar; valor inválido não grava
- Válido: `host:porta` com porta 1–65535, host não vazio (IPv4, hostname, `.local`)
- Erro cita o valor recebido e a forma esperada (`host:porta`)
- Ao abrir: `adb connect {host}` e reconecta se o status cair
- Sem mDNS

## Teclas

Android `input keyevent` (códigos AOSP):

| Pad / teclado Mac             | Código | KeyEvent                                                                                                                                                                                                      |
| ----------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ▲ / ArrowUp                   | 19     | DPAD_UP                                                                                                                                                                                                       |
| ▼ / ArrowDown                 | 20     | DPAD_DOWN                                                                                                                                                                                                     |
| ◀ / ArrowLeft                 | 21     | DPAD_LEFT                                                                                                                                                                                                     |
| ▶ / ArrowRight                | 22     | DPAD_RIGHT                                                                                                                                                                                                    |
| OK / Enter, NumpadEnter       | 23     | DPAD_CENTER                                                                                                                                                                                                   |
| Voltar / Escape               | 4      | BACK                                                                                                                                                                                                          |
| Home / KeyH                   | —      | `am start -n com.lifetv.app/.CasaActivity`. TXCZ settings ignora KEYCODE_HOME (3).                                                                                                                            |
| Vol + / Equal, NumpadAdd      | —      | `cmd media_session volume --stream 3 --show --adj raise`. KEYCODE_VOLUME_UP (24) não mexe no STREAM_MUSIC.                                                                                                    |
| Vol − / Minus, NumpadSubtract | —      | `cmd media_session volume --stream 3 --show --adj lower`. KEYCODE_VOLUME_DOWN (25) não mexe no STREAM_MUSIC.                                                                                                  |
| Slider volume 0–15            | —      | `cmd media_session volume --stream 3 --get` / `--show --set INDEX`. STREAM_MUSIC 0–15.                                                                                                                        |
| Mudo / KeyM                   | 164    | VOLUME_MUTE                                                                                                                                                                                                   |
| Brilho − / Comma              | —      | PQ 0–100, passo −5 (`persist.vendor.brightness.main` + `testgamma`)                                                                                                                                           |
| Brilho + / Period             | —      | PQ 0–100, passo +5                                                                                                                                                                                            |
| Power                         | —      | Toggle Lcd_en+Lcd_power e o LED do botão de ligar (verde no on, vermelho no standby). Se `LegacyGlobalActions` estiver na frente, tap 640,80. Nunca KEYCODE_POWER (confirma o desligar e mata o DNS da casa). |
| Tela off / Tela on            | —      | Lcd_en + Lcd_power 0/255 (`sh -c`) e o mesmo LED do botão de ligar. Tela on também dispensa o diálogo com tap 640,80.                                                                                         |

Outro `event.code` → ignora (não manda keyevent). Mapas duplicados em Rust e `web/js/keys.mjs` com os mesmos goldens. Brilho ± é `web/js/brightness.mjs` + `brightness.rs` (não é keyevent). Tela on/off é `web/js/lamp.mjs` + `lamp.rs` (GPIO, não keyevent). Home é `web/js/home.mjs` + `home.rs` (`am start` Casa, não keyevent). Vol ± é `web/js/volume.mjs` + `volume.rs` (`media_session` STREAM_MUSIC, não keyevent).

## Preview

- `adb -s {host} exec-out screencap` (raw RGBA, sem `-p`) a cada 500 ms; PNG no Mac
- PNG vira `data:image/png;base64,…` no `<img>`
- `screencap -p` no HY300 leva 6–8s com vídeo ao vivo e estoura o timeout de 4s
- Falha de um frame: mantém o último, status vira erro; o loop continua
- Sem preview contínuo tipo scrcpy

## Toque

`pointerdown` (botão primário) no preview mapeia para `input tap X Y` na resolução do frame (fallback 1280×720 se o PNG ainda não chegou). `#preview-wrap` é um `div`; recarregar `img.src` a cada 500 ms cancela o evento `click`.

O `<img>` usa `object-fit: contain` e `pointer-events: none`. Clique na faixa (letterbox) não manda tap. Caixa do mapa: `tapTargetBox` (img pintado, wrap se o img ainda não tem tamanho).

Fórmula: escala = min(elemW/screenW, elemH/screenH); conteúdo centrado; coordenadas no conteúdo × 1/escala; arredonda e satura em `[0, screenW-1]` × `[0, screenH-1]`.

Sem swipe.

## ADB

Trait `AdbDevice`: `connect`, `keyevent`, `tap`, `screencap_png`. Implementação real monta argv do CLI `adb` e executa. Testes usam fake + funções puras de argv (não disparam o binário).

Comandos:

- `adb connect {host}`
- `adb -s {host} shell input keyevent {code}`
- `adb -s {host} shell input tap {x} {y}`
- `adb -s {host} exec-out screencap` (raw RGBA → PNG no Mac)

Erro inclui o argv e o que o processo devolveu.

## UI

Janela empilhada (~720×980, redimensionável; min 520×760):

1. Header: marca HY300 + status (`conectando…` / `ligado` / `desligado` / `sem conexão` / `falhou: …`). `desligado` = diálogo Android de energia (`LegacyGlobalActions`) em foco **ou** Lcd_power GPIO 0. ADB/screencap podem continuar.
2. Preview 16:9 maior, `pointerdown` = toque
3. D-pad + OK
4. Voltar, Home, Power (GPIO + dismiss do diálogo; nunca KEYCODE_POWER)
5. Vol − / Mudo / Vol +
6. Slider STREAM_MUSIC 0–15
7. Brilho − / valor / Brilho +
8. Tela off / Tela on (Lcd_en + Lcd_power; Tela on dispensa GlobalActions)
9. Campo host + botão Salvar
10. Dica: setas · Enter · Esc · H · +/− · M · [ ] · , . · roda no preview

Pele do mockup: fundo `#141110`, pad `#2a2620`, OK `#c45c26`, texto `#f4efe6`. Fonte do sistema. Sem Google Fonts CDN.

Foco na janela: teclado do Mac dispara o mapa. Campo host focado: teclado não manda keyevent (escreve o host).

## Testes

Um comando: `npm test`.

Cobrir: mapa de teclas (pad + `event.code`), host válido/inválido com faker, persistência em arquivo temp, mapeamento de tap (centro, canto, letterbox, saturacão), argv do adb, intervalo 500 ms.

Proibido: `adb` de verdade nos testes da CI.

## Arquivos

```
src-tauri/src/keys.rs      mapa pad/teclado → keycode
src-tauri/src/tap.rs       clique → (x, y)
src-tauri/src/lamp.rs      Tela on/off (Lcd_en / Lcd_power)
src-tauri/src/power.rs     GlobalActions + combine com GPIO
src-tauri/src/host.rs      default, parse, persist
src-tauri/src/adb.rs       trait + argv + CLI
src-tauri/src/preview.rs   intervalo, data URL
src-tauri/src/lib.rs
src-tauri/src/main.rs      commands Tauri (feature desktop)
web/js/keys.mjs            dual do mapa
web/js/tap.mjs             dual do tap
web/js/lamp.mjs            dual da lâmpada
web/js/host.mjs            dual do parse
web/js/app.js              invoke
web/index.html
web/css/remote.css
test/*.test.mjs
```
