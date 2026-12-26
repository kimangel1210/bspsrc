package com.kimangel.vmfviewer;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Full-screen WebView that runs the VMF map viewer from the APK's assets/web folder.
 * Files are served under a private https address so ES modules and workers load normally.
 * The page's file input opens Android's document picker, so any .vmf on the phone can be opened.
 * Official maps (list, maps, textures) come straight from the Cloudflare R2 bucket (OFFICIAL_MAPS, CORS allows this
 * origin). Newer page files come from the site by themselves (Updater): /app/ok is the page saying it came up, /app/info
 * tells it the version and whether a new APK is needed. /relay and /relay-ws reach Valve's Steam servers only when that bucket cannot be reached (see SteamRelay).
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String OFFICIAL_MAPS = "pub-d6aafcb9e8fb403f9cadba48f9bc9d1b.r2.dev"; // hosted.js HOSTED_DEFAULT
    private static final String SITE = "https://kimangel1210.github.io/bspsrc/";
    /** What this APK offers the page. Raise it with a change here that the page depends on; update.txt names the one it needs. */
    private static final int SHELL = 2; // 2: /app/apply
    private static final long COME_UP_MS = 25000;
    private static final int PICK_FILE = 1;
    private final Handler main = new Handler(Looper.getMainLooper());
    private Updater updater;
    private boolean resumed, checked;
    private WebView web;
    private ValueCallback<Uri[]> pending;
    private final SteamRelay relay = new SteamRelay();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_FULLSCREEN);

        int code = 0;
        try { code = getPackageManager().getPackageInfo(getPackageName(), 0).versionCode; } catch (Exception e) { /* 0 */ }
        updater = new Updater(new File(getFilesDir(), "web"), new Updater.Source() {
            @Override
            public InputStream open(String path) throws IOException { return getAssets().open("web/" + path); }
        }, code, SHELL);
        updater.start();

        web = new WebView(this);
        web.setBackgroundColor(0xff101215);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (OFFICIAL_MAPS.equals(u.getHost()) && "https".equals(u.getScheme())) return null; // WebView fetches it
                if (!HOST.equals(u.getHost())) return "https".equals(u.getScheme()) && updater.hostAllowed(u.getHost()) ? null : empty(403, "Forbidden");
                String path = u.getPath();
                if (path == null || path.equals("/")) path = "/index.html";
                if (path.equals("/relay") || path.equals("/relay-ws")) return relay.handle(u); // official maps (Steam)
                if (path.equals("/app/ok")) { cameUp(); return text(updater.info()); }
                if (path.equals("/app/info")) return text(updater.info());
                if (path.equals("/app/apply")) { // the page's button: start again, on the files that are ready
                    main.post(new Runnable() { @Override public void run() { if (!isFinishing()) recreate(); } });
                    return text("ok");
                }
                if (path.contains("..")) return empty(404, "Not Found");
                try {
                    InputStream in = updater.open(path.substring(1));
                    String mime = mime(path);
                    return new WebResourceResponse(mime, mime.startsWith("text/") ? "utf-8" : null, in);
                } catch (IOException e) {
                    return empty(404, "Not Found");
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                Uri u = Uri.parse(url);
                if (HOST.equals(u.getHost())) return false;
                if ("https".equals(u.getScheme()) || "mailto".equals(u.getScheme())) { // a link out: the phone's own browser or mail
                    try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { /* nothing for it */ }
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pending != null) pending.onReceiveValue(null);
                pending = callback;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                // the TF2 VPK picker asks for several files at once
                boolean multi = params != null && params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE;
                if (multi) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try {
                    startActivityForResult(Intent.createChooser(i, multi ? "VPK 파일 선택 (여러 개)" : "맵 파일 선택"), PICK_FILE);
                } catch (ActivityNotFoundException e) {
                    pending = null;
                    Toast.makeText(MainActivity.this, "파일 선택기를 열 수 없습니다", Toast.LENGTH_SHORT).show();
                    return false;
                }
                return true;
            }
        });
        setContentView(web);
        hideBars();
        web.loadUrl("https://" + HOST + "/index.html");
        main.postDelayed(watch, COME_UP_MS);
    }

    // new files that do not come up go, and the ones before them are loaded in their place
    private final Runnable watch = new Runnable() {
        @Override
        public void run() {
            if (updater.confirmed() || isFinishing()) return;
            if (!resumed) { main.postDelayed(this, COME_UP_MS); return; }
            if (updater.rollback()) {
                web.loadUrl("https://" + HOST + "/index.html");
                main.postDelayed(this, COME_UP_MS);
            }
        }
    };

    // the page runs: look for newer files once, a little later, out of its way
    private synchronized void cameUp() {
        updater.confirm();
        if (checked) return;
        checked = true;
        new Thread(new Runnable() {
            @Override
            public void run() {
                try { Thread.sleep(4000); } catch (InterruptedException e) { return; }
                updater.check(new Updater.Source() {
                    @Override
                    public InputStream open(String path) throws IOException { return fetch(path); }
                });
            }
        }, "update").start();
    }

    private static InputStream fetch(String path) throws IOException {
        // the list is asked for past every cache; the files carry a piece of their checksum in the address
        HttpURLConnection c = (HttpURLConnection) new URL(SITE + path + (path.contains("?") ? "" : "?" + System.currentTimeMillis())).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setInstanceFollowRedirects(false);
        c.setUseCaches(false);
        if (c.getResponseCode() != 200) { c.disconnect(); throw new IOException("HTTP " + c.getResponseCode()); }
        return c.getInputStream();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == PICK_FILE && pending != null) {
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                    int n = data.getClipData().getItemCount();
                    result = new Uri[n];
                    for (int k = 0; k < n; k++) result[k] = data.getClipData().getItemAt(k).getUri();
                } else if (data.getData() != null) result = new Uri[]{data.getData()};
            }
            pending.onReceiveValue(result);
            pending = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    private static WebResourceResponse text(String s) {
        return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(s.getBytes(StandardCharsets.UTF_8)));
    }

    private static WebResourceResponse empty(int code, String reason) {
        return new WebResourceResponse("text/plain", "utf-8", code, reason, null,
                new ByteArrayInputStream(new byte[0]));
    }

    private static String mime(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".json")) return "application/json";
        if (path.endsWith(".png")) return "image/png";
        return "application/octet-stream";
    }

    private void hideBars() {
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideBars();
    }

    // the page goes with its window (started again by /app/apply, or closed)
    @Override
    protected void onDestroy() {
        main.removeCallbacks(watch);
        if (web.getParent() instanceof android.view.ViewGroup) ((android.view.ViewGroup) web.getParent()).removeView(web);
        web.destroy();
        super.onDestroy();
    }

    @Override
    protected void onPause() { super.onPause(); resumed = false; web.onPause(); }

    @Override
    protected void onResume() { super.onResume(); resumed = true; web.onResume(); }

    @Override
    public void onBackPressed() {
        // the page closes what is open or shows its menu (app.js __appBack, 1); on the title it has nothing to close
        web.evaluateJavascript("(window.__appBack?window.__appBack():0)",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String v) {
                        if (!"1".equals(v)) finish();
                    }
                });
    }
}
