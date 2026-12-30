# 진짜 카솟(CS:S) 서버로 재기

카솟 코드는 비공개라 서버를 돌려 잰다. 게임 파일은 저장소에 넣지 않는다.

1. 익명 디포 232330(`cstrike/cstrike_pak_*.vpk`, `hl2/`, `platform/`, `hl2/resource`가 없으면 `DLLInit returned false`), 232336(`bin/linux64`, `cstrike/bin/linux64`, `srcds_linux64`).
2. 사람이 없으면 서버 시간이 멈추고 봇도 못 들어온다. 시험용 사본의 `engine_srv.so`에서만: `CGameServer::SetHibernating`을 바로 돌아가게(0xC3), `SV_Frame`의 접속자 수 검사 `jle`를 nop 6개로, `SV_HasPlayers`를 참으로.
3. `cstrike/cfg/server.cfg`: `sv_cheats 1`, `mp_freezetime 0`, `bot_join_after_player 0`, `bot_quota 2`, `bot_stop 1`, `bot_dont_shoot 1`. 맵 이름의 cfg는 실행되지 않으니 스크립트는 `scripts/vscripts/mapspawn.nut`으로.
4. 봇의 키는 `m_afButtonForced`, 총은 바닥에 만들면 줍는다. 맞은 자리는 `bullet_impact` 이벤트.

`recoil.nut` → `recoil.json`: 총 6종을 서서·앉아서·움직이며·공중에서 쏜 것. `shots`는 [틱, 쏜 뒤 위아래, 좌우, 쏘기 직전 위아래, 좌우, 벌어짐], `after`는 마지막 발 뒤 틱마다의 시점(위로 튀면 음수).

- 탄퍼짐은 스크립트 값 그대로: 벌어짐 = Inaccuracy(자세) + 남은 InaccuracyFire. 남은 것은 틱마다 e^(-0.015 × ln10 / RecoveryTime)배.
- 반동: 디글·AWP·USP는 매번 위로 2도, 글록은 없음. AK와 M4는 첫 발이 자세마다 다르고(AK 위 1.0/0.9/1.5/2.0: 서서/앉아/움직여/공중), 이어 쏠수록 커지다 한계에서 멈추며, 좌우는 이따금 방향이 바뀐다.
