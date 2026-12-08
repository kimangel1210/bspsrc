# VMF 맵 뷰어 (안드로이드)

Hammer 맵 소스(.vmf) 파일을 폰에서 열어 맵 안을 걸어 다니거나 날아다니며 360° 둘러보는 앱입니다.
BSPSource로 .bsp를 디컴파일해서 나온 .vmf를 그대로 열 수 있습니다.

## 기능
- **파일 열기**: 안드로이드 파일 선택기로 폰에 있는 `.vmf` 파일(또는 gzip으로 압축한 vmf)을 엽니다.
- **예제 맵**: `jump_sketchy2_rc1`(이 저장소의 BSPSource로 디컴파일한 맵)이 들어 있습니다.
- **렌더링**: 브러시 면을 평면 교차로 계산하고, 디스플레이스먼트(지형)도 그립니다.
  VMF에는 텍스처 이미지가 없어서 재질 이름에 따라 색을 칠하고 텍스처 정렬 격자를 겹쳐 그립니다.
  햇빛 방향과 색은 맵의 `light_environment` 설정을 씁니다.
- **조작**
  - 왼쪽 화면: 가상 조이스틱으로 이동
  - 오른쪽 화면: 드래그해서 둘러보기
  - 자이로: 폰을 돌려서 360° 둘러보기
  - 걷기 모드: TF2와 비슷한 충돌·중력·점프(289 u/s)·앉기·계단 오르기(18유닛)를 지원하고, `trigger_teleport`가 동작합니다.
  - 비행 모드: 벽을 통과하며 자유롭게 날아다닙니다.
  - 스폰: `info_player_teamspawn` 지점을 차례로 이동합니다.
- PC 브라우저에서도 `WASD`·`Space`·`C`·방향키로 동작합니다(F: 모드 전환, R: 다음 스폰).

## 빌드
```
sudo apt install android-sdk-build-tools android-sdk-platform-23 apksigner zipalign dalvik-exchange
./build.sh        # -> VmfViewer.apk
```
Gradle 없이 aapt, javac, dx로 빌드합니다. 웹 부분(`assets/web`)은 아무 정적 서버로 띄워서 브라우저에서 테스트할 수 있습니다.

## 한계
- 실제 텍스처, 모델(prop_static 등), 오버레이·데칼, 맵 조명(라이트맵)은 VMF에 들어 있지 않아서 표시하지 않습니다.
- 디스플레이스먼트 행·열 방향은 Source SDK 방식을 따랐지만, 실제 지형 맵으로는 아직 검증하지 않았습니다.
