package com.kimangel.vmfviewer;

import android.net.Uri;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

/**
 * Network help for the page's "official maps" feature (steamfs.js / steam.js), Steam hosts only.
 *
 * GET /relay?u=https://... : the Steam CDN and web API send no CORS headers, so the page cannot read them itself.
 * GET /relay-ws            : the Steam CMs refuse a WebSocket handshake that carries a web page's Origin (403).
 *   Answers ws://127.0.0.1:PORT/TOKEN/ ; a connection to ws://127.0.0.1:PORT/TOKEN/host:port is passed on to
 *   wss://host:port/cmsocket/ with the Origin header left out. Only *.steamserver.net is reachable through it.
 */
final class SteamRelay {
    private static final Pattern CM = Pattern.compile("^GET /([0-9a-f]+)/([a-z0-9.-]+\\.steamserver\\.net):(\\d{2,5}) HTTP/1\\.1$");
    private static final int MAX_HEAD = 16384;
    private ServerSocket server;
    private String token;

    static boolean httpAllowed(String host) {
        if (host == null) return false;
        host = host.toLowerCase();
        return host.endsWith(".steamcontent.com") || host.equals("api.steampowered.com")
                || host.equals("steampipe.akamaized.net") || host.endsWith(".steamstatic.com");
    }

    WebResourceResponse handle(Uri req) {
        String path = req.getPath();
        if ("/relay-ws".equals(path)) {
            try {
                return text(200, "OK", wsBase());
            } catch (IOException e) {
                return text(502, "Bad Gateway", "");
            }
        }
        String target = req.getQueryParameter("u");
        Uri t = target == null ? null : Uri.parse(target);
        if (t == null || !"https".equals(t.getScheme()) || !httpAllowed(t.getHost())) return text(403, "Forbidden", "");
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(target).openConnection();
            c.setConnectTimeout(15000);
            c.setReadTimeout(30000);
            c.setRequestProperty("User-Agent", "Valve/Steam HTTP Client 1.0");
            int code = c.getResponseCode();
            if (code != 200) {
                c.disconnect();
                return text(code >= 400 && code < 600 ? code : 502, "Error", "");
            }
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store");
            return new WebResourceResponse("application/octet-stream", null, 200, "OK", headers, c.getInputStream());
        } catch (IOException e) {
            if (c != null) c.disconnect();
            return text(502, "Bad Gateway", "");
        }
    }

    private synchronized String wsBase() throws IOException {
        if (server == null || server.isClosed()) {
            byte[] r = new byte[16];
            new SecureRandom().nextBytes(r);
            StringBuilder sb = new StringBuilder();
            for (byte b : r) sb.append(String.format("%02x", b & 0xff));
            token = sb.toString();
            server = new ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"));
            final ServerSocket s = server;
            Thread t = new Thread(new Runnable() {
                @Override
                public void run() {
                    while (!s.isClosed()) {
                        try {
                            final Socket in = s.accept();
                            Thread c = new Thread(new Runnable() {
                                @Override
                                public void run() { pipeCm(in); }
                            }, "cm-relay");
                            c.setDaemon(true);
                            c.start();
                        } catch (IOException e) {
                            return;
                        }
                    }
                }
            }, "cm-relay-accept");
            t.setDaemon(true);
            t.start();
        }
        return "ws://127.0.0.1:" + server.getLocalPort() + "/" + token + "/";
    }

    private void pipeCm(Socket in) {
        Socket out = null;
        try {
            in.setSoTimeout(15000);
            InputStream is = in.getInputStream();
            ByteArrayOutputStream head = new ByteArrayOutputStream();
            int a = 0, b = 0, c = 0, d;
            while ((d = is.read()) >= 0) { // up to the blank line that ends the handshake headers
                head.write(d);
                if (a == '\r' && b == '\n' && c == '\r' && d == '\n') break;
                a = b; b = c; c = d;
                if (head.size() > MAX_HEAD) throw new IOException("header too long");
            }
            String[] lines = new String(head.toByteArray(), StandardCharsets.ISO_8859_1).split("\r\n");
            Matcher m = CM.matcher(lines[0]);
            if (!m.matches() || !m.group(1).equals(token)) {
                in.getOutputStream().write("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n".getBytes(StandardCharsets.ISO_8859_1));
                return;
            }
            String host = m.group(2);
            int port = Integer.parseInt(m.group(3));
            SSLSocket ssl = (SSLSocket) SSLSocketFactory.getDefault().createSocket(host, port);
            out = ssl;
            ssl.startHandshake();
            if (!HttpsURLConnection.getDefaultHostnameVerifier().verify(host, ssl.getSession()))
                throw new IOException("certificate does not match " + host);
            StringBuilder hs = new StringBuilder("GET /cmsocket/ HTTP/1.1\r\nHost: ").append(host).append("\r\n");
            for (int i = 1; i < lines.length; i++) {
                String l = lines[i], k = l.toLowerCase();
                if (l.isEmpty() || k.startsWith("host:") || k.startsWith("origin:")) continue;
                hs.append(l).append("\r\n");
            }
            hs.append("\r\n");
            OutputStream os = ssl.getOutputStream();
            os.write(hs.toString().getBytes(StandardCharsets.ISO_8859_1));
            os.flush();
            in.setSoTimeout(0);
            final Socket up = ssl, down = in;
            Thread back = new Thread(new Runnable() {
                @Override
                public void run() { copy(up, down); }
            }, "cm-relay-back");
            back.setDaemon(true);
            back.start();
            copy(down, up);
        } catch (IOException e) {
            // the page sees the socket close and tries the next CM
        } finally {
            close(in);
            close(out);
        }
    }

    private static void copy(Socket from, Socket to) {
        byte[] buf = new byte[65536];
        try {
            InputStream is = from.getInputStream();
            OutputStream os = to.getOutputStream();
            for (int n; (n = is.read(buf)) >= 0; ) {
                os.write(buf, 0, n);
                os.flush();
            }
        } catch (IOException e) {
            // either side closed
        } finally {
            close(from);
            close(to);
        }
    }

    private static void close(Socket s) {
        if (s == null) return;
        try { s.close(); } catch (IOException e) { /* already closed */ }
    }

    private static WebResourceResponse text(int code, String reason, String body) {
        return new WebResourceResponse("text/plain", "utf-8", code, reason, null,
                new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8)));
    }
}
