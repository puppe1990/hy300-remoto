# Casa completa no segundo HY300

Data: 2026-11-27  
Pasta: `produtos/hy300-remoto`  
Status: approved (bundle puxado do #1 vivo)  
Fonte: HY300 #1 `192.168.15.4:3268` serial `CCF3059164E0`

Levar a Casa que está na parede do primeiro projetor para um segundo HY300 da mesma revisão, sem clonar MAC, keystone nem `daemon12138`.

## Objetivo

No segundo aparelho, depois do apply: HOME `com.lifetv.app/.CasaActivity`, OpenFlix `0.3.0-hy300` com o `house.json` do #1, SmartTube 32.71 no dock, dnssink, bootanimation OpenFlix, HAL de áudio em ganho 1.0, `nfmouse=0`, locale pt-BR / America/Sao_Paulo, bloat TXCZ desligado. Identidade `hy300-2` / `HY300-2` / `QuickShare_hy300-2` para mDNS, BT e AirPlay não brigarem com o #1 (`hy300-1` / `HY300-1` / `QuickShare_hy300-1`). IR `ff200010.pwm` mudo só no #2 (`chmod 000` pelo nome, overlay `ir-mute.rc`).

## Fora deste ciclo

- `dd` de eMMC / userdata inteiro
- MAC, `ro.serialno`, keystone/TOF, Wi-Fi PSK (o #2 entra na Puppe sozinho)
- Mexer em `daemon12138`
- Remontar `super.img`
- Apontar o DNS do Mac para o #2
- Rebuild do OpenFlix a partir do git (`casa.mjs` no repo ainda aponta YouTube TV)
- Dual-host no pad do hy300-remoto (um host por vez até pedido)

## Por que bundle do #1

O overlay scratch do #1 tem só três arquivos. Os APKs vivos (`/data/app/…/base.apk`) são a Casa real, inclusive dock SmartTube. `/tmp/hy300-apk-overlay` no Mac já sumiu. Rebuild pelo git reverteria o dock.

## Arquitetura

```
HY300 #1  --adb pull-->  ~/.local/share/hy300-casa/  --adb push-->  HY300 #2
                              (0600 house.json)
```

Três peças neste repo:

1. `scripts/casa/plan.mjs` — gates (serial do #1, fingerprint, lista de pacotes). Testes sem ADB.
2. `scripts/casa/pull.sh` — puxa do #1 (default `192.168.15.4:3268`).
3. `scripts/casa/apply.sh` — aplica em `HY300_ADB_HOST` obrigatório. Recusa serial `CCF3059164E0` sem `--force`.
4. `scripts/casa/identity.sh` — `HY300_CASA_UNIT=1|2`. Unidade 1 só no serial do #1; unidade 2 recusa esse serial. Muda hostname/BT/AirPlay; IR mudo só na 2.

Payload fora do git: `HY300_CASA_BUNDLE` (default `~/.local/share/hy300-casa`). `house.json` nunca entra no repo.

## Bundle

| Caminho no staging                       | Origem no #1                                                          |
| ---------------------------------------- | --------------------------------------------------------------------- |
| `fingerprint.txt`                        | `ro.build.fingerprint`                                                |
| `overlay/dnssink.rc`                     | `/mnt/scratch/overlay/system/upper/etc/init/dnssink.rc`               |
| `overlay/bootanimation.zip`              | `/mnt/scratch/overlay/system/upper/media/bootanimation.zip`           |
| `overlay/audio.primary.rk30board.so`     | `/mnt/scratch/overlay/vendor/upper/lib/hw/audio.primary.rk30board.so` |
| `dnssink/{start.sh,hosts,whitelist.txt}` | `/data/local/dnssink/` (sem pid/log)                                  |
| `apks/openflix.apk`                      | `pm path com.lifetv.app`                                              |
| `apks/smarttube.apk`                     | `pm path org.smarttube.stable`                                        |
| `secrets/house.json`                     | `/data/data/com.lifetv.app/files/house.json` mode 0600                |

Fingerprint esperado: `Google/rk3326_sgo/rk3326_sgo:12/SQ3A.220705.003.A1/eng.20251216.094246:userdebug/release-keys`.

## Apply no #2

Sempre `adb -s "$HY300_ADB_HOST"`. Sem `adb kill-server`. Sem KEYCODE_POWER.

1. Ler serial e fingerprint. Recusar #1. Se fingerprint ≠ esperado, seguir o resto e **não** empurrar o `.so` de áudio.
2. `adb root` + `adb remount` (scratch overlay, não super).
3. Overlay + payload dnssink; `setsid start.sh` como no `scripts/dnssink/install.sh`.
4. Persist: `nfmouse=0`, locale, timezone, screensaver off, stay-on.
5. `pm disable-user` em `txbox`, `txcz.test`, `sszztxr.app`, `oott`, `oranth.accessibility`, `rockchip.devicetest`. `pm uninstall` de `com.rockchip.itvbox` se existir.
6. `adb install -r --streaming --no-incremental` dos dois APKs. Restaurar `house.json` 0600 no uid novo. `cmd package set-home-activity com.lifetv.app/.CasaActivity`.
7. Identidade unidade 2: `persist.sys.hostname=hy300-2`, BT `HY300-2`, AirPlay `QuickShare_hy300-2`, IR mudo (`/data/local/ir-mute.sh` + overlay `ir-mute.rc`).
8. Se o áudio foi empurrado: `stop audioserver` / `stop vendor.audio-hal` / start ambos.
9. `am restart`. Esperar o ADB voltar (~18 s). Não `kill-server`.

## Verificação

- `getprop persist.sys.hostname` → `hy300-2`
- `settings get secure bluetooth_name` → `HY300-2`
- AnDisplay `device_name` → `QuickShare_hy300-2`
- `/dev/input/event*` do `ff200010.pwm` em mode `000`
- `cmd package query-activities` HOME inclui `CasaActivity` como default
- `pm path com.lifetv.app` e `org.smarttube.stable`
- `ls -l /data/data/com.lifetv.app/files/house.json` 0600
- `getprop persist.sys.txcz.nfmouse` → `0`
- `dig @<ip-do-#2> doubleclick.net` → `0.0.0.0` depois do dnssink subir
- Áudio: só conferir MD5 do `.so` se o fingerprint bateu

## Limites

Conta XC no `house.json` tem 2 slots. Dois projetores + Mac brigam. O #2 precisa estar no ADB (`IP:3268`) na mesma LAN. O apply não configura Wi-Fi.
