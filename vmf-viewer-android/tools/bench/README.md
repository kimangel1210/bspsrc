# 한 번 쓰고 남긴 검사 스크립트 (2026-12-26)

다듬지 않은 것들이다. `S`(작업 폴더)와 저장소의 절대 경로가 안에 박혀 있으니 쓰기 전에 고칠 것. 브라우저를 쓰는 것(`.cjs`)은 `NODE_PATH=/usr/local/lib/node_modules_global CACHE=<R2에서 받은 것을 둘 폴더> [OVER=<아직 안 올린 묶음 폴더>] node X.cjs <assets/web> <게임:맵> <그림 폴더>`.

- `live.cjs`: 맵을 열어 빠진 파일과 오류를 센다. `shot2.cjs`: `VIEWS='[[x,y,z,pitch,yaw],…]' OUT=<앞이름>` 자리에서 사진(z는 눈 높이 - 64). `shotk.cjs`: 손에 칼을 든 채로(꺼내는 동작이 끝나게 30초 기다림).
- `spot.cjs`: 돌아다니며 프레임 시간. `exact.cjs`: 안 그리는 부분 때문에 화면이 달라지는지 픽셀로. `opp.cjs`: 맵을 세우는 시간이 어디로 가는지.
- `miss.mjs`: 목록에 없는데 맵이 찾는 텍스처. `eye.mjs`: 한 자리에서 손이 받는 빛. `lad.mjs`: 뉴크 사다리 오르기.
- 용량: `what.mjs`(무엇이 얼마나), `half.mjs`(텍스처를 512px로 하면), `tfest.mjs`(팀포 맵에서 안 읽는 것을 빼면. **아직 한 번도 끝까지 안 돌려 봄**).
