# Source 맵 뷰어 (안드로이드)

TF2 등 Source 엔진 맵(.bsp)이나 Hammer 맵 소스(.vmf)를 폰에서 열어, 맵 안을 걸어 다니거나 날아다니며 360° 둘러보는 앱입니다.

## 기능
- **파일 열기**: 안드로이드 파일 선택기로 폰에 있는 `.bsp` 또는 `.vmf` 파일(gzip 압축 vmf 포함)을 엽니다.
- **BSP**: 맵에 들어 있는 텍스처(VTF: DXT1/3/5, 비압축 RGB·RGBA 계열)와 구워진 조명(라이트맵), 반투명·알파 재질,
  디스플레이스먼트를 그립니다. 충돌은 BSP의 실제 브러시 데이터를 씁니다.
  맵에 들어 있지 않은 기본 게임 텍스처는 그 텍스처의 평균 색으로 칠합니다.
- **예제 맵**: `jump_sketchy2_rc1`(이 저장소의 BSPSource로 디컴파일한 맵)이 들어 있습니다.
- **VMF**: 브러시 면을 평면 교차로 계산하고, 디스플레이스먼트(지형)도 그립니다.
  VMF에는 텍스처 이미지가 없어서 재질 이름에 따라 색을 칠하고 텍스처 정렬 격자를 겹쳐 그립니다.
  햇빛 방향과 색은 맵의 `light_environment` 설정을 씁니다.
- **엔티티**: Source 엔진의 입출력(I/O) 시스템을 구현했습니다. 지연 시간, 발동 횟수, `!self`·`!caller`, 와일드카드 이름, `AddOutput`, `FireUser`를 지원합니다.
  - 움직이는 엔티티: `func_door`, `func_door_rotating`, `func_button`, `func_movelinear`, `func_rotating`.
    움직이는 발판은 플레이어를 태우고 가고, 닫힌 문에는 막힙니다.
  - 켜고 끄는 브러시: `func_brush`, `func_wall_toggle`, `func_illusionary` 등(Enable/Disable/Toggle/Kill)
  - 트리거: `trigger_multiple`, `trigger_once`, `trigger_teleport`, `trigger_push`, `trigger_hurt`(치명적이면 스폰으로 돌아감)
  - 논리: `logic_relay`, `logic_auto`, `logic_timer`, `logic_case`, `logic_compare`, `logic_branch`, `math_counter`
  - `game_text`의 메시지를 화면에 표시합니다.
- **프롭**: `prop_static`(BSP의 sprp 게임 럼프)와 `prop_dynamic`·`prop_physics` 등을 표시합니다.
  맵에 들어 있는 모델(MDL/VVD/VTX)은 텍스처, 스킨, 맵의 환경광(앰비언트 큐브)까지 적용해 그리고, 정적 프롭은 충돌도 있습니다.
  맵에 없는 기본 게임 모델은 회색 상자로 위치만 표시합니다.
- **조작**
  - 왼쪽 화면: 가상 조이스틱으로 이동
  - 오른쪽 화면: 드래그해서 둘러보기
  - 자이로: 폰을 돌려서 360° 둘러보기
  - 걷기 모드: TF2와 비슷한 충돌·중력·점프(289 u/s)·앉기·계단 오르기(18유닛)를 지원하고, `trigger_teleport`가 동작합니다.
  - 비행 모드: 벽을 통과하며 자유롭게 날아다닙니다.
  - 스폰: `info_player_teamspawn` 지점을 차례로 이동합니다.
  - 사용: 조준점에 있는 버튼이나 문을 작동합니다. 총으로 쏴서 누르는 버튼도 이 버튼으로 누릅니다.
- PC 브라우저에서도 `WASD`·`Space`·`C`(앉기)·방향키로 동작합니다(F: 모드 전환, R: 다음 스폰, E: 사용). 화면을 클릭하면 마우스가 잠겨서 마우스만 움직여도 둘러볼 수 있고, Esc로 풀립니다. 브라우저 단축키와 겹치지 않도록 Ctrl은 쓰지 않습니다.

## iPhone / iPad (웹앱, PWA)

같은 웹 코드(`assets/web`)를 웹앱으로도 쓸 수 있습니다.

1. Safari에서 배포된 주소(GitHub Pages)를 엽니다.
2. 공유 버튼 → **홈 화면에 추가**.
3. 홈 화면 아이콘으로 실행하면 전체 화면으로 열리고, 한 번 열고 나면 오프라인에서도 동작합니다.
4. **파일 열기**로 '파일' 앱이나 iCloud에 있는 `.bsp` / `.vmf`를 고릅니다.

- iOS 16.4 이상이 필요합니다.
- iOS에서는 메모리를 아끼려고 텍스처를 최대 512px로 줄여서 불러옵니다.
- 자이로 버튼을 처음 누르면 iOS가 동작 센서 권한을 묻습니다.

## 공식 맵 텍스처·모델 (TF2 폴더 연결, 웹 버전)

공식 맵은 텍스처와 모델을 맵 파일에 넣지 않고 게임의 VPK 파일에서 가져옵니다.
시작 화면의 **TF2 폴더 연결**로 게임 폴더를 고르면, 맵에 없는 텍스처·모델을 VPK에서 읽어 옵니다.

- PC: 버튼을 누르면 스팀 기본 설치 경로가 클립보드에 복사됩니다. 폴더 선택 창 주소창에 붙여넣고(Ctrl+V → Enter) `Team Fortress 2` 폴더를 고르면 됩니다. 스팀을 다른 드라이브에 깔았다면 그 위치의 폴더를 고르세요.
- 그 밖의 브라우저·iPad: `tf2_textures_dir.vpk`, `tf2_textures_000.vpk` …, `tf2_misc_*`, `hl2/hl2_textures_*`, `hl2/hl2_misc_*` 파일을 골라 주세요.
- 파일은 기기 안에서만 읽고, 어디에도 올라가지 않습니다. 사이트에는 게임 데이터가 없습니다.
- 메모리를 아끼려고 게임 텍스처는 최대 512px(iOS 256px)로 줄여 불러옵니다.

## 빌드
```
sudo apt install android-sdk-build-tools android-sdk-platform-23 apksigner zipalign dalvik-exchange
./build.sh        # -> VmfViewer.apk
```
Gradle 없이 aapt, javac, dx로 빌드합니다. 웹 부분(`assets/web`)은 아무 정적 서버로 띄워서 브라우저에서 테스트할 수 있습니다.

## 한계
- 맵에 들어 있지 않은 기본 게임 모델은 회색 상자로만 표시합니다. 모델 애니메이션, 물리 프롭의 움직임,
  부모 연결(SetParent), func_tracktrain, NPC·무기·점수 같은 게임 규칙은 구현하지 않았습니다.
- 오버레이·데칼, 스카이박스는 아직 표시하지 않습니다.
- VMF에는 텍스처 이미지와 조명이 없어서 재질 이름으로 색을 정합니다.
- 디스플레이스먼트 행·열 방향은 Source SDK 방식을 따랐지만, 실제 지형 맵으로는 아직 검증하지 않았습니다.
