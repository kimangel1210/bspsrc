# 앱 껍데기 시험
- `UpdaterTest.java`: 자동 업데이트 규칙(순수 Java). 실행 방법은 파일 맨 위.
- `robolectric/ShellTest.java`: 진짜 안드로이드 프레임워크 코드로 `MainActivity`를 켜 본다(에뮬레이터 없이). 실제 사이트에서 업데이트를 받아 다시 켜고, 안 켜지는 버전에서 되돌아오는 것까지 본다. 빈 폴더에 준비해서 `mvn -o test`:
  - `src/main/java`에 앱 소스와 빈 `R.java`(`R.drawable.icon`), `src/test/java`에 이 파일.
  - `aar/`에 dl.google.com/dl/android/maven2의 androidx.test monitor 1.7.2, espresso-idling-resource 3.6.1, tracing 1.1.0(aar 속 classes.jar), annotation 1.3.0(`annotation.jar`).
  - `off/`에 org.robolectric:android-all-instrumented 14-robolectric-10818077-i7, 15-robolectric-12650502-i7(Maven Central).
  - `assets/web`에 앱의 `assets/web`을 복사하고 `update.txt`의 n을 5로, `vmf.js` 끝에 `// old` 한 줄(목록의 크기·SHA-256도 맞춤). `aapt package`로 묶은 `test.apk`를 `src/test/resources/com/android/tools/test_config.properties`의 `android_resource_apk`로 준다.
