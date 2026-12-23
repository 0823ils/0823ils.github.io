package io.github.twc0823ils.boostfrog;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.SequenceInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/** BoostFrog を画面に出す。中身はアプリに入っているので、ネットがなくても開ける。 */
public class MainActivity extends Activity {
    static final String SITE = "https://0823ils.github.io";
    private static final int OPEN = 1, SAVE = 2, PICK = 3, PERM = 4;

    private WebView web;
    private FrameLayout root;
    private View full;
    private WebChromeClient.CustomViewCallback fullDone;
    private ValueCallback<Uri[]> picking;
    private PermissionRequest asking;
    private JavaScriptReplyProxy page;
    private int waitId;
    private boolean launched;
    private Uri pending;
    private final Map<String, Uri> files = new ConcurrentHashMap<>();   // 利用者が選んだファイルだけを読み書きする
    private final Map<String, File> writing = new HashMap<>();
    private final ExecutorService io = Executors.newSingleThreadExecutor();

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        Updater.prepare(this);
        root = new FrameLayout(this);
        web = new WebView(this);
        root.addView(web);
        setContentView(root);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUseWideViewPort(true);
        s.setTextZoom(100);
        s.setSupportMultipleWindows(true);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            new AlertDialog.Builder(this).setMessage("Google Play で「Android System WebView」を新しくしてから、もう一度開いてください。").setPositiveButton("OK", (d, w) -> finish()).setCancelable(false).show();
            return;
        }
        WebViewCompat.addWebMessageListener(web, "__bfHost", Collections.singleton(SITE), (v, message, origin, mainFrame, reply) -> {
            if (!mainFrame || message.getData() == null) return;
            page = reply;
            try { message(new JSONObject(message.getData())); } catch (Exception e) { /* 形のおかしいものは無視 */ }
        });
        pending = fileOf(getIntent());
        String lang = "ja".equals(Locale.getDefault().getLanguage()) ? "ja" : "en";
        web.loadUrl(SITE + "/boostfrog/?lang=" + lang + (pending != null ? "&new=none" : ""));
        Updater.check(getApplicationContext());
    }

    /* ---------- 画面からの頼みごと ---------- */
    private void answer(int id, Object value, String error) {
        runOnUiThread(() -> {
            try {
                JSONObject o = new JSONObject().put("id", id);
                if (error != null) o.put("error", error); else if (value != null) o.put("value", value);
                if (page != null) page.postMessage(o.toString());
            } catch (Exception e) { /* 画面が閉じたあと */ }
        });
    }

    private JSONObject give(Uri u) throws Exception {
        String t = UUID.randomUUID().toString();
        files.put(t, u);
        return new JSONObject().put("token", t).put("name", nameOf(u));
    }

    private void message(JSONObject m) throws Exception {
        int id = m.getInt("id");
        switch (m.getString("op")) {
            case "open": {
                if (waitId != 0) { answer(id, null, null); return; }
                waitId = id;
                start(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), OPEN);
                break;
            }
            case "save": {
                if (waitId != 0) { answer(id, null, null); return; }
                waitId = id;
                start(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE, m.getString("name")), SAVE);
                break;
            }
            case "launch": {
                launched = true;
                Uri u = pending;
                pending = null;
                answer(id, u == null ? null : give(u), null);
                break;
            }
            default: {
                String op = m.getString("op"), t = m.getString("token");
                io.execute(() -> {
                    try { write(op, t, m); answer(id, true, null); }
                    catch (Exception e) { File f = writing.remove(t); if (f != null) f.delete(); answer(id, null, "ファイルに書けませんでした: " + e.getMessage()); }
                });
            }
        }
    }

    /** 全部受け取ってから、選ばれたファイルへまとめて書く。途中で止まっても元のファイルは変わらない */
    private void write(String op, String t, JSONObject m) throws Exception {
        Uri u = files.get(t);
        if (u == null) throw new IOException("ファイルを選び直してください");
        if (op.equals("begin")) { writing.put(t, File.createTempFile("save", ".tmp", getCacheDir())); return; }
        File f = writing.get(t);
        if (f == null) throw new IOException("順番がちがいます");
        if (op.equals("chunk")) {
            try (FileOutputStream o = new FileOutputStream(f, true)) { o.write(Base64.decode(m.getString("data"), Base64.DEFAULT)); }
        } else if (op.equals("end")) {
            if (f.length() != m.getLong("size")) throw new IOException("大きさが合いません");
            try (InputStream i = new FileInputStream(f); OutputStream o = getContentResolver().openOutputStream(u, "wt")) { Updater.copy(i, o); }
            writing.remove(t);
            f.delete();
        }
    }

    private void start(Intent i, int code) {
        try { startActivityForResult(i, code); }
        catch (Exception e) { Toast.makeText(this, "ファイルを選ぶ画面を開けませんでした", Toast.LENGTH_LONG).show(); onActivityResult(code, RESULT_CANCELED, null); }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == PICK) {
            ValueCallback<Uri[]> p = picking;
            picking = null;
            if (p == null) return;
            List<Uri> l = new ArrayList<>();
            if (result == RESULT_OK && data != null) {
                if (data.getClipData() != null) for (int i = 0; i < data.getClipData().getItemCount(); i++) l.add(data.getClipData().getItemAt(i).getUri());
                else if (data.getData() != null) l.add(data.getData());
            }
            p.onReceiveValue(l.isEmpty() ? null : l.toArray(new Uri[0]));
            return;
        }
        int id = waitId;
        waitId = 0;
        try { answer(id, result == RESULT_OK && data != null && data.getData() != null ? give(data.getData()) : null, null); }
        catch (Exception e) { answer(id, null, String.valueOf(e.getMessage())); }
    }

    /* ---------- ほかのアプリから .sb3 を開く ---------- */
    private static Uri fileOf(Intent i) { return i != null && Intent.ACTION_VIEW.equals(i.getAction()) && i.getData() != null && "content".equals(i.getData().getScheme()) ? i.getData() : null; }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        Uri u = fileOf(i);
        if (u == null) return;
        if (!launched || page == null) { pending = u; return; }
        try { page.postMessage(new JSONObject().put("file", give(u)).toString()); } catch (Exception e) { pending = u; }
    }

    private String nameOf(Uri u) {
        try (Cursor c = getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (Exception e) { /* 名前がないもの */ }
        String l = u.getLastPathSegment();
        return l == null ? "project.sb3" : l.substring(l.lastIndexOf('/') + 1);
    }

    /* ---------- 中身を返す ---------- */
    private static WebResourceResponse reply(String type, InputStream in) {
        Map<String, String> h = new HashMap<>();
        h.put("Cache-Control", "no-cache");
        return new WebResourceResponse(type, type.startsWith("text/") ? "utf-8" : null, 200, "OK", h, in);
    }

    private class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (!SITE.equals(u.getScheme() + "://" + u.getAuthority()) || u.getPath() == null) return null;
            String p = u.getPath();
            try {
                if (p.equals("/__app/app.js")) return reply("text/javascript", new SequenceInputStream(getAssets().open("native.js"), getAssets().open("shim.js")));
                if (p.startsWith("/__app/file/")) return reply("application/octet-stream", getContentResolver().openInputStream(files.get(p.substring(12))));
                if (p.equals("/boostfrog/")) p += "index.html";
                if (!p.matches("/boostfrog/[\\w.-]+")) return null;
                String name = p.substring(11);
                InputStream in = Updater.open(MainActivity.this, name);
                if (!name.equals("index.html")) return reply(name.endsWith(".js") ? "text/javascript" : "application/octet-stream", in);
                byte[] head = new byte[4096];   // <head> のすぐ後に、アプリ用の部品を入れる
                int n = 0, k;
                while (n < head.length && (k = in.read(head, n, head.length - n)) > 0) n += k;
                String s = new String(head, 0, n, StandardCharsets.ISO_8859_1);
                int at = s.indexOf("<head>") + 6;
                byte[] add = "<script src=\"/__app/app.js\"></script>".getBytes(StandardCharsets.UTF_8);
                return reply("text/html", new SequenceInputStream(Collections.enumeration(Arrays.asList(new ByteArrayInputStream(head, 0, at), new ByteArrayInputStream(add), new ByteArrayInputStream(head, at, n - at), in))));
            } catch (Exception e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<>(), new ByteArrayInputStream(new byte[0]));
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            if (!r.isForMainFrame() || r.getUrl().toString().startsWith(SITE + "/boostfrog/")) return false;
            browse(r.getUrl());
            return true;
        }

        @Override
        public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) {   // メモリ不足などで画面が落ちたとき。自動保存から戻せる
            recreate();
            return true;
        }
    }

    private void browse(Uri u) {
        if (!"https".equals(u.getScheme()) && !"http".equals(u.getScheme())) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { /* ブラウザがない */ }
    }

    private class Chrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
            if (picking != null) picking.onReceiveValue(null);
            picking = done;
            start(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE), PICK);
            return true;
        }

        @Override
        public boolean onCreateWindow(WebView v, boolean dialog, boolean gesture, android.os.Message msg) {   // 別の画面で開くリンクは、ブラウザで開く
            WebView t = new WebView(MainActivity.this);
            t.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) { browse(r.getUrl()); w.post(w::destroy); return true; }
            });
            ((WebView.WebViewTransport) msg.obj).setWebView(t);
            msg.sendToTarget();
            return true;
        }

        @Override
        public void onPermissionRequest(PermissionRequest r) {
            runOnUiThread(() -> {
                if (!r.getOrigin().toString().startsWith(SITE)) { r.deny(); return; }
                List<String> need = new ArrayList<>();
                for (String x : r.getResources()) {
                    if (x.equals(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) need.add(Manifest.permission.RECORD_AUDIO);
                    if (x.equals(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) need.add(Manifest.permission.CAMERA);
                }
                if (need.isEmpty()) { r.deny(); return; }
                if (asking != null) asking.deny();
                asking = r;
                requestPermissions(need.toArray(new String[0]), PERM);
            });
        }

        @Override
        public void onShowCustomView(View v, CustomViewCallback done) {
            if (full != null) { done.onCustomViewHidden(); return; }
            full = v;
            fullDone = done;
            root.addView(v, new FrameLayout.LayoutParams(-1, -1));
            bars(false);
        }

        @Override
        public void onHideCustomView() {
            if (full == null) return;
            root.removeView(full);
            full = null;
            fullDone = null;
            bars(true);
        }
    }

    @SuppressWarnings("deprecation")
    private void bars(boolean show) {
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(show);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c == null) return;
            if (show) c.show(WindowInsets.Type.systemBars());
            else { c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); c.hide(WindowInsets.Type.systemBars()); }
        } else getWindow().getDecorView().setSystemUiVisibility(show ? 0 : View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] got) {
        super.onRequestPermissionsResult(code, names, got);
        PermissionRequest r = asking;
        asking = null;
        if (code != PERM || r == null) return;
        boolean ok = got.length > 0;
        for (int g : got) ok &= g == PackageManager.PERMISSION_GRANTED;
        if (ok) r.grant(r.getResources()); else r.deny();
    }

    @Override
    public void onBackPressed() {
        if (full != null) { fullDone.onCustomViewHidden(); return; }
        web.evaluateJavascript("!!(window.__bfDirty && window.__bfDirty())", v -> {
            if (!"true".equals(v)) { moveTaskToBack(true); return; }
            new AlertDialog.Builder(this).setMessage("保存していない変更があります。アプリを閉じますか？").setPositiveButton("閉じる", (d, w) -> finish()).setNegativeButton("キャンセル", null).show();
        });
    }

    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { root.removeAllViews(); web.destroy(); io.shutdown(); super.onDestroy(); }
}
