# 진짜 카솟(CS:S) 서버로 재기

카솟 코드는 비공개라 서버를 돌려 잰다. 게임 파일은 저장소에 넣지 않는다.

1. 익명 디포 232330(`cstrike/cstrike_pak_*.vpk`, `hl2/`, `platform/`, `hl2/resource`가 없으면 `DLLInit returned false`), 232336(`bin/linux64`, `cstrike/bin/linux64`, `srcds_linux64`).
2. 사람이 없으면 서버 시간이 멈추고 봇도 못 들어온다. 시험용 사본의 `engine_srv.so`에서만: `CGameServer::SetHibernating`을 바로 돌아가게(0xC3), `SV_Frame`의 접속자 수 검사 `jle`를 nop 6개로, `SV_HasPlayers`를 참으로.
3. `cstrike/cfg/server.cfg`: `sv_cheats 1`, `mp_freezetime 0`, `bot_join_after_player 0`, `bot_quota 2`, `bot_stop 1`, `bot_dont_shoot 1`. 맵 이름의 cfg는 실행되지 않으니 스크립트는 `scripts/vscripts/mapspawn.nut`으로.
4. 봇의 키는 `m_afButtonForced`, 총은 바닥에 만들면 줍는다. 맞은 자리는 `bullet_impact` 이벤트.

`recoil.nut` → `recoil.json`: 총 6종을 서서·앉아서·움직이며·공중에서 쏜 것. `shots`는 [틱, 쏜 뒤 위아래, 좌우, 쏘기 직전 위아래, 좌우, 벌어짐], `after`는 마지막 발 뒤 틱마다의 시점(위로 튀면 음수).

- 탄퍼짐은 스크립트 값 그대로: 벌어짐 = Inaccuracy(자세) + 남은 InaccuracyFire. 남은 것은 틱마다 e^(-0.015 × ln10 / RecoveryTime)배.
- 반동: 디글·AWP·USP는 매번 위로 2도, 글록은 없음. AK와 M4는 첫 발이 자세마다 다르고(AK 위 1.0/0.9/1.5/2.0: 서서/앉아/움직여/공중), 이어 쏠수록 커지다 한계에서 멈추며, 좌우는 이따금 방향이 바뀐다.
- 총알은 시점 + 반동의 두 배로 나간다. 빗나감은 반지름이 0에서 벌어짐까지 고른 원 + Spread의 원.
- 움직임: 최고 속도의 34%부터 95%까지 InaccuracyMove가 0에서 1배. 뛰면 InaccuracyJump, 착지하면 InaccuracyLand × 떨어진 속도/302. 공중에서는 세 배(RecoveryTimeCrouch의) 느리게 준다.
- 쏜 수: 놓으면 15로 잘리고 0.4초 뒤부터 두 틱에 하나씩 줄어든다. 좌우가 바뀔 확률: AK 서서 1/9, 앉아 1/10, 움직여 1/8, 공중 1/6, M4 1/8.
- 조준경: 40, 10도, 0.1초에 걸쳐. 쏘면 풀리고 1.5초 뒤 0.05초에 다시.

스크립트: `recoil.nut` 반동, `times.nut` 시간, `spread.nut` 탄퍼짐, `flips.nut` 좌우, `more.nut` 나머지. `gunpack.mjs` 꾸러미, `gunrules.mjs` 우리 것과 비교.
- 관통(`pierce.nut`): 힘 AK 39, M4 35, AWP 45, 디글 30, 글록 21, USP 15. 뚫는 두께 = 힘 × (콘크리트 0.4, 모래·흙 0.5, 나무 1, 금속 0.5, 양쪽이 다 나무면 2, 다 금속이면 1). 한 벽을 지나면 쓴 만큼 힘이 준다. 벽 수: AWP 3, 소총·디글 2, 글록·USP 1. 반대쪽은 24유닛씩 가 보며 찾는다. 맞은 자리 이벤트는 들어간 쪽에만 온다.
- 버리기(`drop.nut`+`drop.gdb`): gdb로 `CCSPlayer::CSWeaponDrop(총, 1, 1)`을 부른다. **시점을 몇 초 고정해 몸이 따라온 뒤에** 버리게 할 것(안 그러면 총이 엉뚱한 쪽에서 나온다). 포트 27051~27056마다 다른 총과 각도. 값은 HANDOFF.md의 v1.19.1-1. 0.765초 뒤부터 주울 수 있고, 줍기는 총의 상자를 옆으로 36 넓힌 것에 닿으면.
- 나머지 18종: `all.nut`(포트 27051~27053에 나눠 반동과 시간), `flips2.nut`(좌우), `extra.nut`(파마스 점사, 산탄, 탄약 cvar), `pierce2.nut`(P228 25, P90 30, 산탄 0, UMP 15). `run2.sh`는 `+exec x<포트>`만 다른 `run.sh`. 맵 이름은 de_dust2.
- 수류탄: `grenades.nut`(포트 27051 고폭, 27052 섬광, 27053 연막: 궤적, 터지는 때, 섬광의 길이), `hehurt.nut`(거리별 피해, `mp_friendlyfire 1`), `grenadehands.nut`(손을 놓은 뒤 언제 나가고 무엇으로 바뀌는지). 폭발·연막의 모습은 재지 않고 공개 SDK에서 옮김.
