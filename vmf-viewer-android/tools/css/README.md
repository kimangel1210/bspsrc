# CS:S 도구 (2026-12-23 세션)

모두 `tools/css/`에서 실행. Steam 쪽은 `npm i ws https-proxy-agent`(이 폴더 밖, 예: 스크래치패드에서 설치 후 NODE_PATH) 필요,
`NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt`로 실행. CM 서버는 cmp1-iad1, 콘텐츠는 cache1-lax2로 고정(허용 목록).

- `steamlist.mjs`: CS:S 전용 서버(앱 232330) 디포 매니페스트를 받아 `m<depot>.bin`, `k<depot>.json`으로 저장하고 VPK·맵 목록 출력.
- `steamdl.mjs <depot> <outdir> <path>...`: 저장한 매니페스트로 파일 통째로 받기(청크 병렬).
  CS:S 시험 데이터 = cstrike/cstrike_pak_dir.vpk + _000~_012, hl2/hl2_misc_dir + _000~_002, hl2/hl2_textures_dir, hl2/hl2_sound_misc_dir,
  platform/platform_misc_dir + _000, cstrike/maps/*.bsp(test_ 제외 18개). 약 1.9GB, 2~3분.
- `steamfind.mjs <app>...`: 앱의 디포마다 hl2_textures 데이터(_000.vpk)가 있는지. 232330·232370·232290·244310 모두 없음.
- `cssload.mjs <map>...`: node에서 loadBsp + VPK로 열기, 빠진 것·엔티티 집계. `CSS_DATA=<받은 폴더>`.
- `cssui.cjs <map> <out.png>`: 실제 UI로 폴더 연결 → 맵 목록에서 열기 → T 선택 → W로 걷기. `CSS_ROOT=<"Counter-Strike Source" 폴더>`.
- `csmove.mjs`: CS 이동 수치(최고 속도 250, 앉기 85, 점프 높이, 시야).
- `cssexport.mjs`: R2용 묶음(export.html과 같은 index v2 형식). `CSS_DATA`, `CSS_OUT`. 읽지 못한 파일 목록은 `unreadable.txt`.
- `tf2fill.mjs`: unreadable.txt 중 이미 TF2 R2 묶음에 있는 파일 수(677 중 156).
