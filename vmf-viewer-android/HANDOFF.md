# 인수인계 노트 (Source 맵 뷰어)

다음 작업자가 처음 볼 문서. 여기까지 작업하며 알게 된 것들을 정리했다.

> **반드시 지킬 것: 사용자에게 하는 모든 설명과 보고는 한국어로 쓴다.** 작업 중간의 짧은 안내, 결과 보고, 질문까지 전부. 영어로 쓰면 사용자가 다시 한국어로 써 달라고 해야 한다(2026-12-15 세션에서 여러 번 그랬다).

> **방향: 원작 위주로 따라간다.** 요청이 원작에서 벗어나면 만들기 전에 사용자에게 방향을 물어본다. 자세한 규칙은 저장소 맨 위의 `CLAUDE.md`.

## 다음 세션 시작점 (2026-12-26) — 먼저 읽을 것
**하는 일은 둘뿐(사용자, 2026-12-26: "마지막 배포 버전에서 딱 2가지만 하자. Hdr 적용 후 기존조명 지우기, 맵 압축방법 퀄리티에 손안대고 더 찾아보기. 요철 어쩌고는 잊어버려").** **v1.17.7로 배포하고 새 맵도 R2에 올림(2026-12-26).** 사용자가 시험해 보고 괜찮다고 함. **APK 1.17.7(versionCode 37) 만들어 보냄**(`claude/android`): 타이틀의 "지금 적용" 버튼(`/app/apply` → `recreate()`, `MainActivity.SHELL` 2. `appsite.mjs`의 SHELL은 1 그대로라 옛 앱도 계속 갱신됨). 사이트 v1.17.7-1로 버튼과 새 APK도 나감. 다음 APK는 38. **옛 파일 347개(14.1GB)를 R2에서 지움(사용자 허락): 22.1 → 7.95GB.** `.bsp.gz`·`.bsp.zst`, 2세대 전 묶음, `index.json.gz`, 이전 목록 사본이 없으니 옛 버전으로 되돌릴 수 없고, 아래 기록에 나오는 그 파일들도 이제 없다. `.s.zst`에는 일반 조명과 요철용 조명이 없다: 필요하면 게임에서 다시 뽑을 것(팀포 export 32분, 글옵은 사용자 zip).
1. **HDR(기본으로 켬, 비교용 `?nohdr`, `?nobloom`).** 팀포·카스에서 덩어리 53·58·51·55·54와 `sp_hdr_*.vhv`, 노출은 exposure.js(맵의 env_tonemap_controller 값. badwater 0.7~1.1), 1.6배와 눌러 주는 곡선은 끔, 번짐은 bloom.js(게임의 컴파일된 셰이더를 읽어 확인한 식: `tfserver.mjs`로 `shaders/fxc/*.vcs`를 받으면 된다. 흐리게 하는 간격만 기억한 값). HDR 조명이 없는 맵(팀포 1개, 카스 18개 중 12개)은 예전 방식. 안 한 것: HDR 하늘 그림, 원작 사진과 대조.
2. **맵 압축(보이는 것은 같음).** `tools/slimmap.mjs`(팀포의 LZMA도 읽음, 게임 파일은 받아 둔 index3.json.gz로) + `arrange.js`: HDR이 있으면 일반 조명을 빼고, 벽 조명은 읽는 한 장만(요철용 3장과 켜고 끄는 조명은 0으로) 남겨 위 점과의 차이로, 정점은 항목별로, 삼각형 번호는 앞과의 차이로, 압축 안 된 그림은 이웃 점과의 차이로, wav는 FLAC(flac.js). 맵마다 열어서 전부 대조한다. cp_snowplow 127 → 36.5MB, 아누비스 35.8 → 28.0. DXT 텍스처는 여러 배열을 재 봤고 지금 것이 한계. 캐시는 텍스처가 대부분이라 거의 안 줄어 100MB를 넘는다. **새 배열은 새 사이트만 읽는다: 사이트를 먼저 배포하고 맵을 올릴 것. `.bsp.gz` 원본은 옛 앱이 쓰고 뺀 조명도 거기에만 있으니 지우기 전에 물을 것.**
   **다 만들었음(2026-12-26, 올리기 전, 이 컨테이너의 scratchpad `r2/up/{.,css,csgo}`: 없어지면 `tools/slimmap.mjs` 19단계 + `tools/csgo/smaller.mjs`로 다시, 한 시간 10분쯤):** 팀포 242개 10,020 → 4,773MB, 카스 18개 102 → 38, 글옵 32개 707 → 589. 전부 대조함. 가장 큰 것: 캐시 131MB, pl_embargo 87. R2는 지금 16.99GB, 다 올리고 안 쓰는 것을 지우면 약 8.1GB. 글옵 7개는 이미 있는 `.s.zst`를 덮어쓰니 사이트를 먼저 배포할 것.
3. **순서(2026-12-26, 사용자와 이야기함):** 사이트 배포 → 새 맵 올리기 → 열리는지 확인 → 새 APK(versionCode 37) → 옛 파일 지우기. 앱은 아직 사용자만 써서 새 APK로 바꾼 뒤에는 옛 앱을 걱정할 것이 없다. 지울 때는 새 목록이 가리키지 않는 것만 골라 보여 주고 허락받을 것. 각 단계도 허락받을 것.

**하는 일: 프레임 최적화(2026-12-27, 사용자: 오버패스 트럭 자리 눈 (-2062.62, 889.58, 923.90) 각도 (36.45, -78.23)에서 85fps, 원본은 300). v1.17.8로 배포함. 사용자가 `?gpu` 화면을 찍어 줄 것.** 보이는 것은 같음(`tools/bench/same.cjs`로 대조, 다른 점 0.15% 이하).
- 물이 있는 맵은 물이 안 보여도 맵을 두 번 그렸다(굴절용 사본) → 그린 화면(CC.rt)의 색과 깊이를 물이 바로 읽음(`settle`, `depthBack`), 물 상자가 화면 밖이면 건너뜀.
- 안티앨리어싱: 캔버스에서는 끄고 CC.rt에서만(두 겹이었다). three가 렌더마다 하던 해상(resolve)을 한 프레임에 한두 번만.
- 그리는 순서: 거리 1.4배 단계 → 셰이더 → 재질. 셰이더 바꾸기 549 → 56번. 행렬 갱신은 한 프레임에 한 번.
- 그림자 읽기 9 → 4번(값은 같음), `textureLod`라 분기에서 건너뛸 수 있음.
- 이 컨테이너에서 오버패스 계산 17.5 → 11.0ms, 전체 523 → 352. 인페르노 12.6 → 8.2. 진짜 카드의 시간은 `?gpu`(gputime.js)로 사용자가 봐야 한다. LOD는 큰 원인이 아님(오버패스에서 13%). 다음 후보: 월드 재질 묶음 합치기(그리는 횟수 339가 47k 삼각형뿐), three의 재질당 업로드.
- PC는 화질 단계가 없고 늘 `FULL`이다.
- **사용자의 `?gpu`(v1.17.8, RTX 2080, 1440p, 오버패스 (-2010.10, 860.20, 810.26) (36.98, -87.76)):** 114fps, js 7.97ms, gpu 7.78(map 6.35, sky 1.16), 760번 그림, 747k 삼각형. 둘이 같은 것은 명령을 보내는 비용이 병목이고 카드는 기다린다는 뜻으로 읽음.
- **v1.17.9(배포함, 2026-12-27. 사용자가 번호를 1.17.8로 두고 1.17.9 내역은 지우라고 해서 v1.17.8-2에 합침):** ① `fastdraw.js`: 움직이지 않는 맵 조각은 three가 한 번 그린 뒤 그 프로그램과 VAO를 이어받아 직접 그림(바뀐 유니폼과 텍스처만 보냄). 빈 메시(gates)가 three의 그리기 순서 안에서 부른다. `FAST_LAYER` 6. 비교용 `?nofast`. ② 텍스처 배열(`layerArray`, `layerGroups`, 셰이더 `LAYERS`): 텍스처만 다른 벽과 프롭을 한 번에. `?nolayers`. ③ `updateRuns`가 메시 상자로 먼저 거름. 여기서 계산 16.7 → 9.2ms, 660 → 517번. 화면은 같음(다섯 맵, 최대 0.011%).
- **사용자가 잰 v1.17.9(2026-12-27):** 비슷한 자리에서 156fps(상자 없이), `?gpu&nofast`로 보이는 사진은 142fps, js 6.22, gpu 6.42(map 5.64, sky 0.49), 633번. 85 → 114 → 156. **`?gpu`에서 G**(gputime.js `TESTS`, v1.17.8-2로 배포함): 해상도 반, 안티앨리어싱, 햇빛, 반사, 프롭, 벽, 데칼, three를 하나씩 끄며 15초 잰 표. 다음에 무엇을 할지는 이 표로 정할 것.
- **까만 깜빡임(사용자 제보, 가만히 있어도):** 1.17.8에서 캔버스 antialias를 끈 뒤. 그린 그림은 432프레임 모두 정상이라 내보내기 쪽이고, `desynchronized: true`(저지연, 그리는 중인 캔버스가 보일 수 있음)가 원인으로 **추정**해 끔(v1.17.8-2로 배포함). **사용자가 사라졌다고 확인함(2026-12-27).** 이 설정을 다시 켜지 말 것.
- **v1.17.8-2, 사용자 PC(모니터 240Hz):** 더스트 2는 240 고정. 오버패스 (-1943.52, 822.05, 661.50) (24.54, -92.21)에서 154fps, js 4.55, gpu 5.80(map 4.61, sky 1.01), 615번, 719k. 이제 js보다 gpu 쪽이 길다. G로 나온 표는 아직 못 받음.
- **G 표(사용자 PC, 1577x847, (-1943.52, 822.05, 661.50) (23.76, 90.37), v1.17.8-2):** 그대로 164fps·js 3.28·gpu 5.43·622번 | 해상도 반 164·5.31 | 햇빛 끔 161 | **반사 없음 238·3.66·351번** | 프롭 없음 235·399번 | 벽 없음 240·318번 | 데칼 없음 177·528번 | 전부 three 131·js 7.07. **픽셀은 병목이 아니고 그리는 횟수가 병목**(1.6ms + 한 번에 약 6µs). 픽셀 계산을 늘려서라도 횟수를 줄일 것.
- **v1.17.8-3(배포함, 2026-12-27):** 반사 재질의 설정을 표 텍스처 한 줄로(`envRow`, `envTable`, 셰이더 `ENVTABLE`), 큐브맵은 2D 배열에 여섯 장씩(`Layers.cubes`, envmap.js `cubeAt`: 면 고르기, 밉 단계, 모서리 너머까지 카드와 같게 직접 읽음), 구역(area)과 4096 칸으로 안 나눔(묶음 `pvs.area`로 `updateRuns`가 가림). 직접 그리는 것 517 → 250번, 여기서 계산 9.0 → 7.0ms. 화면은 여섯 맵에서 같음(최대 0.056%). `?nolayers`로 끔.
- 다음 후보: 데칼 94번(순서 때문에 안 합침), 두 텍스처·디테일 재질 40번쯤, 전등 가림 광선, 움직이는 물체의 행렬.

**v1.17.7-2로 배포함(2026-12-27):** 글옵 맵이 화질 "낮음"에서 벽·바닥 없이 보이던 것(1.17.6부터: 그림자 그림을 한 번도 안 그려 카드가 비교용 텍스처로 모름) 고침, sunshadow.js `blank`. 앱의 "지금 적용" 버튼이 실제 폰에서 되는지는 이 업데이트로 사용자가 처음 볼 것. 화질 "낮음"도 배포 전에 볼 것.

**지금 상태**: 사이트는 **v1.17.8-3**(화면 표시는 1.17.8). 글옵 맵 33개. `claude/vigilant-babbage-havbou` = `claude/web` = 배포한 코드. 다음 APK는 versionCode 38(사용자가 요청할 때만).

**하던 일: 맵 용량 줄이기 (사용자 말, 2026-12-26: "cache같은거 용량 어마무시하다 100메가가 넘는 파일들은 우리 사이트에 있으면안돼").** 재기만 했고 만든 것은 없다.
- **100MB 넘는 맵 파일**(R2 전체 17.0GB, 파일 444개): 글옵 지금 쓰는 것은 `de_cache.s.zst` 140.6MB 하나. 옛 글옵 파일 3개(`de_cache.bsp.zst` 162, `de_dust2.bsp.gz` 119, `de_tuscan.bsp.zst` 113)는 안 쓰니 지우면 된다. 팀포 `.bsp.gz` 13개: pl_embargo 143, pl_patagonia 133, pl_odyssey 131, cp_snowplow 127, cp_holyhell 124, koth_synthetic_event 119, pd_farmageddon 116, pl_enclosure_final 112, ctf_helltrain_event 104, pd_monster_bash 104, pl_citadel 103, koth_slaughter_event 101, pd_mannsylvania 100.4. `packs/*.bin`도 100~105MB이지만 필요한 조각만 받는다.
- **캐시**: 텍스처가 96MB이고 1024px짜리가 75MB. 화면이 똑같은 방법은 이미 다 썼다(정점을 바이트별로 나누기는 오히려 커짐). **맵 안 텍스처를 512px로 줄이면 약 87MB**(공식 글옵 텍스처는 우리 묶음에서 이미 512px이라 다른 맵과 같은 화질이 된다). 같은 방법의 어림: 투스칸 85→50, 에이전시 33→26, 챌리스 23→13, 보야드 18→11. **화질이 낮아지는 일이라 사용자에게 먼저 물어볼 것**: 전에 "화면이 똑같은 방법만"으로 정했다. 가까이서 찍은 전후 사진을 보여 주고 고르게 하면 된다. 하는 법: `tools/slimmap.mjs`의 `MOST`를 512로(비교 검사는 그만큼 다르다고 나오니 검사의 `maxTex`도 512로), 그다음 `tools/csgo/smaller.mjs`.
- 해상도를 두고 DXT 블록을 비슷한 것끼리 바꿔 더 압축되게 하는 방법(RDO)은 시험 못 했다. 외부 도구(bc7enc_rdo)를 받아 빌드하는 명령이 이 환경의 권한 검사에서 거절됐다. 하려면 사용자에게 먼저 허락을 받을 것. 효과는 모른다.
- **팀포**: 맵 안의 부품이 LZMA로 압축돼 있어 slimmap이 못 읽는다. 뺄 수 있어 보이는 것(pl_embargo에서 봄): 안 쓰는 HDR 조명 11.6MB, 모델마다 3개인 `.vtx` 중 안 읽는 것, 1024px 넘는 텍스처(풀면 245MB, 압축 72MB). koth_synthetic_event는 소리(wav)가 54MB다. `tools/bench/tfest.mjs`가 어림하는 스크립트인데 사용자가 멈춰서 **결과를 못 봤다**. 글옵처럼 `.s.zst`를 새로 두고 옛 앱은 `.bsp.gz`를 계속 읽게 하면 된다(목록에 `s`, hosted.js `fetchIndex`가 이미 읽음).

**사용자에게 허락받고 지울 것(R2, 며칠 써 본 뒤 물어보기로 함)**: 아래 "R2에서 필요 없어진 것" 약 780MB. 팀포·카소의 옛 `packs/` 2.8GB는 배포된 APK의 첫 실행이 쓰니 지우지 말 것.

**사용자에게 부탁해 둔 것 / 기다리는 말**: (1) 1.17.6의 그림자 때문에 야외에서 끊기는지, 화질 "낮음"이면 나아지는지. (2) 그림자가 깜빡이거나 새는 곳. (3) 캐시의 원본 사진(`cl_showpos 1`로 위치가 보이게). (4) 뉴크 A 실내에서 칼을 든 원본 사진과 위치.

**원본과 아직 다른 것**: 문 소리, 손과 칼에 지는 그림자, 뒤가 막힌 문이 반대로 열리는 것, 다른 게임의 월드 `$detail` 섞기(감마 공간. 공개 SDK는 선형, 고칠지 물을 것), `$decalblendmode` 2, 실내 울림.

**맞추는 법(잘 통했다)**: 사용자가 `cl_showpos 1`을 켜고 찍어 준 원본 사진의 위치·각도로 우리 뷰어를 같은 자리에서 찍고(`tools/bench/shot2.cjs`), 색을 숫자로 비교한다. 공개 코드가 없는 규칙은 이렇게 사진에 맞춘 추정이고, 추정이라고 사용자에게 말한다. 눈으로만 보고 "맞다"고 했다가 칼날에서 한 번 틀렸다.

**이 컨테이너가 사라지면 없어지는 것**: 원본 글옵 맵 34개와 뽑은 게임 파일(사용자가 올린 zip들: csgo_1·2, csgo_maps_1~9, csgo_hands_1, csgo_more_1 세 번). 저장소와 R2에 없다. R2에는 줄인 것만 있다. 맵을 다시 줄이려면 R2의 `.s.zst`나 `.bsp.zst`에서 시작할 수 있지만(안 읽는 것과 `.vhv`의 해 바이트는 빠져 있고, 해는 `sun/<맵>.bin`에 있다), 원본이 꼭 필요하면 사용자에게 zip을 다시 부탁할 것.

**일하는 방식(사용자가 여러 번 물어봄)**: 오래 도는 검사를 앞에서 기다리면 사용자가 멈추고 "뭐하냐"고 묻는다. 긴 것은 뒤에서 돌리고 짧게 자주 알릴 것. 배포, R2 올리기와 지우기, 버전 숫자는 매번 허락을 받는다.

## 이전 기록: 2026-12-25 ~ 26 (글옵을 넣은 때)
**지금 상태**: 사이트는 **v1.16.13**(때린 자국, 칼로 물건 밀기). 앱은 사이트에서 스스로 갱신한다. 다음 APK는 versionCode 37(껍데기를 고칠 때만, 사용자가 요청할 때만).

**최신 코드와 이 문서는 `claude/magical-clarke-5ikji8`에 있다.** `claude/web`은 배포한 v1.16.13이다.

**부딪히는 소리: 배포함(v1.16.12, 2026-12-25).** 사용자가 준 hl2_hits.zip으로 만든 `css/hits.bin.gz`(753KB, 소리 215개)를 R2에 올렸다. 다시 만들기: `tfserver.mjs`로 스크립트를 받고(`'^scripts/(game_sounds_physics|surfaceprop.*)\.txt$|hl2/scripts/(surfaceproperties|game_sounds_physics).*\.txt$' 232330 cstrike/cstrike_pak,hl2/hl2_misc`, `NODE_PATH`에 ws와 https-proxy-agent) `tools/css/hitpack.mjs`. 시험 `tools/css/hittest.cjs`. 끌리는 소리는 안 넣기로(세기 값이 물리 엔진 안쪽). 소리가 자연스러운지는 사용자가 들어 보고 알려 줄 것.

**근접 무기로 때린 뒤: 배포함(v1.16.13, 2026-12-25).** 사용자 결정: "카스는 카스대로, 팀포는 팀포대로", 원작 코드가 비공개면 묻는다.
- **자국.** `marks.js`(규칙) + app.js `MARKS`·`impact`·`addMark`. 팀포: 재질별 총알 자국(공개 SDK DamageDecal, decals_subrect.txt)과 맞은 재질의 bulletimpact 소리. 카스: 칼자국 `ManhackCut`(**추정, 사용자가 고름**: 카스 칼 코드는 비공개). 그 게임의 묶음 `marks.bin.gz`(팀포 639KB, 맨 위)와 `css/marks.bin.gz`(9KB). 최대 200개, 네 개 넘게 겹치면 오래된 것부터 지움(겹침을 재는 방법은 추정). 움직이는 물체와 문에 붙어 같이 움직이고, 애니메이션하는 모델은 움직이기 시작하면 지운다(원작은 남는다).
- **물건 밀기.** `propphysics.js hit`. 카스 칼은 피해량 × 75 × 4(kg·in/s). **추정, 사용자가 고름**: 하프라이프 2 데스매치의 공개 코드 방식. 팀포식(피해량과 상관없음)은 거의 안 움직여서 고르지 않았다. 이제 칼이 물건(벽이 아닌 프롭)에도 맞는다. 전에는 통과했다.
- **맞는 판정**(app.js `swingTrace`·`swingHits`)을 공개 코드(tf_weaponbase_melee.cpp)와 다시 대조함: 눈에서 48유닛 선 → 안 맞으면 ±18 상자 → 상자가 맵에 닿으면 가장 가까운 점(FindHullIntersection). 이때 고친 것: 가장 가까운 점 찾기, 상대 팀 스폰 막은 통과, 계단에서 늦게 따라오는 카메라가 아니라 진짜 눈 위치에서. 카스는 베기 48·찌르기 32, 상자 16×16×18, 간격 0.4/0.5·1.0/1.1초, 피해 20/65: 전부 비공개라 알려진 값.
- 팀포 모래 자국은 게임 그림 자체가 거의 비어 있다. 고치지 말 것.
- 묶음 만들기: 사용자가 `tools/tf/marks.html`로 뽑아 준 tf2_marks.zip(먼지·불꽃 그림도 들어 있음) + `tfserver.mjs`로 받은 스크립트와 decals 재질 → `tools/tf/markpack.mjs`. 시험 `tools/marktest.cjs`.
- 다음: 먼지·불꽃(공개 SDK fx_impact.cpp, 그림은 받아 둠. zip은 저장소에 없으니 없으면 다시 부탁), 부서지는 소품.

**글옵 이야기(2026-12-25).** 사용자가 스팀에 깔 수 있는 게임: TF2, L4D2, 포탈 1·2, 하프라이프 1, 스벤코옵, CS2. 글옵은 따로 받는 무료 앱이 있다(앱 4465480, 검색에는 안 나옴, 카스2 불필요. 카스2의 베타 `csgo_legacy`는 사용자 화면에서 접근 코드를 물어 안 됐다). 사용자가 2026-12-25에 설치 시작. 처음에는 베타로 받으라고 알렸고, 글옵 → 하프라이프 1 순서를 추천했다. **사용자가 글옵을 다음 게임으로 정함(2026-12-25).** 맵 하나(`csgo/maps/de_dust2.bsp`)부터 받아 어디까지 열리는지 본다.

**글옵 진행(2026-12-25, 작업 브랜치에만).** 사용자가 맵 3개(de_dust2, cs_italy, cs_office)와 `pak01_dir.vpk`, 뽑은 파일(csgo_1·2.zip, 7,800개, 압축 428MB)을 줬다. 업로드라 저장소에 없다. 세 맵 모두 열리고 빠진 파일 0.
- 뽑는 페이지 `tools/csgo/csgofiles.html`(`csgofiles.src.html` + `need.js`를 `pagemake.mjs`가 묶음): 맵 → 재질·모델·하늘·환경음을 따라가 필요한 것만, 그림은 1024까지 줄여 250MB씩 zip. "맵 3개"와 "모든 맵"(39개)이 있고, 사용자가 모든 맵도 뽑는 중이라고 했다.
- 고친 것: 구운 조명이 `sp_hdr_N.vhv`에만 있고 꼭짓점마다 색 3개(bsp.js `vertexLighting`, 셋의 평균을 씀. 게임이 어떻게 섞는지는 비공개라 추정). 알파는 아직 안 씀(햇빛 그림자와 관계있을 듯).
- 환경음 대본 `soundscapes_*.vsc`는 그냥 글이다. gamemodes.txt도 뽑혀 있다(cfg 폴더의 이동 값은 없다).
- games.js에 글옵 칸을 넣었다: 테러·대테러 스폰이고 BSP v21이면 글옵(`gamesOf`). 지금은 칼이 안 보임(`hands: none`), R2 `csgo/`가 아직 없어 목록 받기 경고가 한 줄 난다. **다 되기 전에 배포하지 말 것**(게임 고르는 창에 글옵이 보임).
- HDR만 있는 하늘(`$hdrcompressedTexture`)을 읽는다(cs_office, 공개 셰이더 규칙: 8×$color×rgb×a). **자동 노출**(`exposure.js`, app.js `EXPO`, 글옵만): 공개 코드 viewpostprocess.cpp의 새 방식 + 게임이 준 cvar. 맵의 env_tonemap_controller 설정(최소·최대·목표·속도)을 따른다. 화면을 64×36으로 줄여 0.1초마다 잰다. 눌러 주는 곡선(c/(1+c/4))은 글옵에서 끔(`uniforms.expo`). 사용자의 이탈리아 사진과 맞춰 보니 노출 2.06 + 색 보정 표로 9곳이 오차 2% 안. 그 사진은 적응 중(맵 속도 0.1)에 찍힌 것이라 **다 적응한 뒤 사진(1분)**으로 목표값도 확인할 것. 엔진이 목표로 다가가는 식은 비공개라 추정. 비네트(postprocess_controller)도 아직 없음.
- **이동(movement.js `RULES.csgo`, 2026-12-25).** 값은 사용자가 게임 콘솔에서 뽑아 준 것(sv_accelerate 5.5, sv_friction 5.2, sv_stopspeed 80, sv_airaccelerate 12, sv_jump_impulse 301.993377, 피로 80·0.08·0.05·60, 사다리 0.78, sv_timebetweenducks 0.4). 피로가 속도를 줄이는 방법(속도 한도 × (1−피로/100)², 착지 뒤 곧바로 자름)은 사용자가 게임에서 잰 185로 확인(우리도 185). **아직 추정:** 점프 높이가 피로로 줄어드는 것(× (1−피로/100)), 점프 때 1.1배 제한, 앉는 시간, 상자와 눈높이(카스: 소스 것). `tools/csgo/gomove.mjs`의 숫자를 게임의 cl_showpos 1과 비교할 것. 게임 서버는 64틱, 우리는 66.67틱.
- **조준선**: crosshair.js `goLines`. 게임 기본값(style 2, size 5, thickness 0.5, gap 1, dot, outline)을 1440p 캡처에서 잰 크기로 그린다. 다른 해상도는 같은 비율로 추정. 값을 다시 뽑을 때: 값 이름만 적은 cfg를 `exec`(cvarlist는 소수점을 자른다).
- **칼자국은 ManhackCut이 맞다**(사용자의 글옵 캡처로 확인. 카스: 소스도 같다고 봐도 됨).
- **글옵 반사가 너무 번들거리던 것(2026-12-26, 사용자가 원본 사진과 비교해 제보: 뉴크 A. v1.17.6 배포함).** `$envmaplightscale`·`$envmaplightscaleminmax`를 안 읽고 있었다(envmap.js `e.light`, 맵 버전 21만).
  - 밝기를 반사에 곱하는 식은 공개된 에일리언 스웜 SDK(lightmappedgeneric_ps2_3_x.h, CUBEMAP == 2). 두 값의 식은 공개된 코드가 없다. 위키 설명은 "밝기 기준"이지만 그렇게 하면 바닥이 계속 젖어 보이고, "어두울 때와 밝을 때의 세기"로 하면 원본 사진과 맞아서 그렇게 했다.
  - 손에 든 칼날이 원본보다 까맣다(같은 사진). 아직 안 봄.
- **v1.17.6 뒤의 고침(2026-12-26, 사용자 제보: 번들거림, 사다리 걸림, 여는 속도. v1.17.6-1로 배포함).** 탱크 사진 자리: 눈 (497.31, -2089.47, -351.91), 각도 (-2.90, 140.86).
  - `$decaltexture`: 모델의 두 번째 UV(vvd 끝의 추가 자료, mdl.js `uv2s`)에 `$decalblendmode` 1은 곱하기(때, 음영), 0은 알파로 덮기(딱지). 선형 공간. 텍스처 11개를 R2 `packs/202612260900/`(1.3MB)에. 재질 키의 `GPU>=2?`도 읽음.
  - `decalmodulate`: 아래 색 × 2 × 그림(모든 게임). 전에는 덮어 그려서 바닥 금이 하얬다.
  - 반사 세기: 두 값 사이를 밝기의 smoothstep으로(벽과 모델 같은 규칙, 사진 세 장에 맞춘 추정).
  - 사다리 윗면(법선이 위)은 사다리로 치지 않음: 아래를 보며 오르면 꼭대기에 매달려 멈췄다(CS:S도).
  - 여는 속도: 셰이더를 한꺼번에 시키고(`askShaders`) 나중에 기다림, 구운 빛은 그대로 복사, `paint`는 셰이더 종류가 아니라 값. 페이지가 바쁜 시간 뉴크 6.7 → 4.3초(1.17.5는 4.7).
- **여닫이문 `prop_door_rotating`(2026-12-26, 사용자 제보: 뉴크 문이 통과됨).** 공개 SDK props.cpp대로: 모델의 충돌 모양이 몸(body)이 되고(bsp.js), entities.js `_propDoor`·`press`. 쓰는 사람에게서 멀어지는 쪽으로 열림(`opendir`이 있으면 그쪽), 다시 쓰면 닫힘(8192), 잠김(2048), 같은 이름끼리 함께. 검사 `tools/doortest.mjs <bsp> <게임 파일>`. 안 한 것: 문 소리, 뒤가 막히면 반대로 열기, 손잡이 동작. CS:S·TF2 맵에도 적용됨.
- **글옵 그림자·밝기·칼날(2026-12-26, 사용자의 원본 사진과 같은 자리에서 맞춤. v1.17.6 배포함, R2 `packs/202612260630/` 10.5MB).** 뉴크 사진 자리: 눈 (1308.74, -1201.13, -283.71), 각도 (15.62, -119.82). 거의 모든 곳이 몇 단계 차이.
  - **1.6배를 뺌**(`uniforms.expo.z`): 팀포 곡선용 배수가 글옵에도 곱해져 노출 범위 끝에 걸리는 맵(캐시)이 하얗게 탔다.
  - **실시간 햇빛 그림자** `sunshadow.js`: 가까운 곳(320)과 먼 곳(1200) 두 장, 눈이 움직인 만큼만 다시 그림. 화질 "낮음"은 끔. 비교용 `?nosun`. 라이트맵 뒤 점마다 4바이트의 첫째가 구운 햇빛 몫(d(1+d)/2 × 255), 프롭은 그 3분의 1. 그만큼 빼고 실제로 받는 만큼 더한다. 햇빛의 실제 양과 그늘 밝기는 맵에서 잰다(bsp.js `sunCol`, `sunDark`). `env_cascade_light`가 없는 맵의 거리 1200은 사진에서 읽은 추정.
  - 프롭의 그림자 끄기는 `flagsEx & 1`만(0x10은 옛 그림자용).
  - 칼날: `$phongalbedoboost`가 있으면 `$phongboost`를 곱하지 않는다(공개 코드 없음, 사진과 맞춤). 빛줄기: unlittwotexture의 `$texture2`(캐시 `dust01`은 `tools/csgo/addfile.mjs`로 목록에 더함).
  - 모델의 `$envmaplightscaleminmax`는 두 값 사이에서 0→1(그늘의 프롭은 원본에서 반사가 거의 없음). 벽과 바닥은 "세기"로 둠: 서로 다른 까닭은 모름.
  - 안 한 것: 상자의 딱지와 돔의 얼룩(`$decaltexture`), 손과 칼에 지는 그림자.
- **글옵 색·빛·질감을 원본에 맞춤(2026-12-26, 사용자가 뉴크 야외를 원본 사진과 비교해 제보. v1.17.6 배포함).** 맵 버전 21에서만.
  - **모델에 햇빛이 없었다.** 글옵은 `.vhv` 색에 해를 안 넣고, 해를 받는 정도를 네 번째 바이트에 따로 둔다(원작은 실시간 그림자로 그림). bsp.js `SUN_CURVE`(바이트 → 해를 향한 정도, 뉴크와 미라지에서 재서 같은 곡선), `sunOf`(light_environment 값, 라이트맵과 단위가 맞는 것 확인). 그늘은 꼭짓점마다라 원작보다 흐리다.
  - slimmap이 그 바이트를 버려서 `tools/csgo/sunpack.mjs`가 `sun/<맵>.bin`으로 따로 만든다(29개 맵, 10.3MB, 게임 파일처럼 목록에 들어감). 맵을 더할 때도 돌릴 것.
  - **모델마다 칠한 색과 크기**(프롭 목록 v10 이상의 64번째 바이트, v11의 76번째). 충돌도 크기를 따라가게 함: 공개 코드는 없지만, 그렇게 하니 아누비스에서 끼던 스폰 4자리가 저절로 풀림.
  - 모델의 `$detail`(전에는 안 그림), 두 숫자로 된 `$detailscale`, 선형 공간에서 섞기(공개 SDK대로). **다른 게임의 월드 `$detail`은 아직 감마 공간에서 섞는다: 공개 SDK와 다르니 고칠지 사용자에게 물을 것.**
  - `$envmapfresnelminmaxexp`, `$basealphaenvmapmaskminmaxexp`, `$blendtintbybasealpha`(묶음에서도), `$notint`.
  - 안 한 것: `$decaltexture`(두 번째 UV에 때와 얼룩, 재질 40개쯤. 뉴크 돔이 하얀 이유), 손과 칼의 퐁 하이라이트, 실시간 그림자.
