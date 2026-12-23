package io.github.twc0823ils.boostfrog;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** サイトの新しい BoostFrog を取り込む。取り込んだ分は、次にアプリを開いたときから使う。 */
final class Updater {
    private static File dir;   // null なら、アプリに入っている中身を使う

    private static SharedPreferences pref(Context c) { return c.getSharedPreferences("web", 0); }

    static void prepare(Context c) {
        if (dir != null) return;   // 開いている間に中身が変わると、版がまざる
        File now = new File(c.getFilesDir(), "web"), next = new File(c.getFilesDir(), "web.next");
        if (new File(next, "done").exists()) { remove(now); next.renameTo(now); }
        // アプリ本体を入れ直したときは、入っている中身のほうが新しいので、取り込んだ分は使わない
        if (pref(c).getInt("app", 0) != BuildConfig.VERSION_CODE) { remove(now); pref(c).edit().clear().putInt("app", BuildConfig.VERSION_CODE).apply(); }
        dir = new File(now, "done").exists() ? now : null;
    }

    static InputStream open(Context c, String name) throws IOException {
        File d = dir;
        return d != null ? new FileInputStream(new File(d, name)) : c.getAssets().open("web/" + name);
    }

    static void check(Context c) {
        new Thread(() -> { try { fetch(c); } catch (Exception e) { /* ネットがないときは、そのまま使う */ } }).start();
    }

    private static HttpURLConnection connect(String name) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(MainActivity.SITE + "/boostfrog/" + name).openConnection();
        h.setConnectTimeout(15000);
        h.setReadTimeout(30000);
        h.setUseCaches(false);
        return h;
    }

    private static void fetch(Context c) throws IOException {
        HttpURLConnection h = connect("index.html");
        String old = pref(c).getString("etag", null);
        if (old != null) h.setRequestProperty("If-None-Match", old);
        if (h.getResponseCode() != 200) return;
        File next = new File(c.getFilesDir(), "web.next");
        remove(next);
        next.mkdirs();
        byte[] b = read(h);
        String s = new String(b, StandardCharsets.UTF_8);
        if (b.length < 1000000 || !s.trim().endsWith("</html>")) return;   // 途中で切れたものは使わない
        save(new File(next, "index.html"), b);
        Matcher m = Pattern.compile("<script src=\"([\\w-]+\\.js)\\?v=\\d+\"></script>").matcher(s);
        while (m.find()) {
            HttpURLConnection q = connect(m.group(1));
            if (q.getResponseCode() != 200) return;
            save(new File(next, m.group(1)), read(q));
        }
        save(new File(next, "done"), new byte[]{1});
        pref(c).edit().putString("etag", h.getHeaderField("ETag")).apply();
    }

    private static byte[] read(HttpURLConnection h) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        try (InputStream i = h.getInputStream()) { copy(i, o); }
        return o.toByteArray();
    }

    private static void save(File f, byte[] b) throws IOException { try (FileOutputStream o = new FileOutputStream(f)) { o.write(b); } }

    static void copy(InputStream i, OutputStream o) throws IOException {
        byte[] b = new byte[65536];
        int n;
        while ((n = i.read(b)) > 0) o.write(b, 0, n);
        o.flush();
    }

    private static void remove(File f) {
        File[] l = f.listFiles();
        if (l != null) for (File x : l) remove(x);
        f.delete();
    }
}
