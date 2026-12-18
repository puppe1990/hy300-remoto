# HY300 Remoto

<p align="center">
  <img src="docs/icon.png" width="192" height="192" alt="HY300 Remoto">
</p>

Controle do projetor HY300 no Mac: preview da tela (2 fps), D-pad, teclado e toque via ADB wireless.

[![CI](https://github.com/puppe1990/hy300-remoto/actions/workflows/ci.yml/badge.svg)](https://github.com/puppe1990/hy300-remoto/actions/workflows/ci.yml)

```bash
cd produtos/hy300-remoto
npm install
npm test
npm run ci
npm run dev
```

`adb` precisa estar no PATH. Host padrão `192.168.15.4:3268`. Spec: `docs/superpowers/specs/2026-11-10-hy300-remoto-design.md`.

### Remoto web e celular

`npm run web` serve `web/` em `0.0.0.0:18770` com `POST /invoke/<cmd>` (o mesmo contrato do `invoke` do Tauri, via `adb` do PATH). É o que o app Android `com.gestaobem.hy300remoto` abre em `http://192.168.15.3:18770/`.

No celular (Termux, sem o Mac), o servidor roda em `127.0.0.1:18770` e o WebView chega nele pelo proxy global + recriação da activity:

```bash
./scripts/remoto-web/phone/start.sh
./scripts/remoto-web/phone/stop.sh
```

`start.sh` precisa de `node` e `adb` no Termux e do app instalado; `stop.sh` limpa o proxy global e para o servidor.

DNS sinkhole da LAN Puppe (dnsmasq de fábrica no HY300): spec `docs/superpowers/specs/2026-11-10-hy300-dnssink-design.md`.

```bash
./scripts/dnssink/install.sh
./scripts/dnssink/configure-mac-dns.sh   # Wi-Fi → 192.168.15.4 e 1.1.1.1
./scripts/dnssink/update-hosts.sh
./scripts/dnssink/uninstall.sh
```

```
Mac window (web/)
  preview 2 fps ──invoke──► AdbSession (main.rs)
  D-pad / teclado / brilho     │
                               ▼
                         CliAdb : AdbDevice
                               │
                      adb -s host:3268
                               ▼
                    HY300 1280×720 (input / screencap)
```
