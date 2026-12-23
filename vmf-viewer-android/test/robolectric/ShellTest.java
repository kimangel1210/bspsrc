package com.kimangel.vmfviewer;
import static org.junit.Assert.*;
import android.net.Uri; import android.webkit.*; import java.io.*; import java.nio.charset.StandardCharsets; import java.util.*; import java.util.concurrent.TimeUnit;
import org.junit.*; import org.junit.runner.RunWith; import org.robolectric.*; import org.robolectric.android.controller.ActivityController; import org.robolectric.annotation.Config; import org.robolectric.shadows.*;
@RunWith(RobolectricTestRunner.class) @Config(sdk = 34)
public class ShellTest {
  static WebResourceRequest req(String url) { Uri u = Uri.parse(url); return new WebResourceRequest() { public Uri getUrl() { return u; } public boolean isForMainFrame() { return true; } public boolean isRedirect() { return false; } public boolean hasGesture() { return false; } public String getMethod() { return "GET"; } public Map<String, String> getRequestHeaders() { return new HashMap<>(); } }; }
  static WebView web(MainActivity a) throws Exception { java.lang.reflect.Field f = MainActivity.class.getDeclaredField("web"); f.setAccessible(true); return (WebView) f.get(a); }
  static WebResourceResponse get(MainActivity a, String p) throws Exception { WebView w = web(a); return Shadows.shadowOf(w).getWebViewClient().shouldInterceptRequest(w, req(p.startsWith("http") ? p : "https://appassets.androidplatform.net" + p)); }
  static String text(WebResourceResponse r) throws Exception { return r == null ? null : new String(r.getData().readAllBytes(), StandardCharsets.UTF_8); }
  static MainActivity open() { ActivityController<MainActivity> c = Robolectric.buildActivity(MainActivity.class).setup(); return c.get(); }
  @Test public void runs() throws Exception {
    MainActivity a = open(); assertEquals("https://appassets.androidplatform.net/index.html", Shadows.shadowOf(web(a)).getLastLoadedUrl());
    assertTrue(text(get(a, "/")).contains("verLabel")); assertTrue(text(get(a, "/vmf.js")).endsWith("// old\n")); assertEquals(404, get(a, "/nope.js").getStatusCode()); assertEquals("text/javascript", get(a, "/app.js").getMimeType());
    assertNull(get(a, "https://pub-d6aafcb9e8fb403f9cadba48f9bc9d1b.r2.dev/index.json.gz")); assertEquals(403, get(a, "https://example.com/x").getStatusCode());
    assertEquals("5 1.17.0 1 none", text(get(a, "/app/ok")));
    String info = ""; for (int i = 0; i < 60 && !info.endsWith("ready"); i++) { Thread.sleep(1000); info = text(get(a, "/app/info")); } assertEquals("fetched from the live site", "5 1.17.0 1 ready", info);
    assertTrue(text(get(a, "/vmf.js")).endsWith("// old\n"));
    ShadowLooper.idleMainLooper(30, TimeUnit.SECONDS); // came up: the watch leaves it alone
    a = open(); System.out.println("second start: " + text(get(a, "/app/info"))); assertFalse(text(get(a, "/vmf.js")).endsWith("// old\n")); assertTrue(text(get(a, "/")).contains("앱 v1.17.0"));
    // says nothing for 25 s: the APK's own files again, loaded anew
    WebView w = web(a); w.loadUrl("about:blank"); ShadowLooper.idleMainLooper(26, TimeUnit.SECONDS);
    assertEquals("https://appassets.androidplatform.net/index.html", Shadows.shadowOf(w).getLastLoadedUrl()); assertTrue(text(get(a, "/vmf.js")).endsWith("// old\n"));
    a.onBackPressed(); // must not throw
    WebViewClient c = Shadows.shadowOf(w).getWebViewClient(); assertTrue(c.shouldOverrideUrlLoading(w, "https://kimangel1210.github.io/bspsrc/VmfViewer.apk"));
    assertEquals("https://kimangel1210.github.io/bspsrc/VmfViewer.apk", Shadows.shadowOf(a).getNextStartedActivity().getDataString()); assertFalse(c.shouldOverrideUrlLoading(w, "https://appassets.androidplatform.net/index.html"));
    System.out.println("shell ok");
  }
}
