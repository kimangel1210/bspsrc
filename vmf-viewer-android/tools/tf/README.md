# TF2 무기 도구

- `tfserver.mjs <출력> '<경로 정규식>'`: Valve의 TF2 전용 서버 파일(익명)에서 모델·재질·스크립트를 받는다. 텍스처와 소리는 거기 없다. `ws`, `https-proxy-agent` 필요.
- `weaponfiles.html`: 사용자가 PC 크롬에서 열어 텍스처 93개와 소리 36개를 `tf2_weapons.zip`으로 뽑는 페이지.
- `weaponpack.mjs <출력> <폴더>...`: 위 두 결과(낱개 파일 폴더들)로 병과별 묶음과 깨지는 소리 묶음을 만든다. 그다음 `../r2upload.mjs <출력> <계정> spawnpoint`.
  깨지는 소리(`sound/physics/...`, `sound/ambient/energy/spark*`)는 `hl2_sound_misc`에서 꺼내 같은 폴더에 둔다.
- `weapontest.cjs <맵> <그림 앞부분> <병과,병과> [red|blu] [phone]`: 무기별 화면과 휘두르기. 한 번에 두 개까지만 동시에 돌릴 것(더 돌리면 가끔 멈춘다).
- 부수기 시험은 `../css/breaktest.mjs <맵>`, 사다리는 `../css/laddertest.mjs <맵>`.
