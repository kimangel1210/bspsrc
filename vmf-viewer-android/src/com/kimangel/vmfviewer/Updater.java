package com.kimangel.vmfviewer;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Keeps the page's files up to date without a new APK. Plain Java, so tools/UpdaterTest.java runs it on a desktop.
 *
 * A version is a folder root/N holding every file and its list, update.txt; the APK's own files are the version to fall
 * back on. A newer one is fetched beside the running one, checked file by file (SHA-256), and used from the next start.
 * A version that never says it came up (confirm) is dropped for the one before it and not fetched again.
 *
 * update.txt:  n 202612240900 | version 1.17.0 | shell 1 | host example.com (0 or more, hosts the page may reach)
 *              file SHA256 SIZE path url            (one a line; url is relative to the list's site)
 */
final class Updater {
    static final String LIST = "update.txt";
    private static final Pattern PATH = Pattern.compile("[A-Za-z0-9_][A-Za-z0-9_.-]*(/[A-Za-z0-9_][A-Za-z0-9_.-]*)*");
    private static final long MOST_BYTES = 40L << 20;

    interface Source { InputStream open(String path) throws IOException; }

    static final class Item { String sha; long size; String path; String url; }

    static final class Version {
        long n; String name = ""; int shell; final List<String> hosts = new ArrayList<>(); final Map<String, Item> files = new LinkedHashMap<>();
    }

    private final File root;
    private final Source apk;
    private final int apkCode;
    private final int shell;
    private final Properties state = new Properties();
    private volatile String active = "";   // folder in use, "" for the APK's own files
    private volatile Version now;
    private volatile boolean confirmed;
    private volatile String found = "none"; // what the last check came to: none, ready, shell, error

    Updater(File root, Source apk, int apkCode, int shell) { this.root = root; this.apk = apk; this.apkCode = apkCode; this.shell = shell; }

    /** Which version this start runs. Never throws: whatever is wrong, the APK's own files remain. */
    synchronized void start() {
        try {
            root.mkdirs();
            File f = new File(root, "state");
            if (f.exists()) try (InputStream in = new FileInputStream(f)) { state.load(in); }
            if (!String.valueOf(apkCode).equals(get("apk"))) { // a new APK brings its own, newer files
                for (File d : list()) if (d.isDirectory()) delete(d);
                state.clear(); set("apk", String.valueOf(apkCode));
            }
            int tries = Integer.parseInt(get("tries").isEmpty() ? "0" : get("tries"));
            if (tries >= 2 && !get("active").isEmpty()) dropActive();
            String next = get("next");
            if (!next.isEmpty()) {
                if (whole(next)) { set("prev", get("active")); set("active", next); set("tries", "0"); }
                set("next", "");
            }
            if (!get("active").isEmpty() && !whole(get("active"))) dropActive();
            Version own = read("");
            if (own != null && !get("active").isEmpty() && own.n >= read(get("active")).n) { set("active", ""); set("prev", ""); set("tries", "0"); } // the APK's are as new (installed again)
            if (!get("active").isEmpty()) set("tries", String.valueOf(1 + Integer.parseInt(get("tries").isEmpty() ? "0" : get("tries"))));
            save();
            active = get("active");
        } catch (Exception e) { active = ""; }
        now = read(active);
    }

    InputStream open(String path) throws IOException {
        String a = active;
        if (a.isEmpty()) return apk.open(path);
        if (!PATH.matcher(path).matches()) throw new IOException("path");
        return new FileInputStream(new File(new File(root, a), path));
    }

    boolean hostAllowed(String host) { Version v = now; return v != null && host != null && v.hosts.contains(host); }

    String info() { Version v = now; return (v == null ? "0 ?" : v.n + " " + v.name) + " " + shell + " " + found; }

    /** The page is up and running. */
    synchronized void confirm() {
        if (confirmed) return;
        confirmed = true;
        if (!active.isEmpty()) { set("tries", "0"); trySave(); }
    }

    boolean confirmed() { return confirmed; }

    /** The page did not come up: back to the version before. False when there is nothing to go back from. */
    synchronized boolean rollback() {
        if (confirmed || active.isEmpty()) return false;
        dropActive(); trySave();
        active = get("active"); now = read(active);
        return true;
    }

    /** Look for a newer version and fetch it. site: opens a path of the site. Runs on its own thread. */
    String check(Source site) {
        try { found = fetch(site); } catch (Exception e) { found = "error"; }
        return found;
    }

    private String fetch(Source site) throws Exception {
        byte[] text = all(site.open("app/" + LIST), 256 << 10);
        Version v = parse(text);
        Version cur = now;
        if (v == null) throw new IOException("list");
        if (cur != null && v.n <= cur.n || String.valueOf(v.n).equals(get("bad"))) return "none";
        if (v.shell > shell) return "shell";
        String name = String.valueOf(v.n);
        if (name.equals(get("next")) && whole(name)) return "ready";
        long sum = 0;
        for (Item i : v.files.values()) sum += i.size;
        if (sum > MOST_BYTES || v.files.size() > 600 || !v.files.containsKey("index.html") || !v.files.containsKey("app.js")) throw new IOException("list");
        File tmp = new File(root, "tmp");
        delete(tmp);
        for (Item i : v.files.values()) {
            byte[] b = null;
            Item have = cur == null ? null : cur.files.get(i.path);
            if (have != null && have.sha.equals(i.sha)) try { b = all(open(i.path), i.size); } catch (IOException e) { b = null; }
            if (b == null || !i.sha.equals(sha(b))) b = all(site.open(i.url + "?" + i.sha.substring(0, 12)), i.size);
            if (b.length != i.size || !i.sha.equals(sha(b))) throw new IOException("does not match the list: " + i.path); // changed under us, or damaged
            write(new File(tmp, i.path), b);
        }
        write(new File(tmp, LIST), text);
        synchronized (this) {
            File to = new File(root, name);
            delete(to);
            if (!tmp.renameTo(to)) throw new IOException("rename");
            set("next", name); save();
            Set<String> keep = new HashSet<>(Arrays.asList(active, get("active"), get("prev"), name));
            for (File d : list()) if (d.isDirectory() && !keep.contains(d.getName())) delete(d);
        }
        return "ready";
    }

    static Version parse(byte[] text) {
        Version v = new Version();
        try (BufferedReader r = new BufferedReader(new InputStreamReader(new ByteArrayInputStream(text), StandardCharsets.UTF_8))) {
            for (String l; (l = r.readLine()) != null; ) {
                String[] p = l.trim().split(" ");
                if (p[0].equals("n")) v.n = Long.parseLong(p[1]);
                else if (p[0].equals("version")) v.name = p[1];
                else if (p[0].equals("shell")) v.shell = Integer.parseInt(p[1]);
                else if (p[0].equals("host")) v.hosts.add(p[1]);
                else if (p[0].equals("file")) {
                    Item i = new Item(); i.sha = p[1]; i.size = Long.parseLong(p[2]); i.path = p[3]; i.url = p[4];
                    if (!i.sha.matches("[0-9a-f]{64}") || i.size < 0 || i.size > MOST_BYTES || !PATH.matcher(i.path).matches() || !PATH.matcher(i.url).matches()) return null;
                    v.files.put(i.path, i);
                }
            }
        } catch (IOException | RuntimeException e) { return null; }
        return v.n > 0 && v.shell > 0 && !v.files.isEmpty() ? v : null;
    }

    private Version read(String dir) {
        try { return parse(all(dir.isEmpty() ? apk.open(LIST) : new FileInputStream(new File(new File(root, dir), LIST)), 256 << 10)); } catch (IOException e) { return null; }
    }

    // every file there at its size (their contents were checked when they came)
    private boolean whole(String dir) {
        Version v = read(dir);
        if (dir.isEmpty() || v == null) return false;
        for (Item i : v.files.values()) if (new File(new File(root, dir), i.path).length() != i.size) return false;
        return true;
    }

    private void dropActive() {
        set("bad", get("active")); set("active", get("prev").equals(get("active")) || !whole(get("prev")) ? "" : get("prev")); set("prev", ""); set("tries", "0");
    }

    private String get(String k) { return state.getProperty(k, ""); }
    private void set(String k, String v) { state.setProperty(k, v); }
    private void trySave() { try { save(); } catch (IOException e) { /* kept for this run only */ } }

    private void save() throws IOException {
        File f = new File(root, "state"), t = new File(root, "state.new");
        try (FileOutputStream out = new FileOutputStream(t)) { state.store(out, null); out.getFD().sync(); }
        if (!t.renameTo(f)) throw new IOException("state");
    }

    private File[] list() { File[] l = root.listFiles(); return l == null ? new File[0] : l; }

    private static void write(File f, byte[] b) throws IOException {
        f.getParentFile().mkdirs();
        try (FileOutputStream out = new FileOutputStream(f)) { out.write(b); out.getFD().sync(); }
    }

    private static void delete(File f) {
        File[] l = f.listFiles();
        if (l != null) for (File x : l) delete(x);
        f.delete();
    }

    private static byte[] all(InputStream in, long most) throws IOException {
        try (InputStream s = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] b = new byte[16384];
            for (int n; (n = s.read(b)) > 0; ) { out.write(b, 0, n); if (out.size() > most) throw new IOException("too long"); }
            return out.toByteArray();
        }
    }

    private static String sha(byte[] b) throws IOException {
        try {
            StringBuilder s = new StringBuilder();
            for (byte x : MessageDigest.getInstance("SHA-256").digest(b)) s.append(String.format("%02x", x));
            return s.toString();
        } catch (java.security.NoSuchAlgorithmException e) { throw new IOException(e); }
    }
}
