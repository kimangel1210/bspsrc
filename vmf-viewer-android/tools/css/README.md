# CS:S 도구 (2026-12-23 세션)

모두 `tools/css/`에서 실행. Steam 쪽은 `npm i ws https-proxy-agent`(이 폴더 밖, 예: 스크래치패드에서 설치 후 NODE_PATH) 필요,
`NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt`로 실행. CM 서버는 cmp1-iad1, 콘텐츠는 cache1-lax2로 고정(허용 목록).

- `steamlist.mjs`: CS:S 전용 서버(앱 232330) 디포 매니페스트를 받아 `m<depot>.bin`, `k<depot>.json`으로 저장하고 VPK·맵 목록 출력.
- `steamdl.mjs <depot> <outdir> <path>...`: 저장한 매니페스트로 파일 통째로 받기(청크 병렬).
  CS:S 시험 데이터 = cstrike/cstrike_pak_dir.vpk + _000~_012, hl2/hl2_misc_dir + _000~_002, hl2/hl2_textures_dir, hl2/hl2_sound_misc_dir,
  hl2/scripts/surfaceproperties.txt(낱개 파일, 발소리 재질표), platform/platform_misc_dir + _000, cstrike/maps/*.bsp(test_ 제외 18개). 약 1.9GB, 2~3분.
- `steamfind.mjs <app>...`: 앱의 디포마다 hl2_textures 데이터(_000.vpk)가 있는지. 232330·232370·232290·244310 모두 없음.
- `cssload.mjs <map>...`: node에서 loadBsp + VPK로 열기, 빠진 것·엔티티 집계. `CSS_DATA=<받은 폴더>`.
- `cssui.cjs <map> <out.png>`: 실제 UI로 폴더 연결 → 맵 목록에서 열기 → T 선택 → W로 걷기. `CSS_ROOT=<"Counter-Strike Source" 폴더>`.
- `csmove.mjs`: CS 이동 수치(최고 속도 250, 앉기 85, 점프 높이, 시야).
- `cssexport.mjs`: R2용 묶음(export.html과 같은 index v2 형식). `CSS_DATA`, `CSS_OUT`, `HL2_DATA`(설치된 게임의 hl2 VPK 폴더: hl2_textures·hl2_sound_misc. TF2의 hl2로 521개 전부 채워짐, CRC 동일). 작업 파일과 읽지 못한 파일 목록은 `work/`(업로드 안 됨).
- `csshosted.cjs <map> <out.png>`: 공식 맵 목록 → 열기 → T → 걷기(발소리) → 버킷 끊고 다시 열기. `BUCKET=<로컬 버킷 모양 폴더>` 없으면 실제 R2.
- `cssmore.mjs`: 커뮤니티 맵용 추가 묶음(`css/more/`). 공식 맵이 안 쓰는 CS:S·hl2 맵 재료 14,737개 664MB. 무기·캐릭터·UI·시험용 파일과 뷰어가 안 그리는 텍스처(범프 등)는 뺌. `CSS_DATA`, `HL2_DATA`, `CSS_MAIN=<cssexport 결과>`, `CSS_OUT`. 업로드는 `r2upload.mjs <폴더> <계정> spawnpoint --prefix css/more`.
- `cshop.mjs`: CS 점프 규칙(높이 54.7, 속도 제한 1.1배, 점프 피로, 모드 맵에서는 둘 다 없음, 자동 버니합)과 공중 조작·바닥 재질·계단·물. FAIL 없어야 함.
- `filemap.cjs <map.bsp|""> <out.png> [커뮤니티 맵 이름]`: 파일로 연 맵·커뮤니티 맵이 버킷에서 게임 파일을 받는지, 체크포인트·다시 시작·자동 버니합, 서버 끊김. `BUCKET=` 필요.
- `foldermix.cjs <map.bsp>`: 게임 폴더(`CSS=`) 먼저 + 나머지만 버킷, 설정에서 끄면 0MB. `BUCKET=` 필요.
