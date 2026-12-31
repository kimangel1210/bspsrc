# 실제 페이지를 띄워 보는 시험

페이지를 헤드리스 브라우저로 열고, 맵에 들어가 `DO`의 명령을 실행하고, 결과(JSON 한 줄)와 사진을 남긴다. `NODE_PATH=$(npm root -g)`가 필요하다. 한 번에 30~60초.

글옵(커뮤니티 맵이 빠르다. 공식 맵은 시간이 모자란다):
```bash
GPACK=<올리기 전 csgo 꾸러미 폴더> COMM=<커뮤니티 맵 폴더> CACHE=<받은 것 보관> OUT=<사진> CLS=<이름> DO="go(0,.6);const G=A.A;A.state.take(G.newGun('ak47'));go(0,1.2);go(1,.03);pic('a')" node go.cjs <assets/web> csgo:fy_pool_day 0,0,0,0,0 x low
```
소스는 `css.cjs`(`PACK`, 맵 `css:de_dust2`), 팀포는 `tf.cjs`(`SHOTS`=shots.bin.gz, 맵 `ctf_2fort`, `CLS`=병과).

- `go(버튼, 초)`: 시간을 흘린다. 버튼 1 = 왼쪽, 2 = 오른쪽. `pic('이름')`: 사진 `<OUT>/<CLS>_이름.png`. 끝에 화면 전체 `<CLS>_shot.png`.
- `S` 상태(S.pos, S.yaw, S.pitch), `A` 손의 총(A.state, A.A 모듈), `V` 그 밖, `o`에 넣은 값이 결과로 나온다.
- `COMM` 폴더: index.json과 maps/이름.bsp.gz.
- `OUT=<사진> python3 sheet.py 모음.png 이름1 이름2 ...`: 사진을 한 장으로.
- 시험은 짧게(총 1~3초). 여러 개는 동시에 돌린다.
