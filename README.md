# HY300 Remoto

<p align="center">
  <img src="docs/icon.png" width="192" height="192" alt="HY300 Remoto">
</p>

Controle do projetor HY300 no Mac: preview da tela (2 fps no Tauri; stream H.264 no app Kotlin), D-pad, teclado e toque via ADB wireless.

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

No celular (Termux, sem o Mac), o servidor roda em `127.0.0.1:18770` e um watcher acompanha a activity em primeiro plano: ao abrir o app pelo ícone ele liga o `http_proxy`, recria a activity uma vez se ela continuar na frente e limpa o proxy ao sair da tela do controle.

```bash
./scripts/remoto-web/phone/start.sh
./scripts/remoto-web/phone/stop.sh
```

`start.sh` precisa de `node` e `adb` no Termux e do app instalado; `stop.sh` limpa o proxy global e para watcher + servidor. `scripts/remoto-web/phone/boot.sh` (sem abrir o app) pode ser chamado no boot do Termux.

`POST /invoke/discover_host` procura o HY300 na LAN sem depender do IP digitado: tenta o host salvo primeiro e, se não for o projetor, varre a /24 local na porta ADB `3268` e confirma `ro.product.model=rk3326_sgo` antes de gravar `host.json`. O app Kotlin (`produtos/hy300-remoto-kotlin`) chama essa descoberta no boot e quando o preview falha.

`GET /stream/preview` transmite H.264 640×360 (`video/h264`, headers `x-frame-width`/`x-frame-height`) contínuo via `screenrecord --output-format=h264 --bit-rate 2000000 --time-limit 175 --size 640x360 -`, reiniciando o `screenrecord` quando ele termina e encerrando o processo quando o cliente fecha a conexão. `POST /invoke/get_power` devolve `on`/`off` combinando foco (`LegacyGlobalActions`) e lâmpada para o app Kotlin atualizar o status sem parar o stream.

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
