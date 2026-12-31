# 회귀 테스트 스크립트

게임 데이터(BSP, VPK)는 이 저장소에 없다. 사용자에게 받거나 비공개 저장소 `kimangel1210/vpkindex`에서 가져온다.
`W`는 `assets/web` 폴더, Playwright는 컨테이너에 설치된 것을 그대로 쓴다.

| 스크립트 | 확인하는 것 | 실행 | 기대값(v1.6.1) |
|---|---|---|---|
| `movetest.mjs` | 이동 공식 숫자(브라우저 없이 node만) | `node movetest.mjs` | 50° 경사 2초에 약 953 미끄러져 내려감(예전 -21은 경사로 버그), 속도 240, 점프 약 51(+1은 시험이 내려놓는 높이), 2단 점프 약 98, 16 계단 오름/24 못 오름, 뒤로 216, 느린 입력 20으로 전진, 빠른 착지는 240으로 (HANDOFF 참고) |
| `tfcheck.mjs` | TF2 이동을 공개 게임 코드에서 손으로 계산한 값과 비교(점프, 2단 점프, 공중 조작, 바닥 재질, 계단, 물) | `node tfcheck.mjs` | 마지막 줄 `all ok` |
| `tfwalk.mjs` | 공식 맵을 R2에서 받아 무작위로 뛰어다니기 | `node tfwalk.mjs [movement.js] cp_dustbowl ctf_2fort …` | nan 0, stuckTicks 0. cp_dustbowl은 마지막 거점 구덩이에 떨어질 수 있음, cp_granary는 스폰 2개가 원래 끼임(엔티티를 안 돌려서) |
| `ramptest.mjs` | 경사로 버그: 20~70° 경사로에 여러 속도·각도로 날아들어 미끄러지다 갑자기 멈추는 횟수(게임 데이터 불필요) | `node ramptest.mjs` | `{"walkable":0,"surf":0,"runs":858}`, 종료 코드 0 (v1.9.0 코드는 376번 멈춤) |
| `surftest.mjs` | 실제 서프 맵의 가장 긴 경사로 60개를 양방향으로 서핑(공기 가속 150) | `node surftest.mjs surf_utopia_v3.bsp` | runs 98, dead stops 4(전부 경사로 끝 벽에 부딪힌 것), 거리 약 104000 (이전 코드 14번 멈춤, 약 85000) |
| `surfsteptest.js` | 재질별 발소리: TF2 폴더 연결 → 맵에서 재질마다 한 곳에 서서 걷고 점프, 재생된 소리 목록 | `node surfsteptest.js $W pl_badwater.bsp 폴더` (`폴더/tf`에 tf2_misc_dir·000·017·맵 재질 VPK, tf2_sound_misc_dir·007, `폴더/hl2`에 hl2_misc_dir·000, hl2_sound_misc_dir·002) | `dirt @dirt step:dirt:dirt1.wav …`, `prop:metal @metal step:metal:metal1.wav …`, 오류 0 (WebGL 성능 경고는 무시) |
| `footsteptest.js` | 소리 VPK만 연결(스크립트 없음, 흙 소리로 대체) 후 예제 맵에서 걸을 때 발소리 재생 | `node footsteptest.js $W hl2_sound_misc_dir.vpk hl2_sound_misc_002.vpk` (TF2 소리는 `tf2_sound_misc_dir.vpk` + `_007`) | 4초 걷기에 8~9번 재생, 오류 0 |
| `maplisttest.js` | 타이틀 맵 목록: 폴더 연결 → 목록·검색 → 열기 → 새로고침 후 저장된 맵 열기, 기억 여부 묻기 | `node maplisttest.js $W 가짜TF2폴더` (`tf/maps`, `tf/download/maps`에 `tools/sample.vmfz`를 `.bsp` 이름으로 복사, `tf/tf2_misc_dir.vpk` 더미 파일) | 목록 3개, (기억하기를 누른 뒤) 새로고침 후 연 맵만 열림, 오류 0 |
| `hostedtest.js` | R2 공식 맵(hosted.js): `?hosted=`를 로컬 export 결과로 돌려(Range 요청 지원 서버) 공식 맵 목록, 맵 열기, 빠진 파일 수, 요청 수, 최근 카드 | `node hostedtest.js $W <export 결과 폴더> [맵] [스크린샷.png]` | 목록 4개(시범), 빠진 모델·재질·텍스처 0, 오류 0. 묶음(v2) badwater 요청 182회·2fort 78회(낱개 v1은 1700여 회) |
| `packexport.mjs` | 낱개 파일(v1) export 결과를 묶음(v2: packs/ + 새 index)으로 변환. 옛 index는 index.v1.json.gz로 남김 | `node packexport.mjs <export 결과 폴더>` | 4개 맵 → 묶음 3개(96·96·56MB) |
| `r2upload.mjs` | export 결과를 R2에 올림(Cloudflare REST API, 파일 → 맵 → index 순, work/ 제외) | `CF_API_TOKEN=… node r2upload.mjs <export 결과 폴더> <계정 ID> spawnpoint [--only c\|maps\|index] [--dry]` | 실패 0. 클라우드 세션에서는 프록시가 토큰을 넣으므로 CF_API_TOKEN 불필요 |
| `hostedsteptest.cjs` | 공식 맵 발소리(index.steps): 가짜 버킷(테스트 맵 + 묶음 속 dirt1~4.wav)으로 TF2 연결 없이 맵을 열고 걸음. `APP=1`이면 앱 흉내(https 8443, `TLS=` 인증서 폴더)로 한 번 걸은 뒤 버킷을 끊고 다시 걸음 | `[APP=1 TLS=dir] node hostedsteptest.cjs $W gmod_tooltextures.bsp` | 웹 steps 3 안팎(고치기 전 0), 앱 keptSteps 4, offline steps 3 안팎, 오류 0 |
| `keeptest.cjs` | 앱 저장(hosted.js): 가짜 묶음(파일 N개)을 Range로 받아 IndexedDB에 저장한 뒤 네트워크를 끊고 다시 읽음. 실제 R2 불필요 | `[N=3000] node keeptest.cjs $W` | first fail 0, offline have = N, fail 0, 요청 0, recBuf = recLen(파일마다 제 크기만 저장) |
| `storetest.js` | 저장(v1.6.6, v1.11.13부터 묻지 않고 기본 켬): 옛 `tf2-content` 자동 삭제, 폴더 연결 시 질문 없음·바로 저장, 새로고침 후 폴더 없이 텍스처, 설정에서 끄면 저장 안 함, 저장된 데이터 지우기 | `node storetest.js $W 가짜TF2폴더` (`tf/maps/*.bsp`에 테스트 BSP, `tf/tf2_misc_dir.vpk`에 그 맵의 vmt·vtf, `tf/tf2_sound_misc_dir.vpk`에 dirt1~4.wav. bspsrc-decompiler 테스트 리소스의 `gmod_tooltextures.bsp`로 만들 수 있다) | noQuestion true, 저장된 콘텐츠 있음, 폴더 연결 때와 같은 텍스처 수, 끄면 gammaKeptWhenOff false, 지운 뒤 0 MB, 오류 0 |
| `css/standpack.mjs` | 분신 묶음 만들기 | 파일 머리 | |
| `animtest.mjs` | 모델 애니메이션: 뼈대 계산(rest 자세 = 항등), 셔터 문 시퀀스 | `node animtest.mjs VPK폴더` (`tf2_misc_dir.vpk` + `tf2_misc_007.vpk`) | 뼈대 13, idle 1f/open 10f/close 10f, 오차 0, idle 크기 192x58x128 |
| `settingstest.js` | Esc 설정 창, 시야각, 설정 저장, 속도계(P) | `node settingstest.js $W 출력폴더` | tools/sample.vmfz(jump_sketchy2)로 돌아서 게임 데이터 불필요. FOV 75 → 세로 59.84, 오류 0 |
| `tfmove.js` | 병과 선택 창 스크린샷, 팀 벽, 수영 | `node tfmove.js $W ctf_2fort.bsp 출력폴더` | 팀 벽 8개 상대 팀만 막음, 물에서 가라앉고 점프로 떠오름 |
| `doorwalk.js` | 2fort 문틀 프롭 통과 | `node doorwalk.js $W ctf_2fort.bsp VPK폴더` | 22/24 (실패 2개는 정상, HANDOFF 참고) |
| `dispwalk.js` | 디스플레이스먼트 지형 착지 | `node dispwalk.js $W pl_borneo.bsp 스크린샷.png` | 40/40 |
| `tabtest.js` | Tab 정보 창 | `node tabtest.js $W 스크린샷.png ctf_2fort.bsp` | 창이 열리고, 손을 떼면 닫힘 |

헤드리스 Chromium은 느려서 게임 시간이 실제 시간보다 느리게 간다. 걷기 테스트는 키를 넉넉히 누른다.

- `leaktest.cjs`: 한 페이지에서 맵을 차례로 바꿀 때 이전 맵의 텍스처가 남는지 본다. `CACHE=<폴더> node tools/leaktest.cjs assets/web koth_viaduct,cp_badlands,koth_viaduct,cp_badlands` → `fromEarlierMaps`가 3 이하이고 늘지 않으면 정상(약 40초).

- `marktest.cjs`: 스폰 둘레의 벽(또는 모델 이름의 일부, `@func_breakable`처럼 엔티티 종류)을 근접 무기로 때리고 자국·소리·밀린 거리를 적는다. `OVER=<폴더>`면 아직 안 올린 `marks.bin.gz`를 쓴다.

- `csgo/gomove.mjs`, `csgo/exposuretest.mjs`: 글옵의 걷기와 자동 노출 규칙을 숫자로 확인한다(인자 없음).
