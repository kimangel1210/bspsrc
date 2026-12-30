# 진짜 TF2 서버와 비교하기

1. 서버 파일: 익명으로 받는 디포 232250(tf/tf2_misc*.vpk, hl2/*.vpk, platform, tf/maps/ctf_2fort.bsp, tf/cfg, tf/scripts, steam.inf, gameinfo.txt)과 232256(bin/linux64, tf/bin/linux64, srcds_linux64). 약 3GB. `../tfserver.mjs`와 같은 방법. 저장소에는 넣지 않는다.
2. `tf/cfg/server.cfg`: `sv_cheats 1`, `mp_waitingforplayers_cancel 1`. `tf/cfg/ctf_2fort.cfg`: `bot -team blue -class soldier`, `script_execute probe`. (봇이 하나는 있어야 틱이 돈다.)
3. `probe.nut`을 `tf/scripts/vscripts/`에, `SPOT=2100,-1250,2 node compare.mjs gen > .../vscripts/cases.nut`.
4. `LD_LIBRARY_PATH=.:bin/linux64 stdbuf -oL ./srcds_linux64 -game tf -console -insecure -nohltv -norestart -ip 127.0.0.1 +sv_lan 1 +maxplayers 8 +sv_cheats 1 +tf_allow_server_hibernation 0 +host_timescale 20 +map ctf_2fort > log` (40초쯤, 스스로 끝난다)
5. `SPOT=... node compare.mjs <ctf_2fort.bsp> <log> [자세히 볼 번호] [틱 수]`. `ONLY=4,6`은 그것만, `REPEAT=60`은 같은 점프 반복, `EARLY=1`은 로켓이 나간 틱에 움직이는 경우.

기록은 가끔 한 틱 밀린다(서버 안에서 재는 순서가 바뀜). 높이와 거리가 같으면 같은 것이다. 2fort 라운드가 시작되며 봇이 다시 태어난 경우는 버린다.

- `CASES=./cases_sketchy2.mjs`: jump_sketchy2_rc1의 미는 통로(trigger_push 1000). 이 맵은 .nav가 없어 `bot`(puppet)만 되고 로켓은 `EARLY=1`로 비교한다. `PUSH`를 내보내면 맵에 미는 장치를 만든다.
- **라운드가 시작되기 전(상태 3)의 숫자는 믿지 말 것:** 최고 속도가 1이고 폭발에도 안 밀린다. probe.nut이 상태 4까지 기다린다. 순간이동은 봇의 시선을 돌린다.