- **v1.17.5 배포함(2026-12-26): 렉과 맵 용량 줄이기. 사용자 결정: 화면은 완전히 똑같이, 글옵 먼저, 렉과 용량을 한 번에 배포.**
  - 그리기: app.js `pvsIndex`(삼각형을 묶음으로), `updateRuns`(보이는 묶음만 고름), `multiMesh`(three에게 BatchedMesh인 척해서 WEBGL_multi_draw를 쓴다). 확장이 없으면 예전처럼 목록을 다시 씀. 비교용 `?nomulti`.
  - `multiMesh`는 `warmUp`보다 먼저 해야 한다(아니면 셰이더를 다시 만듦). `firstOfKinds`: 셰이더 종류마다 하나씩은 맵을 보여 주기 전에 만든다.
  - 충돌 면 계산은 worker.js가 한다(`readyBeside`). 최근 맵 사진은 처음 멈췄을 때 한 번, 메뉴를 열 때, 맵을 나갈 때만(사용자가 정함).
  - 용량: `tools/slimmap.mjs`가 뷰어가 안 읽는 파일을 빼고, 1024px 넘는 단계를 자르고(원래 크기는 VTF 빈칸에 'SLIM'), DXT 블록을 나눠 담는다(zip 방식 0x5350, bsp.js `blocksTogether`). 파일 이름 `.s.zst`, 목록의 `s`. 옛 페이지는 계속 `.bsp.zst`를 읽는다. `tools/csgo/smaller.mjs`가 5% 넘게 줄어드는 맵만 고른다(7개).
  - **R2에서 필요 없어진 것(2026-12-26에 셈, 전체 16.7GB + 이번 0.3GB). 며칠 써 본 뒤 사용자에게 물어보고 지울 것:** `csgo/packs/202612251600/`(151MB), `csgo/maps/*.bsp.gz` 3개(146MB), `csgo/ambient/pack-1.bin`·`pack-2.bin`(45MB), `csgo/index.json.gz`, `index.before-*`; `.s.zst`가 있는 7개 맵의 `.bsp.zst`(435MB).
  - **지우면 안 되는 것:** 팀포·카소의 옛 `packs/`(`index.json.gz`가 가리킴, 2.8GB). 배포된 APK의 처음 코드와 `repack.mjs`의 원본이 쓴다. 팀포 맵 243개(10GB)는 압축을 바꿔 볼 후보.
  - 코블스톤은 새 slimmap의 비교에서 큐브맵 순서가 달라짐: 안 바꿈(줄어드는 양도 없음).
- **v1.17.4 배포함(2026-12-26): 글옵 맵 25개 더.** 모두 33개. R2 `csgo/`에 33개 파일 1,143MB 올리고 대조함(옛 `ambient/pack-2.bin` 33MB도 이제 안 씀). 25개를 다 열어 봄: 오류 0, 빠진 그림 1장(투스칸 `detail/wood_detail_01`).
  - 묶음은 `tools/csgo/addmaps.mjs`로 **이미 올린 것에 새 파일만 덧붙인다**(새 `packs/202612260320/` 469MB). 환경음 `ambient/pack-3.bin`(620개). `amblist.mjs`는 맵 안에 든 대본도 읽는다(de_cache, cs_agency).
  - 뺀 것: `lobby_mapveto`(조명을 스크립트가 켜서 까맣게 보임), 위험지대 `dz_`, `gd_cbble`.
  - 빠졌던 환경음 12개도 받아서 넣음(620개, 빠진 것 없음).
  - 무거운 맵: 캐시는 맵 파일만 162MB, 여는 순간 2.1GB. 에인션트 1.6GB, 투스칸 1.1GB.
  - 고친 것: 127MB 넘는 맵은 브라우저 저장소에 한 번에 안 들어가 나눠 넣음(hosted.js `PART`). 스폰이 벽이나 바닥에 끼면 넓게 풀어 주는 것이 순서가 잘못돼 **모든 게임에서** 안 듣고 있었음(app.js `goSpawn`).
- **v1.17.3 배포함(2026-12-26): 글옵 맵 5개 더(인페르노, 미라지, 뉴크, 오버패스, 버티고).** R2 `csgo/`에 529MB 올리고 대조함(새 `packs/202612260230/`, 맵 8개 `.bsp.zst`, `ambient/pack-2.bin`). 새 맵 5개는 `.gz`가 없다(글옵을 아는 사이트는 모두 zst를 읽음, v1.17.0 첫 판만 못 엶). 옛 `packs/202612251600/`(144MB), `ambient/pack-1.bin`(12MB), 글옵 `.bsp.gz` 3개(146MB)는 이제 안 쓰지만 사용자에게 묻고 지울 것. 여덟 맵을 한 묶음으로 다시 만듦(파일 15,349개, `packs/` 353MB, 맵 150MB, 환경음). 다섯 맵 모두 빠진 재질 0, 낀 스폰 0.
  - 순서: zip을 예전 csgo 폴더에 합쳐 풀기 → `goexport`(모든 맵) → `repack` → `slimmap` → `amblist`·`ambencode`·`ambpack`(**팩 이름을 바꿀 것**: pack-2.bin, 옛 목록이 옛 팩을 가리킴) → index3에 `q` → R2.
  - 환경음 395개 모두 있음(뉴크 72개는 따로 받음). 뽑는 페이지가 이름이 같은 대본 둘 중 하나만 따라가던 것은 need.js에서 고침.
  - **물건을 치면 멈추던 문제:** cannon의 충돌 표가 물체 수의 제곱이라 지형이 촘촘한 인페르노에서 4초 멈췄다. `ObjectCollisionMatrix`로 바꾸고, 지형 조각은 두 걸음 안에 닿는 것만(글옵은 벽도, `tight`). 카스: 소스의 움직임은 끝자리까지 같음. 아주 가벼운 물건을 세게 찌르면 한 번 0.2초쯤은 남아 있다.
  - 뽑는 페이지: `pagemake.mjs <이미 받은 목록 | -> <출력> [이것만 뽑을 목록]`. 목록이 든 페이지는 게임 파일 이름이라 **저장소에 넣지 않는다.**
  - **글옵 조명 버그 고침:** 글옵 맵에는 주변광 자료가 둘인데 LDR 쪽(덩어리 52·56)은 전부 0이고 진짜는 HDR 쪽(51·55)이다. bsp.js `lightProps`가 빈 쪽을 읽어 손과 구운 빛 없는 물건이 새까맸다. v1.17.3에서 맵 파일도 새로 올림.
- **v1.17.2 배포함(2026-12-26): 글옵 환경음과 물건 소리.** R2 `csgo/ambient/`(12MB), `csgo/hits.bin.gz`. 기다리는 것: 사용자가 발소리 크기를 게임과 비교한 결과.
  - **환경음:** `ambient.js` 그대로 쓰고 글옵 규칙만 더함(`go`): 대본의 `origin`(맵 속 위치), `fadetime`(바뀌는 시간), 섞는 비율 `goMix`(soundmixers.txt: 환경음 0.25, 라디오 0.2, 목소리 0.1, 나머지 1), 눌림 없음(`snd_ducking_off 1`). 만들기: `tools/csgo/amblist.mjs`(맵이 쓰는 소리만 골라 복사) → `tools/css/ambencode.mjs` → `tools/tf/ambpack.mjs <mp3> <csgo/scripts> <출력> ambient/pack-1.bin`. 세 맵 126개, 12MB. 맵을 더 넣으면 다시 만들 것. 실내 울림(`dsp`)은 다른 게임처럼 아직 없음.
  - **부딪히는 소리:** `tools/css/hitpack.mjs <csgo> <csgo> <encoder> <출력> csgo` → `csgo/hits.bin.gz`(0.7MB). 크기 0.8, 120부터 줄어 600에서 0(CS_update_physics). **추정:** 줄어드는 모양은 직선으로 봄(`input_curve_amount 0.1`의 뜻은 비공개).
  - **발소리 크기를 원작 값으로**(footsteps.js `goGain`): 내 발소리 = 대본 크기 × 소리 계산식(0.8, 콘크리트 0.9) × 섞는 비율 0.13, 착지는 0.8. 전(0.55)보다 네 배쯤 작다. **추정:** 엔진이 발소리에 따로 곱하는 값은 없다고 봄. 칼 소리도 같은 표(무기 1.0)로.
  - **칼에 맞는 물건(카스: 소스도 바뀜):** 공개 SDK `CPhysicsPropMultiplayer`와 `ShouldCollide`대로, "파편"(spawnflag 4)은 사람과 다른 파편은 통과시키지만 칼에는 맞고 밀린다. 화면에서만 도는 작은 물건(physicsmode 3)은 안 맞는다. 0x2000이면 맞는다. 글옵 오피스·이탈리아의 물건은 전부 파편이라 몸으로는 못 민다(원작대로).
- **v1.17.1 배포함(2026-12-26, 번호는 사용자가 정함).** 글옵 맵을 zstd로(v1.17.0-1), 지형을 숫자로 두고 부딪힘 계산(terrain.js), 여는 메모리와 시간 줄임. 자세한 것은 OPTIMIZE.md. 기다리는 것: 사용자가 실제 휴대폰에서 더스트 2를 열어 본 결과. 다음: 글옵 환경음, 물건 부딪히는 소리.
- **v1.17.0 배포함(2026-12-25, 번호는 사용자가 정함).** R2 `csgo/`에 24개 파일 338MB 올림(다시 받아 대조함). 사이트 파일도 대조함. 휴대폰 크기 화면에서 더스트 2를 열 때 메모리 최대 약 2.3GB(이탈리아 0.7, viaduct 0.9): 메모리 적은 휴대폰에서 닫힐 수 있음, 실제 기기 확인 필요. 남은 것: 환경음, 물건 부딪히는 소리.
- **글옵 묶음(v1.17.0).** 글옵 맵 3개(더스트 2·이탈리아·오피스). R2 `csgo/`에 있는 것: `maps/`, `packs/`, `index.json.gz`, `index3.json.gz`, `hands/`, `marks.bin.gz` = 약 338MB.
  - 만드는 순서: `tools/csgo/goexport.mjs <csgo_*.zip 푼 폴더> <출력> <맵.bsp…>` → 출력 폴더를 `python3 -m http.server`로 띄우고 `tools/repack.mjs <그 주소>/ <폴더> <stamp>` → `handpack.mjs` → `tools/tf/markpack.mjs csgo <폴더> x - <출력>` → `r2upload.mjs --prefix csgo/`.
  - **같은 이름의 맵이 두 게임에 있다**(de_dust2, cs_italy, cs_office). app.js `hostedGame(맵, 게임)`, 저장 이름은 `keptName`(팀포·카스: 소스는 예전처럼 이름만, 글옵은 `csgo/` 붙임), 맵 목록 단추에 `data-game`.
- **발소리**(footsteps.js `sided`): 바닥 이름 앞에 `CT_`/`T_`/`Land_`를 붙여 대테러·테러리스트·착지 소리를 고른다. 사용자가 게임에서 확인(2026-12-25): 칼 들고 달리면 5초에 16번(→ SDK의 0.3초), Shift 걷기와 앉아 걷기는 소리 없음. **추정:** 소리가 나기 시작하는 속도(걷기 속도 0.52배 초과), 크기(SDK 값 그대로), 점프할 때는 바닥의 발소리 한 번(팀포·카스: 소스와 같은 처리). **아직 안 넣음:** 옷 스치는 소리(`CT_/T_Default.Suit`, 언제 나는지 비공개). **Shift 걷기**(movement.js `walk`): 땅에서 서 있을 때 최고 속도 × 0.52 = 130. **추정**(카스: 소스 값, 글옵에서 잰 적 없음), 달리다 누르면 마찰로 느려진다고 봄. 카스: 소스에도 넣음(2010년 8월 업데이트 노트의 "0.52x of run speed", 검색 결과에 인용된 것으로 확인). 카스: 소스도 걷기 속도(0.52배) 이하면 발소리 없음(앉아 걷기 포함): 공개된 근거는 못 찾았고 **사용자가 정함**(2026-12-25). 시험: `tools/csgo/steptest.mjs`, `gomove.mjs`.
- **손과 칼**(goweapons.js, 팀포 무기와 같은 그리기 app.js `ARMS`). 칼 동작은 `v_ct/t_knife_anim.mdl+.ani`, 새 "프레임 단위" 형식(mdl.js `frameAnim`: 공개 코드에 없어 파일 크기로 풀어냄, 32개 전부 맞음). 장갑·소매는 이름이 같은 뼈를 따라간다. 맵마다 어느 부대인지는 gamemodes.txt(`TEAMS`), 부대마다 어느 장갑인지는 옛 arms 모델에서 추론. 이탈리아 GIGN은 사용자 캡처와 거의 똑같이 나옴(viewmodel_fov 54). 공격 간격은 카스: 소스와 같음을 사용자가 게임에서 10초 누르고 세어 **확인**(2026-12-25): 허공 베기 25번·찌르기 11번쯤(0.4/1.0초), 벽 베기 20~21번·찌르기 10번(0.5/1.1초). **추정**(카스: 소스 값, 안 잼): 거리 48/32, 밀치는 힘(피해 20/65). 손 흔들림도 카스: 소스 것.
  - 묶음: `node tools/csgo/handpack.mjs <csgo_hands 푼 폴더>,<csgo 푼 폴더> <출력>` → R2 `csgo/hands/`(16개, 57MB, 한 맵에 6MB). v1.17.0에 올림. 원본 zip은 사용자 업로드라 저장소에 없다.
  - 시험: `node tools/csgo/handtest.mjs <묶음 폴더>/csgo`(14개 부대, 베기·찌르기 동작과 간격). 팀포·카스 손 화면은 바꾸기 전과 픽셀까지 같음을 확인. `tools/tf/weapontest.cjs`는 이 컨테이너에서 바꾸기 전 코드로도 멈춘다(실제 사이트를 거쳐 받는 곳에서 막히는 듯).
- 남은 것(R2): `csgo/`에 맵·게임 파일·hands·marks.
- 남은 것: 칼·조준선·소리, R2에 올리기(크기 알리고 허락), VScript.

**그다음 후보:** 실내 울림, 폰 텍스처(ETC2/ASTC). `materials/moon/space_craters_normal.vtf`가 빠져 있어 다음에 TF2 파일을 뽑을 때 같이 부탁한다. 카스 조준선 벌어짐은 보류.

**맵을 바꿀 때 텍스처가 남던 문제: 고침(v1.16.12, 2026-12-25).** 하늘처럼 `uniforms` 밖에 든 그림을 안 지웠다. 이제 app.js `enterMap`이 이전 맵이 만든 그림(`S.mapTex`)을 통째로 지운다. 시험 `tools/leaktest.cjs`: 네 번 열고 남은 것 23장 → 2장(남은 둘은 계속 다시 쓰는 화면 버퍼라 늘지 않는다).

**배포와 버킷 변경은 매번 먼저 묻는다.** 작은 수정은 번호를 안 올리고 `sw.js` VERSION에만 `-N`("잠수함 패치"). 번호를 올릴 때도 먼저 묻는다.

**환경:** `bspsrc-steam`. 2026-12-25에 허용 주소 `tempus2.xyz`, `tempus.xyz`, `static.tempus2.xyz`를 더했다(점프맵 조사용, 뷰어와 무관).

**점프 이야기(2026-12-25, 뷰어 기능 아님).** 사용자는 솔저 벽포고와 리커버리를 연습한다. 계산 도구는 `tools/jump/`.
- 벽에서 힘이 벽 정면에서 5~10도 비끼면 마우스를 안 돌려도 옆 속도가 붙는다(5도: 2초에 219). W+D/W+A는 시선에서 45도 틀어진 힘. 앉은 솔저의 로켓은 최대 1000, 약 60유닛 안에서 다 받고, 0.8초마다 중력이 640을 더한다.
- Tempus API: `https://tempus2.xyz/api/v0/maps/detailedList`, `.../maps/id/<id>/fullOverview2`, `.../zones/typeindex/<map|course|bonus>/<n>/records/list?limit=0`. 맵은 `https://static.tempus2.xyz/tempus/server/maps/<맵>.bsp.bz2`.
- jump_attached3_final(id 731, 솔저 난이도 10, 27명 완주). 방 이름 n=보통, a=과녁, r=리커버리로 보임. 순서: 1코스 n20 n21 n14 a8 n1 a1 n10 n12, 2코스 r1 n13 r9 n25 n15 r7 r4 r6, 3코스 n18 n23 a6 n3 n6 n19 a7 n9, 4코스 n2 r3 n4 a9 n7 n11 r8 a3. 보너스 r2 n24 n26 n17. Recovery Hell은 r2(깊이 12000)로 추론. 로켓은 "reflectivity_80" 재질에서만 터진다.
- 강화학습으로 벽포고를 가르치는 실험은 사용자가 "됐어"라고 했다.

### 그 전 기록 (2026-12-24)
**번호 바꿈(2026-12-24, 사용자 결정): 1.17.0은 1.16.3으로 부른다**(구급상자·빛·전선은 큰 업데이트가 아니라는 이유). 환경음은 1.16.4. 패치 내역은 고쳤고, 1.16.4와 함께 사이트에 나갔다. 아래 기록의 1.17.0은 1.16.3과 같은 것이다. 이미 나간 APK의 이름만 1.17.0으로 남는다(versionCode 36이라 다음 APK 설치에는 문제없음). 앱 업데이트는 번호가 아니라 `update.txt`의 n(배포 시각)으로 비교하므로 번호가 내려가도 된다.

**환경음: 배포함.** 사용자가 들어 보고 알려 줄 것: 크기, 반복음 이음매, 아이폰에서 나는지. 나중에 할 것: 목소리(아나운서·유령), 실내 울림, CS:S 맵. 합의 내용(2026-12-24, grilling, "전부 추천대로"). 사용자가 zip 5개(1575개, 94MB, 빠짐 0)를 줬고 뷰어까지 만들어 배포했다(R2 `ambient/` 파일 2개. 올릴 때 Node가 프록시를 안 타면 `NODE_USE_ENV_PROXY=1`).
1. 합의한 것(용어는 CONTEXT.md):
   - 구역 배경음(soundscape)과 맵 소리(ambient_generic) 전부. 신호로 나는 것, 맵 전체에 들리는 것, 음악 5곡도 넣는다. 목소리(아나운서·유령)는 나중에. CS:S 맵은 이번엔 뺀다.
   - 실내 울림(dsp)은 뺀다. 계산 방식이 공개 SDK에 없다.
   - 맵에 먼저 들어가고 소리는 뒤에서 받는다. 볼륨은 "환경음" 칸을 따로 두고, 폰도 켜 두되 0이면 파일도 안 받는다.
   - 크기는 원작 그대로(처음엔 2배로 냈다가 사용자가 너무 시끄럽다고 해서 같은 날 고침), 겹쳐 찢어지지 않게 전체에 상한. 벽에 가리면 2.7dB 작게(`ambientHidden`).
   - 비행 모드에서도 카메라 위치 기준으로 들리고, 메뉴를 열어도 계속 난다. 다른 탭·앱으로 가면 멈춘다.
   - 커뮤니티 맵과 직접 연 TF2 맵에도 넣는다. 없는 소리는 조용히 넘어간다.
   - 버전은 **1.16.4**. 패치 내역에 적는다.
2. 뽑는 페이지 `tools/tf/ambsounds.html`(1575개, 원본 657MB). `ambsounds.src.html`에 `ambpage.mjs`가 MP3 압축기와 목록(`amblist.py`의 ambfiles.txt)을 넣어 만든다. 결과는 `tf2_ambient_<i>of<n>.zip`(하나에 약 20MB): wav는 `<경로>.wav.mp3`, 원래 mp3는 그대로, `info<i>.json`에 소리마다 rate, n(원본 샘플 수), cue·smpl(반복 시작), lap.
   - **반복 재생:** mp3는 디코더마다 앞에 붙는 지연이 달라서, 반복음은 끝에 자기 앞부분을 lap(8192)샘플 더 붙여 두었다. `loopStart = (cue + lap/2)/rate`, `loopEnd = loopStart + (n - cue)/rate`로 틀면 지연과 상관없이 이어진다(Chromium에서 사인파로 확인. 사파리는 안 해 봄). cue가 없는 wav는 원작에서 반복하지 않는다고 알고 있으나 확인할 것.
   - 가짜 설치 폴더로만 시험했다(PCM 8/16/24, MS ADPCM). 진짜 파일은 아직.
   - **뷰어:** `ambient.js`(대본 읽기, `MapSounds`=ambient_generic, `Soundscapes`=구역 배경음, `AmbientMixer`=재생·상한), app.js `AMB`·`updateAmbient`, 맵에 든 대본과 소리는 bsp.js `map.ambient`. 시험은 `tools/ambienttest.mjs`(규칙)와 `ambienttest.cjs <assets/web> <로컬 버킷 폴더 또는 -> <맵> [phone]`(실제 화면, 한 번에 2개까지만. 3개를 같이 돌리면 소리가 시작되기 전에 시간 초과).
   - **파일:** `node tools/tf/ambpack.mjs <zip 다 푼 폴더> <대본 폴더> <출력>` → `ambient/pack-1.bin`, `ambient/index.json.gz`. 맵 목록 index와 따로라서 목록을 새로 만들어도 다시 넣을 필요 없다. zip은 사용자 업로드라 저장소에 없다.
   - 반복은 cue나 smpl이 있는 wav만(대본의 playlooping 소리 738개 중 733개가 그렇다). mp3는 반복하지 않는다. 거리별 크기 곡선(`distGain`)과 "켜진 채 크기 0이던 소리가 Volume 입력으로 시작됨"은 엔진 쪽이라 공개 코드가 아니고, 알려진 동작을 옮긴 것이다.
   - 폴더만 연결하고 인터넷이 없으면 맵에 든 소리만 난다(기본 소리는 서버에서만 받음).
3. 조사 자료(맵 엔티티, 대본, 뽑을 목록)는 비공개 `vpkindex`의 `ambient/survey-2026-12-24.tar.xz`. 풀어서 `python3 -I tools/scan/amblist.py <푼 폴더 안의 amb>`를 돌리면 목록이 다시 나온다. 규칙은 공개 SDK의 `client/c_soundscape.cpp`(소리 바꾸기 3초), `server/soundscape.cpp`, `server/sound.cpp`에 있다.

**v1.16.5 (2026-12-24): 사운드 믹서, 소리 세부 설정** (grilling으로 합의. 배포 여부는 맨 위 "지금 상태"를 볼 것).
- **믹서.** 근거는 게임의 `scripts/soundmixers.txt`(전용 서버 디포에서 `tfserver.mjs '^scripts/soundmixers'`). Default_Mix에서 우리가 내는 소리는 거의 다 All(0.72)이라 비율이 이미 맞았고, 다른 것만 All의 배수로 넣었다(`ambient.js mixOf`: music/ 1.125, explo이면서 120dB 이상 1.25, mvm/ 1.39).
- **눌림.** `DUCKED`: ambient/의 alarms·atmos·wind·water·fire·gas·levels·creatures는 60%, vehicles/ 68%, music/ 75%. 무기 소리(armSound → `mixer.duck(50, 초)`)와 큰 폭발, 음악이 누른다. 문턱 0.15, 들어가기 0.5초, 나오기 2.5초(공개 cvar 목록).
- **세부 설정(원작과 다름, 사용자 결정).** 원작에는 종류별 볼륨이 없다. 7개 칸(`MIX_KEYS`, 0~2, 1이 원작), "원작 비율로" 단추, 설정 창 위에 뜨는 작은 창(`#mixPop`). 타이틀 음악은 게임 속 소리가 아니라서 넣지 않는다. 시험 `tools/mixtest.cjs`. 창 제목 옆 ⓘ(`#mixTipBtn`, `#mixTip`, 사용자가 시안 A로 정함)는 두 볼륨이 곱해진다는 설명: PC는 마우스를 올리면, 폰은 누르면 뜬다. 시험 `tools/tiptest.cjs`.
- **소리가 늦게 나던 문제.** 맵을 그리기 시작하면 느린 기기는 네트워크와 저장소에 시간을 거의 못 준다. 목록 받기와 저장소 확인을 맵 불러오는 동안 하도록 바꿨다(`warmAmbient`). 1.16.4 시험 때 "소리가 시작 안 됨"은 시험 탓이 아니라 이것이었다.
- **재질 색 입히기(2026-12-24, 사용자 제보: koth_sawmill 먼 배경이 흰색).** 하늘 그림은 멀쩡했고, 앞에 선 숲 그림(`models/props_skybox/skycards_forest*`)이 하얬다. `$color`·`$color2`를 아예 안 읽고 있었다(쓰는 재질이 있는 TF2 맵 223개). 같이 고친 것: `UnlitGeneric`은 조명 없이 텍스처 그대로, `$nofog`는 안개 없음, 엔티티 색(rendercolor)도 감마 → 선형, 칠하는 물건(`$blendtintbybasealpha`, `$colortint_base`).
  - 규칙(공개 SDK `lightmappedgeneric_dx9_helper.cpp`, `BaseVSShader.cpp`): 월드의 LightmappedGeneric 쪽은 `$color`×`$color2`를 그대로 곱하고, 모델·UnlitGeneric은 감마 → 선형으로 바꿔 곱한다(1보다 크면 그대로). **모델에서는 `$color` 자리에 엔티티 색이 들어가므로 재질의 `$color`는 안 쓴다**(엔진 쪽이라 공개 코드로는 확인 못 함). 코드: bsp.js `tints`·`m.tint`·`m.color2`, app.js `modelTint`.
- **폰 점검(2026-12-24, 배포된 1.16.5).** `tools/mobiletest.cjs <사이트 폴더> <사진 폴더> <pixel|iphone|app> [맵,맵]`: 설정 → 맵 → 조이스틱·둘러보기·버튼 → 메뉴 → 타이틀 → 다른 맵까지 눌러 보고 오류를 모은다. koth_sawmill·pl_upward·koth_viaduct·cp_badlands·cs_office에서 오류 0. 크로미움으로 흉내 낸 것이라 진짜 사파리와 실제 폰은 아니다. 배포 전에 돌릴 것(한 번에 2개까지, `CACHE=폴더`면 맵을 다시 안 받는다).
  - 남은 것: 영어 설정 창은 폭 320px 폰(아이폰 SE 1세대)에서 Apply 단추가 창 밖으로 조금 나간다. 폰에서 무기가 "사용"·"앉기" 버튼과 겹치는 것은 사용자 답을 기다린다.
- **끊김 줄이기(2026-12-24, 사용자 제보: pl_upward에서 뚝뚝 끊김. 배포함).** 재는 도구 `tools/perftest.cjs <assets/web> <맵>`(가장 긴 프레임과 그 안의 함수). 가장 긴 프레임: pl_upward 3,820 → 25ms, cp_mercenarypark 254 → 46ms.
  - 원인 1: 벽마다 처음 닿을 때 만드는 보조 면(`addBevels`)이 물체 하나에 최대 2.7초. 선(두께 0) 확인은 보조 면 없이 하고(`brushPlanes(b, ray)`), 만드는 방법을 모서리 기준으로 새로 써서 최대 40ms, 면이 많은 것은 병과 고르는 동안 미리(`S.toReady`). 걷기 결과는 옛 방법과 182만 번 비교해 9번, 최대 2유닛 차이.
  - 원인 2: 최근 카드 그림을 8초마다 찍기(`grabThumb`) → 1.5초 넘게 가만히 있을 때만.
  - 원인 3: 처음 보이는 물체를 그 순간 그래픽카드로 보내기 → 미리 조금씩(`warmUp`, `S.toWarm`, 삼각형 하나만 그림). 사용자 폰(낮음 화질)에서 확인: 돌아다닐 때 끊김 거의 없음, 들어갈 때 3초쯤 버벅이는데 괜찮다고 함. 더 줄이려면 폰에서만 `S.toWarm`을 끄거나 나눠 보내기.
  - 먼 충돌 빼기와 가려진 벽 빼기는 이미 하고 있어(칸 나누기, PVS) 더 하지 않기로 함(사용자 결정).
  - 시험판 APK: `assets/web`을 `appsite.mjs`의 셋째 인자로 넣고 라벨과 `update.txt`의 index.html 해시를 고쳐 만들었다. versionCode는 36 그대로 두면 위에 설치되고, 정식 배포가 나오면 스스로 업데이트된다.
- **빛나는 재질과 색 보정(v1.16.6 배포, 2026-12-24).** 합의(2026-12-24, grilling): 색 보정은 "낮음" 화질에서만 끔(**원작과 다름**, 폰 속도 때문), 설정 "화면" 탭에 켜기·끄기(기본 켜기).
  - **빛나는 재질.** `$selfillum`: 텍스처 알파(또는 `$selfillummask` 그림)만큼 조명 없이 `$selfillumtint`×텍스처. bsp.js `m.glow`, app.js `glowOf`. 마스크 파일이 없으면 안 빛나게 둔다. 마스크 53개와 tr_walkway용 12개는 사용자가 `tools/tf/glowmasks.html`로 뽑아 줌(tf2_glow.zip, 2026-12-24). `tools/tf/glowpack.mjs`가 묶음 `packs/glow-1.bin`(2.7MB)과 새 목록을 만든다: 그 그림을 쓰는 맵 238개에만 붙음(보통 131KB). R2에 올림(이전 목록은 `index.before-glow.json.gz`). 마스크는 재질의 `>=DX90` 묶음에 적혀 있어 bsp.js `resolveMaterial`이 그 묶음을 읽는다. `$selfillumfresnel`과 깜빡이는 프록시는 안 넣음.
  - **색 보정.** `colorcorrect.js`(`MapColors`, 규칙은 공개 SDK, 시험 `tools/colortest.mjs`), app.js `CC`·`ccBegin`·`ccEnd`(다 그린 화면을 텍스처에 받아 32³ 색 표로 바꿈, 무기 포함). 표는 맵 파일 안 것이 먼저(bsp.js `out.cc`), 없으면 R2 `cc/<이름>.raw`. 게임 자체 표 7개는 디포에서(`tfserver.mjs '\.raw$'`). R2 `cc/`에 올림. 비중 합이 1을 넘을 때 나누는 것은 엔진 쪽이라 추정.
- **끝이 1~4바이트 모자란 맵 파일(v1.16.6).** tr_walkway_rc2가 그렇다(엔티티 목록 끝의 0이 없음). bsp.js `unpackLumps`가 그 덩어리를 통째로 버려 스폰·문·버튼이 하나도 없었다. 이제 있는 만큼 읽는다.
- **문에 SetSpeed(v1.16.6).** 원작(doors.cpp)은 움직이는 중 속도를 바꿔도 다음 Open/Close부터 적용된다(`st.rate`). 전에는 바로 바꿔 tr_walkway 경사로가 안 기울었다. func_movelinear는 원작도 바로 바꾼다. 맵 버튼 시험은 `tools/buttontest.mjs`(tr_walkway 152개 중 29개가 맵을 바꿈). 아직 없는 입력: SetParent, 버튼 Color, TouchTest, point_teleport.
- **커뮤니티 맵 3개 추가(TF2, 2026-12-24, 사용자가 골라 줌).** tr_walkway_rc2(Washipato, Wiseguy149. 리드미에 재배포 금지 없음, 봇은 안 나옴), mge_training_v8_beta4b(Jstn7477, 맵 파일의 comment), jump_sketchy2_rc1(sitood, 맵 안 글. 사용자의 릴리즈 `ass`에 있던 파일). 뒤의 둘은 재배포 조건을 찾지 못했다. 요청이 오면 내린다.
  - **mge_training은 까만 방 하나에서 시작하는 것이 원래 모습.** 스폰이 하나뿐이고 게임에서는 서버의 MGE 플러그인이 경기장으로 보낸다. 경기장 이름과 위치는 공개 저장소 `sapphonie/MGEMod`의 `mgemod_spawns.cfg`에 있다. 경기장 고르기는 사용자가 넣지 않기로 했다(2026-12-24).
  - jump_sketchy2에 없는 파일: ivy·shot5·bills 데칼, water_coast01, med_ladder001 등 10개(팀포 설치본에는 있음).
- **노클립 속도(v1.16.6-1, 2026-12-24, 사용자 요청).** 설정 기타 탭 `SET.flySpeed`(100~5000, 기본 900 = 전과 같음), `[`/`]`로 100씩(app.js `changeFlySpeed`). Shift 2.5배는 그대로. MGE 경기장 메뉴는 사용자가 만들지 않기로 함.
- **컨베이어 벨트와 도는 판(2026-12-24, 사용자 제보: tr_walkway 발사대, v1.16.6-2).** 시험 `tools/belttest.mjs`.
  - `func_conveyor`(entities.js `belt`, movement.js `rideBelt`): 원작 bmodels.cpp + player_command.cpp CheckMovingGround. 서 있으면 `speed`×`movedir`가 바닥 속도로 더해지고 벗어나면 그대로 내 속도가 된다. 방향은 부모가 돌아도 안 바뀐다(원작). 입력 SetSpeed·ToggleDirection·AddOutput speed. 재질 흐르는 그림(ConveyorScroll)은 안 넣음. 공식 맵에는 없다.
  - `func_door_rotating`과 붙은 조각이 있는 문·승강기는 `_pushAside`: 위에 선 사람이나 부딪힌 사람을 판이 움직인 만큼 옮긴다(physics_main.cpp). 전에는 도는 문이 사람 앞에서 멈췄고, 붙은 조각은 사람 몸속을 지나갔다. 안 넣은 것: 문에 낀 사람의 피해(dmg), 막히면 되돌아가기, 도는 만큼 시선 돌리기.
  - 돌아간 물체와의 충돌은 `boxReach`로 정확한 상자 크기를 쓴다(전에는 크게 잡아 닿기 전에 끼었다).
- **데칼 좌우 반전, 환영 카메라(2026-12-24, 사용자 제보: mge_training 시작 방, v1.16.6-2).**
  - infodecal은 면 텍스처의 t축(아래)을 따르고 s축은 항상 뒤집히지 않게 잡는다. 전에는 s축도 텍스처를 따라서, 벽지가 좌우로 뒤집힌 벽(마주 보는 두 벽 중 하나)에서 글씨가 거울처럼 나왔다. 엔진 쪽 코드는 비공개라 맵으로 추론: 제작자가 정면에 카메라를 둔 환영 글씨가 뒤집혀 있었다. ctf_2fort 얼룩 6개도 방향이 바뀐다.
  - 팀·병과를 고르는 동안 `info_observer_point`로 맵을 보여 준다(TF2만). 규칙은 공개 SDK tf_player.cpp PickWelcomeObserverPoint: `defaultwelcome`이 나올 때까지 쓸 수 있는 것 중 마지막. entities.js `welcomeView`, app.js `showWelcome`. 입력으로 켜고 끄는 것은 안 봄.
