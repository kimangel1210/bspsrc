# 인수인계 노트 (Source 맵 뷰어)

다음 작업자가 처음 볼 문서. 여기까지 작업하며 알게 된 것들을 정리했다.

## 브랜치와 배포

| 브랜치 | 내용 |
|---|---|
| `claude/web` | 웹 버전 원본. 코드는 `vmf-viewer-android/assets/web` |
| `claude/pages` | GitHub Pages 배포본(https://kimangel1210.github.io/bspsrc/). `assets/web` 내용을 루트에 그대로 복사 |
| `claude/android` | APK. 같은 웹 코드 + `MainActivity.java`(WebView) |
| `master` | 원래 bspsrc(Java 디컴파일러). 뷰어와 무관 |

**웹 배포 순서**
1. `claude/web`에서 고치고 버전을 올린다: `index.html` 오른쪽 아래 `vX.Y.Z` 라벨과 `sw.js`의 `VERSION`(서비스 워커 캐시 이름이라 꼭 같이 올릴 것).
2. 새 JS 파일을 만들면 `sw.js`의 `FILES`에도 넣는다.
3. `claude/pages` 체크아웃에 `assets/web/*`를 복사하고 `sample.vmfz`는 지운다. **`.nojekyll`은 지우면 안 된다**(전체 삭제 후 복사하면 사라지니 주의).
4. 커밋·푸시하면 Pages가 1~2분 뒤 갱신된다.

**APK 갱신 (사용자가 요청할 때만)**
- `assets/web`의 JS를 `claude/android`로 복사한다. `index.html`은 복사한 뒤 PWA 줄(manifest, apple-* meta, icon link)을 지우고 라벨을 `앱 vX.Y`로 바꾼다.
- `sw.js`, `manifest.webmanifest`, `icon-*.png`는 APK에 넣지 않는다.
- `AndroidManifest.xml`의 `versionCode`·`versionName`을 올린 뒤 `./build.sh`를 실행하면 `VmfViewer.apk`가 생긴다. APK는 .gitignore에 걸려 있어서 저장소에 올리지 않고 사용자에게 파일로 직접 보낸다.
- 필요한 도구: Ubuntu의 `android-sdk-build-tools`, `android-sdk-platform-23`, `apksigner`, `zipalign`, JDK. Gradle은 안 쓴다.

**APK에 넣지 않는 기능**
- PWA·iOS 관련: 이미 `IS_IOS`로 분기돼 있다.
- PC 설치 경로 복사: Android UA는 `OS = 'other'`라 자동으로 숨는다.
- 콘텐츠 폴더 추가: `webkitdirectory`가 없어서 `IN_ANDROID_APP`이면 숨긴다.
- 이 브라우저에 기억(OPFS): 폰에 수 GB를 이중 저장하게 되므로 `OPFS_OK`에서 `IN_ANDROID_APP`을 제외한다.
- 앱 판별은 `location.host === 'appassets.androidplatform.net'`이다. app.js는 웹과 APK가 **같은 파일**이니, 플랫폼별 차이는 이런 분기로 처리하고 파일을 갈라 놓지 말 것.

## 사용자 정보와 선호
- 한국어로 소통한다. 결과 보고도 한국어로.
- **필요한 파일을 인터넷에서 구하기 어려우면 사용자에게 달라고 요청할 것.** 사용자가 직접 VPK를 업로드해 준다(TF2 설치본 보유).
- 사용자의 PC 폴더를 Remote Control로 연결하려던 시도는 `not_available`로 실패했다. 파일 업로드가 현실적인 방법이다.
- 주로 TF2 공식 맵(2fort, borneo 등)으로 테스트한다. 문제를 스크린샷으로 보내 준다.

## 코드 구조 (`assets/web`)
| 파일 | 역할 |
|---|---|
| `app.js` | UI, three.js 렌더링, 이동·충돌(플레이어 AABB 대 brush 평면), HUD, 충돌 보기, 정보(Tab) 창, 하늘, 데칼 메시, VPK·OPFS 연결 |
| `worker.js` | 맵 파싱을 웹 워커에서 실행한다 |
| `bsp.js` | BSP 파서. 면, 라이트맵, 디스플레이스먼트, 스태틱 프롭, 충돌 brush, 오버레이·데칼, 하늘, 빠진 콘텐츠 목록, 트랙트레인 배치 |
| `vmf.js` | VMF 파서와 비고체(트리거류) 클래스 목록 `NONSOLID_CLASS` |
| `entities.js` | 엔티티 I/O, 문·버튼·func_door, 스폰 문(OnStartTouchAll), team_round_timer 셋업 |
| `mdl.js` | MDL/VVD/VTX 모델 |
| `phy.js` | .phy(IVP compact surface)를 볼록 껍질 목록으로 변환 |
| `vpk.js` | VPK 디렉터리 파싱, 낱개 파일 경로 우선순위(`loosePath`) |
| `lzma.js` | LZMA 압축 BSP(공식 맵) |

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
- **하늘 면(SURF_SKY 0x4, SKY2D 0x2)**: 게임에서는 스카이박스를 보여 주면서 그 뒤에 있는 것을 가린다.
  - 점프맵은 단계마다 하늘 브러시로 감싸서 다른 단계가 안 보이게 한다(jump_gaylord).
  - 뷰어는 월드의 하늘 면을 `out.skyFaces`(삼각형 위치)로 내보낸다.
  - app.js는 이것을 색 없이 깊이만 쓰는 메시로 하늘 뒤에 그린다. 면 법선 쪽(안쪽)에서만 가리므로, 비행 모드로 바깥에 나가면 안이 보인다.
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
- 사용자에게 받은 파일은 세션 업로드 폴더(`/mnt/user-data/uploads/...`)에 있었다. 새 세션에서는 다시 받아야 한다.

## 테스트 방법
- Playwright와 Chromium이 컨테이너에 기본으로 있다. WebGL은 `--use-angle=swiftshader --enable-unsafe-swiftshader`로 켠다.
- 테스트 스크립트는 작은 HTTP 서버로 `assets/web`을 띄우고, `#vpkFiles`와 `#file`에 `setInputFiles` 하는 식이다. `window.__viewer.S`로 상태(`S.map`, `S.ents`, `S.pos`, `S.yaw`, `S.pitch`, `S.mode`)를 직접 조작한다.
- 디렉터리 업로드 테스트에서는 심볼릭 링크가 안 되니 실제 파일을 복사해야 한다.
- 2fort 문틀 통과 테스트는 실행할 때마다 17~23/24로 흔들린다(프레임 타이밍 탓). 회귀 판단은 수정 전과 같은 조건으로 비교해서 할 것.
- 테스트 스크립트는 세션 스크래치 폴더에 있었고 저장소에는 없다.

## 남은 일·아이디어
- func_tracktrain을 path_track 경로를 따라 움직이기(수레 밀기).
- 2fort와 보르네오에는 NODRAW 노란 면과 infodecal이 없어서 실제 맵으로 확인하지 못했다.
- APK v1.5는 웹 v1.5.2 기준이다. 이후 웹 변경은 사용자가 요청할 때 위 절차로 옮긴다.
