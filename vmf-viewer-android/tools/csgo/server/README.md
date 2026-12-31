# 글옵(CS:GO) 전용 서버를 여기서 띄우기

2026-12-31에 확인: 익명 디포 **731**(32.7GB: 맵, `pak01`의 모델·재질·소리·효과·대본 전부)과 **740**(실행 파일, 32비트)이 앱 740의 키로 열린다. 예전에는 731이 안 열렸다. 파일은 저장소에 넣지 않는다.

1. 실행 파일: `get.mjs 740 srv '^(srcds_linux|bin/[^/]*\.so(\.\d+)?|csgo/bin/(server|matchmaking_ds)\.so|platform/.*)$'`. `bin/libgcc_s.so.1`은 이름을 바꿔 치운다(시스템 것이 새것). 32비트 `libc6 libstdc++6 libgcc-s1 zlib1g`(:i386)가 필요하다.
2. `get.mjs 731 srv '^(csgo/(maps/ar_monastery\.(bsp|nav|kv)|[^/]*\.(txt|inf|cfg|res)|cfg/.*|scripts/.*)|platform/.*)$'`. `platform_pak01_000~005.vpk`가 다 있어야 한다(없으면 맵을 읽다가 죽음).
3. `get.mjs 731 srv/csgo - '<정규식>'`으로 pak01 안의 필요한 것(재질 .vmt 전부, `models/(weapons|player|error)`, scripts, particles, resource, 소리 대본)만 꺼내고, `mkvpk.py srv/csgo`로 새 `pak01`을 만든다. 서버는 낱개 파일을 거부한다.
4. `LD_LIBRARY_PATH=.:bin ./srcds_linux -game csgo -console -condebug -insecure -norestart -nohltv -nobreakpad +sv_lan 1 +sv_cheats 1 +map ar_monastery`. 기록은 `csgo/console.log`. 맵이 뜨면 `Host state 5`.

총 값은 `csgo/scripts/items/items_game.txt`의 `weapon_*_prefab`에 전부 있다(퍼짐, 회복, 반동 크기와 `recoil seed`, 속도, 관통, 화염 효과 이름). 화면 쪽 코드(`csgo/bin/client_client.so`)도 디포 740에 있고 `dis.py`로 숫자와 함께 읽는다.

## 봇에게 쏘게 하기

`probe.c`(빌드 방법은 첫 줄)를 `LD_PRELOAD`로 끼우면 봇 하나의 버튼을 틱마다 정하고 반동(`aimPunch`), 화면 튐(`viewPunch`), 퍼짐(`m_fAccuracyPenalty`), `m_flRecoilIndex`, 탄창, 다음 발사 시각을 적는다. `SRV=<srv> run.sh <이름> <포트> "weapon_ak47:stand,weapon_ak47:duck"`, `probe.cfg`는 `csgo/cfg/`에. 네 개를 같이 돌리면 136가지가 약 2분.
- 확인: AK-47 30발 반동 무늬, 갈릴·파마스·M4A4·M4A1-S·AUG·SG553 연사가 끝까지 나옴(선 채·앉아·걸으며·공중).
- **아직 안 됨:** 경우가 바뀔 때 앞의 총이 남아 있어 AWP·기관단총·산탄총·기관총이 안 잡힘(총을 먼저 빼앗을 것), 권총은 누르고 있어서 한 발만 나감(`tap`으로).