- **버전 나눔(2026-12-24, 사용자 지시).** 패치 내역 1.16.6 = 빛나는 재질·색 보정만. 이 절에 v1.16.6, -1, -2로 적힌 나머지(커뮤니티 맵, 노클립 속도, 벨트, 카메라, 데칼, 문, 모자란 파일)는 **1.16.7**에 적었다.
- **게임 고르기(v1.16.7).** 파일로 연 맵만. hosted.js `gamesOfBsp`(T·CT 시작 위치가 있으면 css, 없으면 tf), 이름이 surf_·bhop_·kz_·bkz_이거나 두 게임 시작 위치가 다 있으면 `#gamePop`으로 묻는다(app.js `gameForFile`). 마지막 선택은 `spawnpoint.games`에 기억. 맵 안 메뉴의 "게임"(`switchGame`)은 `FILE_MAP.now`가 있을 때만. 고르는 것은 플레이 규칙만이고, 게임 파일은 항상 맵을 만든 게임 것을 받는다(`fillFor`). 시험 `tools/gamechoice.cjs`.
- **surf_kitsune(TF2·CS:S 양쪽, 2026-12-24, 사용자가 줌).** 제작자 Arblarg(맵 파일에는 없고 win.gg 기사에서 확인). 재배포 조건은 못 찾음.
- **브러시 물체의 투명도(2026-12-24, 사용자 제보: surf_kitsune 배경이 무지개, v1.16.7-1).** `rendermode`가 0이 아니면 `renderamt`(0~255)만큼 비친다(vmf.js `fadeOf`, 공개 SDK ComputeFxBlend). 0이면 안 보이지만 막는 것은 그대로. `Alpha` 입력도 됨. 전에는 무시해서 숨김 판이 다 보였다. 공식 맵에서도 cp_holyhell·cp_canaveral_5cp·2koth_abbey 등에 있다. 안 넣은 것: `rendercolor`와 `Color` 입력, `renderfx` 깜빡임, 렌더 모드별 섞는 방식.
- **v1.16.8(2026-12-24 배포, 합의는 grilling).** R2의 이전 목록은 `index.before-tex.json.gz`.
  - **조준선.** `crosshair.js` + app.js `CROSS`·`updateCross`. TF2: 그림 한 장(`sprites/crosshairs`, R2 `cross/crosshairs.vtf`)에서 무기마다 칸이 다르다. 칸은 공개 서버 디포의 `scripts/tf_weapon_*.ctx`(암호 열쇠는 공개 SDK tf_shareddefs.cpp), 색 200 200 200과 그리는 크기는 공개 SDK. 새퍼·PDA는 빈칸을 가리켜 메디건 십자가 윗조각이 나오는데 **데이터 그대로라 고치지 말 것**. 노클립에서는 마지막 무기 것. 그림이 없으면 옛 십자.
  - CS:S는 초록 네 줄. 코드가 비공개라 간격·길이·굵기는 기억에 따른 값이고 게임과 비교 못 함(사용자가 게임이 없음). **움직이면 벌어지는 것은 보류.**
  - 설정은 게임대로 / 끄기 둘뿐(사용자 결정).
  - **원작과 다름: 무기 크기(viewmodel_fov) 기본 70**, 범위 54~90(원작 기본 54, 메뉴 54~70). 사용자 취향. 54로 저장돼 있던 사람도 한 번 70으로 바뀐다(`vmFovV2`).
  - **원작과 다름(서버 관행, 사용자 결정): 맵 이름별 기본값.** surf_ 에어악셀 150·자동 버니합 켬, bhop_ 1000·켬, kz_ 100·끔, bkz_ 100·켬(버니합이 섞인 KZ), 나머지 10·끔(app.js `airAccelAuto`, `hopAuto`). 자동 버니합은 PC만.
  - **텔레포트는 속도를 유지한다(원작, 사용자 요청).** 공개 SDK triggers.cpp CTriggerTeleport::Touch: 속도를 안 건드린다. 속도 방향은 맵 기준 그대로라 도착해서 보는 방향이 달라도 돌지 않는다. `landmark`(상대 위치·시선 유지)와 스폰플래그 32(시선 유지)도 넣음.
  - **원작과 다름(사용자 결정, v1.16.8-1 잠수함): TF2로 연 surf_·bhop_·bkz_ 맵은 점프 속도 제한이 없다**(`env.uncapped`). 원작은 점프할 때 병과 최고 속도의 1.2배로 자른다(PreventBunnyJumping). kz_와 나머지 맵은 원작대로.
  - **빠진 텍스처.** 재질이 텍스처 이름 앞에 `/`를 붙이면 못 찾았고(bsp.js `norm`), 그래서 export 때도 빠져 R2에 없었다. 36개를 `tools/tf/crossfiles.html`로 받아 `tools/tf/texpack.mjs`가 `packs/tex-1.bin`(6MB)으로 묶음: 맵 112개에 붙음.
- **CS:S 환경음(v1.16.9, 2026-12-24).** 팀포와 같은 `ambient.js`를 쓰고, 파일만 다르다(app.js `ambientData(game)`, R2 `css/ambient/`).
  - **소리는 CS:S 공개 서버 디포(앱 232330)의 `cstrike/cstrike_pak`에 다 있다**(텍스처도). `tfserver.mjs <폴더> '<정규식>' 232330 cstrike/cstrike_pak`. 같은 방법으로 DoD:S(232290, `dod/dod_pak`)도 맵 9개·텍스처·소리가 전부 공개. HL2DM(232370)은 맵 8개와 모델만(텍스처·소리는 팀포 설치본의 hl2 묶음). CS 1.6·L4D는 막혀 있음.
  - 만들기: `tools/css/ambencode.mjs`(MP3로) → `tools/tf/ambpack.mjs … ambient/pack-1.bin "<팀포 ambient/index.json.gz>,<hl2_sound_misc 목록>,../"`. 하프라이프 2와 같이 쓰는 소리 650개는 팀포 묶음(`../ambient/pack-1.bin`)을 그대로 가리킨다. 새 용량 8.5MB. **팀포 묶음을 새로 만들면 CS:S 목록도 다시 만들어야 한다**(위치가 바뀜).
  - 사운드 믹서 값은 TF2와 같다. 공식 맵 18개가 쓰는 348개 중 비둘기 4개·outdoor2는 사용자가 `tools/tf/birdsounds.html`로 뽑아 줌. 없는 것은 de_cbble의 가축 4개와 문 소리 1개는 게임에도 없는 이름이라 원작도 안 난다.
- **떠 있는 물건 내려놓기(v1.16.9, 사용자 제보 de_dust 술병).** 물리 프롭은 게임에서 시작하자마자 떨어진다. 뷰어에는 물체 물리가 없어서 bsp.js `settleProps`가 맵을 열 때 바로 아래(맵, 프롭, 먼저 앉은 물건)까지 내린다. **원작과 다름: 넘어지거나 구르거나 깨지지 않고 선 채로 앉는다**(사용자 동의). 안 내리는 것: 잠든 채 시작(스폰플래그 1), 고정(8, 피해·힘으로만 풀림), 부모·phys_ 제약에 묶인 것, 물 위로 떨어질 것.
- **드럼통·의자 판정과 움직임(판정 v1.16.9-1, 움직임 v1.16.10-2 잠수함, 사용자 제보 de_aztec "젤리 같다", "원작 그대로 고쳐").** `prop_physics_multiplayer`는 CS:S에서 벽이 아니다(COLLISION_GROUP_PUSHAWAY). 서로 민다.
  - 사람이 밀림: 상자 안에 들어오면 걷기 입력에 힘이 더해진다. `pushaway.js`(공개 SDK obstacle_pushaway.cpp AvoidPushawayProps), app.js `awayFromProps`.
  - 물체가 밀림: `propphysics.js`(PerformObstaclePushaway: 0.05초마다, 최대 1000 kg·in/s, 속도 75 미만이면 안 밈, 사람 몸 가운데 높이에서). 무게와 모양은 .phy, 마찰·반발은 surfaceproperties. **원작 물리 엔진은 비공개라 `cannon.min.js`(cannon-es 0.20.0, MIT)로 대신한다: 구르는 모양은 똑같지 않다.** 마찰 0.8×0.8과 물속 처리는 단순화. 움직이는 물체만 계산하고 0.5초 동안 거의 안 움직이면 재운다.
  - **TF2에는 없다**: 공개된 TF2 코드(source-sdk-2013)에 AvoidPhysicsProps와 PerformObstaclePushaway를 부르는 곳이 없다. v1.16.9-1에서 TF2에도 넣었던 것은 잘못이라 뺐다(`S.map.csTeams`일 때만).
  - 어느 모델이 미는지는 모델의 prop_data와 propdata.txt의 physicsmode(1 서로, 2 물체만, 3은 화면용이라 안 밀림). bsp.js `looseProps` → `map.loose`. V 보기에서 보라색 상자.
  - **부딪히는 소리(v1.16.12).** 규칙은 공개 SDK(`hits.js`): 초속 70 넘게 부딪히면 양쪽 재질이 각각 소리, 크기는 (속도/320)², 단단한 쪽·무른 쪽은 재질 값으로. `propphysics.js` `_knocks`가 속도와 재질을 잰다. 소리는 `css/hits.bin.gz` 하나: `tools/css/hitpack.mjs`가 카스 스크립트(디포)와 wav로 만든다. **wav 243개는 hl2_sound_misc에만 있어 사용자가 `tools/tf/hitsounds.html`로 뽑아 줘야 한다(hl2_hits.zip). 받아서 올렸다.** 끌리는 소리(28개, 같이 뽑음)는 세기를 정하는 값이 물리 엔진 안쪽이라 아직 안 넣음.
  - 안 넣음: 칼로 쳐서 밀기, 깨지는 것, `prop_physics`(멀티플레이어가 아닌 것)의 사람 막기.
- **소리 설정은 게임마다 따로(v1.16.9-2 잠수함, 2026-12-24, 사용자 결정).** 효과음·환경음·세부 7개. app.js `SOUND_GAMES`에 게임을 한 줄 더하면 된다(TF2는 옛 이름 그대로, 나머지는 `css.volume`처럼 앞에 붙임. 처음 값은 TF2에 설정된 값). 재생은 `snd(k)`(열린 맵의 게임), 설정창은 `soundEdit`. 타이틀 음악은 공통. 시험 `tools/soundgames.cjs`. **새 게임을 넣으면 `soundGame()`과 `csTeams`로 나누는 곳들도 고쳐야 한다.**
- **게임별 규칙표(v1.16.11-1 잠수함, 2026-12-25).** `assets/web/games.js` `GAMES`에 게임마다 한 칸. **"맵의 게임"**(파일을 어디서: `gamesOfBsp`, `spawns`)과 **"여는 게임"**(규칙: `map.game`, app.js `playing()`)을 나눴다(CONTEXT.md). 예전 `csTeams`는 없앴다.
  - 게임을 넣을 때: ① games.js에 칸(병과, 팀 이름, `hands`·`cross`·`push`, 스폰, 버킷, 폴더·VPK) ② movement.js `RULES`와 병과 ③ R2에 파일과 목록(`bucket`) ④ vmf.js `registerPointEntity`가 그 게임의 스폰과 `out.game`을 알게 ⑤ 새 종류의 손·조준선이면 app.js에 그리기 ⑥ index.html의 비공식 안내 문구.
  - 소리 설정, 게임 묻는 창, "다시 열기" 메뉴는 표를 따라 저절로 늘어난다(가짜 세 번째 게임으로 시험).
  - 확인: `tools/gamecheck.cjs`를 고치기 전후로 돌려 줄을 비교(걷기 위치 소수점 셋째 자리까지, 창, 메뉴, 소리). 이번에는 전부 같았다.
  - 글옵의 VPK 이름은 `pak01`이라 다른 게임(L4D2, 도타 등)과 겹친다. 이름만으로는 못 가린다.
- **글옵(CS:GO) 준비, 합의(2026-12-25, grill).** 정한 것: CS:GO 마지막 버전만. 이번에는 **게임별 규칙표 정리만** 한다. 나중에 넣는 맵은 서프 같은 커뮤니티 맵과 공식 맵 둘 다. 글옵 맵은 자동으로 알아보고(BSP v21), 게임을 묻는 창과 "다시 열기"에서 바꿀 수도 있게. 시험용 글옵 맵은 지금 못 구함. 표에 글옵 칸은 진짜 맵을 구한 뒤에 넣는다(시험 못 하는 값을 쌓지 않으려고). 그때까지 글옵 맵은 CS:S로 열린다.
  - 확인한 사실: 공개 서버(앱 740)에는 디포 740(2GB, 중국어 음성 등)만 열려 있고 맵이 없다. 게임 파일이 든 디포 731은 키를 안 준다. 맵과 게임 파일은 사용자 PC에서 가져와야 한다.
- **v1.16.11(2026-12-25, 사용자 결정) = 최적화 묶음.** 아래에 v1.16.10-3~-6 잠수함으로 적힌 최적화와 기기 압축 저장을 이 번호로 패치 내역에 적었다.
- **비교용 주소(v1.16.10-6).** `?old`: 텍스처 압축 끔 + 옛 목록(index.json.gz) + 옛 LZMA(`lzma-old.js`)로 맵을 연다. `?time`: 지금 방식. 둘 다 아래에 여는 시간과 받은 양을 보여 준다. 다 비교했으면 `lzma-old.js`와 함께 지워도 된다.
- **압축한 게임 파일 묶음(v1.16.10-4 잠수함, 2026-12-25).** R2에 `index3.json.gz`와 `packs/202612250030/`가 맨 위, `css/`, `css/more/`에 하나씩 있다. 파일마다 zlib으로 따로 압축, 목록의 7번째 값이 묶음 안 크기. hosted.js `fetchIndex`는 index3을 먼저 찾고 없으면(404) 옛 `index.json.gz`를 읽는다. **옛 앱(APK에 든 웹)은 옛 목록을 읽으므로 옛 묶음을 지우지 말 것.**
  - **게임 파일을 더할 때(texpack, glowpack, itempack, export): 옛 방식대로 `index.json.gz`를 만들어 올린 다음, `tools/repack.mjs`를 새 stamp로 돌려 index3도 올린다.** 안 그러면 사이트에는 새 파일이 안 보인다.
  - **기기 저장도 압축된 채로(v1.16.11).** IndexedDB `data`에 `{ z: 압축, n: 원래 크기 }`, 맵 파일은 gzip 그대로. 예전에 풀어서 저장한 것도 그대로 읽는다. cs_office 73.6 → 39.7MB. 시험 `tools/keptmaps.cjs`, `keeptest.cjs`(V3=1).
  - 되돌리려면 R2의 `index3.json.gz`만 치우면 된다.
- **최적화(v1.16.10-3 잠수함).** 텍스처를 DXT 압축인 채로 올림(bsp.js `packedVtf`). 전후 숫자, 다음 후보, 사용자에게 물을 것은 `OPTIMIZE.md`.
- **재질 반사(v1.16.10, 2026-12-24).** `$envmap`. 규칙은 `envmap.js`(공개 SDK 셰이더 그대로: `$envmaptint/contrast/saturation/mask`, `$normalmapalphaenvmapmask`, `$basealphaenvmapmask`, `$fresnelreflection`, 퐁 재질은 skin 셰이더 규칙). 그림은 맵 파일 안 `c<x>_<y>_<z>(.hdr).vtf`(HDR 먼저, 작은 단계까지). 월드는 vbsp가 재질마다 정해 둔 것, 모델은 조명 지점에서 가장 가까운 것(엔진 쪽이라 추정).
  - **7.5 이전 VTF 반사 그림은 면이 7개**(마지막은 구 모양). bsp.js `facesOf`. 전에는 6개로 읽어 물 반사색도 틀렸다.
  - 방향 확인: 반사 그림 자리에 서서 화면과 비교하면 일치 0.91~0.99, 뒤집으면 떨어진다. 끄고 비교는 `?noenvmap`.
  - "어디가 비치는지" 그림이 없으면 안 비치게 둔다. CS:S 441개는 디포(232330)와 사용자의 hl2_textures에서 `css/packs/env-1.bin`(88MB, 맵당 보통 5MB, 최대 20MB). TF2 132개는 사용자가 `tools/tf/envmasks.html`로 뽑아 줌(tf2_env.zip) → `packs/env-1.bin`(49MB, 맵 241개, 보통 2MB, 최대 18MB). 둘 다 `tools/tf/texpack.mjs`가 묶는다. 이전 목록은 `index.before-env.json.gz`. 없는 것: `moon/space_craters_normal`.
  - WorldVertexTransition은 `$bumpmap2`도 섞고, `$blendmodulatetexture`가 있으면 비치는 정도(알파)도 섞는다.
  - **손에 든 무기(v1.16.10-1, 2026-12-24).** 플레이어에게서 가장 가까운 반사 그림(엔진 쪽이라 추정). app.js `handMirror`·`handLight`(`H.mirror`). TF2 무기 20여 개는 묶음의 vmt 그대로(weapons.js `env`), CS:S 칼·손은 그림 2장이 더 든 `css/knife.bin.gz`(R2에 올림. 다시 만들기는 knifepack.mjs). 맵의 반사 그림은 200장이 넘기도 해 푸는 데 1.5초가 걸려서, 면이 쓰지 않는 것은 압축된 채 보내고(`cubeSpots[].raw`) 가까워진 것만 푼다.
  - 안 넣음: Refract 재질의 `$envmap`, WindowImposter, `$phong` 자체의 하이라이트.
- **다음 후보: 실내 울림.** 값(`scripts/dsp_presets.txt`)은 디포에 있다. 그 값으로 소리를 만드는 엔진 코드는 비공개라 비슷하게만 된다. 사용자가 "다음 작업으로" 미뤘다.

**사용자 답을 기다리는 것**: 줄인 효과음 크기가 적당한지, 빛이 많은 맵이 폰에서 끊기는지, 폭포 그림이 흐르는 방향과 속도가 맞는지(정지 사진으로만 확인함).

## 이전 기록 (2026-12-23 ~ 24)
**지금 상태**: 사이트 **v1.17.0**. `claude/web`, `claude/pages`까지 모두 올라가 있고 미뤄 둔 커밋은 없다. APK도 **1.17.0**(versionCode 36, 2026-12-23, 사이트 루트 `VmfViewer.apk`도 교체, 이때부터 스스로 업데이트). **다음 APK는 versionCode 37**(껍데기를 고칠 때만 필요). 아래쪽 절에 적힌 옛 "다음 APK" 번호는 무시할 것.
- APK 확인: APK에서 꺼낸 웹 파일을 앱 흉내(https, Pixel 7 가로)로 띄워 타이틀·메뉴·cp_dustbowl(R2)까지 봄, 오류 0. 실제 폰 설치와 커뮤니티 맵 열기는 확인 못 함. **http로 띄우면 R2 CORS에 막히니 꼭 https로 시험할 것.**
- 폰 화면에서 근접 무기(솔저 삽)가 "사용"·"앉기" 버튼과 겹친다. 사용자에게 알렸고 답은 아직 없다.
- 이번 APK부터 안 쓰는 `sample.vmfz`를 뺐다. APK용 `index.html`의 버전 라벨에는 `data-en="App vX.Y.Z"`도 넣을 것.

**v1.16.2 (2026-12-23, 사이트만)**: 맵 받기 전 묻는 창(`#dlPop`, app.js `askDownload`, 사용자 피드백). 공식·커뮤니티 맵 목록과 최근 카드에서 뜨고, 기기에 저장된 맵이거나 "다시 보지 않기"(`SET.askDl === false`)면 안 뜬다. 설정의 기본값 버튼이 다시 켠다. 창 모양은 설정 창과 같은 `.vg`. 같이 고친 것: 언어 버튼이 주소에 `#`이 있거나 브라우저 저장이 막히면 반응 없던 문제(i18n.js `setLang`). APK(1.16.1)에는 아직 없다, 말할 때만.
**잠수함 배포 (2026-12-23, 1.16.2 번호 그대로, 패치 내역 없음, 사이트만)**: 폰 공격 버튼(`#hitBtn`, 앉기 아래, 사용자 요청). PC 왼쪽 클릭과 같은 `KNIFE.btn`을 쓰고, 근접 무기가 준비된 걷기 모드에서만 보인다(app.js `attackUi`). CS:S의 찌르기(오른쪽 클릭)는 폰에 없다.
**v1.17.0 (2026-12-23, 사이트만): 맵 안개, 전선, 구급상자·탄약 상자** (grilling으로 합의).
- **맵 안개.** `fog.js` `MapFog`(규칙, `tools/fogtest.mjs`), app.js `FOG_GLSL`·`setFog`, 하늘방은 sky_camera의 안개. 원작처럼 비율을 제곱해 선형 색으로 섞고, 공식 TF2 맵만 눈에서 잰 거리(radial). 맵 정보가 없거나 꺼져 있으면 안개 없음. 화질 "낮음"에서도 당기지 않는다. `farz`(먼 것을 안 그리기, 59개 맵)는 일부러 안 넣음. 가산 빛(빛줄기 모델)은 아직 안개를 안 먹는다. 지금 사이트와 비교해 badwater·dust2·2fort(물 위·속) 확인.
- **전선.** `rope.js` `mapRopes`(SDK의 줄 계산을 5초 돌려 멈춘 모양), app.js `ropeMeshes`(영역마다 메시 하나, 눈을 향한 띠, 가늘면 흐리게). 텍스처가 하나도 없어 단색(`ROPE_LOOKS`). 전구 줄은 전구 폭(16~32)이라 가늘게 그리고 전구는 없음. 264개 맵에 움직이는 물체에 달린 전선은 없어서 따라 움직이기는 안 넣음. 바람·Break 입력 없음. dustbowl로 확인.
- **구급상자·탄약 상자.** vmf.js `itemProp`(프롭으로 들어감, `p.item`), entities.js `_items`(모델 상자 + 24유닛에 닿으면 항상 먹고 10초 뒤 다시, 팀·StartDisabled·AutoMaterialize·Enable/Disable, 노클립 중엔 안 먹음), app.js `itemSound`. 원작에 있는 "벽 너머로는 못 먹음" 확인은 안 넣음. 같은 모델끼리 지오메트리를 나눠 써서 한 번만 자세를 계산한다.
  - 파일: R2 `packs/items-1.bin`(683KB) + index.json.gz의 `items`(모든 TF2 맵이 같이 받는 목록), 소리는 `steps`에 붙임. 만드는 도구 `tools/tf/itempack.mjs`(모델은 `tfserver.mjs`, 소리는 사용자가 준 tf2_items.zip). 이전 목록은 R2 `index.before-items.json.gz`. **목록을 새로 만들면(export) `items`와 소리도 다시 넣어야 한다.**
  - 할로윈 대형 구급상자·중세 고기·수정 구슬은 나중에 items-2.bin으로 채움.

**1.17.0에 덮어 배포 (2026-12-23, 사이트만): 빛줄기·빛 번짐, 물 소리.** 패치 내역 1.17.0에 두 줄 추가.
- **빛.** `lights.js`(규칙, `tools/lightstest.mjs`: point_spotlight·env_sprite·env_lightglow·env_sun, 켜고 끄기, 부모 따라가기), app.js `setupLights`·`updateLights`·`lightRay`(가림은 벽·문·큰 프롭에 대한 광선, 유리·철망은 통과, 0.1초마다, 0.125초에 걸쳐 나타나고 사라짐). 원작 Sprite 셰이더는 화면 색에 그대로 더하고(기본 nosrgb), light_glow02_add류만 선형. 앱 화질 "낮음"에서는 안 그린다. 데스크톱에서 프레임당 0.5~2ms. 그림 같은 스프라이트(rendermode 0·1·2·4, 이벤트 맵 몇 개)와 HDR 배율, 먼지·연기는 안 넣음.
- **물 소리.** movement.js `waterSounds`, app.js `playWater`, `tools/swimtest.mjs`. TF2: 200 넘게 떨어지거나 발밑 물이 20 이상 깊으면 풍덩, 점프로 떠오를 때 1초마다 헤엄 소리, 나올 때는 없음. CS:S: 들어가고 나올 때 헤엄 소리.
- **파일.** R2 `packs/items-2.bin`(빛 그림, 풍덩 mp3, 할로윈 대형 구급상자·고기·수정 구슬)과 `css/packs/lights-1.bin`(빛 그림), 두 목록의 `items`·`steps`. 이전 목록은 `index.before-lights.json.gz`(css/에도). 사용자가 `tools/tf/lightfiles.html`로 뽑아 줌(tf2_lights.zip). 만드는 도구는 `itempack.mjs`.
- **없는 그림: `sprites/glow`**(CS:S 맵에서 319개, TF2 설치본에 없음)와 yelflare2. 지금은 직접 그린 둥근 빛으로 대신한다. CS:S 폴더에 있을 가능성이 크다(확인 안 함).
**잠수함 배포 (2026-12-23, 1.17.0 번호 그대로, 패치 내역 없음, 사이트만)**
- 폰에서 설정 창이 안 열리던 문제(1.15.0부터, 폰에서 지우는 `setHop` 칸을 찾다가 오류). APK 1.16.1에도 있었고 1.17.0에서 고쳐졌다. 배포 전 `tools/phonesettings.cjs`를 돌릴 것.
- koth_lakeside_event 초록 벽: 봇 길 안내 구역 `func_nav_prefer`를 그리고 있었다. 게임이 안 그리는 구역(func_nav_*, func_tfbot_hint, dispenser_touch_trigger, func_passtime_*, func_powerupvolume, func_respawnflag, func_flag_alert, func_achievement, CS:S 구매·구출 구역 등)을 `RENDER_SKIP_CLASS`에 넣음. func_flag_alert·func_achievement는 막는 벽이기까지 해서(cp_premuda, ctf_haarp, cp_foundry 등) `NONSOLID_CLASS`에도 넣음.
**앱 자동 업데이트 (APK 1.17.0, versionCode 36부터, 2026-12-23 사용자 결정: 사이트를 배포하면 앱도 같이 업데이트).**
- 앱은 켤 때마다 사이트의 `app/update.txt`(번호 n, 파일 목록과 SHA-256)를 보고, 바뀐 파일만 받아 검사한 뒤 **다음에 켤 때** 쓴다. 25초 안에 `/app/ok`가 안 오거나 두 번 켜는 동안 안 오면 이전 버전으로 되돌리고 그 번호는 다시 안 받는다. `Updater.java`(순수 Java, `test/UpdaterTest.java`), `MainActivity.java`, app.js 끝의 `IN_ANDROID_APP` 부분.
- **사이트 배포 순서에 한 단계 추가:** `assets/web`을 pages에 복사한 뒤 `node tools/appsite.mjs assets/web <pages 폴더>`를 꼭 돌리고 같이 커밋할 것(안 하면 앱이 새 파일을 안 받는다). APK를 만들 때는 셋째 인자로 `<android>/assets/web`을 준다(그 폴더를 새로 만든다. 예전의 손으로 복사하고 index.html 고치기는 필요 없음). `tools/phonesettings.cjs`는 앱 화면도 보니 배포 전에 돌릴 것.
- 껍데기(`MainActivity`)를 고쳐야 되는 기능이면 `MainActivity.SHELL`과 `appsite.mjs`의 `SHELL`을 같이 올린다. 옛 앱은 그 버전을 안 받고 타이틀에 "새 앱 받기"를 보인다. 새 주소에 접속해야 하면 `appsite.mjs`의 `HOSTS`에 넣으면 된다(껍데기 그대로).
- 확인: `UpdaterTest`, Robolectric `test/robolectric/ShellTest.java`(android 브랜치 `test/README.md`)로 실제 사이트에서 받기·적용·되돌리기까지.
- **실제 폰에서 확인됨(2026-12-24, 사용자)**: APK 1.17.0이 스스로 업데이트되어 할로윈 구급상자가 돈다. 받는 건 켰을 때, 적용은 다음에 켤 때. 잠수함 배포는 버전 숫자로 구분이 안 되니, 물어볼 때는 바뀐 글자나 "업데이트됨" 표시로 가린다.
- 타이틀 표시(2026-12-24, `#appUpd`, app.js 끝): 다 받으면 "업데이트 준비됨 · 앱을 껐다 켜면 적용돼요", 새 파일로 처음 켜면 "업데이트됨" 8초. "지금 적용" 버튼은 껍데기를 고쳐야 할 수 있어 다음에 APK를 만들 때 넣기로 함(사용자 결정). 배포함(잠수함).
- 같이 고침: 뒤로 가기가 없어진 `menuBtn`을 찾다가 맵에서 앱이 꺼지던 문제(app.js `__appBack`), 바깥 링크는 폰 브라우저로.

**환경음 조사 결과 (2026-12-24)**
- 쓰는 맵 261개. `env_soundscape` 5207개(248개 맵), 프록시 7107개, `trigger_soundscape` 600개, `ambient_generic` 4382개(232개 맵).
- 대본은 전용 서버 디포에서 받을 수 있다. 맵에만 있는 대본은 맵 파일 안에 있다(`tools/scan/ambpak.mjs`). 소리 목록은 `tools/scan/amblist.py`. game_sounds.txt는 괄호가 어긋나 있어 항목마다 따로 읽어야 한다.
- 설치 폴더에서 뽑을 것 1389개, 원본 611 MB(ambient 폴더만 390 MB). 맵 하나에 보통 12 MB, 최대 77 MB라 압축해야 한다. 여기에 목소리(`tf2_sound_vo_*`, 색인 없음)는 안 들어 있다. CS:S 맵 소리는 CS:S 설치가 따로 있어야 한다.
**잠수함 배포 (2026-12-24, 1.17.0 번호 그대로, 사이트와 앱 자동 업데이트)**: 효과음 크기 다시 맞춤.
**잠수함 배포 (2026-12-24, 1.17.0 번호 그대로, 사이트와 앱 자동 업데이트)**
- **Refract 재질**(사용자 스크린샷: bhop_arcane 폭포가 회색 판). 자기 색이 없고 뒤 화면을 노멀맵으로 일그러뜨려 보여 주는 셰이더. bsp.js `refractParams`, app.js `makeRefractMesh`(물과 같은 화면 사본을 쓰고 물보다 먼저 그림, 앱 "낮음" 화질은 색만 옅게). 얼음(`$refracttinttexture`)도 같이 고쳐짐. 모델에 쓰인 Refract는 아직 예전 그대로. 공식 맵 묶음에는 이 재질의 노멀맵이 안 들어 있을 수 있다(export가 안 읽던 파일, 확인 안 함).
- **TextureScroll 프록시**(bsp.js `scrollOf`): 흐르는 물, 움직이는 벨트 그림이 맵에 적힌 속도로 흐른다. 월드·브러시 재질만, 모델은 아님.
- 뼈대가 하나뿐인 모델의 동작(mdl.js `boneMoves`). 전에는 첫 프레임으로 굳혀서 할로윈·생일 상자, 고기, 할로윈 대형 구급상자가 안 돌았다(원작은 돈다: 모델의 idle 동작, 1배속, 보통 2.9초에 한 바퀴, 할로윈 대형 2초). 스태틱 프롭은 원작처럼 첫 프레임에 서 있게 함(entities.js `rate: 0`).
**전체 맵 조사 (2026-12-23, `tools/scan/`, 올려 둔 맵 264개)**: 많이 쓰이는데 아예 없는 것(맵 수): 환경음 env_soundscape 261·ambient_generic 232, 맵 안개 env_fog_controller(켜진 맵 249, 지금은 하늘색으로 만든 안개), 탄약 상자 241·구급상자 237(맵당 약 27개), 빛줄기 point_spotlight 234·빛 번짐 env_sprite 226·env_lightglow 161, 파티클 221, 전선·밧줄 move_rope 199, color_correction 86, env_sun 67. 플레이 쪽은 적다: 상태 효과 구역 52, VScript 45, 도중에 생기는 물체 31, 날려 보내는 구역 20, 돌리는 손잡이 12, 중력 구역 1. 사용자에게 다음 할 일 후보로 알렸다.
**검색 노출**: 사용자 말로는 색인은 이미 됐다. 제목·소개글 바꾸기는 "걍 놔두자"(2026-12-23). 다시 제안하지 말 것.
**환경**: 새 세션은 `bspsrc-steam` 환경으로 열 것(Steam·사이트 주소와 R2 토큰이 거기 있다). `Default`로 열렸으면 `switch_environment`로 옮긴다.

**이번 세션에 한 것** (자세한 것은 "v1.15.0 커뮤니티 맵 ~ v1.16.1" 절의 항목들): CS:S 1인칭 칼, 키 안내, 버니합 텔레포트, 트리거 보기, 지형 옆 충돌, CS:S 사다리, 미지원 기능 경고, 미는 발판, **TF2 기본 무기**, **근접 무기로 부수기**, 멀리서만 보이는 검은 판, 효과음 크기 맞추기.

**사용자가 직접 확인하기로 한 것** (말이 없으면 먼저 물어보지 않아도 된다)
- 효과음 크기가 실제로 비슷하게 들리는지. 여기서는 소리를 들을 수 없다.
- 휠로 무기 바꾸기, 설정의 무기 크기(54~70): 자동 시험을 못 했다.
- bhop_arcane의 넓은 그루터기 구간을 발판으로 끝까지 건널 수 있는지.

**미뤄 둔 것·제안해 둔 것** (사용자가 하자고 하면)
- arcane의 특수 스카우트(집으면 속도·중력이 바뀌는 총): 사용자가 "일단 넘어가자".
- 트리거, 문, 중력, 움직이는 발판을 공개 SDK와 쭉 대조하기: 제안했고 답은 없었다. 발판 가속처럼 다른 파일에 나뉜 규칙이 빠졌을 수 있다.
- TF2 잠금 해제 무기: 이번엔 기본 무기만 하기로 했다.
- 부수기에서 빠진 것: 파편, 유리 금 간 테두리, 부서지는 소품, 밟거나 부딪쳐 깨지기.

