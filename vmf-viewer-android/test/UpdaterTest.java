package com.kimangel.vmfviewer;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.*;

/** Updater on a desktop: javac -d /tmp/ut src/com/kimangel/vmfviewer/Updater.java test/UpdaterTest.java && java -cp /tmp/ut com.kimangel.vmfviewer.UpdaterTest */
public class UpdaterTest {
    static final Map<String, byte[]> site = new HashMap<>(), apk = new HashMap<>();
    static int asked;
    static byte[] b(String s) { return s.getBytes(StandardCharsets.UTF_8); }
    static String sha(byte[] x) throws Exception { StringBuilder s = new StringBuilder(); for (byte y : MessageDigest.getInstance("SHA-256").digest(x)) s.append(String.format("%02x", y)); return s.toString(); }
    static InputStream from(Map<String, byte[]> m, String p) throws IOException { byte[] x = m.get(p.replaceAll("\\?.*", "")); if (x == null) throw new FileNotFoundException(p); return new ByteArrayInputStream(x); }
    static void publish(Map<String, byte[]> m, long n, int shell, String app) throws Exception {
        String index = "<html>" + n, other = "same in all"; // app/index.txt on the site, index.html in the APK
        m.put("app/index.txt", b(index)); m.put("index.html", b(index)); m.put("app.js", b(app)); m.put("title/x.webp", b(other));
        byte[] l = b("n " + n + "\nversion 1." + n + "\nshell " + shell + "\nhost maps.example\nfile " + sha(b(index)) + " " + index.length() + " index.html app/index.txt\nfile " + sha(b(app)) + " " + app.length() + " app.js app.js\nfile " + sha(b(other)) + " " + other.length() + " title/x.webp title/x.webp\n");
        m.put("app/update.txt", l); m.put("update.txt", l);
    }
    static Updater up(File root, int code) { Updater u = new Updater(root, p -> from(apk, p), code, 1); u.start(); return u; }
    static String check(Updater u) { return u.check(p -> { asked++; return from(site, p); }); }
    static String js(Updater u) throws IOException { try (InputStream in = u.open("app.js")) { return new String(in.readAllBytes(), StandardCharsets.UTF_8); } }
    static void eq(Object a, Object e) { if (!Objects.equals(a, e)) throw new AssertionError("got " + a + ", expected " + e); }

    public static void main(String[] x) throws Exception {
        File root = Files.createTempDirectory("upd").toFile();
        publish(apk, 10, 1, "ten"); publish(site, 10, 1, "ten");
        Updater u = up(root, 36); eq(js(u), "ten"); eq(u.hostAllowed("maps.example"), true); eq(u.hostAllowed("evil.example"), false); u.confirm(); eq(check(u), "none");
        // a newer version: fetched, only what changed, used from the next start and not before
        publish(site, 20, 1, "twenty"); asked = 0; eq(check(u), "ready"); eq(asked, 3); eq(js(u), "ten");
        u = up(root, 36); eq(js(u), "twenty"); u.confirm(); eq(check(u), "none"); eq(u.info().split(" ")[0], "20");
        // a file that is not what the list says (damaged, or the site half way through a change): nothing is taken
        publish(site, 30, 1, "thirty"); site.put("app.js", b("thirtX")); eq(check(u), "error"); site.remove("app.js"); eq(check(u), "error"); u = up(root, 36); eq(js(u), "twenty"); u.confirm();
        // one that does not come up: back at once, and not fetched again; the one after it is
        publish(site, 40, 1, "broken"); eq(check(u), "ready"); u = up(root, 36); eq(js(u), "broken"); eq(u.rollback(), true); eq(js(u), "twenty"); u.confirm(); eq(u.rollback(), false); eq(check(u), "none");
        u = up(root, 36); eq(js(u), "twenty"); u.confirm(); publish(site, 50, 1, "fifty"); eq(check(u), "ready"); u = up(root, 36); eq(js(u), "fifty"); u.confirm();
        // one that takes the whole app down before it can say anything: gone on the third start
        publish(site, 60, 1, "crash"); eq(check(u), "ready"); eq(js(up(root, 36)), "crash"); eq(js(up(root, 36)), "crash"); u = up(root, 36); eq(js(u), "fifty"); u.confirm(); eq(check(u), "none");
        // files lost on the phone: the APK's own
        for (File d : root.listFiles()) if (d.isDirectory()) new File(d, "app.js").delete(); u = up(root, 36); eq(js(u), "ten"); u.confirm();
        // needs a newer app; an older list; a list that reaches outside its folder; nonsense
        publish(site, 70, 2, "seventy"); eq(check(u), "shell"); publish(site, 5, 1, "five"); eq(check(u), "none");
        publish(site, 80, 1, "eighty"); for (String bad : new String[]{"../../evil", "/etc/x", "a/../b", "a b"}) { byte[] l = site.get("app/update.txt"); site.put("app/update.txt", b(new String(l, StandardCharsets.UTF_8).replace(" app.js app.js", " " + bad + " app.js"))); eq(check(u), "error"); site.put("app/update.txt", l); }
        site.put("app/update.txt", b("<html>404")); eq(check(u), "error");
        publish(site, 90, 1, "ninety"); eq(check(u), "ready"); u = up(root, 36); u.confirm(); eq(js(u), "ninety");
        for (String p : new String[]{"../state", "x/../../state", "/etc/hosts", ""}) try { u.open(p); throw new AssertionError("opened " + p); } catch (IOException e) { /* good */ }
        // the same APK number built again with newer files
        publish(apk, 95, 1, "ninety-five"); u = up(root, 36); eq(js(u), "ninety-five"); u.confirm();
        // a new APK: its own files, whatever had been fetched
        publish(apk, 100, 1, "hundred"); u = up(root, 37); eq(js(u), "hundred"); u.confirm(); eq(check(u), "none"); eq(Arrays.stream(root.listFiles()).filter(File::isDirectory).count(), 0L);
        // a state file that makes no sense
        try (FileWriter w = new FileWriter(new File(root, "state"))) { w.write("apk=37\nactive=999\ntries=zz\n"); } eq(js(up(root, 37)), "hundred");
        System.out.println("updater ok");
    }
}
