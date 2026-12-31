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
- 34종 전부 됨. 단발총은 틱마다 눌렀다 뗀다. 앞의 총은 `RemovePlayerItem`(298)으로 빼앗는다.

## 알아낸 공식 (1/64초 한 틱, 소수점 다섯 자리까지 같음)

- **쏠 때:** 반동 속도(`aimPunchAngleVel`)에 총마다 정해진 값이 더해지고, 화면 튐(`viewPunchAngle`)에 그 0.055배가 더해진다. 연사총은 몇 번째 발인지(`m_flRecoilIndex`)로 정해진 표(씨앗값으로 만든 것, 잰 값을 쓰면 됨), 단발총은 매번 다름: 크기 `recoil magnitude` ± variance, 각도 `recoil angle` ± variance(위가 0).
- **매 틱:** 반동 각도의 크기를 e^(-8dt)배 하고 18dt를 뺀 뒤, 속도의 절반만큼 움직이고, 속도를 e^(-4.5dt)배 하고, 다시 절반 움직인다. 화면 튐은 e^(-18dt)배. 총알은 반동 각도의 `weapon_recoil_scale`(2)배로 나간다.
- **몇 번째 발인지:** 연사 간격의 1.1배가 지나면 10^(-2t)로 줄어든다.
- **퍼짐(GetInaccuracy, 0xd3ff60):** `m_fAccuracyPenalty` + 움직임 + 공중. 쏠 때마다 `inaccuracy fire`/1000이 더해지고 서 있는 값으로 10^(-t/회복 시간)로 돌아온다(회복 시간은 `recovery transition` 발 사이에서 final로 바뀜). 움직임: 속도가 최고 속도의 0.34~0.95배일 때 0~1, 걷기(Shift)가 아니면 그 네제곱근, × `inaccuracy move`. 공중: √|위아래 속도|가 √301.99의 0.25배에서 `jump apex`, 1배에서 `jump initial`, 0 이상 2배 이하. 착지: 떨어진 속도 × `inaccuracy land`. 합은 1까지.

`items.py`가 `items_game.txt`에서 총마다의 값을(`weapons.json`), `all.sh`가 34종 전부를 네 서버로 재고, `table.py`가 발마다의 반동 표를 만든다. 결과가 `kicks.json`: 연사총마다 [위아래, 좌우] 한 발씩(도/초). 단발총은 표가 아니라 크기와 각도의 범위로 매번 뽑는다(잰 범위가 파일 값과 같음).

## 움직임 재기

`moves.h`가 키 순서다. `SRV=<srv> run.sh mv 27101 "weapon_ak47:mv:0,weapon_ak47:mv:1,..."` (29가지에 1분쯤), 비교는 `../duckcompare.mjs`. 디포 731에서 `^csgo/[^/]*\.db$`도 받아야 봇이 들어온다. `probe.so`는 `moves.h`가 있는 이 폴더에서 빌드한다. 소스는 `../../css/movehook.c`(서버 준비는 `../../css/README.md`, `hl2/scripts`도 필요).