**일하는 법** (이번 세션에서 배운 것)
- 게임 동작은 원작대로. 근거는 `https://raw.githubusercontent.com/ValveSoftware/source-sdk-2013/master/src/game/…`(이 환경에서 열린다). 코드는 복사하지 말고 읽고 새로 쓴다. **한 기능의 파일만 보지 말고 같은 값을 쓰는 코드를 전부 찾을 것.** CS:S 전용 코드는 비공개라 모르는 건 사용자에게 묻는다.
- 배포는 사용자가 말할 때만. 작은 보완은 번호 그대로, 번호를 올릴 때는 묻는다.
- 오래 걸리는 시험은 사용자가 여러 번 멈췄다. 짧게 한 번만 확인하고, 직접 해 보겠다고 하면 멈춘다.
- 고쳤다고 말하기 전에 `git diff`에 그 파일이 있는지 볼 것(sed가 조용히 실패해서 잘못 보고한 적이 있다).
- 새 요소를 넣을 때 `index.html`에 같은 id가 이미 있는지 볼 것(`mapNote`가 겹친 적이 있다).
- 사용자가 준 `tf2_weapons.zip`은 저장소에 없다. 줄인 텍스처(최대 1024px)와 소리는 R2 `weapons/` 묶음에 있다.
- 구글 드라이브 폴더 공유를 끄라고 두 번 안내했다. 확인은 못 했다.

## 브랜치와 배포

| 브랜치 | 내용 |
|---|---|
| `claude/web` | 웹 버전 원본. 코드는 `vmf-viewer-android/assets/web` |
| `claude/pages` | GitHub Pages 배포본(https://kimangel1210.github.io/bspsrc/). `assets/web` 내용을 루트에 그대로 복사 |
| `claude/android` | APK. 같은 웹 코드 + `MainActivity.java`(WebView) |
| `master` | 원래 bspsrc(Java 디컴파일러). 뷰어와 무관 |

**웹 배포 순서** (먼저 `assets/web/changelog.js` 맨 위에 이번 버전의 패치 내역을 사용자가 체감하는 변화로 2~5줄 추가한다. 타이틀 오른쪽 위 "패치 내역"에 나온다. 모두에게 해당하지 않는 줄은 `['글', 'pc', 'mobile', 'app']`처럼 대상을 적는다(pc = PC 브라우저, mobile = 폰·태블릿 브라우저, app = Android 앱). 패치 내역은 기본으로 지금 기기에 해당하는 줄만 보여 주고 대상 표시를 붙인다)
1. `claude/web`에서 고치고 버전을 올린다: `index.html` 오른쪽 아래 `vX.Y.Z` 라벨과 `sw.js`의 `VERSION`(서비스 워커 캐시 이름이라 꼭 같이 올릴 것).
2. 새 JS 파일을 만들면 `sw.js`의 `FILES`에도 넣는다.
3. `claude/pages` 체크아웃에 `assets/web/*`를 복사한다. **`.nojekyll`은 지우면 안 된다**(전체 삭제 후 복사하면 사라지니 주의).
4. 커밋·푸시하면 Pages가 1~2분 뒤 갱신된다.

**APK 갱신 (사용자가 요청할 때만)**
- `assets/web`의 JS와 `title/` 폴더(배경 그림·로고 글꼴·music.m4a)를 `claude/android`로 복사한다. `index.html`은 복사한 뒤 PWA 줄(manifest, apple-* meta, icon link)을 지우고 라벨을 `앱 vX.Y`로 바꾼다.
- `sw.js`, `manifest.webmanifest`, `icon-*.png`는 APK에 넣지 않는다.
- `AndroidManifest.xml`의 `versionCode`·`versionName`을 올린 뒤 `./build.sh`를 실행하면 `VmfViewer.apk`가 생긴다. APK는 .gitignore에 걸려 있어서 저장소에 올리지 않고 사용자에게 파일로 직접 보낸다.
- 필요한 도구: Ubuntu의 `android-sdk-build-tools`, `android-sdk-platform-23`, `apksigner`, `zipalign`, JDK. Gradle은 안 쓴다.
- Ubuntu 24.04에는 `dx`가 없다. 22.04 저장소(archive.ubuntu.com)의 `dalvik-exchange_10.0.0+r36-4build1_all.deb`를 받아 풀고, `java -cp com.android.dx-10.0.0.jar com.android.dx.command.Main "$@"`를 부르는 래퍼를 만들어 `DX=래퍼 ./build.sh`로 빌드한다(dl.google.com은 막혀 있다).
- 서명 키는 비공개 `vpkindex`의 `android/debug.keystore`(APK 1.11.8부터). 꼭 `KEYSTORE=/home/user/vpkindex/android/debug.keystore DX=래퍼 ./build.sh`로 빌드할 것. 키 없이 빌드하면 새 키가 생겨서 폰에서 이전 앱을 지워야 설치된다.
- 앱에서는 TF2 콘텐츠 연결 줄을 숨긴다(`IN_ANDROID_APP`). 맵 파일 안에 든 콘텐츠만 보인다.

**APK에 넣지 않는 기능**
- PWA·iOS 관련: 이미 `IS_IOS`로 분기돼 있다.
- PC 설치 경로 복사: Android UA는 `OS = 'other'`라 자동으로 숨는다.
- 콘텐츠 폴더 추가: `webkitdirectory`가 없어서 `IN_ANDROID_APP`이면 숨긴다.
- 브라우저 저장(OPFS): 폰에는 콘텐츠가 이미 있으므로 `OPFS_OK`에서 `IN_ANDROID_APP`을 제외한다.
- 앱 판별은 `location.host === 'appassets.androidplatform.net'`이다. app.js는 웹과 APK가 **같은 파일**이니, 플랫폼별 차이는 이런 분기로 처리하고 파일을 갈라 놓지 말 것.

## 영어 번역 (v1.12.3, grilling으로 합의, 2026-12-17)
- `i18n.js`: `LANG`은 `?lang=` → 저장된 선택(`localStorage 'spawnpoint.lang'`) → 브라우저 첫 언어가 `ko`면 한국어, 아니면 영어. `L('한국어', 'English')`, `EN`, `setLang`(저장 후 새로고침), `saveLang`(저장만), `applyStatic()`.
- **새 문구를 넣을 때 둘 다 쓸 것.** HTML은 `data-en`(innerHTML), `data-en-ph`(placeholder), `data-en-aria`, `data-en-title`, `data-en-href`를 붙인다(app.js 맨 위 `applyStatic()`가 영어일 때 바꿔 넣음). JS에서 만드는 문구는 `L(...)`로 감싼다. entities.js·hosted.js·vpk.js도 `L`을 쓴다(워커 안에서는 저장된 선택을 못 읽어 브라우저 언어를 따른다).
- 패치 내역: `changelog.js`에 한국어, **`changelog-en.js`에 같은 버전·같은 순서로 영어**(대상 태그는 한국어 쪽 것을 씀). 영어가 빠진 줄은 영어 화면에서 한국어로 나온다.
- 언어 버튼: 타이틀 오른쪽 위 `#langBtn`(바꿀 언어 이름 표시), 설정 → 기타 → 정보의 "언어 · Language". 맵 안에서 바꾸면 저장만 하고 다음 접속에 적용(새로고침하면 맵이 닫혀서).
- 영어 소개 페이지 `about-en.html`(hreflang으로 about.html과 짝, 사이트맵에 있음). 소개 페이지의 시작 버튼은 그 페이지 언어를 저장하고 뷰어로 간다. 링크 미리보기(OG)는 한국어 그대로.
- 병과 이름은 영어 게임 이름(app.js에서 `CLASSES[].name`을 바꿈). 팀 없는 스폰은 Neutral.
- 번역 안 한 곳: 앱 Steam 예비 경로(steam.js·steamfs.js) 오류 문구.

## 사용자 정보와 선호
- 한국어로 소통한다. 결과 보고도 한국어로.
- **필요한 파일을 인터넷에서 구하기 어려우면 사용자에게 달라고 요청할 것.** 사용자가 직접 VPK를 업로드해 준다(TF2 설치본 보유).
- 사용자의 PC 폴더를 Remote Control로 연결하려던 시도는 `not_available`로 실패했다. 파일 업로드가 현실적인 방법이다.
- 주로 TF2 공식 맵(2fort, borneo 등)으로 테스트한다. 문제를 스크린샷으로 보내 준다.

## 코드 구조 (`assets/web`)
| 파일 | 역할 |
|---|---|
| `app.js` | UI, three.js 렌더링, 틱 루프와 카메라 보간, 팀·병과 선택 창, HUD, 충돌 보기, 정보(Tab) 창, 하늘, 데칼 메시, VPK·OPFS 연결 |
| `movement.js` | TF2 플레이어 이동(v1.6.0). `playerTick(P, pos, vel, inp, env)`가 한 틱을 처리하고 `clipBoxToBrush`로 상자를 brush에 쓸어 본다. 병과 표 `CLASSES`. DOM·three.js 없이 돌아가서 node로 단위 테스트할 수 있다 |
| `worker.js` | 맵 파싱을 웹 워커에서 실행한다 |
| `bsp.js` | BSP 파서. 면, 라이트맵, 디스플레이스먼트, 스태틱 프롭, 충돌 brush, 오버레이·데칼, 하늘, 빠진 콘텐츠 목록, 트랙트레인 배치 |
| `vmf.js` | VMF 파서와 비고체(트리거류) 클래스 목록 `NONSOLID_CLASS` |
| `entities.js` | 엔티티 I/O, 문·버튼·func_door, 스폰 문(OnStartTouchAll), team_round_timer 셋업 |
| `mdl.js` | MDL/VVD/VTX 모델 |
| `phy.js` | .phy(IVP compact surface)를 볼록 껍질 목록으로 변환 |
| `vpk.js` | VPK 디렉터리 파싱, 낱개 파일 경로 우선순위(`loosePath`) |
| `lzma.js` | LZMA 압축 BSP(공식 맵) |
| `steam.js` | Steam CM 클라이언트(익명 로그인, PICS 앱 정보, 디포 키, 매니페스트 요청 코드, 콘텐츠 서버 목록). WebSocket 위 protobuf |
| `steamproto.js` | protobuf 인코드·디코드, AES-256(Steam 복호화), gzip/zip, 청크 압축 풀기(VZa LZMA, VSZa zstd), 매니페스트 파싱 |
| `steamfs.js` | 공식 맵 받기(앱 전용): `SteamContent`(목록, 맵 받기, 사용량, 2GB 정리), IndexedDB 청크 저장소, 워커용 청크 단위 VPK 읽기, `appNet()`(앱의 /relay) |
| `fzstd.js` | zstd 해제(fzstd 0.1.1, MIT, 원본 그대로 가져옴) |

## 알아낸 포맷·게임 동작
- **스태틱 프롭 solid**: 0 = 없음, 2 = bbox, 6 = vphysics.
  - solid 6인데 모델에 .phy가 **없으면** 게임에서도 충돌이 없다(보르네오 레일 `props_mining/track_*`).
  - 예전에는 이런 모델에 AABB를 대신 씌워서, 경사진 레일이 60유닛 넘는 벽이 되어 길을 막았다.
- **.phy**
  - 구조: 헤더 16바이트. solid마다 size, 그 다음 선택적인 28바이트 "VPHY" 헤더, 48바이트 compact surface. ledge 트리 노드는 28바이트이고 right offset이 0이면 leaf. ledge는 16바이트에 삼각형마다 16바이트, 점마다 16바이트.
  - 좌표 변환: IVP→Source = (x, z, -y) / 0.0254.
  - 2fort 문틀이 투명한 벽처럼 막히던 원인이 AABB였다. 지금은 hull 단위로 충돌한다.
- **func_tracktrain**: 맵 시작 시 `target`의 path_track 위치 + `height`로 순간이동한다.
  - 수레 prop_physics는 phys_constraint로 트레인에 묶여 있으니 함께 옮겨야 한다(`placeTrains`).
  - 안 옮기면 보르네오 수레가 에디터 위치(지면 위 약 160유닛)에 떠 있었다.
  - 경로를 따라 움직이는 기능은 아직 없다.
- **하늘(2D 스카이박스)**
  - worldspawn의 `skyname`을 쓴다. 면 순서는 rt, bk, lf, ft, up, dn.
  - TF2의 옆면 4개는 하나의 "side" vtf를 함께 쓰고 `$basetexturetransform scale 1 2`가 걸려 있다. 그래서 이미지가 각 면의 위쪽 절반만 덮는다.
  - 안개색은 수평선 색에서 가져온다.
  - **면 방향(2026-12-18 고침, 잠수함 패치)**: rt +X, bk +Y, lf −X, ft −Y(엔진 skytexorder가 축 순서에서 bk·lf를 바꿈). 옆면 그림은 rt → ft → lf → bk 순으로 이어진다. 예전엔 bk·lf가 뒤바뀌어 모서리 두 곳에서 하늘이 끊겼다(사용자 제보, cp_badlands). 확인은 하늘 vtf의 맞닿는 가장자리 픽셀 비교(badlands·badwater, 오차 0.2~2).
- **하늘 면(SURF_SKY 0x4, SKY2D 0x2)**: 게임에서는 스카이박스를 보여 주면서 그 뒤에 있는 것을 가린다.
  - 점프맵은 단계마다 하늘 브러시로 감싸서 다른 단계가 안 보이게 한다(jump_gaylord).
  - 뷰어는 월드의 하늘 면을 `out.skyFaces`(삼각형 위치)로 내보낸다.
  - ~~app.js는 이것을 색 없이 깊이만 쓰는 메시로 그려 뒤를 가렸다~~ → **2026-12-18 뺐다(잠수함 패치).** 엔진은 하늘 면을 그리지 않고 너머는 영역·PVS 컬링이 숨긴다. 가림막 때문에 맵 안쪽의 얇은 toolsskybox 브러시(cp_badlands x −1024~−1016) 뒤 실제 건물이 회색 판으로 가려졌다(사용자 제보). `out.skyFaces`는 해 가림 판정(lightProps)에만 쓴다.
  - 하늘 가림막만으로는 부족했다. jump_gaylord는 단계 사이에 하늘 면이 없는 곳도 있었다.
- **영역(area) 컬링**: 게임은 카메라가 있는 영역과, 영역 포털(areaportal)로 이어진 영역만 그린다.
  - jump_gaylord는 영역이 16개이고 서로 연결된 포털이 없다. 그래서 한 단계에서 다른 단계가 안 보인다.
  - 영역 정보 위치:
    - leaf의 area는 오프셋 6의 int16 하위 9비트. 단, `& 0x1ff`가 맞는지 다른 버전 맵에서는 확인하지 않았다.
    - AREAS(20)는 8바이트 단위로 numportals, firstportal.
    - AREAPORTALS(21)는 12바이트 단위로 key, otherarea, … .
  - 월드 면의 영역은 LEAFFACES로 정한다.
    - 브러시 엔티티 면, 데칼, 프롭은 leaf 목록에 없다. 그래서 위치에서 BSP 트리를 따라 내려가 영역을 찾는다(`pointArea`, `areaAt`).
    - 면 앞쪽으로 2유닛 밀어서 찾는다.
  - 그룹 키에 영역을 넣어, 메시 하나가 한 영역에만 속하게 했다.
  - app.js `updateAreas()`: 카메라 영역이 바뀌면 닿지 않는 영역의 메시를 레이어 1로 옮긴다(카메라는 레이어 0만 본다).
    - 카메라가 벽 속이나 맵 밖(영역 0)이면 전부 그린다.
    - 포털은 문이 닫혀 있어도 열린 것으로 친다.
  - 2fort는 영역들이 문 포털로 이어져 있어 거의 그대로 보인다. 다만 연결이 없는 영역 2개(3D 스카이박스로 보임)는 숨는다.
  - PVS(VISIBILITY lump)는 아직 쓰지 않는다.
- **오버레이(lump 45)**
  - 항목 하나가 352바이트다.
  - basisU = (uvp0.z, uvp1.z, uvp2.z), basisV = cross(normal, basisU), uvp3.z == 1이면 basisV를 반전한다.
- **NODRAW**: leaffaces(lump 16)에 남은 nodraw 면은 게임에서 노랗게 보이는 버그다. 뷰어도 노랗게 그린다.
- **$additive / UnlitGeneric**
  - 빛줄기 모델(예: 2fort의 `lightshaft_2fortspawnext.mdl`)은 AdditiveBlending으로 그려야 한다.
  - 일반 재질로 그리면 검은 덩어리가 된다. 텍스처가 없는 additive 재질은 아예 그리지 않는다.
- **콘텐츠 우선순위**(TF2 gameinfo): custom → tf2 VPK → tf 낱개 파일 → hl2 VPK → download.
- **충돌 brush 표시**: `k: 'clip'`(플레이어 클립), `'disp'`(디스플레이스먼트를 삼각형 프리즘으로), `prop`(모델 이름).
  - 충돌 보기 색: 파랑 월드, 주황 클립, 청록 지형, 초록 모델, 보라 움직이는 엔티티.
- **카메라**: pitch가 양수면 아래를 본다.

## TF2 VPK 위치 (테스트에 필요한 것)
- **비공개 저장소 `kimangel1210/vpkindex`**에 `tf2_misc_dir.vpk`와 `tf2_textures_dir.vpk`, 그리고 "경로 → 번호 VPK" 목록(`tf2_*_index.tsv.gz`)이 있다.
  - 새 세션에서는 add_repo로 연결해 클론한다.
  - 빠진 파일이 몇 번 VPK에 있는지 `zgrep`으로 찾아서, 그 번호 VPK만 사용자에게 요청한다.
  - 번호 VPK는 그 저장소에도 없다(크고 게임 데이터라서).
  - 게임 데이터이므로 공개 저장소(bspsrc)에는 넣지 않는다.
- 2fort 확인용: `tf2_misc_dir` + `misc_003/007/012/018`, `tf2_textures_dir` + `textures_062/082/086`.
- 보르네오 레일과 수레: `tf2_misc_020`.
- 재질별 발소리: wav는 `tf2_sound_misc_007`과 `hl2_sound_misc_002`(바닥 소리 전부. 나머지 5개는 아이템·유탄 재질이라 맵 바닥과 무관). 스크립트는 `tf2_misc_000`(surfaceproperties_tf·manifest, game_sounds_physics)과 `tf2_misc_017`(game_sounds_footsteps), 기본 재질표 `scripts/surfaceproperties.txt`는 `hl2_misc_000`. 소리·HL2 목차도 vpkindex에 있다. 번호 VPK만 열면 목록이 안 보인다(목록은 `_dir.vpk`에 있음).
- 익명 서버 depot 232250에는 소리 목차와 `.sound.cache`만 있고 소리 번호 VPK는 없다 → 앱도 TF2 폴더를 연결해야 발소리가 난다.
- 사용자에게 받은 파일은 세션 업로드 폴더(`/mnt/user-data/uploads/...`)에 있었다. 새 세션에서는 다시 받아야 한다.

## 테스트 방법
- Playwright와 Chromium이 컨테이너에 기본으로 있다. WebGL은 `--use-angle=swiftshader --enable-unsafe-swiftshader`로 켠다.
- 테스트 스크립트는 작은 HTTP 서버로 `assets/web`을 띄우고, `#vpkFiles`와 `#file`에 `setInputFiles` 하는 식이다. `window.__viewer.S`로 상태(`S.map`, `S.ents`, `S.pos`, `S.yaw`, `S.pitch`, `S.mode`)를 직접 조작한다.
- 디렉터리 업로드 테스트에서는 심볼릭 링크가 안 되니 실제 파일을 복사해야 한다.
- 헤드리스 Chromium은 프레임이 느리고 프레임당 dt가 0.05초로 잘려서, 게임 시간이 실제 시간보다 느리게 간다. 걷기 테스트는 키를 넉넉히(3초) 누를 것.
- 2fort 문틀 통과 테스트(v1.6.0): 22/24. 실패 2개는 정상이다. `001b`(-520,-652)는 원래 못 지나갔고, (640,-1221)은 BLU 스폰 문이라 RED 플레이어를 팀 벽이 막는다.
- 이동 테스트에서 `window.__viewer.moveEnv.trace(발, 발, 반크기)`로 그 자리가 벽 속인지 확인할 수 있다. 물 brush는 바닥 아래까지 걸쳐 있는 경우가 많다.
- 회귀 테스트 스크립트는 `vmf-viewer-android/tools/`에 있다. 실행 방법과 기대값은 `tools/README.md`.

## 방향성 (사용자 결정, 2026-12)
- 목표는 noclip 같은 구경용 뷰어가 아니다. **맵 안에 들어가 버튼, 트리거, 엔티티와 게임과 거의 똑같이 상호작용하는 "유사 TF2"**를 만든다.
- 대상은 **모든 맵**이다: 공식맵, 커뮤니티맵, 미니게임맵.
- **넣지 않는 것**:
  - 전투(무기, 적, 봇)
  - 멀티플레이: 혼자 보는 뷰어면 충분하다.
  - 로켓 점프와 점착 점프: 사용자가 범위 밖이라고 판단했다.
- 계획한 순서:
  1. 엔티티 지원률 조사 도구. 여러 맵에서 쓰인 클래스와 입력을 세서, 지원하지 않는 것 중 많이 쓰이는 것부터 구현한다. 뷰어에도 "이 맵의 미지원 엔티티"를 표시한다.
  2. 플레이어 상태: 팀과 병과 선택, 체력, 사망과 리스폰. 필터, trigger_hurt, 미니게임맵 때문에 필요하다.
  3. 이동을 TF2와 같게: 병과별 속도, 스카웃 2단 점프, 공중 제어, trigger_push, trigger_catapult.
  4. 엔티티 확장: 논리 엔티티, 움직이는 브러시, 점령 지점, 깃발, 화물 수레 이동, game_text.
  5. 겉모습과 소리: 까만 땅 조명, 3D 스카이박스, 물, 애니메이션, 사운드.
- 조사용 맵은 사용자가 나중에 몇 개 보내 주기로 했다.
- **TF2 이동 물리 참고 자료**: 역분석은 필요 없다.
  - Source SDK 2013이 GitHub에 공개돼 있고, 2025년 초 TF2 게임 코드도 SDK에 포함돼 공개됐다. 이동 처리는 `gamemovement.cpp`와 `tf_gamemovement.cpp`에 있다.
  - **코드를 복사하지 말 것**(SDK 라이선스). 읽고 같은 공식과 수치로 JS로 새로 구현한다.
  - 주요 수치(구현 전에 소스로 재확인할 것): 중력 800, sv_accelerate 10, sv_airaccelerate 10, sv_friction 4, sv_stopspeed 100, 계단 18, 플레이어 크기 48x48x82(앉으면 62), 병과별 최고 속도(스카웃 400 … 헤비 230), 스카웃 2단 점프.
  - 어려운 부분은 공식보다 벽에 비비며 미끄러지기와 경사면 같은 충돌 세부 동작이다. 현재 뷰어의 계단과 경사 처리에서 다듬어 간다.
  - 이 단계를 시작하면 먼저 "현재 뷰어 수치와 TF2 수치 비교표"를 사용자에게 보여 준다.
- 알려진 한계:
  - VScript(Squirrel)는 2차 목표다. VScript 없이 돌아가는 기존 맵들을 전부 완벽히 구현하는 1차 목표를 이룬 뒤에 도전한다. 조사 도구에서는 VScript를 쓰는 맵을 표시만 해 둔다.
  - SourceMod 플러그인 동작은 재현할 수 없다.
  - vphysics 물체는 근사치까지만 가능하다.
- 보류 중: "까만 땅" 조명 문제. 테스터 보고는 있지만, 가진 파일(일부 텍스처)로는 재현되지 않았다. 텍스처가 전부 있을 때만 생길 가능성이 있다. 맵 이름과 스크린샷을 받으면 다시 본다.

## 작업 계획: TF2 플레이어 이동 (grill-with-docs로 합의, 용어는 CONTEXT.md)
1. 범위는 플레이어 이동만이다. 물체 물리는 별개다.
2. SDK 공식과 고정 틱(66.67Hz)을 쓴다.
   - 가속, 마찰, 공중 가속(스트레이프, 서핑), 면을 따라 미끄러지기(최대 4번), 경사 0.7
   - 버니합 속도 제한, 공중에서 앉을 때 다리 당기기
3. 병과 9개의 속도, 눈높이, 스카웃 2단 점프를 넣는다.
4. 병과 선택 창
   - 맵을 열 때마다 팀과 병과를 묻는다. 지난번 선택을 강조하고, Enter로 바로 시작한다.
   - 스폰이 없는 맵은 병과만 묻는다.
   - 맵 안에서는 병과 버튼과 `,` 키로 연다.
   - 팀은 스폰 위치에 반영한다.
5. 움직이는 브러시에 타기, trigger_push
6. 물속 이동(수영)
7. func_respawnroomvisualizer: 상대 팀만 막는다.
8. 비행 모드와 폰 조작은 그대로 둔다.
9. 낙하 피해와 팀 문 필터는 "플레이어 상태" 단계로 미룬다.
10. 확인은 숫자 자동 테스트와 사용자가 직접 해 보기(사용자가 장면을 정함)로 한다.

### 구현 결과 (v1.6.0)
- 숫자 테스트(솔저 기준): 최고 속도 240에 약 0.12초, 멈추는 데 0.45초. 점프 높이 약 55, 앉아 점프 약 75. 점프를 누르고 있어도 자동 연속 점프는 안 된다. 스카웃 2단 점프 높이 약 110. 공중 스트레이프로 240→264.6. 30° 경사는 서고 50° 경사는 미끄러진다. 16 계단은 오르고 24는 못 오른다. 앉은 속도 80. 물속에서 2초에 94 가라앉고 점프로 떠오른다.
- 실제 맵: 보르네오 지형 착지 40/40, 2fort 팀 벽 8개 모두 상대 팀만 막음, 2fort 하수도 수영 확인.
- 몸에 끼어 시작하면 `unstick()`이 주변 36 유닛 안에서 빈자리로 옮긴다.

### v1.6.1: "얼음 위 같다" 피드백 대응 (grill-with-docs로 합의)
- **조사 결과: 이동은 TF2와 같다.**
  - SDK(`gamemovement.cpp`, `tf_gamemovement.cpp`)와 줄 단위로 대조했다.
  - 실제 브라우저에서 앱의 `step()`으로 틱 단위 측정도 했다.
  - 두 방법 모두 출발 9틱, 정지 31틱(0.465초), 착지 후 정지 31틱으로 TF2와 같았다. 착지 직후 onGround가 깜빡이지도 않았다.
  - 60·144fps에서 게임 시간이 늦어지는 문제도 없다(0.05초 dt 제한은 20fps 아래에서만 걸림).
- **SDK와 달랐던 3개를 고쳤다** (`movement.js`):
  - 뒤로 걷기는 최고 속도의 0.9배(`tf_clamp_back_speed`, 속도 100 이하는 제외)
  - 아주 느린 입력에서는 가속을 올려 줌(TF2 `WalkMove`)
  - 공중 판정 기준을 140에서 250으로(TF2 값)
  - 걷기 가속 뒤에 최고 속도로 자르는 처리도 TF2처럼 넣었다. 그래서 공중 스트레이프로 빨라진 채 착지하면 바로 최고 속도로 줄어든다.
- **폰 스틱**: 50%만 밀어도 최고 속도가 나게 했다(키보드 느낌).
- **설정 창(임시 모양)**:
  - Esc(마우스 잠금 중이면 잠금이 풀리면서 열림) 또는 HUD "설정" 버튼으로 연다.
  - 마우스 감도는 TF2 `sensitivity` 기준이다(한 카운트에 0.022 × 감도 도, FOV와 무관, 기본 5 = 예전 값).
  - 터치 감도 배율, 시야각(`fov_desired` 20~90, 기본 90), 속도계 항목이 있다.
  - `localStorage`의 `vmfviewer.settings`에 저장된다.
  - 원시 입력(`unadjustedMovement`)은 Chromium만 지원한다. 다른 브라우저에서는 OS 가속 경고를 띄운다.
  - **겉모습은 옛 밸브 VGUI(Steam) 옵션 창 스타일이다** (사용자가 GoldSrc 옵션 창 스크린샷을 줌). 올리브색 패널, 1px 입체 테두리, 각진 모서리, 탭, 눈금 슬라이더, 노란 선택 글자로 되어 있고 Steam 로고는 쓰지 않았다.
    - 탭: 마우스(터치 기기에서는 숨김), 화면, HUD, 터치
    - 버튼: 확인(저장하고 닫기), 취소·X·Esc(저장 안 한 변경을 되돌리고 닫기), 적용(저장), 기본값. 저장 전에도 바꾼 값이 바로 미리 보인다.
    - 다른 창(병과 선택, Tab 정보, 위쪽 버튼 줄)은 아직 예전 둥근 스타일이다. 설정 창을 사용자가 확인한 뒤 넓힐지 정한다.
- **속도계**: 수평 속도를 화면 가운데 아래에 표시한다. `P` 키나 설정 창에서 켜고 끈다.
- **오른쪽 위 위치 표시(v1.6.1 이후)**: TF2 `cl_showpos`와 같은 형식으로 바꿨다.
  - `pos`는 **눈(카메라) 위치**다. 예전 뷰어는 발 위치를 보여서 TF2보다 솔저 눈높이 68만큼 낮게 나왔다.
  - `ang`는 pitch(아래가 +), yaw, roll이다. `vel`은 3D 속력이다.
- **설정 창이 열려 있어도 위쪽 버튼 줄은 누를 수 있다.** 다른 버튼을 누르면 설정 창이 닫힌다. Esc가 설정 창을 열어서 위쪽 버튼을 못 누른다는 사용자 피드백 때문이다.
- **다음 단계**: 테스터가 TF2에서 `cl_showpos 1`을 켜고 같은 동작을 해서 속도계 숫자와 비교한다.
  - 숫자가 같으면 남은 원인은 "발 디딘 느낌"이 없는 것이다. 그때 시점 흔들림(bob)과 착지 효과를 추가한다.

### 앉기·착지·발소리 (TF2 SDK 기준, v1.6.2 이후)
- **TF2 앉기**(`CTFGameMovement::Duck`):
  - 땅에서는 앉기와 일어서기가 각각 0.2초다. 눈높이는 SimpleSpline으로 움직이고, 몸통(hull)과 1/3 속도는 앉기가 끝난 뒤에 바뀐다.
  - 공중에서는 즉시 앉고 즉시 일어선다. 앉을 때 다리를 20 끌어올린다.
  - **앉기와 점프를 같은 틱에 누르면 앉아 점프가 된다.** 전환 중에는 아직 FL_DUCKING이 아니라서 점프가 허용되기 때문이다. 예전 뷰어는 이게 막혀 있었다.
  - 일어선 뒤 0.3초 동안은 땅에서 다시 앉을 수 없다(duck timer). 공중에서는 점프 한 번에 두 번까지만 앉을 수 있다. 일어서는 중에는 다시 앉을 수 없다.
  - 공중에서 일어서려면 발아래 20 유닛이 비어 있어야 한다. 아니면 앉은 채 착지한 뒤 땅에서 0.2초 동안 일어선다.
  - **씨탭(crouch tap)**:
    - 앉기를 0.2초가 끝나기 전에 떼고, 일어서는 중에 점프하면 공중에서 몸이 20 내려가 점프가 낮아진다(솔저 기준 55 → 약 34).
    - 원인은 Source의 `CanUnduck`/`FinishUnDuck`이 몸통이 다 앉지 않았어도 공중에서는 "발 20 내리기"를 전제로 동작하는 것이다.
      - 점프 직후에는 아래 공간이 없어서 그 자리에서 앉은 상태로 바뀐다(시점이 툭 내려감).
      - 그 뒤 공간이 생기면 발을 20 내리고 선다.
    - 그래서 `canUnduck`과 `finishUnduck`은 `P.ducking`과 상관없이 SDK와 똑같이 동작해야 한다. 사용자가 짚어 준 동작이다.
- **착지**(`CheckFalling`):
  - 낙하 속도가 350 이상일 때만 화면이 롤(낙하 속도 × 0.013도)로 기울었다가 스프링처럼 돌아오고 착지 소리가 난다. 스카웃은 피해를 입는 낙하(580 초과)에서만 그렇다.
  - 보통 점프(약 289)에는 아무 효과가 없다. TF2에는 카메라 흔들림(bob)이 없어서 넣지 않았다(사용자 합의).
- **발소리**:
  - 간격은 `remap(최고 속도, 200~450 → 0.4~0.2초)`에 걷기면 +0.1초, 앉았으면 +0.1초를 더한다. 걷기·달리기 기준은 최고 속도의 0.3·0.8배(앉으면 0.25·0.3배)이고, 볼륨은 흙 기준 0.25/0.55다.
  - **지금은 흙바닥 소리(Dirt.StepLeft/Right = dirt1·3 / dirt2·4) 하나만** 쓴다. 바닥 재질별 소리는 아직 없다.
  - 소리 VPK(`*_sound_misc_*.vpk`)는 `GAME.sound`에 따로 둔다. 맵 로더(워커)에는 넘기지 않고, "이 브라우저에 기억"할 때는 VPK 대신 쓰는 wav만 꺼내 낱개 파일로 저장한다.
  - **TF2는 `sound/player/footsteps/dirt*.wav`를 `tf2_sound_misc_007.vpk`에 자기 것으로 갖고 있어서 hl2 것을 덮어쓴다.** hl2 쪽은 `hl2_sound_misc_002.vpk`에 있다(44.1kHz 16비트 PCM, 브라우저에서 바로 재생됨).
- **입력 지연**: WebGL 컨텍스트를 `desynchronized: true`로 만들고, 마우스는 `pointerrawupdate`(지원 시)로 받는다.

### 맵 목록·최근 맵 (편의성, grill-with-docs로 합의)
- **파일 선택 창을 TF2 경로에서 열 수는 없다.** 조사 결과는 다음과 같다.
  - 웹은 시작 경로를 지정할 수 없다.
  - File System Access API의 `startIn`과 저장된 핸들은 Chrome이 `Program Files (x86)` 안쪽 전체를 차단해서(kBlockAllChildren) Steam 기본 경로에서는 쓸 수 없다. 일반 `<input type=file>`은 이 차단을 받지 않는다.
  - `<input type=file>`은 브라우저 프로필 전체에서 마지막으로 고른 폴더에서 열린다.
- **대신 타이틀 화면에 맵 목록을 둔다.**
  - TF2 폴더를 연결하면 브라우저가 폴더 안 모든 파일을 넘겨주므로, `tf/maps`와 `tf/download/maps`의 `.bsp`로 목록을 만든다. 이름이 같으면 `tf/maps`가 이긴다.
  - 검색이 되고, 맨 위에 최근 맵 5개가 있다.
- **재방문**:
  - 맵 이름 목록은 OPFS `maps-cache/index.json`에 저장된다. 저장이 켜져 있으면 연 맵도 `maps-cache/`에 저장된다(콘텐츠와 합쳐 4GB, 오래 안 연 것부터 지움).
  - 저장 안 된 맵은 흐리게 보이고, 누르면 폴더를 다시 연결하라고 안내한다.
- **TF2 폴더를 연결하면 바로 "기억할까요?"를 묻는다**(`#rememberAsk`). 저장 방식은 아래 "저장(기억하기) 재설계" 절을 참고한다(v1.6.6부터 VPK를 복사하지 않음).
- 다른 드라이브의 Steam 라이브러리용 핸들 기억(복사 없이)은 넣지 않았다(사용자 합의, 필요하면 나중에).

## 저장(기억하기) 재설계 (v1.6.6, 코드 완료, 배포 전)
사용자 보고: 예전 "기억하기"는 VPK 전체(약 15GB)를 OPFS `tf2-content/`에 복사했다. 복사가 중간에 끊기면 manifest가 없어서 "기억 지우기" 버튼도 보이지 않았다.
- **연 맵이 실제로 읽은 파일만 저장한다.**
  - `worker.js`가 `fs.get(...).read()`를 감싸서 읽은 경로를 `done` 메시지의 `used`로 보낸다.
  - `app.js keepMapContent()`는 `CONTENT.queue`로 한 번에 한 맵씩 처리한다. 맵 BSP는 `maps-cache/`에, 콘텐츠 파일은 `content/`(`c0`, `c1`… + `index.json`: 경로 → {f, s, t})에 저장한다. 발소리 wav(`STEP_FILES`)도 함께 저장한다.
  - 두 폴더를 합쳐 **4GB(`STORE_MAX`) LRU**로 관리한다(`trimStore`). 방금 연 맵이 쓴 것은 지우지 않는다.
  - `index.json`은 200개마다 쓴다. 지우기는 폴더째 지우므로 장부가 어긋나도 항상 깨끗이 지워진다.
- **재방문**: `loadStoredGame()`이 `content/`의 파일을 낱개 파일(prio `tf`)로 `GAME.files`에 넣고 `GAME.stored = true`로 둔다. 폴더를 연결하면 폴더가 우선이다.
- **설정**: localStorage `vmfviewer.store`. **v1.11.13부터(사용자 결정) `'off'`가 아니면 저장한다(기본 켬, 묻지 않음).** `#rememberAsk`(기억하기/이번만 질문)는 없앴다. 끄기는 설정 → 저장. 처음 저장할 때 `navigator.storage.persist()`를 요청한다.
  - 기억하기 = `'on'`이다. 이미 열어 둔 맵도 바로 저장한다.
  - 이번만 = 아무것도 기록하지 않고 다음 연결 때 다시 묻는다.
  - 저장이 꺼져 있으면 맵 캐시도 쓰지 않는다. 맵 이름 목록과 최근 맵은 작아서 항상 저장한다.
- **설정 창 "저장" 탭**(Android 앱에서는 숨김):
  - "저장" 체크와 "사용 중 X / 4GB" 표시, "저장된 데이터 지우기" 버튼이 있다.
  - 지우기는 `content/`, `maps-cache/`, `tf2-content/`를 지우고 이름 목록만 남긴다.
  - 확인·취소와 상관없이 바로 적용된다.
- **옛 `tf2-content/`**: 첫 접속 때 자동으로 지우고 안내 문구를 띄운다(옮기지 않음).
- 테스트: `tools/storetest.js`(가짜 VPK 만드는 법은 tools/README). 결과는 다음과 같았다.
  - 옛 복사본 삭제와 안내 문구 확인
  - 이번만 → 콘텐츠 0개, 다음 연결 때 다시 물음
  - 기억하기 → 맵과 파일 8개 저장
  - 새로고침 후 폴더 없이 텍스처 2/2
  - 지우기 → 0 MB
  - 오류 0
- **실제 TF2 폴더로는 아직 확인하지 않았다.** 2fort 하나에 실제로 얼마가 저장되는지 사용자 확인이 필요하다.

## 내부 개선: 문·모델 애니메이션·모델 조명 (grill-with-docs로 합의, 2026-12)
사용자 보고: 문이 안 열리거나 90° 돌아가 있다(충돌은 정상). 군데군데 빛이 안 통해서 새까맣다. 참고 맵 arena_granary, pl_badwater, cp_badlands와 `tf2_misc_004/007/008`를 받았다(새 세션에서는 다시 받아야 함).
- **원인**:
  - granary·badwater: 보이는 문 모델(prop_dynamic)이 func_door에 `parentname`으로 붙어 있는데 뷰어가 부모 연결을 몰랐다. granary는 `tf_logic_arena` OnArenaRoundStart로 연다.
  - badlands: `door_slide_large_dynamic.mdl`(뼈대 13개 셔터 문, 시퀀스 idle/open/close)에 func_door가 `SetAnimation open/close`를 보낸다. 기본 자세(bind pose)가 옆으로 선 판이라 90°로 보인다.
  - 모델 조명: 공식 맵에는 스태틱 프롭마다 구운 정점 조명 `sp_N.vhv`(LDR)와 `sp_hdr_N.vhv`가 pak에 있다. 뷰어는 가장 가까운 앰비언트 샘플 하나만 썼다.
- **합의한 순서** (단계마다 사용자에게 보여 주고, 배포는 말할 때만):
  1. **부모 연결 + 아레나 라운드 시작 — 완료.**
     - `entities.js`의 `children`, `_place`, `_kill`이 담당한다. 부모의 이동·회전을 자식 바디(`ownOff`/`ownRot`에 부모 변환을 합성)와 프롭(`props[i].frame` → app.js `moverMatrix`)에 적용한다.
     - 부모가 Kill되면 자식도 Kill된다.
     - 아레나: 10초(`ARENA_PREROUND`) 안내 뒤 `onarenaroundstart`를 보낸다.
     - 확인: granary 문 모델이 114 올라감(스크린샷), badwater 게이트가 함께 내려가고 Kill됨.
  2. **모델 애니메이션 — 완료.**
     - `mdl.js parseSkeleton`이 뼈대가 2개 이상인 모델만 처리한다. 뼈대(rest pos/quat/rot, posscale/rotscale, poseToBone)를 읽고, 시퀀스(blend 0)의 모든 프레임을 뼈대별 위치+쿼터니언으로 풀어 둔다.
       - 지원: RAWROT(Quaternion48), RAWROT2(Quaternion64), RAWPOS(Vector48), ANIMROT/ANIMPOS(RLE), 섹션.
       - 외부 .ani 블록, delta 애니메이션, 블렌드는 건너뛰고 rest 자세로 둔다.
       - 정점마다 뼈대 가중치(VVD)도 읽는다.
     - `anim.js`: `poseAt`(프레임 보간, 루프면 감고 아니면 마지막 프레임에서 멈춤)과 `skinMesh`(CPU).
     - `entities.js`: 맵을 열면 `DefaultAnim`, 없으면 0번 시퀀스를 재생한다.
       - 지원 입력: `SetAnimation`, `SetDefaultAnimation`, `SetPlaybackRate`.
       - 끝나면 `OnAnimationDone`을 보낸다. 그 뒤 `HoldAnimation`이 아니면 기본 애니메이션으로 돌아간다.
     - `app.js updateAnims()`: 바뀐 프롭만 다시 스키닝한다. 애니메이션 모델은 프롭마다 정점 복사본을 둔다.
     - 확인:
       - badlands 셔터 문이 닫힘 상태로 문간을 막고, Open 뒤 말려 올라감(스크린샷).
       - `tools/animtest.mjs`: rest 자세 오차 0, idle 크기 192x58x128.
     - `Skin` 입력(badwater `door1_prop`)은 아직 없다.
  3. **스태틱 프롭 구운 조명 — 완료(게임과 밝기 직접 비교는 못 함).**
     - `bsp.js vertexLighting`이 pak의 `sp_<스태틱 프롭 번호>.vhv`를 읽는다.
       - 형식: 버전 2, checksum@4(= MDL checksum@8), 메쉬 헤더 28바이트(@40부터 lod, count, offset), 색은 BGRA.
       - 정점 순서는 LOD0 strip group 순서(mdl.js가 메쉬를 만드는 순서)다. 메쉬 로컬 orig 인덱스가 아니다.
     - 셰이더(`baked`): 선형 빛 = pow(byte/255*2, 2.2).
     - granary: 모델 있는 프롭 108개 중 105개 적용. 빠진 3개는 vhv가 없거나 정점 수가 다르다.
  4. **움직이는 모델 직광 — 완료.** `bsp.js lightProps`의 뒷부분이 담당한다.
     - 대상: 구운 조명이 없는 모델.
     - worldlights 럼프(LDR 15, 없으면 HDR 54)를 읽는다. 버전 1이면 레코드가 100바이트다(normal 뒤에 shadow_cast_offset).
     - 유형별 처리:
       - 표면 광(0)과 감쇠값이 모두 0인 빛은 거리 제곱으로 줄어든다.
       - 스폿(2)은 stopdot/stopdot2/exponent로 원뿔 감쇠를 적용한다.
       - 해(3)는 하늘이 보일 때만 켠다. 해 쪽으로 BSP 잎을 걷다가 처음 닿은 고체가 하늘 삼각형이어야 한다.
       - 큐브에 이미 들어간 빛(flags&1), 하늘 앰비언트(5), quake 빛(4)은 건너뛴다.
     - 모델 중심에서 센 순서로 보이는 빛 4개(점광은 8유닛 간격 잎 검사로 가림 판정)를 `p.dlights`에 둔다. 셰이더는 램버트로 더한다. 나머지는 큐브 면에 접어 넣는다.
     - 단위는 큐브와 같다. badwater 해 2.7은 해 드는 바닥 라이트맵 최고값 약 1.6과 맞는다.
     - 위치는 생성 시점 기준이다. 문이 움직여도 다시 계산하지 않는다.
     - 확인: badwater 철창 문(2952 -800)이 검정에서 햇빛으로 바뀜.
- **검은 월드 바닥 — 고침.**
  - 원인: 디스플레이스먼트 라이트맵을 텍스처 벡터로 투영하고 있었다. 실제로는 격자에 깔린다.
    - 시작 꼭짓점(dispinfo start에 가장 가까운 꼭짓점)이 루셀 (0,0)이다.
    - 시작→다음 꼭짓점 변이 t축(`lsize[1]`), 시작→이전 꼭짓점 변이 s축(`lsize[0]`)이다.
  - 근거: 이웃한 디스플레이스먼트끼리 맞닿은 변의 빛 차이(로그 평균)가 0.24~0.48에서 0.006~0.015로 줄었다(granary, badlands, badwater).
  - 확인: 사용자 사진 3 위치(granary 시선 -2306 -1437 -321)의 사일로 밑 땅이 검정에서 햇빛으로 바뀜.

- **badwater 문 앞 밝은 땅 — 재질 기능 보강.** 사용자 스크린샷의 문 앞(-216 -560)이 주변보다 밝고 매끈했다.
  - 원인:
    - 그 자리는 `nature/dirtroad001a` 오버레이다. 이 재질은 `$detail overlays/detail004`(mod2x)로 어둡고 거친 결을 얹는데, 뷰어는 `$detail`을 몰랐다.
    - 바닥의 WorldVertexTransition 두 번째 텍스처도 무시하고 있었다.
  - 이제 처리하는 것:
    - `$detail`: 블렌드 모드 0(mod2x), 1(더하기), 2(디테일 알파로 덮기). 감마 공간에서 섞는다.
    - `$basetexture2`: 디스플레이스먼트 정점 알파(dispvert @16, 0..255)로 섞는다.
    - 디스플레이스먼트 위 오버레이: 격자 라이트맵을 쓰고, 지형 높이에 맞춰 덮는다. 32유닛 격자로 나눈다.
  - 확인: 가짜 텍스처 VPK로 섞임과 디테일을 눈으로 봤다(갈색→초록, 체커). 실제 텍스처로는 확인하지 못했다.

## 조사: 폰 앱이 Steam에서 콘텐츠를 직접 받기 (2026-12-11 시험)
- 시험 환경: 개인 환경 `bspsrc-steam`. 허용 주소는 api.steampowered.com, cmp1-iad1.steamserver.net, cache1-lax2.steamcontent.com, steampipe.akamaized.net이다.
- 도구: node-steam-user 5.3 (`webCompatibilityMode`), `NODE_USE_ENV_PROXY=1`.
  - CM 서버를 하나로 고정하려고 라이브러리에 한 줄 패치를 넣었다.
  - `getContentServers`를 허용된 캐시 서버로 덮어썼다.
  - 시험 스크립트는 scratchpad에만 있다(저장소에 없음).
- 결과:
  - 익명 로그인으로 TF2 전용 서버(앱 232250)의 앱 정보, 디포 키, 매니페스트(파일 이름 복호화 포함), 1MB 청크 다운로드(약 0.1초, SHA1 일치)가 모두 된다.
  - 디포 232250(14.3GB)에는 공식 맵 243개(`tf/maps/*.bsp`, 11.2GB), `tf2_misc_dir`, `tf2_misc_000~021`(모델, vmt 등), `hl2_misc`, `platform_misc`가 들어 있다.
  - **텍스처 데이터(`tf2_textures_0xx.vpk`)는 없다.** `tf2_textures_dir.vpk`(목차, 2MB)만 있다. misc VPK에는 vtf가 0개다.
  - 매니페스트에 파일별 청크 오프셋이 있다. 그래서 VPK 안의 필요한 바이트 범위만 청크 단위로 받을 수 있다.
- 결론:
  - 계정 없이 맵, 모델, 재질 정의까지는 받을 수 있다.
  - 텍스처는 클라이언트 앱 440 디포에 있어서 사용자 Steam 로그인이 필요하다(TF2는 무료라 무료 계정이면 될 것으로 보이지만 확인 안 함).
  - 웹 브라우저에서 CDN을 직접 부를 수 있는지(CORS)는 시험하지 않았다. APK는 Java 쪽에서 부르면 제약이 없다.

## 공식 맵 받기 (앱 전용, v1.7.0, grill-with-docs로 합의)
- 앱 타이틀에 공식 맵 243개 목록(이름순, 검색, 크기, "받음" 표시). 누르면 .bsp를 받고(진행률, 취소) 모델·재질은 로딩하면서 청크 단위로 받는다. 텍스처는 없다(서버 디포에 없음): 월드는 라이트맵과 반사색, 모델은 회색.
- 저장: IndexedDB `steam`(청크, 메타). 최대 2GB, 오래 안 연 맵부터 지운다. 받다 만 맵도 기록해서 다음에 이어 받는다. 설정 "저장" 탭에 사용량과 "모두 지우기"(목록은 남김).
- 맵 하나 대략: pl_badwater는 처음 약 20~25초(bsp 16MB + 모델·재질 약 65MB 다운로드), 다시 열 때 약 5초(네트워크 없음). 맵당 저장 약 60MB.
- **CM은 웹 페이지 Origin이 붙은 WebSocket을 403으로 거부한다**(Origin 없으면 101). 그래서 앱 Java(`SteamRelay.java`, claude/android)가:
  - `/relay?u=https://...`: CDN·웹 API를 대신 받아 준다(CORS 없음). Steam 호스트만 허용.
  - `/relay-ws`: `ws://127.0.0.1:포트/토큰/`을 준다. 그 주소로 온 연결을 Origin을 빼고 `wss://<cm>/cmsocket/`로 그대로 잇는다. *.steamserver.net만.
  - https 페이지에서 `ws://127.0.0.1`은 혼합 콘텐츠로 막히지 않는다(Chromium에서 확인, isSecureContext true). 매니페스트에 `usesCleartextTraffic`을 켰다.
- 웹사이트에서는 쓸 수 없다(CORS, Origin). 웹에서는 `IN_ANDROID_APP`이 아니면 이 코드가 돌지 않는다. 사용자 결정(v1.7.0): 중계 서버는 두지 않고, Android 브라우저에서는 `#appPromo`로 앱 안내와 APK 링크를 보여 준다.
- APK는 `claude/pages` 루트의 `VmfViewer.apk`로 함께 배포한다(맵·게임 데이터 없음). APK를 새로 빌드하면 웹 배포 때 이 파일도 바꿀 것.
- 테스트: scratchpad의 `app/server.mjs`가 앱 흉내(정적 파일 + /relay + /relay-ws, 허용된 CM·CDN 호스트로 고정)를 내고, Playwright가 `--host-resolver-rules`로 appassets.androidplatform.net을 이 서버로 돌린다. Playwright `proxy` 옵션은 루프백도 프록시로 보내므로 relay-ws 주소를 appassets 호스트로 주거나 `--proxy-server`/`--proxy-bypass-list`를 직접 넘긴다. 저장소에는 아직 없다.
- 아직 폰에서 확인 안 함: WebView가 워커의 `/relay` fetch를 shouldInterceptRequest로 넘기는지, 실제 속도.

## 폰 최적화: 화질 단계 (v1.8.0, grill-with-docs로 합의)
- 기준(최적화 전, 사용자 폰, 앱 1.7.1, pl_badwater): BLU 스폰 안 23fps, 스폰 밖 24fps. 목표는 대부분 60fps, 최악 30fps 이상.
- **화질 단계** `SET.quality`(''이면 기기 기본: PC 높음, 터치 기기·앱 보통). 표 `QUALITY`(app.js). 설정 "화면" 탭에 높음/보통/낮음 버튼.
  - 높음: 픽셀 비율 최대 2, MSAA, 자동 해상도 끔. 보통: 최대 1.5, MSAA, 자동 해상도. 낮음: 1, MSAA 끔, 자동 해상도, 프롭 사라짐 거리 ×0.7, 안개 ×0.6, 텍스처 512(외부 256), 모델 직접광(dlights) 끔.
  - MSAA는 WebGL 컨텍스트를 만들 때 정해져서, 단계가 바뀌면 다음 맵을 열 때 렌더러를 새로 만든다(`ensureRenderer`). 텍스처 크기도 다음 맵부터. 나머지는 바로.
- **자동 해상도** `autoResolution`: 실제 프레임 시간으로 1초 평균 fps가 50 미만이면 배율 -0.1(바닥 0.6), 58 이상이 3초면 +0.1. fps 옆 `×1.2`는 지금 픽셀 비율. fps 표시는 이제 실제 시간 기준(전에는 dt를 0.05로 자른 값이라 20 아래가 안 보였다).
- **프롭 사라짐 거리**: 스태틱 프롭 럼프(v4+) 36·40바이트의 fademin/fademax, prop_* 엔티티의 fademindist/fademaxdist(`fadeRange`, vmf.js). 끝 거리 밖은 정점 셰이더에서 버리고, 시작~끝은 점무늬(interleaved gradient noise)로 버린다.
- **정적 프롭 묶기** `buildStaticBatches`: 움직이지 않는 스태틱 프롭(애니메이션·반투명·additive 제외)을 텍스처×구역×4096 칸마다 한 메시로 합친다. 정점마다 빛을 미리 계산해 vlight 바이트(감마, ×0.5)로 넣는다(구운 조명은 그대로, 아니면 앰비언트 큐브+직접광, 틴트·무텍스처 색 포함). 사라짐 거리가 있는 프롭은 중심과 거리를 정점 속성으로.
- **무텍스처 월드 면 묶기** `mergePlain`: 텍스처 없는 불투명 면(Steam 공식 맵은 전부)을 구역마다 한 메시로, 색은 정점마다.
- 결과(헤드리스, 같은 시점): 그리기 호출 1676 → 545, 묶기 전후 그림 차이 0.01% 픽셀. `?nobatch`를 주소에 붙이면 프롭 묶기를 끈다(비교용).
- v1.8.0 사용자 평가: "그런대로 괜찮네".

- **v1.10.3부터(사용자 결정): 그림이 바뀌지 않는 최적화(정적 프롭 묶기, PVS, 무텍스처 면 묶기)는 모든 곳에서 켠다**(`CULL = true`). 화질 단계·자동 해상도·프롭 사라짐은 여전히 앱에서만(`OPTIMIZE`). 계기: PC 웹 badwater에서 맵을 가로질러 보면 프롭 그리기 호출 1339번으로 130fps. 헤드리스 같은 시점: 호출 1446 → 1020, 삼각형 20만 → 12만, 그림 차이는 fps 글자뿐(테스트 VPK에 모델이 빠져 묶이지 않는 자리표시 상자가 많아, 전체 설치에서는 더 줄어든다).
- **적용 범위(사용자 결정, v1.9.0 이후): 최적화는 Android 앱에서만**(`OPTIMIZE = IN_ANDROID_APP`). 앱 밖(PC·모바일 웹)은 화질 메뉴를 숨기고 `FULL`(픽셀 비율 최대 2, MSAA, 자동 해상도·프롭 사라짐·묶기·PVS 없음)로 v1.7.1처럼 그린다. fps 표시 수정만 공통.

## PVS (v1.9.0)
- bsp.js: 잎의 클러스터(dleaf +4), vis 럼프(클러스터별 PVS 오프셋, 0 바이트 뒤 개수로 압축), 잎 상자(+8). 월드 면은 leaffaces로 자기 클러스터 목록을 얻고, 디스플레이스먼트는 leaffaces에 없어서 상자가 닿는 잎들, 스태틱 프롭은 럼프의 잎 목록(firstLeaf +26, leafCount +28)을 쓴다. 같은 클러스터 목록은 "시그니처" 번호 하나(`out.vis.sigs`). 그룹마다 삼각형별 시그니처 `sigs`(없으면 -1 = 항상 그림). 브러시 엔티티와 오버레이는 -1.
- app.js `pvsIndex`: 메시의 삼각형을 시그니처 순으로 정렬한 인덱스를 한 번 만든다. `updatePvs`: 카메라 클러스터가 바뀌면 보이는 시그니처의 범위만 동적 인덱스 버퍼에 복사하고 drawRange를 줄인다(그리기 호출은 그대로, 빈 메시는 숨김). 카메라가 벽 속·맵 밖(클러스터 -1)이면 전부 그린다.
- 결과(pl_badwater, 헤드리스): 삼각형 스폰 안 85만 → 23만, 밖 83만 → 32만, 높은 곳 78만 → 27만. 그림 차이 없음. 클러스터 변경 한 번 0.5ms(최대 2.6ms, PC). `?nopvs`로 끌 수 있다(비교용).

## 경사로·서프 이동 (grill-with-docs로 합의, 2026-12-13)
- **경사로 버그(사용자 증상 "쭈욱 올라가지 않고 덜컹"):** 경사로를 미끄러져 오를 때 반올림 오차로 같은 면에 한 틱에 두 번 부딪히면, `tryPlayerMove`가 이를 두 면이 만나는 모서리로 보고 속도를 0으로 만들었다(소스 엔진의 "램프버그"와 같은 원리). 같은 면(법선 내적 > 0.99)이면 그 면 쪽으로 0.01 밀고 계속한다(Quake 3 방식). 합성 경사로 858번 중 376번 멈추던 것이 0번(`tools/ramptest.mjs`), surf_utopia_v3에서 멈춤 14 → 4(남은 4개는 경사로 끝 벽).
- 위로 향하는 속도가 250 아래로 떨어지면 땅으로 판정되어 걷기 속도로 줄어드는 건 TF2 원래 동작이라 그대로 둔다.
- **베벨 면:** `movement.js addBevels`가 브러시 꼭짓점을 구해 축 방향 면과 "모서리 × 축" 면을 더한다(컴파일러 vbsp가 월드 브러시에 넣는 것과 같은 종류). BSP 월드 브러시는 원래 베벨이 들어 있어 달라지는 게 거의 없고, 디스플레이스먼트 삼각형(`triPrism`), phy 충돌체, VMF 브러시의 이음매에 걸리는 것을 줄인다. 처음 부딪힐 때 계산해 `b._tp`에 둔다.
- 남은 한계: 디스플레이스먼트로 만든 휘어진 서프 경사로는 삼각형 이음매가 오목한 곳에서 여전히 조금씩 걸린다(합성 테스트 34 → 11번). 소스 엔진도 같아서 서프 맵은 보통 브러시로 만든다.
- **시점:** 계단·경사에서 눈은 발을 초당 150유닛으로 따라가고 최대 18유닛까지 뒤처진다(소스 SmoothViewOnStairs와 같은 방식). 공중, 움직이는 발판 위, 앉는 중에는 바로 따라간다. `S.eyeZ`. `playerTick`이 돌려주는 높이 변화는 이제 안 쓴다.
- **공기 가속(sv_airaccelerate):** 설정 → 이동 탭. 자동이면 맵 파일 이름이 `surf_`로 시작할 때 150, 아니면 10. 직접 입력은 1~1000. `SET.airAuto`, `SET.airAccel` → `moveEnv.airAccel`.

## 재질별 발소리 (같은 합의, 2026-12-13)
- 게임 파일에서 읽는다(뷰어에 게임 데이터를 넣지 않음). `footsteps.js loadStepTable`: `scripts/surfaceproperties_manifest.txt`가 나열한 파일을 순서대로 읽어 재질별 stepleft/stepright(`base` 상속, 뒤 정의가 키별로 덮어씀), `game_sounds_footsteps.txt` 다음 `game_sounds_physics.txt`에서 `*.StepLeft/Right` 소리의 wav 목록과 pitch(먼저 정의된 것). 유리·고무 같은 몇 재질은 physics 쪽에만 있다. 없는 재질은 default(콘크리트). 스크립트가 없으면(소리 VPK만 연결) 예전처럼 모두 흙 소리.
- 재질 정하기(bsp.js `assignSurfaces`): 브러시 면마다 brushside의 texinfo → 재질 이름 → vmt의 `$surfaceprop`(patch는 include에서 물려받음) → `b.surfs[면]`. 디스플레이스먼트 충돌 삼각형은 세 꼭짓점 섞임 합이 1.5 넘으면 `$surfaceprop2` → `b.surf`. 프롭 충돌체는 MDL 헤더 surfacepropindex(+308) → `b.surf`. 텍스처 없이 연 공식 맵은 재질을 모른다(어차피 소리도 없음). VMF 맵은 아직 안 함.
- 이동(movement.js): `clipBoxToBrush`가 맞은 브러시와 면 번호를 `tr.brush/tr.side`에 남기고, `surfaceOf(tr)`가 재질을 준다(베벨 면이면 가장 비슷한 방향의 면). `categorizePosition`이 땅에 설 때 `P.surf`. 이벤트 `{type: step|jump|land, vol, side, surf}`. 점프는 1.0, 착지는 기존 0.5/0.85/1. 발목 물은 `water`(걷기 0.2/뛰기 0.5, 0.4/0.3초 간격), 무릎(키의 20%) 물은 `wade`(0.65, 0.6초). 음량은 게임처럼 스크립트 volume이 아니라 이 값, 높낮이는 스크립트 pitch 범위에서 무작위.
- 발소리 내용은 `stepFs`(소리·misc VPK, 낱개 sound/·scripts/만)로 따로 연다. 예전에는 저장용 `CONTENT.fs`(텍스처 VPK까지 전부)를 같이 써서, 폴더 연결 중에 이전 내용이 늦게 끼어들 수 있었다(`CONTENT.gen`으로 막음). 열기에 실패하면 다음 발걸음에서 다시 시도하고, 고른 재질의 wav가 하나도 없으면 기본 재질 소리로 낸다. v1.10.0에서 사용자 환경 발소리가 안 났음(v1.9.0은 났음, 헤드리스에서는 재현 안 됨).
- 재생(app.js): `stepState` → 표, wav는 처음 쓸 때 한 번 디코드(`stepBuffer`). 맵을 열 때와 소리 잠금 해제 때 그 맵 재질들의 소리를 미리 디코드(`prepareSteps`). 기억하기는 맵과 함께 표가 쓰는 스크립트와 wav(약 120개)를 저장한다.
- 확인: badwater에서 흙 바닥 → dirt1~4, 금속 프롭 → metal, 유리 → glass_sheet_step, 점프도 같은 재질(`tools/surfsteptest.js`). 면 번호 대응은 브러시 105개 중 103개 일치(2개는 위를 향한 면이 둘인 브러시라 정상).

## 뼈 하나짜리 모델 (2026-12-13)
- 증상(사용자 스크린샷): badwater 마지막 구덩이 옆 땅판(`hybridphysx/badwater_destruction_before.mdl`)이 구멍 뚫린 벽처럼 수직으로 서 있었다.
- 원인: mdl.js는 뼈가 2개 이상인 모델만 뼈로 자세를 잡고, 뼈 하나짜리는 정점을 그대로 썼다. 게임은 뼈 하나여도 그 뼈를 거쳐 그린다. 이 모델은 세운 채로 만들어져 있고 뼈가 90° 눕힌다(정점은 y=0 평면, 헤더 hull은 z≈0으로 납작).
- 고침: 뼈 하나짜리는 첫 시퀀스 첫 프레임의 뼈 행렬(`poseAt(…, 0, 0)`)을 정점·법선에 한 번 적용한다(항등이면 건너뜀). badwater의 뼈 하나짜리 모델 86개 모두 적용 뒤에도 자기 hull 안에 있다. 모델 파일은 `tf2_misc_002`.

## 물 (Water 셰이더, v1.11.5 배포)
- bsp.js: Water 재질에서 $fogcolor/$fogstart/$fogend, $refractamount, $refracttint, $reflecttint, $normalmap(애니메이션 프레임, 256px 이하·32장 넘으면 한 장 걸러), $bottommaterial(물속 안개), $envmap(맵 안 큐브맵, 64px 이하로 6면)을 읽어 `m.water`와 `map.waterTex`로 넘긴다. 맵 패치 재질(`maps/<맵>/water/...`가 `water/water_2fort` include)도 처리. 게임 파일이 없으면 `water/…`·`…/water_…` 이름은 기본값 물로 그린다.
- app.js `makeWaterMesh`/`renderWithWater`: 물은 레이어 1. 물이 보이면 물 없이 그린 화면을 렌더 타깃(색+깊이)에 그리고, 화면에 깊이째 복사한 뒤 물만 덧그린다. 셰이더: 노멀 프레임 15fps 교차, $bumptransform Sine(16·24초) 이동, Fresnel, 굴절(물 앞 물체는 굴절 안 함), 들여다보는 물 두께로 $fog 탁해짐, 큐브맵은 6면 평균색으로 반사. 앱 화질 '낮음'은 굴절 없이 반투명.
- 물은 렌더 레이어 2(`WATER_LAYER`). 레이어 1은 닫힌 areaportal 뒤 물체를 숨기는 데 쓴다(겹치면 물이 장면 패스에 섞여 피드백 루프 오류).
- 멀티샘플 렌더 타깃의 깊이 텍스처는 GPU에 따라 비어 온다(EXT_multisampled_render_to_texture). 그래서 굴절용 사본은 늘 멀티샘플 없이: MSAA면 화면은 평소대로, 사본은 절반 해상도로 한 번 더 그린다. MSAA가 없으면 사본을 깊이째 화면에 복사.
- 물 면은 한쪽만(FrontSide): 윗면은 위에서, $bottommaterial 아랫면은 물속에서만 보인다. 양면이면 위에서 아랫면 안개색이 덮인다.
- 굴절은 게임처럼 화면 좌표를 normal.xy × $refractamount만큼 민다. 실제 2fort 스크린샷(사용자 제공)과 비슷: 바닥 모래가 비치고 크게 일렁임.
- 카메라가 물 브러시 안이면 전체 안개를 $bottommaterial 안개색·거리(fogEnd×0.15)로 바꾼다.
- 테스트: 스크래치패드 `wgame/tf/materials/water`(게임 vmt·tfwater001_normal.vtf, 저장소에 넣지 않음)를 #vpkDir로 연결하고 cp_2fort. 

## 배포 전 앱 확인 (v1.11.5 사고 뒤)
- 앱은 `#pFullItem`(전체 화면)을 지운다. 지워지는 요소를 건드리는 코드가 앱에서만 멈췄다(1.11.5 시작 화면 먹통, 1.11.4부터 맵 진입 멈춤). 앱·홈 화면 웹앱에서 지우는 요소는 늘 있는지 확인하고 쓸 것.
- 배포 전 반드시: scratchpad `app/server.mjs`(앱 흉내, 80/443 포트)를 띄우고 `node app/run.cjs cp_steel`로 공식 맵 받기→맵 진입까지, pageerror 없는지 본다.

## 논의 중: 웹에서 공식 맵 받기 (2026-12-14, 사용자가 나중에 다시 하자고 함)
- 확인: Steam CDN 청크 응답에 CORS 헤더 없음(github.io Origin으로 cp_steel 청크 요청, 200이지만 Access-Control 없음). CM은 Origin 붙은 WebSocket 거부. 그래서 중계 필수.
- 제안: Cloudflare Workers 무료 중계(앱 SteamRelay.java와 같은 규칙 + 사이트 출처 검사). 청크마다 요청하면 맵당 100~150 요청이라 하루 10만 한도에 약 700번 → 청크 묶어 받기(요청당 바깥 요청 최대 50)로 맵당 5~10 요청. CM 연결은 1요청. 한도 숫자는 구현 때 최신 확인.
- 사용자: 텍스처 없는 맵은 의미 적다고 봄. 텍스처는 앱 440 디포(계정 필요). 안: Steam QR 로그인(비밀번호 안 받음, 토큰은 브라우저에만) → 무료 계정으로 TF2 텍스처 받기가 되는지 먼저 시험해야 함(미확인). 되면 앱 공식 맵에도 텍스처 가능.
- 미정 질문: 대상(모든 웹 vs 아이폰·TF2 없는 PC), 중계 신뢰 문구. 정해짐: 한도 초과 때는 "서버 한도 초과로 오늘은 안 되고 내일(초기화 시각) 다시 할 수 있다"고 자세히 안내.
- QR 로그인 시험(2026-12-14): 클라우드 환경(미국)에서 steam-session QR(SteamClient 토큰, WebApiTransport)로 시도 → 사용자가 스캔했으나 Steam이 "비정상적인 로그인 시도"(위치 서울 vs 샌프란시스코)로 차단. 보안 확인을 우회하지 않기로 함. 다시 하려면 사용자 PC(한국)에서 도는 시험 파일로. 텍스처 받기 가능 여부는 여전히 미확인.
- **사용자 결정(2026-12-14): 폴더 연결 없이 텍스처 받기(Steam 로그인)는 하지 않는다.** 비밀번호 로그인은 이용자가 의심할 것이고, QR은 폰 하나로 못 씀. 텍스처는 TF2 폴더(또는 VPK) 연결로만. 남은 선택지(미정): 웹에 텍스처 없는 공식 맵 받기, 텍스처 없는 면에 재질 종류별 절차적 무늬.
- 큰 약점: QR은 다른 기기 화면을 찍어야 해서 폰 하나만 쓰는 이용자(웹 받기가 가장 필요한 아이폰 사용자)는 못 씀. 텍스처 로그인 기능 자체를 할지 사용자와 다시 정할 것.

## 텍스처 없는 곳에 무늬 (v1.11.6 배포)
- 텍스처가 없는 맵 면·모델(공식 맵 받기, 게임 연결 안 함)에 재질 종류별 절차적 무늬. 설정 화면 탭 "텍스처 없는 곳에 무늬"(SET.patterns, 기본 켬, 맵을 열 때 읽음). 테스트 사진 비교용 `?nopattern`.
- 종류: bsp.js `surfaceKind`(1 나무, 2 벽돌, 3 금속, 4 콘크리트, 5 바위, 6 흙, 7 풀, 8 타일). $surfaceprop 다음 재질 이름으로 판단. 못 알아보면 면은 4(kindGuess), 모델은 모델 surfaceprop(`surfKind`)로 다시.
- 면은 맵의 텍스처 평균색(reflectivity) 위에 무늬. 모델은 평균색 정보가 없어서 `KIND_COLOR`(직접 정한 색). 무늬 GLSL은 `PATTERN_GLSL` 하나를 bsp·prop·batch 셰이더가 같이 씀. uv 0..1이 실제 텍스처 한 장. fwidth로 먼 곳은 지워 지글거림 방지.
- 합쳐 그리는 무늬 없는 면(mergePlain)은 무늬 종류를 정점 속성 `pkind`로 가진다. 2fort 메시 수: 무늬 끔 394, 켬 452(모델 묶음이 종류별로 나뉨). 처음 구현처럼 합치기에서 빼면 748이었다.

## 방향 (2026-12-15 사용자와 토론)
- 사용자 목표: "어떻게든 noclip.website보다 강점이 있어야 한다". noclip은 게임 파일을 자기 서버에 올려 원터치로 구경(날아다니기)만 한다.
- 합의한 방향: "noclip은 맵을 보여 주고, 우리는 맵에서 놀게 해 준다". 후보(추천 순): 로켓·스티키 점프(점프 연습장), "이 자리 공유" 링크(맵·위치·방향·병과), 수레 밀기, 기록·고스트. 아직 무엇부터 할지 확정 안 함.

## 공식 맵 호스팅 (Cloudflare R2, 진행 중, 사용자가 "나중에" 이어서 하자고 함)

- **앱도 R2 (APK 1.12.0, 2026-12-16, 사용자 요청 "apk도 클플 서버통해서 받을수있게해줘 텍스처나오게")**: 앱 시작 때 `initHosted()`가 R2 목록을 받으면 `#hostedItem`(공식 맵)을 앱에도 보이고 Steam의 `#officialItem`(공식 맵 받기)은 `gone`으로 숨긴다(CSS `body.app #tMenu .ti.gone`). R2 목록을 못 받을 때만 `initOfficial()`(Steam, 텍스처 없음)로 돌아간다. 옛 최근 카드 src 'official'도 R2 목록에 있으면 `openHosted`로 연다. **`MainActivity.java`의 `shouldInterceptRequest`는 자기 주소 밖 요청을 403으로 막으므로 `OFFICIAL_MAPS`(r2.dev 호스트)만 `null`을 돌려 WebView가 직접 받게 했다. R2 주소(사용자 도메인 등)를 바꾸면 `hosted.js`의 `HOSTED_DEFAULT`와 이 상수, 버킷 CORS를 같이 바꾸고 APK를 다시 빌드해야 한다.** 오프라인 다시 열기는 WebView HTTP 캐시뿐(앱 저장소에 넣지 않음). 시험: scratchpad `rec/apphost.cjs`(자체 서명 https 443 + 실제 R2, `ROOT=`로 APK assets 지정): 메뉴 [맵 파일 열기, 공식 맵, 예제 맵, 설정], 243개, cp_dustbowl·koth_harvest·badwater·gorge와 옛 Steam 카드 2fort 모두 빠진 텍스처 0, 오류 0. R2를 막으면 공식 맵 받기(Steam)가 다시 보인다.
- **배포 완료(2026-12-16 저녁)**: 앱 저장 기능(아래 원인 수정 포함)·타이틀 "map " 삭제·비공식 고지를 사이트 v1.12.0(같은 번호로 덮어씀)과 APK 1.12.0 versionCode 30(사이트 루트 VmfViewer.apk도 교체, 같은 서명 키 확인)으로 냈다. 그 뒤 v1.12.1(발소리)은 APK versionCode 31로 냈다. **다음 APK는 versionCode 32.** 패치 내역 1.12.0에 앱 줄 하나 추가. 배포 전 앱 흉내 확인은 R2가 막힌 환경이라 타이틀·설정(저장 켜짐)·예제 맵만 봤다. 사용자에게 실제 폰에서 공식 맵 받기 → 비행기 모드로 다시 열기 확인을 부탁함.
- **앱 저장 기능 (진행 중, 2026-12-16, 사용자 요청 "잠수함 패치": "모바일 받은 앱 저장기능 추가. 기본설정 on")**: `claude/web`에 커밋만 했고 사이트·APK 배포 전(버전 번호 그대로 v1.12.0로 덮어 배포할 예정, 패치 내역 줄은 아직 안 씀). 같이 들어간 것: 타이틀 `info_player_start` 앞 "map " 삭제(`#tLogo .cmd::before { content: none }`, 일시정지 메뉴는 그대로).
  - 구조: `hosted.js` `hostedStore()` = IndexedDB "hosted"(data: `m:<맵>` 맵 바이트, `f:<경로>` 게임 파일, `#index` 목록 / meta: `{s, t, z}`), `HOSTED_KEEP_MAX` 3GB, `touch()`가 연 맵과 파일을 최신으로 하고 오래된 것부터 지움. `hostedFs(..., store, have, save)`: `have`(저장된 파일)는 저장소에서 읽고 나머지만 Range로 받으며 받은 것을 `putFiles`로 저장, `flush()`; worker는 `loadBsp` 뒤 `fs.flush()`를 기다렸다가 done. 페이지(`openHosted`): 저장된 맵이면 다운로드 생략, `st.have(files)`, 끝나면 `touch`. `initHosted`: 앱이면 목록을 저장하고, 목록을 못 받으면 저장된 목록으로 "인터넷 없음 · 저장된 맵 N개만". 목록에 "저장됨" 표시. 설정 → 저장: 앱 전용 `#keepOn`(STORE_KEY 'off'면 끔, 기본 켬), 사용량 줄, 지우기(목록 `#index`는 남김).
  - **남은 문제**: `tools/appkeep.cjs cp_dustbowl`(앱 흉내 + 실제 R2, 받기→재열기→`ctx.route`로 R2 끊고 열기→설정) 결과: 처음 요청 255회·빠짐 0 / 재열기 "저장됨", R2 요청 8회 남음, 빠짐 0 / 오프라인 열기는 되지만 **모델 17개 빠짐**(텍스처 410 vs 429) / 설정 켜짐, "저장된 공식 맵 1개 · 123 MB / 3.0 GB" / 오류 0. 첫 열기 뒤 `st.have(mapFiles)`로 보면 목록 파일은 전부 저장돼 있다. 그러니 재열기 때 R2로 가는 8개 요청이 무엇인지(주소·Range) 찍어서, 목록(`ix.maps[name].f`) 밖에서 읽는 파일이나 저장소 읽기 실패(`fromStore` → 네트워크 대체) 중 무엇인지 볼 것. 다음 할 일: 이 원인 고치기 → 사용자에게 배포할지 묻기 → 사이트 덮어 배포 + APK(versionCode 30, `MainActivity` 변경 없음).
  - **원인 찾고 고침(2026-12-16)**: 묶음에서 받은 범위(최대 8MB)를 파일로 나눌 때 `subarray`(같은 버퍼를 보는 뷰)를 저장했다. IndexedDB는 뷰의 버퍼 전체를 복사하므로 파일 하나마다 범위 전체가 저장됐고, 작은 파일이 수백 개인 범위는 한 번에 쓰기에 너무 커서 쓰기가 실패했다(그 파일들은 저장 안 됨 → 다시 열 때 R2 요청, 오프라인에선 모델 빠짐). `slice`(복사)로 바꿈. 확인: `tools/keeptest.cjs`(로컬 가짜 묶음): 고치기 전 400개 중 130개만 저장·오프라인 실패 270 → 고친 뒤 400/400, 3000/3000, 오프라인 요청 0. 실제 R2로 `appkeep.cjs` 재확인은 못 함(이 세션 환경에서 r2.dev가 막혀 있었음).
  - 시험 스크립트 `tools/apphost.cjs`·`tools/appkeep.cjs`: 자체 서명 인증서가 필요(`openssl req -x509 -newkey rsa:2048 -nodes -keyout tls/key.pem -out tls/cert.pem -days 30 -subj /CN=appassets.androidplatform.net`, `TLS=<폴더>`), 443 포트, 실제 R2라 한 번에 3~5분 걸린다(사용자가 오래 걸린다고 함: 시험은 꼭 필요할 때 한 번만).
- 사용자 결정(2026-12-15): 공식 맵과 그 맵이 쓰는 게임 파일을 R2에 올려 웹(아이폰 포함)에서 TF2 없이 텍스처까지 열게 한다(A안: 맵 파일도 R2. Steam 중계 B안은 안 함). VPK 전체가 아니라 맵이 읽는 파일만, 텍스처는 512px로 줄여서.
- 추정(vpkindex 목차 기준): 텍스처 13.5GB 중 맵용 약 2.7GB(+이펙트 최대 0.8), 모델 약 0.45GB, 맵 bsp 11.2GB. 줄이기·압축 전 합계 약 15GB. R2는 10GB 무료, 넘는 부분 월 0.015달러/GB, 내려받기 무료.
- v1.11.7: `export.html`(PC 크롬·엣지, 숨은 페이지)이 TF2 폴더(showDirectoryPicker)의 tf/maps 맵을 뷰어와 같은 `loadBsp`로 열어 실제로 읽은 파일만 결과 폴더에 쓴다: `maps/<이름>.bsp.gz`, `c/<경로>`, `index.json.gz`(형식은 `export-core.js` 맨 위). 진행 상태 `work/state.json`(이어 하기). 텍스처는 `shrinkVtf`(bsp.js)로 512px 넘는 밉을 잘라낸다. 맵 UV는 원래 크기가 필요해서 index의 원래 크기를 파일 항목의 `e.orig`로 넘기면 bsp.js가 그걸 쓴다.
- 게임 폴더는 `<input webkitdirectory>`(#gameDir)로 고른다. showDirectoryPicker는 크롬이 `Program Files (x86)` 아래를 막아서 Steam 기본 경로에서 버튼이 아무 반응 없었다(2026-12-15 사용자 제보). 결과 폴더만 showDirectoryPicker. `?maps=a,b`면 그 맵만(테스트 세트 받기용, 없는 이름이면 오류 표시).
- 테스트: `node tools/exportfixture.mjs <gmod_tooltextures.bsp> <가짜TF2폴더>`(VPK·VTF 직접 생성, shrink 검증) 후 `node tools/exporttest.js assets/web <가짜TF2폴더>` → OK, 오류 0.
- 남은 일: (1) 사용자가 실제 TF2로 export 실행(아직 안 함, 실제 용량·시간 미확인) (2) 사용자가 R2 버킷 `spawnpoint` + r2.dev 공개 주소 + CORS(github.io, appassets) 설정 후 주소 알려 주기 (3) rclone으로 업로드 안내(키는 채팅에 받지 않음, work 폴더 제외) (4) 뷰어: TF2 연결이 없으면 index.json.gz로 공식 맵 목록, 누르면 R2에서 bsp.gz와 `c/` 파일을 받는 원격 fs(get은 index로 존재·크기·orig 답함), 발소리도 index의 steps로.
- **2026-12-16 시범 운영 시작(사용자 결정: 웹+앱 모두 R2, 먼저 받은 4개 맵으로 시범, r2.dev로 시작, 파일 하나씩 그대로, 저작권 삭제 요청 오면 내림, 시범은 이 세션에서 업로드·전체는 PC에서 rclone .bat).** 뷰어 쪽 완료: `hosted.js`(목록 `fetchIndex`, 맵 `fetchMap`, 게임 파일 `hostedFs`: 맵이 쓰는 파일을 16개씩 미리 받음), `worker.js`의 `hosted` 경로, 타이틀 "공식 맵"(`#hostedItem`, 웹만, `HOSTED_DEFAULT`나 `?hosted=<주소>`가 있을 때만 보임), 맵 목록 팝업 `MAPS.mode`('folder'|'hosted'), 최근 카드 src 'hosted'. 앱(Steam 공식 맵)은 전체 업로드 후 R2로 바꾼다. 발소리(index.steps)는 아직 연결 안 함. 로컬 시험(`tools/hostedtest.js`): badwater 빠진 파일 0, 요청 1763회, 15초(헤드리스). 업로드 `tools/r2upload.mjs`(REST API, 토큰은 request_credential로 api.cloudflare.com에 저장 → 프록시가 넣음; Default 환경에 저장됨: 이 세션은 다른 환경으로 못 옮김).
- **묶음 형식(index v2, 2026-12-16)**: 사용자가 토큰 주기를 거절(비밀 값 제공 안 함) → 대시보드 끌어다 놓기로 올리는데 파일 수 제한에 걸림(c/ 3,800여 개). 그래서 export 4단계가 `c/` 파일들을 `packs/pNNN.bin`(≤96MB, 걸음 소리 → 맵 이름순으로 처음 쓰는 맵 옆에)에 이어 붙이고 index에 [경로, 크기, 원래 가로, 세로, 묶음, 위치]를 적는다. 뷰어 `hostedFs`는 맵 파일들을 묶음·위치순으로 정렬해 간격 64KB 이하·최대 8MB씩 Range 요청(동시 6개). 올릴 것: packs/, maps/, index.json.gz(c/, work/는 안 올림). 시범 4개 맵 = 8개 파일. 요청 수 badwater 1763 → 182. 버킷: `spawnpoint`(APAC), 공개 주소 https://pub-d6aafcb9e8fb403f9cadba48f9bc9d1b.r2.dev, 계정 ID 958a4093a845fac8b71fc615ad79b1d7, CORS는 사용자가 설정함. Default 환경에 api.cloudflare.com 비밀이 남아 있는데 형식이 틀린 값(쓸모없음).
- **공식 맵 243개 전체 공개(2026-12-16)**: 사용자 PC export 32분(맵 9.33GB, 게임 파일 19,973개 1.30GB → 묶음 14개 `packs/202612161300/`, 총 10.63GB, 맵당 보통 135MB·최대 315MB). 대시보드 업로드 때 묶음 일부가 폴더 밖(`packs/p000~p013.bin`)에 올라가 사이트가 잠깐 깨졌다가 사용자가 다시 올바른 폴더에 넣음. 확인: 목록의 257개(묶음 14 + 맵 243) 크기 일치, 실제 R2로 pl_upward(묶음 14개 다 씀) 빠진 파일 0·308요청·136MB. (2026-12-23 확인: 버킷은 이미 깨끗함) 예전 정리 목록: `packs/p000~p013.bin`(폴더 밖 사본, 1.3GB)과 `c/` 일부(시범 때 올리다 만 것)는 지워도 된다(무료 10GB 넘는 부분 줄이기).
- **모바일 웹(사용자 결정, 2026-12-16)**: 폰·태블릿 브라우저(`MOBILE_WEB` = 앱 아님 && 정밀 포인터 없음)에서는 타이틀의 "TF2 폴더 연결"을 숨기고, "맵 목록"은 예전에 저장된 맵이 있을 때만 보인다. 안드로이드 브라우저의 앱 안내 문구에서 "공식 맵 243개"를 뺌(앱 공식 맵은 아직 Steam·텍스처 없음).
- **묶음 폴더에 버전(2026-12-16)**: export가 묶음을 `packs/<YYYYMMDDhhmm UTC>/pNNN.bin`에 만든다(`packSet`). 새 묶음 → 맵 → 마지막에 index 순으로 올리면 올리는 동안에도 사이트는 예전 묶음을 읽는다. 옛 묶음 폴더는 새 index가 올라간 뒤 지워도 된다(시범 4개 맵의 `packs/p000~002.bin`도).
- **시범 공개 v1.11.14 (2026-12-16)**: 사용자가 대시보드로 packs 3개·maps 4개·index v2를 올림. `HOSTED_DEFAULT`에 r2.dev 주소. 실제 R2 확인(사이트 주소를 로컬 https로 돌리는 방식, `scratchpad/rec/real.cjs` 같은 것): badwater 빠진 파일 0, 요청 182회, 137MB, 54초(컨테이너 네트워크). 이 세션 Default 환경 허용 목록에 r2.dev 주소 추가함. 다음: 전체 공식 맵 export와 업로드(파일 수: 맵 243 + 묶음 수십 개라 대시보드로 여러 번 나눠 올리거나 rclone), 앱을 R2로 전환, 발소리(index.steps) 연결.
- r2.dev는 속도 제한이 있는 개발용 주소다. 이용자가 늘면 도메인 연결이나 Worker를 검토.

## 비공식 고지 (2026-12-16, `claude/web`에만, 배포 전)
- 사용자와 밸브 저작권 위험을 이야기함: noclip.website처럼 **광고·후원 없이 비상업**으로 운영하는 것이 원칙(사용자 동의). 삭제 요청이 오면 R2부터 내린다.
- 문구(사용자 확정): "비공식 팬 프로젝트이며 Valve와 관련이 없습니다. Team Fortress 2와 게임 콘텐츠의 권리는 Valve에 있습니다. 삭제 요청: <사용자 이메일>". 이메일은 사용자가 공개용으로 준 것이고, `app.js` 맨 위에서 조각을 이어 붙여 `.legalText` 요소들에 넣는다(페이지 원문에 그대로 두지 않음).
- 위치: 타이틀 오른쪽 아래(배경 작가 표시 `#tCredit` 아래, `#tFoot`이 둘을 감쌈, 폭 400px. 그래서 `#tRecent` 오른쪽 여백 430px), 맵 목록 팝업 아래, 설정 → 정보 탭.
- 앱 저장 기능과 함께 v1.12.0 덮어 배포할 때 나간다. 패치 내역 줄은 아직 안 씀.

## 검색 노출 (v1.12.2, 2026-12-17, grilling으로 합의, 사이트만)
- 탭 제목 `Spawnpoint · TF2 맵 뷰어`, 설명 "설치 없이 PC · 모바일에서 TF2 공식 맵 243개와 BSP 맵 파일을 열어 직접 걸어 다니는 비공식 맵 뷰어." (index.html·about.html 머리말에 description, canonical, og:*, twitter:card). 미리보기 그림 `og-image.jpg`(1200×630, 사용자가 찍은 badwater + 로고 + "TF2 맵 뷰어"; 만든 HTML은 scratchpad에만, 다시 만들 땐 JetBrains Mono + Noto Sans CJK KR로 렌더).
- 소개글은 숨긴 글 대신 진짜 페이지 `about.html`(할 수 있는 것, 스크린샷 badwater·cs_office(둘 다 사용자 사진), 지원 환경, 사용법, 비공식 고지, 영어 요약). 링크: 타이틀 "패치 내역" 옆 `#aboutBtn`, 설정 → 정보. 둘 다 web-only. sw.js FILES에 about.html. `sitemap.xml`(두 주소).
- 언어: 한국어 위주 + 소개 페이지 끝 영어 한 문단. 한글 이름 "스폰포인트(Spawnpoint)"를 설명 문구 맨 앞과 소개 페이지 첫 문장에 넣음(한글 검색용, 잠수함). 탭 제목은 그대로. robots.txt는 도메인 맨 위에만 둘 수 있어 못 둠.
- Search Console 확인 태그(`google-site-verification`)를 index.html 머리말에 넣음(2026-12-17, 잠수함). 지우면 소유 확인이 풀리니 APK용 index.html 정리 때도 사이트에서는 남겨 둘 것.
- 다음(사용자 몫): Google Search Console에 URL 접두어 `https://kimangel1210.github.io/bspsrc/` 추가 → HTML 태그 확인 줄을 받으면 index.html 머리말에 넣어 배포 → sitemap.xml 제출, 색인 요청. 네이버 서치어드바이저도 같은 방식.
- 사용자가 원래 1.12.2로 하려던 일은 1.12.3으로 밀림(사용자 결정).

## 모델 양면 그리기 z-fighting (2026-12-17, 잠수함 패치: v1.12.1 그대로, 사이트만)
- 사용자 제보(2fort, pos -38 707 414, 골판지 지붕 `props_farm/awning001.mdl`에 검은 줄무늬). 이 모델은 삼각형의 92%(면적)가 반대 방향 쌍둥이와 겹친다(양면 판을 두 겹으로 만듦). 게임은 모델 뒷면을 그리지 않는데 뷰어는 prop·묶음 셰이더가 모두 `DoubleSide`라 두 겹이 싸웠다.
- 이제 `side: mat.nocull ? DoubleSide : FrontSide`(prop, 정적 프롭 묶음; 묶음 키에 nocull 추가). bsp.js `resolveMaterial`이 `$nocull`을 읽는다(patch insert 포함). 불러온 모델 삼각형은 법선 기준 반시계(2fort 326개 모델 308,436 대 943)라 FrontSide가 맞다.
- 비교 스크린샷은 생략(사용자 요청: 오래 걸림, 직접 확인하기로). 확인 대기: 2fort 지붕, 그리고 양면이어야 하는 것(나뭇잎, 철망, 깃발 등 $nocull 없는 얇은 판)이 한쪽에서 사라지지 않는지. 앱은 다음 APK 때 들어간다.
- 시험 팁: R2는 사이트 출처만 CORS 허용 → 로컬 코드를 실제 R2로 보려면 `ctx.route('https://kimangel1210.github.io/bspsrc/**')`로 로컬 파일을 내준다(`scratchpad/zf/shot.cjs` 같은 방식). node에서 `loadBsp` + `hostedFs`로 실제 맵 데이터를 바로 분석할 수 있다(프록시 경유, 2fort 약 1분).

## 웹도 공식 맵 저장 (2026-12-17, 잠수함 패치: v1.12.1 그대로, 패치 내역 없음, 사이트만)
- 사용자 결정: 원래 됐어야 할 기능이라 패치 내역에 안 올리고 버전도 1.12.1 유지.
- 배포 직후 사용자가 "안 고쳐졌다"고 함 → 실제 사이트·R2로 재현해 보니 정상(ctf_gorge 23MB 받기, 117MB 저장, F5 뒤 "저장됨"). 원인은 GitHub Pages `cache-control: max-age=600`(10분)으로 옛 app.js를 쓴 것. Ctrl+F5 뒤 사용자 확인: "이제 된다". **배포 직후 확인을 부탁할 때는 Ctrl+F5를 같이 안내할 것.** 이 세션 환경(bspsrc-steam)에 r2.dev와 kimangel1210.github.io를 허용함. **1.12.2 번호는 사용자가 따로 할 일에 쓴다.**
- 사용자 제보: "ctf_gorge를 열고 F5 → 설정 저장 0 / 4GB, 또 새로 받아야 함". 웹의 브라우저 저장(OPFS)은 TF2 폴더로 연 맵만 보관했고, R2 공식 맵 보관(`hostedStore`, IndexedDB)은 앱에서만 켜져 있었다.
- 이제 `indexedDB`가 있으면 웹도 `HOSTED.store`를 만든다. `hostedKeep()` = store 있음 && STORE_KEY가 'off' 아님 → 웹은 설정 "연 맵과 … 이 브라우저에 저장"(`#storeOn`) 하나로 둘 다 켜고 끈다. 사용량 줄에 "공식 맵 N개 X / 3GB", 지우기는 OPFS와 hosted 모두(목록 `#index`는 남김). 웹에서 처음 저장할 때 `navigator.storage.persist()` 한 번.
- 시험: `tools/hostedsteptest.cjs`가 웹·앱 모두 버킷을 끊고 다시 열어 걷는다. 웹 keptSteps 4, 오프라인 3걸음, "공식 맵 1개". 실제 R2·실제 맵 크기로는 확인 못 함(R2 막힘).
- APK는 동작이 같아서 다시 만들지 않음(앱 코드도 `initHosted` 조건만 바뀜, 다음 APK 때 같이 들어감).

## 앱 전용 요소 숨김 버그 (2026-12-17, 잠수함 패치, 사이트만)
- 웹 설정 → 저장에 앱 전용 "받은 공식 맵을 앱에 저장"(`#keepOn`, 웹에서는 아무 일도 안 함)이 보였다. `.app-only { display: none }`보다 뒤에 있는 `.vg-row { display: grid }`가 이겨서. 이제 `body:not(.app) .app-only { display: none !important; }`. 앱 화면은 그대로(`body.app .app-only`).

## 공식 맵 발소리 (v1.12.1, 2026-12-17)
- 사용자 질문 "발소리 사라졌냐": 코드는 그대로였고, 발소리가 TF2 폴더 연결 때만 나서 "공식 맵"(R2)·폰 브라우저·앱에서는 원래 안 났다.
- 이제 `stepFs()`가 연결된 콘텐츠가 없으면 `hostedStepFs()`: index의 `steps`(export가 묶음 맨 앞에 넣어 둔 발소리 스크립트·wav)를 `hostedFs`(lanes 0 = 미리 받지 않고 쓸 때만)로 읽는다. 앱은 `HOSTED.store`에 저장해 오프라인에서도 나고, 맵을 열 때 `touch`에 발소리 파일도 넣어 오래된 것 정리에서 빠지지 않게 했다.
- 시험: `tools/hostedsteptest.cjs`(가짜 버킷). 웹 고치기 전 0걸음 → 3, 앱 저장 4개·오프라인 3. 실제 R2의 steps 크기·재질별 소리는 이 환경에서 R2가 막혀 확인 못 함.

## PC 전체 화면 키보드 잠금 (v1.11.8 배포)
- 크롬·엣지 PC: 전체 화면이 되면 `navigator.keyboard.lock()`(fullscreenchange에서). Ctrl+W가 탭을 닫지 않고 게임으로 온다. 짧은 Esc는 메뉴, 길게 누르면 전체 화면 해제(브라우저 동작).
- 병과 선택 완료(클릭·Enter = 사용자 제스처) 때 자동 전체 화면(`SET.autoFull`, 설정 → 마우스 탭, 기본 켬). Ctrl(좌우)도 앉기. 맵 안에서 Ctrl 단축키는 preventDefault.
- 잠금이 없을 때(창 모드, 파이어폭스) 맵 안이면 beforeunload로 나가기 전에 묻는다(맵 안이면 늘 묻는다: 잠금 중엔 닫기 시도 자체가 없어야 함).
- 사용자 제보(2026-12-15): "Ctrl 먼저 누르고 W를 누르면 창 끈다는 팝업이 뜬다" = 그 순간 잠금이 안 걸려 있었다. 원인 미확인(창 모드였는지, F11이었는지, lock()이 거부됐는지). 대응: 전체 화면 들어가는 클릭 안에서도 lock() 요청, 전체 화면이면 어떤 상태(메뉴·병과 창)든 Ctrl+키 preventDefault(capture), Esc 메뉴 전체 화면 줄에 "키보드 잠금: 켬 / 잠금 실패(이유) / 켜면 …" 표시, 실패하면 토스트. 고친 뒤 사용자 확인: 이제 잘 된다(정확한 원인은 미확인, 클릭 안에서 lock() 요청한 것이 유력).
- 잠수함 패치(2026-12-15): Esc를 꾹 눌러 전체 화면을 나갈 때 키 반복(repeat)마다 일시정지가 열렸다 닫혔다(1초에 수십 번). 반복 Esc는 capture 단계에서 무시한다. 확인 방법: #pause의 class 변화를 MutationObserver로 센다(헤드리스는 렌더가 느려 타이머 폴링으로는 못 잡는다). 고치기 전 21번 → 고친 뒤 1번. 그래도 사용자 PC에서 여전했다: 키보드 잠금 중에는 반복이 e.repeat 없이 새 누름(down/up 쌍)으로 오는 것으로 보인다. 그래서 직전 Esc에서 250ms 안에 온 Esc도 버린다(누르고 있는 동안 창이 계속 연장됨). 테스트는 down/up 쌍 20번(30ms 간격): 1차 수정 20번 → 2차 1번. 사용자 확인 대기.
- 잠수함 패치(2026-12-17, v1.12.1 그대로, 사이트만): 키보드 잠금 전체 화면(`KB_LOCK && isFullscreen()`)에서 Esc를 누르면 화면 위 가운데로 작은 회색 글씨 "Esc를 꾹 누르면 전체 화면이 해제됩니다"(`#escHint`)가 내려온다. 마지막 Esc(꾹 누를 때 반복 포함)부터 5초 뒤, 또는 전체 화면이 끝나면 사라진다. 헤드리스 확인: 창 모드 안 뜸, 전체 화면 Esc 뜸, 두 번째 Esc 3초 뒤 유지, 5.5초 뒤 사라짐, 전체 화면 해제 때 사라짐.
- 실제 PC에서 Ctrl+W가 막히는지는 사용자 확인 필요(헤드리스는 가짜 키라 브라우저 단축키가 원래 안 돈다).
- 타이틀 오른쪽 위 ⛶(`#tFullBtn`, 앱·홈 화면 웹앱·전체 화면 불가 기기에서는 지움)가 PAUSE_ACTIONS.full과 같은 전환. 맵에서 나와도 전체 화면이 유지되므로 타이틀에서 끄는 길.
- 타이틀 배경 확대(`.tbgl.go`)는 `SET.titleMotion`(기본 켬, 기기의 prefers-reduced-motion은 무시. 사용자 요청. 설정 → 화면 "타이틀 배경 움직임"으로 끔). 사용자 PC에서 효과가 갑자기 사라진 원인은 윈도우 "애니메이션 효과" 꺼짐으로 추정(코드는 그대로였음).
- `tools/settingstest.js`는 v1.11.0 일시정지 메뉴 이후 낡아서 변경 전 코드에서도 실패한다(설정 탭이 안 보임).

## 텔레포트 수정 (2026-12-15, 잠수함 패치: 패치 내역·버전 그대로)
- 사용자 제보: trade_minecraft_realms_v2(TF2 마인크래프트 맵) 스폰 앞 텔레포트가 안 된다. 이 맵은 trigger_teleport에 target이 없고 OnStartTouch → logic_case PickRandom → OnCaseNN → `AddOutput target S1`로 목적지를 정한다.
- 원인 1: entities.js가 trigger_teleport를 첫 접촉 틱에만 처리했다. Source처럼 닿아 있는 동안 매 틱 처리(목적지가 생기면 이동, 이동 뒤 touching에서 뺌).
- 원인 2: logic_case PickRandom이 CaseNN 값이 있는 것만 골랐다. Source 정의는 "연결이 있는 OnCase 출력 중 무작위". outputs 기준으로 고침.
- 확인: 맵을 열고 STeleport·IBTeleport·GTeleport·ETeleport 안에 서면 각각 무작위 목적지로 이동, 오류 0. 맵 파일은 저장소에 없음(사용자 업로드).

## 지난 세션 기록 (2026-12-15 세션 끝)
> 이 노트는 2026-12-15에 썼다. 그때는 맞았지만 지금은 바뀌었을 수 있으니 브랜치·배포 상태는 직접 확인할 것. **사용자에게는 모두 한국어로.**

**배포 상태**
- 사이트 v1.12.0(claude/pages)과 APK 1.12.0(versionCode 29, 2026-12-16, 사이트 루트 VmfViewer.apk도 교체)이 같은 코드다. 다음 APK는 versionCode 30. **`claude/web`에는 배포 안 한 앱 저장 기능·타이틀 수정이 있다(위 "앱 저장 기능" 참고).** v1.11.8은 버전 번호를 그대로 두고 여러 번 덮어 배포했었다(사용자 요청 "버전 유지", "잠수함 패치").
- APK 빌드: `apt-get install android-sdk-build-tools android-sdk-platform-23 apksigner zipalign`, dx는 22.04 deb 래퍼, `KEYSTORE=/home/user/vpkindex/android/debug.keystore DX=래퍼 ./build.sh`. 앱 확인: 포트 80 http 서버 + `--host-resolver-rules=MAP appassets.androidplatform.net 127.0.0.1` + proxy bypass, `Pixel 7 landscape`(세로면 맵 안에서 '가로로 돌려 주세요'가 클릭을 가림).

**사용자 확인 완료 (2026-12-15)**: Esc 꾹 누르기 깜빡임(2차 수정) 해결, 마크맵 텔레포트 동작 확인.

**합의한 다음 작업 순서 (사용자와 토론, 2026-12-15)**
1. **다른 Source 1 게임 지원** (작은 작업, 추천 1순위):
   - `vpk.js`의 `VPK_NAME`이 `tf2_`/`hl2_`만 받는다 → cstrike_pak, portal_pak, ep2_pak, dod_pak, garrysmod, csgo/pak01, left4dead2/pak01 등 게임별 VPK와 검색 순서(gameinfo처럼) 추가.
   - 시험: 저장소 `bspsrc-decompiler/src/test/resources/.../texture/`의 `gmod_tooltextures.bsp`(v20)·`csgo_tooltextures.bsp`(v21)는 `loadBsp`로 열림. **`l4d2_tooltextures.bsp`(v21)는 "Offset is outside the bounds of the DataView"로 실패** — L4D2는 lump 머리말 순서가 (version, offset, length)로 다르다고 알려져 있다(확인 필요).
   - CS:GO 모델(MDL v49)·정적 프롭 크기 차이는 실제 맵으로 확인 필요. 이동은 TF2 규칙 그대로라는 점을 사용자에게 이미 설명함.
2. **GoldSrc(HL1, CS 1.6)**: 사용자가 관심. CS2보다 훨씬 쉽다고 설명함. 단계: BSP v30 면·정점 → WAD/내장 8비트 팔레트 텍스처 → 라이트맵 → 충돌(브러시 lump가 없어서 clipnode hull 트리로 트레이스, 퀘이크 방식) → 엔티티(target/targetname 발사 방식을 I/O로 변환) → 모델(MDL v10, 나중). 먼저 "텍스처·조명째 보이기"까지. 테스트 맵은 사용자에게 받기(예: de_dust2.bsp + 쓰는 .wad).
3. **CS2(Source 2)**: 새 뷰어 수준이라 뒤로 미룸.
4. **공식 맵 R2 호스팅**: 사용자가 "나중에". 위 "공식 맵 호스팅" 참고.
5. noclip 대비 강점(로켓·스티키 점프, 자리 공유 링크 등): 위 "방향" 참고.
- 사이트 용량은 3.9MB(GitHub Pages 1GB 제한과 무관). 게임 데이터는 사이트에 올리지 않는다.

**이 세션에서 쓴 테스트 도구 (스크래치패드에만 있었음, 저장소에 없음)**
- 앱 흉내: 자체 서명 https 서버 + `--host-resolver-rules=MAP appassets.androidplatform.net 127.0.0.1:포트` + Playwright `proxy: {server: 'http://127.0.0.1:9', bypass: 'appassets.androidplatform.net'}`.
- 맵 열기만: node에서 `import { loadBsp } from assets/web/bsp.js` 후 `loadBsp(arrayBuffer, () => {}, {})`(three.js 없이 돈다).
- 일시정지 깜빡임 세기: `#pause` class 변화를 MutationObserver로(헤드리스는 렌더가 느려 타이머 폴링은 못 잡음).

**추천 스킬**: 큰 기능 설계 전에 `grilling`(사용자와 결정 확정, 이 프로젝트가 늘 써 온 방식), 버그면 `diagnosing-bugs`, 테스트 먼저 쓸 때 `tdd`.

## 데칼 (v1.11.10 배포, 2026-12-15)
- 사용자 제보 "언제부턴가 데칼이 아예 사라졌다". **원인**: v1.11.5에서 브러시 면을 앞면만(FrontSide) 그리게 바꿨는데, 오버레이·데칼 삼각형이 거꾸로 감겨 있었다(2fort 7690개 중 7586개, badwater 4228개 중 4222개). bsp.js `faceNormals`가 데칼 그룹의 삼각형을 각자 법선 쪽으로 돌린다.
- 오버레이 `faceHas`(점이 면 안에 있나)와 옛 infodecal의 같은 검사가 부호가 반대였다(안쪽 점을 거부). 고침.
- **infodecal 새 배치**(엔진 방식을 따라 다시 구현): 주변 월드 면·디스플레이스먼트 삼각형 중 점이 투영되는 가장 가까운 것(가장자리 4유닛 여유, 거리는 데칼 크기의 절반까지: 지형 위에 떠 있는 건초 등)을 고르고, 그 면 텍스처의 s·t 축으로 방향을 잡는다. 크기 = 텍스처 원래 크기 × `$decalscale`(TF2 데칼은 대개 0.15~0.25. 예전엔 무시해서 4~7배 컸다). 같은 쪽을 보는(법선 내적 0.3 이상) 주변 삼각형마다 사각형을 잘라 붙인다(여러 면·지형에 걸침). 브러시 엔티티(문 등) 위 데칼, DecalModulate 셰이더는 아직 없음.
- `$alpha`(재질 전체 투명도)도 읽는다(2fort patch001 0.5, hay 0.9).
- 시험: 사용자가 export.html(`?maps=pl_badwater,cp_badlands,ctf_2fort`에 cp_gorge 추가)로 만든 결과를 구글 드라이브로 받음(156MB 7z, scratchpad에만). `node tools/decaltest.mjs <결과 폴더>`: 고치기 전 2fort infodecal 0/19·뒤집힌 삼각형 7586 → 19/19·0. 브라우저(결과의 c/를 콘텐츠 폴더로 연결)에서 데칼 20개 앞 켬/끔 비교: badwater 1/20 → 19/20, 2fort 20/20.
- 게임 스크린샷과 위치·방향 직접 비교는 아직(사용자에게 요청).
- 파일 받기: 사용자 구글 드라이브 공유 폴더는 `drive.google.com/embeddedfolderview?id=<폴더>`로 목록, `drive.usercontent.google.com/download?id=<파일>&export=download&confirm=t`로 받힌다. 7z는 `apt-get install p7zip-full`.

## 남은 일·아이디어
- func_tracktrain을 path_track 경로를 따라 움직이기(수레 밀기).
- 2fort와 보르네오에는 NODRAW 노란 면과 infodecal이 없어서 실제 맵으로 확인하지 못했다.
- APK 1.11.8(versionCode 27)과 사이트 v1.11.8 배포됨(2026-12-15). 앱 확인: 자체 서명 https 서버 + Playwright `--host-resolver-rules=MAP appassets.androidplatform.net 127.0.0.1:포트`, `proxy: {server: "http://127.0.0.1:9", bypass: "appassets.androidplatform.net"}`(이게 없으면 에이전트 프록시가 막음), Pixel 7 에뮬레이션으로 시작 화면·패치 내역·예제 맵·메뉴 확인, 오류 0. 공식 맵 받기(Java relay)는 이 방식으로 확인 못 함. 다음 APK는 versionCode 28. export*.js, sw.js는 APK에 넣지 않는다.
- APK 1.11.6(versionCode 26, 앱 이름 Spawnpoint)과 사이트 v1.11.6 배포됨(텍스처 없는 곳에 무늬). 1.11.5는 versionCode 25(23·24는 앱 전용 오류로 교체)(물 셰이더·타이틀 순서·전체 화면 ⓘ·유리 z-fight 수정)(PC 웹도 정적 프롭 묶기·PVS). v1.10.2: 발소리 흙 소리 최후 대체, "Team Fortress 2 폴더 자체를 연결" 강조. 사용자 발소리 문제의 원인은 tf 폴더만 연결해 hl2 VPK가 없던 것. 다음 APK는 versionCode 27.
- 웹에서 공식 맵 받기(Cloudflare Workers 중계)는 사용자가 보류함(2026-12-13): 계정·한도·Valve 차단 위험, PC는 텍스처 없는 보기라 이득이 적음. 그 전 APK 1.6.8(versionCode 9)은 웹 v1.6.8 기준이다. 그 전 APK v1.5는 웹 v1.5.2 기준이었다. 이후 웹 변경은 사용자가 요청할 때 위 절차로 옮긴다.
- 백로그(요청 전): 뷰모델, 엔티티 지원 조사 도구, 테스터의 cl_showpos 비교 피드백.

## 타이틀 화면 Spawnpoint (v1.11.0 배포)
- 이름은 **Spawnpoint**(밸브 상표 Source·TF2·Valve·Hammer는 이름에 쓰지 않는다). 부제 `info_player_start`, 소개 "소스 맵을 탐험해 보세요".
- 밸브 메인 메뉴 문법(V2 시안): 왼쪽 위 Oswald 로고(얇은 SPAWN + 굵은 POINT, `title/oswald-*.woff2`는 라틴만 남긴 서브셋, OFL), 상자 없는 글자 메뉴, 메뉴마다 작은 상태 줄(문제면 주황), 선택은 주황 ▸. 방향키·Enter, 마우스 올리면 선택.
- 배경: 유명 소스 맵을 공간감 있게 보여 주는 스크린샷들(`app.js`의 `TITLE_BGS`. 무작위로 하나를 골라 12초 다가가고 8초 멈춘 뒤 다른 맵으로 2.5초 동안 서서히 넘어간다. 한 장뿐이면 그대로 멈춰 있다). 지금 4장, 모두 작가 허락받음: jump_destination_v2(TF2RJweekly), sp_a1_intro1(SploxLabs, 유튜브 720p 프레임), c1a0(heyimgoingtoplaygames, 유튜브 프레임에서 HUD를 잘라 냄), jump_inimica(mmarc, 사용자의 커스텀 HUD JumpHUD의 `materials/console/background_*.vtf`, DXT1 4096×2048을 16:9로 되돌림). 작은 그림은 realesrgan-x4plus(lavapipe)로 4배 키운 뒤 줄인다. 사용자가 나중에 더 준다. 새 배경은 작가 허락을 받은 것만 넣고, 2560×1440 webp(100KB 안팎)로 만든다. `focus`는 소실점 위치로, 12초 동안 그쪽으로 1.16배 다가가고 멈추며, 폰 세로에서는 그 부분이 남게 잘린다. 오른쪽 아래에 "맵 이름 · 스크린샷 작가"를 표시한다.
- 메뉴: 사이트 = 맵 파일 열기 / 맵 목록(팝업) / 예제 맵(sample.vmfz 있을 때) / TF2 폴더 연결(팝업: 폴더 자체를 고르라는 경고, 경로 복사, 폴더 고르기) / 설정. 앱 = 공식 맵 받기(팝업) / 맵 파일 열기 / 예제 맵 / 설정. 콘텐츠 폴더 추가는 설정 → 콘텐츠 탭.
- 최근 맵 카드: localStorage `spawnpoint.recent`(6개)와 `spawnpoint.thumb:<맵>`(320×180 JPEG). 맵 안에서 8초마다, 그리고 타이틀로 나올 때 화면을 찍는다.
- 타이틀 음악 `music.js`: `title/music.m4a`(64초, AAC 80k) 반복 재생. 사용자가 고른 1번 드론을 오프라인 렌더해 끝 8초를 처음 8초 위에 등전력 크로스페이드한 이음새 없는 루프(만든 스크립트는 저장소 밖, 다시 만들 때 같은 방식으로). AudioBufferSourceNode loop, AAC 앞 무음은 loopStart로 건너뜀. 첫 탭·키 입력 때 켜지고(브라우저 자동재생 제한), 맵에 들어가거나 페이지가 뒤로 가면 꺼지고 AudioContext를 멈춘다. 설정 → 소리 → 타이틀 음악 볼륨, 오른쪽 위 ♪ 버튼으로 끄기.
- 설정창은 `#hud` 밖(body)으로 옮겨 타이틀에서도 연다. 폰 세로는 타이틀만 세로 배치를 쓰고, 맵 안에서만 "가로로 돌려 주세요"가 뜬다(`body.inmap`).
- **v1.11.9 배경 추가**: pl_badwater, cs_office(둘 다 사용자가 찍음, 작가 표시 Spawnpoint). `TITLE_BGS` 항목에 `motion: 'out'`(1.16배 확대 상태에서 전체로 물러남), `zoom`(배율, 기본 1.16), `from`(위에 겹친 가까운 사진, `.tbgf`)을 둘 수 있다. `from`이 있으면 가까운 사진만 8초 동안 1.16배→1배로 물러나고 2.5초 동안 아래의 넓은 사진(`still`, 움직이지 않음)으로 사라진다. cs_office는 카메라가 뒤로 물러난 두 장이라 2D 변환으로 안 맞는다(먼 배경은 1배로 거의 겹치고 가까운 EXIT 표지판만 작아짐). 넘어가는 2.5초 동안 표지판이 두 겹으로 보이는 건 감수(사용자가 '3번만 축소'보다 이쪽을 고름. 처음에는 1.5~8초에 걸쳐 넘겼는데 '너무 빨리 바뀐다'고 해서 8초 줌아웃 뒤 페이드로 바꿈). 주소 `?bg=<맵 이름>`이면 그 배경만 나온다(확인용).
- **업스케일 시간**: Real-ESRGAN(lavapipe, CPU 4개)은 픽셀 수에 비례해 약 1.7ms/픽셀. 1280×720 입력이 약 15~18분, 2000×1125 원본은 약 70분. 그래서 지난번처럼 **1280×720으로 줄여서** 4배 → 2560×1440으로 맞춘다. 백그라운드 명령은 timeout을 길게(기본 30분이면 끊김). 실행 파일은 GitHub 릴리스 `realesrgan-ncnn-vulkan-20220424-ubuntu.zip`, `VK_ICD_FILENAMES=/opt/lavapipe/lvp_icd.json`. 채팅에 붙여 넣은 사진은 webp로 다시 압축돼 온다. 사용자 사진에 방송 오버레이 같은 게 있으면 잘라 낸다.
- 아직 안 한 것: 배경을 "마지막으로 본 맵"으로 바꾸는 설정(PC는 실시간 렌더, 폰은 마지막 화면 사진), 예시 배경 추가, 앱 이름·아이콘 변경(APK 배포 때).

## toolsblack·오버레이 조명 (v1.11.12, 2026-12-16)
- 사용자 제보(jump_sketchy2_rc1, 맵 파일 업로드): 게임에서 검은 출구가 뷰어에선 뚫려 보이고, "2" 오버레이가 검게 깨짐. 게임 화면은 사용자가 유튜브 영상 캡처로 줌.
- **toolsblack**: 출구 통로가 `tools/toolsblack`. 게임은 검게 그리는데 뷰어는 `tools/` 재질을 모두 건너뛰었다. 이제 `TOOLS_BLACK`(/^tools\/toolsblack/)은 검은 무늬 없는 재질로 그린다. 이 맵에만 309면. "다른 맵에서 맵 너머가 보인다"는 제보도 이것일 가능성이 크다.
- **오버레이 조명**: v1.11.10에서 `faceHas` 부호를 고친 뒤 꼭짓점마다 다른 면을 골라, 한 삼각형이 라이트맵 아틀라스의 다른 자리들 사이를 보간해 검게 나왔다. 이제 평평한 면 위의 오버레이는 엔진처럼 **붙은 면마다 그 면 모양으로 잘라** 그 면의 라이트맵으로 그린다(`overlayOnFace`). 면 밖으로 나간 부분은 안 그린다. 디스플레이스먼트 위 오버레이는 예전 격자 방식.
- 조사 실수 기록: BSP 문자열 표는 TEXDATA_STRING_DATA=43, TEXDATA_STRING_TABLE=44. 처음에 바꿔 읽어 "toolsblack 없음"으로 잘못 판단했다. VTF ABGR8888 해독은 맞다(A,B,G,R 바이트 순서 확인).

## v1.12.0 (2026-12-16): 데칼·오버레이 + 공식 맵 시범을 묶은 메이저 업데이트
- 사용자 요청: 1.11.10(데칼), 1.11.12(toolsblack·오버레이), 1.11.14(공식 맵 4개)를 11.x로 두지 말고 1.12.0 하나로. 패치 내역에서 그 셋을 지우고 1.12.0으로 합침(1.11.11 로고, 1.11.13 기억하기는 그대로).
- **경사면에서 뜨는 오버레이(사용자 제보, cp_gorge; 2026-12-16 사용자 확인: "이제 잘되네")**: 면마다 자르던 `overlayOnFace`가 조각을 그 면 평면으로 옮기지 않았다. 이제 오버레이 법선 방향으로 면 평면에 눌러 붙이고 면 법선 쪽으로 0.15 띄운다. 면 법선은 모든 꼭짓점으로(Newell; 처음 세 점이 일직선인 면이 많아 NaN이 나 조각이 빠졌다).
- **평면+지형이 섞인 오버레이**: 예전엔 지형이 하나라도 있으면 전체를 격자로 처리해서 2fort 건초가 501유닛 떴다. 이제 평면은 `overlayOnFace`, 지형은 격자(칸 가운데가 지형 위인 칸만, 그 지형 하나로 위치·조명, 32유닛당 한 칸·최대 64칸).
- **`dispPoint`**: 지형 칸을 쌍선형 곡면이 아니라 실제로 그리는 삼각형 2개(대각선 번갈아)로 계산. badlands 흙길이 9유닛까지 뜨거나 묻히던 것이 0.19로.
- 측정: scratchpad `dt/float.mjs`(오버레이 꼭짓점과 가장 가까운 월드 삼각형 거리). 1유닛 넘는 꼭짓점: gorge 276→6, 2fort 443(최대 501)→306(최대 3.6, 지형 격자 근사), badlands 8011→0. badwater는 3D 스카이박스 안 `sign033`·`concrete_track_overlay001`(48·96)과 `dirtroad001a`(16)가 남음: 측정 한계인지 실제인지 미확인(고치기 전 목록에서 잘려 비교 못 함).

## 로고 (v1.11.11, 2026-12-16)
- 이름은 Spawnpoint 유지(사용자 결정. 대안 이름을 많이 검토했지만 "스폰포인트만한 게 없다"). 다만 spawnpoint.io(VR 오락실 회사, 흰 대문자 넓은 자간 + 육각형 로고)와 다른 Spawnpoint들(게임 뉴스 앱, 핀란드 개발사 등)이 있어서 **로고를 콘솔 입력 모양으로 바꿨다**: `] spawnpoint_`(JetBrains Mono SemiBold, `]`는 Source 콘솔 프롬프트, 주황 커서 깜빡임), 아래 `map info_player_start`. 일시정지 메뉴도 같은 로고, 맵 이름은 `map <맵>`(`.cmd::before`).
- 글꼴 `title/jbmono-600.woff2`(기본 라틴만, 4.5KB, Apache-2.0, `title/LICENSE-JetBrainsMono.txt`). 만들기: `apt-get install fonttools woff2`, `pyftsubset ... --unicodes=U+0020-007E` → `woff2_compress`.
- 검색 노출은 아직 없음(2026-12-16 확인). 제목·설명·OG 태그·sitemap 넣기와 Search Console·네이버 등록은 미정.

## 일시정지 메뉴와 맵 안 화면 (v1.11.0 배포)
- v1.11.4: 폰은 ☰ 옆에 `#quick`(노클립 토글 · 스폰 · 설정)을 둔다(사용자 요청: 자주 쓰는 것이 메뉴 안에 숨어 있으면 불편). 스폰 버튼은 `#pause`에 `quick` 클래스를 붙여 메뉴는 숨기고 스폰 창만 띄우며, 창을 닫으면 바로 게임으로. "이동: 걷기/비행"은 "노클립: 끔/켬"으로 부른다. 마커는 기본 꺼짐(저장된 설정도 `markersV2`로 한 번 끔). 높이 400px 이하에서 메뉴는 4줄 3칸, 300px 이하 3줄 4칸(아이폰 가로 + 사파리 주소창). 폰 메뉴의 "전체 화면"은 Fullscreen API, 아이폰(API 없음)은 홈 화면에 추가 안내, 앱·홈 화면 실행에서는 숨김. PC: 메뉴에서 Esc는 keydown에 닫고 keyup에 마우스를 다시 고정(keydown에 요청하면 브라우저의 Esc 처리로 바로 풀려 메뉴가 다시 떴음), 다시 이어간 뒤 0.8초 안에 고정이 풀리면 메뉴를 열지 않는다.
- 위쪽 버튼 8개를 없앴다. 왼쪽 위 ☰(`#pauseBtn`)나 Esc로 일시정지 메뉴(`#pause`)를 연다. 타이틀과 같은 글자 메뉴(`.vmenu`)를 흐리게 덮은 게임 위에 띄운다. 세상은 계속 돌아가고 플레이어 입력만 멈춘다(`S.paused`).
- 항목: 계속하기 / 병과 변경 / 스폰으로 돌아가기 / 이동(F) / 충돌 보기(V) / 마커(M) / 자이로(터치만) / 맵 정보 / 조작법 / 설정 / 타이틀로 나가기. 높이 560px 이하(폰 가로)는 두 줄 배치.
- 마커(`SET.markers`, 저장됨): 스폰 위치 상자와 모델이 없는 프롭 대신 그리는 회색 상자. 끄면 둘 다 숨긴다.
- PC 맵 안: 조준점, 흐린 ☰, 알림, 들어갈 때 4초 안내만. fps·위치는 기본 꺼짐(설정 → HUD). PC에서는 터치 버튼을 숨긴다(`body.fine`).
- 폰: 조이스틱은 왼쪽 절반 어디든 누른 자리가 중심. 오른쪽 버튼은 엄지가 쉬는 자리(오른쪽에서 118px, 세로 58%)에 점프를 크게 두고, 위 왼쪽에 사용, 아래 왼쪽에 앉기.
- 팀·병과 창: 맵 이름, 각진 RED/BLU, 번호가 붙은 병과 9칸. 숫자키 1–9로 바로 시작.

## v1.12.3 (2026-12-17, 사이트 + APK versionCode 32)
- 영어 번역(위 "영어 번역" 참고).
- 타이틀 오른쪽 위: 윗줄 `[언어] [⛶] [♪]`, 아랫줄 `버전 · 패치 내역 · 소개`(`#tTop .tbtns`, `.tlinks`).
- TF2 폴더 버튼 설명 "다운로드 없이 즉시 원본 화질로 로딩합니다". PC 웹에서 폴더 없이 "맵 파일 열기"를 누르면 `#noGamePop` 경고(TF2 폴더 연결 · 공식 맵 바로가기, 무시하고 계속하기 · 취소).
- 예제 맵 삭제: 메뉴·코드·`sample.vmfz` 제거(테스트용으로 `tools/sample.vmfz`에 둠, footsteptest·settingstest가 씀). 최근 카드 `src: 'demo'`는 `readRecent`에서 걸러 낸다.
- 설정 탭 5개: PC 마우스/폰·앱 터치(둘 중 하나만), 화면(+HUD 소제목), 소리, 저장, 기타(이동·콘텐츠·정보 소제목, `.vg-sec`). 창은 560×560(`#settings .vg`), 탭 안만 스크롤. `.vg-seg button.on`에 선택 표시(노란 글자, 눌린 모양).
- 병과 칸: Scout의 영어 "double jump"를 둘째 줄로, 폰 칸 높이 78px.

- 잠수함 패치(v1.12.3 그대로, 2026-12-17): `$translucent` 재질 중 알파가 켜짐/꺼짐뿐(중간값 5% 미만, `cutoutAlpha`)이거나 `$alphatest`도 붙은 것은 깊이를 쓰는 잘라내기(alphatest)로 그린다. 반투명 면을 게임처럼 면마다 정렬하지 않아서 마크 맵(trade_minecraft_realms_v2)의 밀·나뭇잎 너머가 비쳐 보였다. 진짜 반투명(유리 알파 중간값, `$alpha`<1, 물)은 그대로. APK는 다음 빌드 때.
- 열차 1단계 (2026-12-17, 버전 그대로 배포, 1.13.0 패치 노트는 B·C 끝나고): `func_tracktrain`이 `path_track` 사슬을 따라 달린다 (entities.js `_spawn` case, `_trackStep`/`_trackPose`/`_trainInput`, vmf.js MOVER_CLASS). speed=시작 속도, startspeed=최대. 모서리에서 방향을 섞어 돌고(`+X`가 앞), spawnflag 1 피치 없음, 16/orientationtype 0 고정, 8 통과, 512 막히지 않음. path_track: OnPass, speed, flag 8(열차 정지), Enable/Disable(Alternate)Path. 입력: StartForward/Backward, Stop, Resume, Reverse, Toggle, SetSpeed(Real/Dir/DirAccel), SetMaxSpeed, TeleportToPathTrack. 열차는 +X가 앞(-X로 뒤집어봤다가 공식 맵 수레가 뒤를 봐서 되돌림; 마크맵 '거꾸로'는 위아래 얘기였고 원인은 아래 parentname 브러시). 게임처럼 태우거나 밀어내고, 벽에 끼어 못 밀 때만 dmg 100 이상이면 즉사(처음엔 닿으면 즉사였는데 사용자가 수레 앞에 닿기만 해도 죽는다고 해서 바꿈). phys_constraint로 열차에 묶인 것(수레 프롭)도 자식으로 따라간다.
- 열차 2·3단계 (같은 날, 버전 그대로): 페이로드. `trigger_capture_area`가 트리거 몸체를 갖고(vmf.js TRIGGER_BODY) 플레이어 팀이 점령 가능하면 1명으로 센다(셋업 중엔 0). `team_train_watcher`(생성자 끝에서 열차 다음에 spawn): handle_train_movement=1이면 직접 속도(1/2/3명 → 최대의 55/77/100%, 오르막 flag 32에서 혼자 굴러 내려감, 내리막 64는 저절로 전진), 아니면 맵 로직(math_remap → logic_case → SetSpeedDirAccel)이 움직이고 감시자는 후퇴 시간(기본 30초, OnTrainStartRecede)만. 후퇴는 마지막 점령 지점(recedeStop)에서 멈춤. linked_pathtrack 통과 = 거점 점령(OnCapTeamN), goal_node·CaptureCurrentCP로 마지막 거점 → 마스터 OnWonByTeamN. phys_constraint Break/ClearParent는 열차에서 떼어 제자리에 둠. path_track OnPass의 !activator = 열차. 시뮬레이션: badwater, upward, frontier_final 끝까지 감.
- 열차 후속 (같은 날): parentname 있는 브러시 엔티티는 이름이 없어도 몸체('toggle')를 받아 부모를 따라간다 (vmf.js bodyKind; 전엔 정적 월드로 남아 마크맵 수레 옆판이 제자리에 있었음). 트리거의 filtername을 플레이어 기준으로 따진다 (`_playerPasses`: filter_activator_class/name/tfteam/team/multi, negated; 모르는 필터는 통과) — 수레 앞 trigger_hurt가 filter_noplayers라 원래 플레이어는 안 죽음. 수레 점령 구역(열차에 붙은 trigger_capture_area)은 팀 상관없이 밀 수 있다(기본 팀이 레드라 안 움직였음). 일반 거점 구역은 팀 규칙 그대로.
- 열차 밀기 개선 (같은 날): "타고 있음"은 발밑 2유닛 아래에 닿고 **지금 겹쳐 있지 않을 때만** (전엔 수레 뒤에 붙어 밀 때도 타고 있음으로 잡혀, 내리막에서 들리는 수레 뒤를 따라 천장으로 끌려 올라가 죽었음 — badwater path_84 천장 낮은 내리막). 태운 채 못 옮기면 `_shove`로: 수레 이동 방향 → 평평하게 → 수레 반대쪽 → 양옆 → 뒤/앞으로 점점 멀리(최대 48) 밀어 빈 곳을 찾고, 정말 자리가 없을 때만 dmg 100+ 즉사 (사용자: 인게임은 수레 위에서 천장에 걸려도 밀려나지 안 죽음). 시뮬레이션(scratchpad pl/push.mjs, ride.mjs: 실제 충돌 월드로 수레 뒤를 따라가며 미는 플레이어 / 수레 위에 탄 플레이어): badwater·upward 끝까지 즉사 0.
- 열차 밀기를 Source 코드대로 옮김 (같은 날, `_shove` 삭제 → `_trainPush`). 원본: Source SDK 2013 (ValveSoftware/source-sdk-2013, 공개) src/game/server/physics_main.cpp `CPhysicsPushedEntities`, src/game/server/tf/tf_pushentity.cpp `CTFPhysicsPushEntities`, trains.cpp `CFuncTrackTrain::Blocked`. 열차 + parentname 자식 브러시가 한 덩어리(`_hierarchy`), 밀기 판정·스윕에서 그 덩어리는 빼고(`traceBodies` skip). **페이로드 맵**(team_train_watcher 있으면, TF2 GameModeUsesEscortPushLogic 대신): 플레이어는 열차를 절대 못 막고 절대 안 다침. 회전 → 타고 있으면 기울기만큼 위로(tan·반지름·1.1), 아니면 중심 반대쪽으로 (반지름 합 − 거리)·1.1을 0.35씩 3번 + 남으면 한 번 더; 직선 → 타면 이동량 그대로, 아니면 수평 방향으로, 자리가 안 맞으면 한 번 더. 이동은 MovePlayer(4번 스윕하며 벽 따라 미끄러짐). **그 외 맵**: 서 있는 점을 열차 변환대로 옮김; spawnflag 512(막히지 않음)이면 그 자리로(안 되면 ±0.5 비틀기, 그래도 안 되면 벽에 박지 않게 스윕까지만) 절대 안 다침; 아니면 막힘 → 열차 되돌림 + dmg 100+ 즉사. app.js player에 feet/setFeet/sweep/valid 추가. 시뮬레이션: badwater·upward 밀기 끝까지 즉사 0.
- 완전 게임대로 (사용자 요청): 막히지 않는 열차(512)는 플레이어를 벽 속이라도 그 자리에 둔다(±0.5 비틀기만). 끼임 탈출도 엔진 그대로: movement.js `checkStuck` = gamemovement.cpp CheckStuck 서버판(CreateStuckTable 54개 표에서 0.05초마다 하나씩, 끼어 있는 동안 이동 없음). 예전의 넓은 탐색 `unstick`(최대 36유닛)은 스폰 직후 한 번만 (`P.placed`, app.js goSpawn에서 켬). 노클립을 벽 속에서 끄면 게임처럼 끼인다. 바닥에 딱 닿은 위치도 엔진처럼 끼임으로 친다(0.1초쯤 뒤 +0.125로 빠짐) — movetest.mjs는 시작을 스폰처럼(`P.placed`) 둬서 결과 전과 같음.

## v1.15.0 커뮤니티 맵 ~ v1.16.1 (2026-12-23)
- **파일로 연 맵도 R2 파일 사용** (PC·폰): 게임 폴더 먼저, 없는 것만 R2에서 묻지 않고 받아 저장. 설정에 끄는 스위치. 못 받아도 맵은 열림. TF2 맵은 이미 올린 파일만.
- **CS:S 기본 파일**(맵에 쓸 만한 것 전부, 무기·캐릭터·UI 제외)을 R2에 추가. "공식 맵에 필요한 것만" 문구 수정.
- **커뮤니티 맵 창** (PC·폰): 타이틀 새 메뉴, 게임별로 나눔, 맵 이름과 제작자만 표시. 맵은 사용자가 골라 줌(CS:S 서프·버니합·크리즈 하나씩, TF2 따로). 제작자 모름·재배포 금지는 제외. 제작자 표시 후 먼저 올리고 요청 오면 내림.
- **PC만**: 자동 버니합(맵 열 때마다 `bhop_`이면 켜짐, 나머지 꺼짐, 설정 변경은 그 맵에서만), 체크포인트(모든 맵, `Q` 저장·`T` 돌아가기·`G` 한 단계 이전, 땅에서만 저장, 속도 0, 맵 나가면 사라짐), `R` = 다시 시작(지금 팀의 맨 처음 기본 스폰, 체크포인트 삭제, 맵 상태 유지). 타이머 없음.
- **CS 점프 규칙**: `surf_`·`bhop_`·`kz_`는 제한 없음, 나머지 CS 맵은 점프 때 최고 속도 110% 제한 + 점프 피로(수치를 확인 못 하면 피로는 뺌).
- 맵까지 모아 1.15.0 한 번에 배포. APK는 사용자가 말할 때만.
- **2026-12-23 사용자 지시로 맵 없이 v1.15.0 먼저 배포.** 커뮤니티 맵은 R2 `community/`에 올리기만 하면 메뉴가 저절로 나온다(사이트 배포 불필요, 올린 뒤 패치 내역에는 다음 버전 때 적기). 공기 가속 자동은 `surf_`·`bhop_`·`kz_` 모두 150.
- **구현 상태**: 위 기능 전부 구현·시험 끝. `css/more/`(14,737개, 664MB) R2 업로드. **남은 것: 사용자가 줄 맵 → `community/` 업로드 → 버전·changelog → 배포.** 맵이 없으면 커뮤니티 맵 메뉴는 숨는다.
- **1인칭 칼(2026-12-23, v1.15.2 배포, R2 `css/knife.bin.gz` 올림).** CS:S 맵(`S.map.csTeams`)에서 걷는 동안만. `viewmodel.js`(파일 묶음, 휘두르기 간격, 흔들림, 눈 위치의 조명) + app.js의 KNIFE. 묶음(290KB) 다시 만들기: `node tools/css/knifepack.mjs <cstrike 폴더> <출력>` 후 `r2upload.mjs <출력> … --prefix css/`. 시험 `tools/css/knifetest.cjs`(`KNIFE=<출력>`이면 로컬 묶음).
  - 간격은 베기 0.4초(맞으면 0.5), 찌르기 1.0초(맞으면 1.1), 닿는 거리 48/32유닛, 시야각 74. 이 값들은 공개 SDK와 알려진 값 기준이고 실제 게임과 나란히 재 보지는 않았다. 부수기·데칼은 없음. 폰은 보이기만.
  - 조명: 버전 19 맵은 주변광 큐브가 잎(56바이트)의 30번째 바이트부터 들어 있다. 프롭 조명(`lightProps`)은 아직 이걸 안 읽어서 cs_office, de_aztec 등의 구운 빛 없는 프롭은 기본 밝기다(고치면 화면이 바뀌니 따로 할 것).
- **미지원 기능 경고(v1.15.6).** `support.js`의 `missingFeatures(map)`가 엔티티 목록을 보고 스스로 판단하고, 병과를 고르고 들어간 순간부터 10초 위쪽 가운데에 띄운다(`#missNote`, 폰도). 플레이가 달라지는 것만 넣는다(효과 도는 총, `player_speedmod`, `point_template`로 생기는 물체, 손잡이 등). **기능을 구현하면 그 줄을 지울 것.** 부술 수 있는 유리·밀리는 소품은 거의 모든 맵에 있어 일부러 뺐다. 같이: `!activator SetHealth` 0 이하는 죽음(badwater 구덩이). arcane의 특수 스카우트(집으면 속도·중력)는 사용자가 나중으로 미룸.
- **CS:S 사다리 끝에서 위로 살짝 날아가는 것은 원작이 맞다(2026-12-24).** 공개 코드에 끝에서 속도를 끊는 부분이 없고, 사용자가 카스 유저에게 물어 확인했다. 고치지 말 것.
- **CS:S 사다리(v1.15.6).** `movement.js` `ladderMove` = 공개 SDK 2013 `gamemovement.cpp` LadderMove/FullLadderMove의 `CSTRIKE_DLL` 부분(닿는 거리 2, 속도 200, 점프 270, 정면으로 볼 때 옆걸음 ×0.2, 발소리 0.45초). TF2는 원래 사다리 없음(`R.ladders`). CS:S 전용 코드는 비공개라 확인 못 한 것: **투명 벽 무시**(`LadderMask`)는 공식 맵에서 추론했고(de_nuke·de_train·cs_militia는 사다리 옆에 투명 벽이 딱 붙어 있어 무시하지 않으면 못 탄다), 앉으면 소리 없이 느리게 오른다(사용자가 찾아서 알려 줌, 2026-12-23). 배율은 출처를 못 찾아 앉아 걷기와 같은 0.34로 뒀다(68유닛/초). 시험: `tools/css/laddertest.mjs <맵>`.
- **미는 발판(trigger_push, v1.15.7-1).** 공개 SDK `player_command.cpp` CheckMovingGround대로: 발판을 벗어나면 밀던 속도 × (1 + 틱/2)가 플레이어 속도에 더해진다(전에는 그냥 사라짐). 프레임이 아니라 틱마다 판정(`EntitySystem.pushes`, `movement.js` `baseVelocityTick`/`setPush`, `P.base`). arcane의 넓은 그루터기 구간(-6432,640,8960 근처)이 이 발판으로 건너는 곳. TF2 맵에도 적용된다.
- **버전 번호.** 직전 배포를 보완하는 작은 수정은 보이는 번호를 그대로 두고 같은 항목에 줄만 더한다(`sw.js`만 `-1`, `-2`). 번호를 올리는 배포는 먼저 사용자에게 묻는다(2026-12-23).
- **TF2 손에 든 무기(v1.16.0, R2 `weapons/` 올림. 사용자가 직접 시험하기로 함).** 사용자 결정: 기본 무기만(PDA 4·5, 새퍼 2, 변장 도구 4 포함, 공구 상자·시계 제외), 총은 들기만, 근접만 휘두름(헤비는 오른쪽 클릭=오른손), 숫자 키·휠로 바꾸기(Q는 체크포인트), 같은 번호는 다시 꺼내기, 시작은 1번, 폰은 근접만 보임, `viewmodel_fov` 54~70 설정, 무작위 치명타 없음.
  - `weapons.js`(무기 표, 소리 표, 묶음 파일 목록 `collect`, `build`, 동작 `Hands`) + app.js의 ARMS(그리기, phong 셰이더). 손 모델은 `c_*_arms`, 동작은 `c_*_animations.mdl`, 무기는 뼈 이름이 같은 곳을 따라간다(bonemerge). 동작 전환은 0.2초 섞기, 꺼내기 1.34배속·0.5초 뒤 공격 가능, 공격 간격 0.8초(배트 0.5), 맞는 소리 0.2초 뒤(칼은 즉시), 48유닛+18 상자. 근거는 SDK 2013과 게임의 `tf_weapon_*.ctx`.
  - **소리 크기(2026-12-24, 사용자 결정: "모든 소리 다 원작대로 가자 발소리 때리는소리 환경소리 전부").** 모든 소리는 게임 스크립트·공개 코드의 크기 × `fxVolume()`(환경음은 `ambientVolume()`, 같은 0.7 배율). 소리마다 따로 키우거나 줄이지 말 것. 바로 아래 옛 기준은 더 이상 쓰지 않는다. 엔진 값(60dB, 36유닛, 벽 가림, 1200유닛마다 4dB 더 감소)은 공개된 TF2 cvar 목록으로 확인했다. **1200유닛마다 4dB(`snd_foliage_db_loss`)는 이름과 달리 모든 소리에 붙는다.** 처음에 빠뜨려서 멀리 있는 톱날이 스폰에서 3배 크게 들렸다(사용자 제보). 공개 게리모드 모드(AmyJeanes/Doors)의 계산과 맞춰 봤다.
  - (옛 기준) **소리 크기(v1.16.1, 사용자 요청).** 원작 값대로면 벽 때리는 소리가 달리는 발소리의 약 8배라 효과음 설정 하나로 맞출 수 없었다. 발소리는 원작의 2배(최대 1), 벽 때리는 소리는 달리는 발소리와 같게(파일의 50ms rms × 크기 ≈ 0.13), 깨지는 소리는 그 1.6배쯤. 새 효과음을 넣을 때도 이 기준에 맞출 것. **2026-12-24 사용자 요청으로 다시 맞춤:** 때리는 소리와 깨지는 소리는 위 값의 2배(원작과 1.16.1의 중간), 모든 효과음은 설정 숫자보다 30% 작게(`fxVolume()`, 0.5도 크다고 함). 새 효과음은 `SET.volume`이 아니라 `fxVolume()`을 곱할 것. 타이틀 음악은 그대로.
  - 없는 것: 큐브맵 반사, 화염방사기 점화 불꽃, 새퍼 바늘 떨림.
  - 무기 텍스처 93개 중 42개는 R2 공식 맵 묶음에도 512px로 있다. 광택 텍스처가 없으면 총이 하얗게 번들거린다.
  - 묶음: 모델·재질·동작은 Steam TF2 서버(앱 232250)의 tf2_misc에 있다. 텍스처와 소리는 거기 없어서 사용자가 `tools/tf/weaponfiles.html`로 뽑는다(tf2_weapons.zip, 129개). `node tools/tf/weaponpack.mjs <출력> <zip 푼 폴더> <모델 폴더>` → R2 `weapons/<병과>-melee|guns.bin.gz`(맨 위, TF2 자리). 시험 `WEAPONS=<출력> node tools/tf/weapontest.cjs <맵> <그림> <병과들> [blu] [phone]`.
- **근접 무기로 부수기(v1.16.0).** `entities.js` `hurt`(공개 SDK func_break, func_breakablesurf, buttons): TF2 근접 35/40/65 × 1.5(club), CS 칼 20/65 × 0.5(bullet; 칼 피해량과 종류는 비공개라 알려진 값). 유리(`func_breakable_surf`)는 12유닛 조각으로 깨지고 받쳐 주는 조각이 없으면 떨어진다(`_glass`, 화면은 app.js `cutPanes`). 깨지면 통과할 수 있고 닿은 조각도 깨진다. 때리는 버튼(512)도 눌린다. 이름 없는 깨지는 브러시도 이제 자기 몸을 가진다(vmf.js `bodyKind`). 소리 `weapons/break.bin.gz`. **없는 것**: 파편, 유리 금 간 테두리, 부서지는 소품(prop_physics), 밟거나 부딪쳐 깨지기, propdata. 시험 `tools/css/breaktest.mjs <맵>`.
- **멀리서만 보이는 검은 판(func_areaportalwindow, v1.16.0-1).** `target` 브러시(대개 toolsblack)를 `fadestartdist`~`fadedist` 사이에서 서서히 나타나게 한다(app.js `findPortalWindows`/`updatePortalWindows`, 공개 SDK C_FuncAreaPortalWindow). 전에는 이 엔티티를 몰라 항상 그려서 badwater BLU 첫 스폰 문이 까맣게 막혀 보였다. 멀 때 영역 자체를 닫는 최적화는 안 함.
- **원작대로(사용자 지시, 2026-12-23).** 게임 동작은 원작을 그대로 따르고, 불확실하거나 해석이 필요하면 넣기 전에 사용자에게 묻는다.
- **지형에 닿은 블록의 충돌(v1.15.5, 2026-12-23).** 1.3.9부터 "디스플레이스먼트 밑면이 한 면에 놓인 브러시"를 충돌에서 뺐는데 틀린 규칙이었다. vbsp가 디스플레이스먼트를 만든 브러시를 이미 파일에서 빼므로, 남은 것은 지형에 맞닿은 멀쩡한 바닥·벽·클립이다(bhop_arcane 1스테이지 뒤 바닥이 없던 원인). 규칙을 없앴다. 되살아난 브러시: arcane 47, badwater 61, goldrush 155, dustbowl 45, dust2 43. `tfwalk`에서 aztec 1500틱, granary 3000틱 끼는 것은 맵 밖 `info_player_start`라 문제 아님.
- **V 충돌 보기에 트리거(2026-12-23, 잠수함 패치).** `showTriggers`: 분홍 텔레포트, 빨강 피해, 노랑 밀기, 흰색 그 밖. 지금 켜져 있는 것만 보이고 매 프레임 상태를 따라간다. "잠수함으로" = 패치 내역·버전 숫자는 그대로 두고 배포(`sw.js` VERSION만 `v1.15.4-1`처럼 바꿈).
- **버니합 텔레포트(v1.15.4, 2026-12-23).** 버니합 블록은 `trigger_multiple`이 0.09초 뒤 `!activator`(플레이어)에 `targetname teleport`를 주고 0.1초에 되돌리며, `filter_activator_name`이 걸린 `trigger_teleport`가 그 사이에만 데려간다. 그래서 I/O에 플레이어(`EntitySystem.player`)가 있다: 이름, `gravity`, `basevelocity`만 받는다. 두 이름이 한 프레임에 올 수 있어 이름이 바뀌기 전에 `_touch`를 한 번 더 한다. `wait`는 엔진처럼 atof("0,01"은 0)이고 0이면 0.2초. CS:S는 바닥 2유닛 위까지 착지라, 수직으로 떨어져 전혀 안 움직이면 1유닛짜리 텔레포트에 안 닿는다(정상, 움직이면 닿음). `player_speedmod`는 아직 없음. 시험: `tools/css/bhoptest.mjs`.
- **키 안내와 3번 키(v1.15.3, 2026-12-23).** PC에서 병과를 고르고 들어간 순간부터 10초 동안 오른쪽에 주요 키(`showKeys`, CS:S와 TF2 줄이 다름), `H`로 켜고 끄기, 설정 `SET.keys`. 폰은 안 띄움. 새 키를 만들면 `showKeys`와 조작법 표(`CONTROLS_PC`) 둘 다 고칠 것. `3`은 칼을 다시 꺼낸다(원작은 이미 들고 있으면 반응이 없지만 사용자가 원함). 공격 중에도 끊고, 연타하면 매번 처음부터.
- **예시맵 3개 R2 업로드, v1.15.1 배포(2026-12-23).** 아래 배포 조건을 알리고 사용자가 셋 다 올리라고 정했다. 삭제 요청이 오면 `community/index.json`에서 빼고 맵 파일도 지운다. surf_utopia_v3(Panzerhandschuh, TF2용 파일. TF2·CS:S 양쪽에), bhop_arcane_v1(Panzerhandschuh, CS:S), bkz_goldbhop_v2(원작 Sprite, 옮긴 사람 불명, CS:S). GameBanana: 앞의 둘은 CC BY-NC-ND 4.0(출처 표시·비영리·수정 금지면 공유 가능)인데 체크리스트에는 "다른 사이트 재배포는 문의". goldbhop은 1.6 원본 페이지만 있고 라이선스 없음, 재배포 문의.
- 같은 맵을 두 게임에 넣으려면 index.json에 `game`만 다르게 두 번 적는다. 걷는 규칙은 `game`을 따르고 게임 파일은 맵의 스폰으로 정한다(`openBsp`의 game). `bkz_`도 `kz_`로 친다.  시험: `tools/css/commtest.cjs`. arcane의 바닥 무기 모델 6종은 묶음에서 일부러 뺀 것이라 안 보인다.
- 커뮤니티 맵 올리는 법: R2에 `community/maps/<이름>.bsp.gz`, 그다음 `community/index.json` = `{"maps":[{"game":"css"|"tf","name","by","b":원본 바이트,"z":gz 바이트}]}`. 게임 파일 묶음은 따로 안 만든다. 파일로 연 맵처럼 `openBsp`가 필요한 것만 받는다. 미리 `tools/css/filemap.cjs`로 빠진 파일 0인지 확인.
- 받는 방식: `fillFor`(목록 고르기) → worker `fill` → `hostedFs(lazy)` + `layeredFs`(폴더 먼저, 다른 게임 폴더면 나중) → `bsp.js` `warmMaterials`/`warmModels`가 이름을 모아 한꺼번에 요청. 게임 판별은 T/CT 스폰(`gameOfBsp`).
- 첫 스폰(`firstSpawn`): `team_control_point_round` 우선순위가 가장 높은 라운드의 `round_redspawn`/`round_bluespawn`이 스폰의 팀 값보다 먼저다(pl_goldrush는 팀 없음, plr_hightower는 팀이 반대로 적힘).
- CS:S 점프: 엔진이 중력 반 틱을 두 번 더 빼서 57이 아니라 54.7. 점프 피로 최대 100·비용 25·초당 회복 19.
- **TF2 이동을 공개 코드와 똑같이 다시 씀(2026-12-23, 사용자 요청 "TF2 완전히 게임과 같게")**: CS:S도 같은 날 같은 경로로 합쳤다(아래). 근거는 ValveSoftware/source-sdk-2013 master의 `tf_gamemovement.cpp`, `gamemovement.cpp`.
  - 점프 50(앉으며 뛰면 속도를 더하지 않고 정해서 52.2 + 다리 20), 스카웃 2단 점프는 289가 아니라 268.33이고 중력을 안 뺌.
  - 공중에서 0~250으로 올라가는 동안 공중 조작은 1/4(`m_surfaceFriction` 0.25).
  - 바닥 재질 마찰(`TF_FLOORS`): 얼음 0.1, 자갈 0.4, 유리 0.5 …×1.25. 눈은 `surfaceproperties_tf.txt`가 0.8로 덮어써서 안 미끄럽다.
  - 바닥 판정: 걷는 중에는 20 아래까지 보고 따라 내려감, 가파르면 상자를 넷으로 나눠 다시 봄, 착지는 바닥 2유닛 위에서도 됨.
  - 계단: 위로 먼저 가 보고 안 될 때만 아래로. 벽 미끄러짐: `sv_wallbug 0`(면에서 0.03 띄움). 앉기는 자취 검사 없이 20 올리고 끼면 1씩 36까지.
  - 물: 허리 기준 +12, 가장자리에서 300으로 뛰어오름(뒤에 설 곳이 있을 때만), 물속 계단.
  - **CS:S**: 공개된 공통 코드 `CGameMovement`까지 맞춤(CS:S 전용 코드는 비공개. 110% 제한·점프 피로·앉은 속도 0.34는 예전에 따로 찾은 값). `R.tf`로 갈리는 곳: 땅에서 최고 속도로 자르지 않음(착지 후 마찰만), 올라가는 속도 0~140에서 공중 조작 1/4, 계단은 위·아래 둘 다 해 보고 멀리 간 쪽, `StayOnGround`, 앉기 제한 없음, 물 허리 기준은 상자 가운데, 물에서 위를 보면 더 빨리 뜸, 뛰어오르기 256·24, 자갈은 보통 바닥. 벽에서 0.03 뜨는 속도 때문에 물 밖으로 못 나가는 것만 뷰어가 봐준다(`checkWaterJump`).
  - 시험: `tools/tfcheck.mjs`, `tools/css/cshop.mjs`, `tools/tfwalk.mjs`(CS:S는 `css/de_dust2`처럼).
  - 안 한 것: 무기·상태 이상, 움직이는 바닥 위 착지 속도 보정, 위아래로 움직이는 열차에 끼었을 때의 특수 처리.

## v1.14.0 (2026-12-23, 사이트만)
- **CS:S 공식 맵 18개가 R2 `css/`에 올라감**(25개 파일, 661MB, `css/packs/202612230250/`). 업로드 `r2upload.mjs <폴더> <계정> spawnpoint --prefix css/`(30초). 버킷 전체 약 12GB(무료 10GB 초과분은 유료).
- 묶음에 빠진 파일 0: hl2_textures·hl2_sound_misc는 사용자가 준 **TF2의 hl2 폴더**에서 채움(CRC가 CS:S 목차와 같음). `cssexport.mjs`의 `HL2_DATA`.
- 뷰어: `hosted.js` `HOSTED_GAMES`(tf = 버킷 맨 위, css = `css/`), 게임마다 목록·저장 키(`f:css/<경로>`, `#indexcss/`)가 따로. 공식 맵 창은 게임별 제목으로 나눔. 게임을 더하려면 여기에 한 줄 + 버킷 폴더.
- 발소리: 맵이 열린 뒤 그 게임(`stepGame`, csTeams)의 것을 읽음. CS:S는 재질표가 VPK가 아니라 낱개 `hl2/scripts/surfaceproperties.txt`(`loosePath`가 받음), 소리 정의는 game_sounds_physics.txt.
- 모델 경로가 `./models/...`인 CS:S 맵(de_train 등)이 있음 → bsp.js에서 `./` 제거.
- 저장소 `touch`는 워커에서 하고 한 시간 안에 표시한 파일은 건너뜀. GPU 없는 헤드리스에서는 화면 그리기가 스레드를 독차지해 IndexedDB 답이 30초씩 밀림 → `csshosted.cjs`는 프레임 사이에 60ms를 쉼.
- 확인: 실제 R2로 de_inferno·cs_office·koth_harvest_final 빠짐 0, 발소리, 오프라인 다시 열기. 실제 CS:S 설치 폴더 연결은 아직 사람이 확인 안 함(발소리 재질표는 node로만 확인).
- 이때 APK는 1.13.3(versionCode 34) 그대로였다. 지금 상태는 맨 위 참고.
- 아래 "다음 세션 시작점"의 R2 할 일 1~5는 모두 끝남.

## 이전 세션 시작점 (2026-12-23 첫 세션 끝)
> 사용자에게는 모두 한국어로. 배포 상태는 직접 확인할 것.

**배포 상태**
- 사이트 v1.13.3, APK 1.13.3(versionCode 34, 사이트 루트 VmfViewer.apk). **다음 APK는 versionCode 35.**
- `claude/web`에 **배포 안 한 CS:S 지원**이 있다(아래 "CS:S 지원"). 사용자 결정: 1.14.0으로 낼 예정, "배포 좀 이따가". APK도 같이 낼지 물어볼 것.
- 사용자는 CS:S가 없다. 실제 CS:S 설치본 확인은 다른 사람을 모집해서 하기로 함.

**사용자 결정 (2026-12-23)**
- 범위 넓히기: 다른 Source 1 게임부터, CS:S 먼저. 그다음 후보 HL2, 포탈, 개리스모드, CS:GO, L4D2(아직 안 고름).
- 문구 "TF2 폴더 연결" → "게임 폴더 연결", 사이트 제목 "Spawnpoint · 소스 맵 뷰어"(완료).
- CS 맵(T/CT 스폰)이면 CS 이동(완료, 병과는 "칼" 하나).
- CS:S 공식 맵도 R2에 올려서 폴더 없이 열리게 한다. 업로드는 Cloudflare API 토큰 방식(사용자 선택).
- 순서: (1) 지금 있는 것으로 먼저 올리기 → (2) 사용자 PC의 TF2 hl2 폴더에서 빠진 텍스처 채우기.

**R2 업로드 권한 (중요)**
- 이 환경 Network secrets에 api.cloudflare.com 토큰이 있다(R2 "Admin Read & Write" 계정 토큰, Bearer). 2026-12-23 PUT·DELETE 성공 확인. R2 화면의 "Object Read & Write" 토큰은 REST API에서 Unauthorized였다(S3 전용).
- 사용자가 처음에 이메일·비밀번호를 입력 창에 넣었고, 그다음 토큰 하나를 채팅에 붙였다(Object Read & Write, 쓸모없음). 둘 다 지우라고(비밀번호는 바꾸라고) 안내함. 끝까지 정리됐는지 확인 안 됨 → 다음 세션에서 한 번 물어볼 것.
- 업로드: `tools/r2upload.mjs`(CF_API_TOKEN=proxy-injected). **R2 안 위치는 `css/` 접두어로 하기로 했다**(TF2 index.json.gz와 따로). r2upload에 접두어 옵션이 없어서 추가해야 함(index가 마지막에 올라가는 순서 유지).

**CS:S R2 묶음: 할 일**
1. 시험 데이터 다시 받기(`tools/css/README.md`, 2~3분) → `cssexport.mjs`(2분): 맵 18개, maps 98MB + packs 443MB(5개), 파일 10,426개, 걸음 파일 73개.
2. **빠진 hl2 텍스처 677개**: hl2_textures 데이터는 어떤 익명 서버 디포에도 없다(CS:S·HL2DM·DoD:S·SDK 2013 서버 확인). 그중 156개는 TF2 R2 묶음에 같은 경로로 있다 → export 때 TF2 묶음에서 받아 CS 묶음에 넣기(hostedFs로 읽으면 됨, 이미 512px로 줄어 있음). 나머지 521개는 무늬로 나온다.
3. 뷰어: 공식 맵 목록에 CS:S 맵(`css/index.json.gz`) 추가. hosted.js는 base 주소 하나만 받으니 `HOSTED_DEFAULT + 'css/'`를 두 번째 목록으로. 맵 목록에서 게임별로 나눠 보이게 할지는 사용자에게 물을 것. 걸음 소리(index.steps)도 CS 것으로.
4. 업로드(maps·packs 먼저, index 마지막) → r2.dev로 실제 열어 보기.
5. (2단계) 521개 채우기: 사용자 PC의 "Team Fortress 2/hl2/hl2_textures_*.vpk"에서 뽑는 작은 페이지(export.html 비슷하게, 목록은 unreadable.txt에서 TF2 묶음에 있는 것 뺀 것) → 파일 하나로 만들어 사용자가 R2 대시보드에 올림 → 이쪽에서 r2.dev로 받아 CS 묶음·index에 합치기. TF2의 hl2_textures에 같은 파일이 있는지는 아직 확인 안 함.

**알게 된 것**
- CS:S 전용 서버(앱 232330, 디포 232330)는 cstrike_pak 전체(텍스처 포함)를 익명으로 준다. TF2 전용 서버와 다름.
- de_dust2에서 스폰하면 갇히던 원인: func_buyzone 같은 CS 트리거 브러시(TOOLSTRIGGER, contents 1)를 단단한 벽으로 처리했었다 → NONSOLID_CLASS에 추가함.

## CS:S 지원 (2026-12-23, `claude/web`에만, 배포 전)
- 사용자 결정: 범위 넓히기 1번(다른 Source 1 게임) 진행, CS:S부터.
- 시험 데이터: CS:S 전용 서버(앱 232330, 디포 232330, 익명)에 **cstrike_pak 전체(vtf 4,673개 포함)**와 공식 맵 23개가 있다(TF2 전용 서버와 달리 텍스처까지). hl2_textures는 목차만 있어서 hl2 텍스처(벽 일부, 데칼 몇 개)는 시험에서 빠진다(실제 설치본에는 있음). 받는 도구: scratchpad `css/list.mjs`, `css/dl.mjs`(steam.js + ws + https-proxy-agent, CM은 cmp1-iad1 고정, 콘텐츠는 cache1-lax2). 브라우저 시험 `css/ui.cjs`(실제 UI로 폴더 연결 → 맵 목록 → T 선택), 폴더는 하드링크 복사(`cp -al`; 심볼릭 링크는 Playwright가 안 따라감).
- 바꾼 것: `vpk.js` VPK_NAME에 `cstrike_pak`, `vpkGame()`, 게임 자체 VPK는 tfIndex 자리(검색 순서는 CS:S gameinfo와 같음: custom → cstrike_pak → 낱개 → hl2 → download). app.js `GAMES`(이름·폴더·필수 VPK), 연결 문구에 게임 이름, 맵 목록 `cstrike/maps`, 발소리 stepFs에 cstrike_pak. vmf.js: info_player_terrorist/counterterrorist에 팀 2/3(CS도 같은 번호) + `csTeams`; 화면 이름은 `teamLabel`(T/CT).
- 결과: de_dust2·cs_office(v19)·de_inferno·cs_militia 빠짐 0, 로드 2~5초, 스폰 T/CT 나뉨.
- 남은 것: 타이틀·폴더 창 문구(아직 "TF2 폴더 연결"), 브랜딩("TF2 맵 뷰어"), CS 병과/이동속도(지금은 TF2 병과), 발소리 확인, 공식 맵 R2에 CS:S 맵 올리기 여부, 일시정지 메뉴 "지금: … 스폰" 문구가 병과 선택 직후 옛 값(원래 있던 것).

## v1.13.3 (2026-12-21, 사이트 + APK versionCode 34)
- 모델 조명 위치 = MDL illumposition(헤더 오프셋 92)을 모델 각도로 돌린 점(`lightAt`). 전에는 hull 중심을 돌리지 않고 더해서, 270도 돌린 pl_badwater 차고 문이 벽 밖 햇빛 쪽에서 조명을 받았다.
- 태양/빛 가림: 잎 걷기(solidAt)는 detail 브러시와 toolsblocklight(CONTENTS_OPAQUE 0x80)를 지나친다 → 월드 모델의 그런 브러시를 `occluders`로 모아 seesSky/clearPath에서 선분 검사. badwater는 서쪽 절벽 위 blocklight가 골목 전체를 그늘지게 한다.
- 확인 못 한 것: 이 수정 뒤 ctf_2fort 스폰 스크린샷(shot.cjs)이 시간 초과(이전 코드는 정상). node 로드는 정상(18.7초). 사용자가 직접 확인하기로 하고 배포함. 문제면 롤백.

## v1.13.2 (2026-12-21, 사이트만. APK는 아직 1.13.1)
- **3D 스카이박스**: bsp.js가 `out.skyCamera`(sky_camera 위치·scale·안개, 그 영역). app.js `setupSky3d`가 그 영역과 포털로 이어진 영역의 물체에 `userData.sky3d`를 달고 `SKY_LAYER`(3)로 옮긴다(`cullLayer`). `renderView()`: `skyPass()`(skyCam 위치 = sky 원점 + 카메라/scale, 2D 하늘도 이 레이어, 안개는 sky_camera 색·fogend/2.55/scale) → 배경 null로 깊이만 지우고 본 장면. 물 경로(`renderWithWater`)도 renderView를 쓴다. 카메라가 그 영역 안이면(노클립) 끄고 평소처럼(`skyRoomCheck`). sky 물체는 PVS에서 뺀다. 스폰 영역과 이어진 하늘 방이면 쓰지 않음. `?nosky3d`로 끔.
- 주의: three.js는 배경이 Color면 autoClear가 꺼져도 화면을 지운다(그래서 본 장면 동안 scene.background = null).
- **디스플레이스먼트 영역**: leaf 면 목록에 없어서 모두 영역 0이었다 → 밑면 가운데로 `areaAt`. 이제 지형도 영역 컬링을 받고 하늘 방 지형이 본 맵 메시와 섞이지 않는다.
- 하늘 방 안의 물은 숨긴다(레이어 1). 안개 거리는 추정(게임 화면과 직접 비교 안 함).

## v1.13.1 (2026-12-18, 사이트 + APK versionCode 33)
- 하늘 면 방향(rt +X, bk +Y, lf −X, ft −Y), 하늘 가림막 삭제(위 "하늘" 참고).
- **물체 단위 PVS**(app.js `pvsObjects`): 묶이지 않은 프롭과 브러시 엔티티를 월드 상자가 닿는 클러스터로 숨긴다(엔진의 엔티티 컬링). 움직이면(matrixWorld가 바뀌면) 다시 계산. 오버레이·데칼은 bsp.js에서 삼각형마다 `boxClusters`로 sig(2fort 로딩 +0.15초). 영역 컬링과 같이 레이어 1을 쓰며 `cullLayer`가 `areaOff || pvsOff`로 정한다. 계기: pl_badwater 지붕 위(−136 −816 1044)에서 하늘 벽(x≈−410) 너머 건물은 PVS 밖이라 안 보이는데(게임과 같음) 데칼·프롭만 허공에 떠 있었다(사용자 제보).
- `tools/apphost.cjs`는 이제 `locale: 'ko-KR'`(1.12.3부터 영어 브라우저는 영어 화면이라 한국어 문구를 기다리다 멈췄음). 이번 결과: cp_steel 빠짐 0, 오류 0.
- **다음 APK는 versionCode 34.**
- 잠수함 패치(2026-12-21, v1.13.1 그대로, 사이트만): **면이 0개인 오버레이는 그리지 않는다**(bsp.js buildDecals). 컴파일러가 아무 면에도 못 붙인 오버레이로, 엔진은 안 그린다. 예전엔 네모 전체를 아틀라스 기본 칸(밝은 회색) 라이트맵으로 그려서 pl_badwater BLU 문 앞(−216 −560, 오버레이 54번 dirtroad001a)이 햇빛 든 것처럼 밝았다(예전 "badwater 문 앞 밝은 땅" 제보의 진짜 원인. $detail은 관계없었음). 2fort·badlands에는 없음. 앱은 다음 APK 때.

## v1.13.0 (2026-12-17)
열차·페이로드 (위 열차 항목들), 트리거 필터, 붙은 브러시, CheckStuck. 패치 노트 7개 항목. APK는 아직 1.12.3 (다음 빌드 versionCode 33에 들어감).

## 지난 세션 기록 (2026-12-17 세션 끝): 라운드 타이머 (grilling 진행 중, 아직 구현 안 함)
- v1.13.0 사이트 배포는 성공함. APK는 아직 1.12.3이고, 다음 빌드는 versionCode 33.
- **할 일:** TF2처럼 `team_round_timer`를 추가한다. grilling 2라운드에서 사용자 답을 받기 전에 세션이 끝났다. 다음 세션에서는 아래 Q7~Q13을 다시 확인하고 시작할 것.
- **확정된 것:**
  - 0:00이 되면 멈추기만 하고, OnFinished나 라운드 종료는 없음.
  - 연장전 없음.
  - KOTH(타이머 2개)는 안 함. 타이머가 하나인 맵만 다룬다.
  - 셋업 메시지는 지금 그대로 둠.
  - 설정 → 화면 → HUD에 "라운드 타이머 보이기"를 넣고, 기본은 켜짐.
- **모양:** 내가 처음에 만든 시안 3개(A/B/C)는 사용자가 "다 별로"라며 거절했다. 대신 인게임 레퍼런스를 보냈다: `vmf-viewer-android/design/timer-ref.png`.
  - 둥근 모서리의 푸른 회색 패널(#4a6a85 정도)에 베이지 테두리.
  - 크림색 TF2 글꼴로 큰 "0:15".
  - 오른쪽에 원형 파이 시계: 검은 원 안에서 남은 셋업 비율만큼 빨간 조각.
  - 아래에 짙은 갈색 띠, 크림색 "Setup" 글자.
  - 사용자가 "어때"라고 물었다. 이 모양을 따라가면 됨. 셋업이 아닐 때 아래 띠를 어떻게 할지는 물어볼 것(인게임은 띠 없이 패널만).
- **열린 질문(답을 받지 못함). 괄호 안은 내 추천이다.**
  - Q7: 모양을 같이 만드는 방법. 레퍼런스가 왔으니 사실상 A로 정리됨.
  - Q8: 계산 로직을 먼저 만들고 UI는 나중에 붙인다(추천).
  - Q9: 맵이 보내는 AddTime/AddTeamTime/SetTime/Pause/Resume/Enable/Disable을 다 따른다(추천).
  - Q10: On5MinRemain…On1SecRemain 출력을 실행한다. 0초만 제외(추천).
  - Q11: show_in_hud이면서 돌아가는 타이머 하나만 보여준다(추천).
  - Q12: 페이로드가 이기면 타이머를 멈춘다(추천).
  - Q13: Esc 메뉴에서도 타이머는 계속 간다. 세상도 계속 돌아가므로(추천).
- **사실:**
  - badwater `team_round_timer`: timer_length 270, setup_length 70, max_length 600, show_in_hud 1, auto_countdown 1.
  - 거점을 먹으면 `AddTeamTime "3 240"`, 다른 맵은 `"3 300"`.
  - upward는 330.
  - 지금 코드는 셋업만 다룬다(`st.setupAt`, entities.js).
- **보류:** 다른 Source 게임(CS:S) 지원 grilling은 Q3/Q4에서 멈춤. 사용자가 "디테일 먼저"라고 함.
