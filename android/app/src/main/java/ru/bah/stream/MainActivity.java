package ru.bah.stream;

import android.annotation.SuppressLint;
import android.app.UiModeManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

public class MainActivity extends AppCompatActivity {
    private static final String PREFS_NAME = "bah_stream_store";
    private static final MediaType JSON_MEDIA = MediaType.get("application/json; charset=utf-8");

    private static final String HOST = "appassets.androidplatform.net";
    private ValueCallback<Uri[]> fileCb;
    private View full;
    private WebChromeClient.CustomViewCallback fullCb;
    private String textToSave;

    private WebView webView;
    private OkHttpClient httpClient;
    private ExecutorService ioPool;
    private SharedPreferences prefs;
    private boolean tvMode = false;

    private final ActivityResultLauncher<Intent> playerLauncher =
        registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
            if (result.getData() == null) return;
            Intent data = result.getData();
            try {
                JSONObject obj = new JSONObject();
                obj.put("itemId", data.getStringExtra(PlayerActivity.EXTRA_ITEM_ID));
                obj.put("link", data.getStringExtra(PlayerActivity.EXTRA_MAGNET));
                obj.put("releaseJson", data.getStringExtra(PlayerActivity.EXTRA_RELEASE_JSON));
                obj.put("positionSec", data.getLongExtra(PlayerActivity.EXTRA_RESULT_POS, 0L) / 1000.0);
                obj.put("durationSec", data.getLongExtra(PlayerActivity.EXTRA_RESULT_DUR, 0L) / 1000.0);
                String js = "window.__bahOnPlayerReturn && window.__bahOnPlayerReturn(" + JSONObject.quote(obj.toString()) + ")";
                runOnUiThread(() -> webView.evaluateJavascript(js, null));
            } catch (Exception ignored) {
            }
        });

    private final ActivityResultLauncher<Intent> filePicker =
        registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
            Uri u = result.getData() != null ? result.getData().getData() : null;
            if (fileCb != null) fileCb.onReceiveValue(u != null ? new Uri[]{u} : null);
            fileCb = null;
        });

    private final ActivityResultLauncher<String> fileSaver =
        registerForActivityResult(new ActivityResultContracts.CreateDocument("application/json"), uri -> {
            if (uri == null || textToSave == null) return;
            try (OutputStream o = getContentResolver().openOutputStream(uri)) {
                o.write(textToSave.getBytes(StandardCharsets.UTF_8));
                Toast.makeText(this, "Файл сохранён", Toast.LENGTH_SHORT).show();
            } catch (Exception e) { Toast.makeText(this, "Не удалось сохранить файл", Toast.LENGTH_SHORT).show(); }
        });

    private static String mimeOf(WebChromeClient.FileChooserParams p) {
        for (String t : p.getAcceptTypes()) if (t != null && t.startsWith("video")) return "video/*";
        return "*/*";
    }

    private void bars(boolean show) {
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        if (show) c.show(WindowInsetsCompat.Type.systemBars()); else c.hide(WindowInsetsCompat.Type.systemBars());
    }

    private void leaveFull() {
        if (full == null) return;
        ((FrameLayout) getWindow().getDecorView()).removeView(full);
        full = null;
        if (fullCb != null) fullCb.onCustomViewHidden();
        bars(true);
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        UiModeManager uiModeManager = (UiModeManager) getSystemService(Context.UI_MODE_SERVICE);
        tvMode = uiModeManager != null && uiModeManager.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION;

        prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        ioPool = Executors.newCachedThreadPool();
        httpClient = new OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(25, TimeUnit.SECONDS)
            .writeTimeout(15, TimeUnit.SECONDS)
            .followRedirects(true)
            .build();


        webView = new WebView(this);
        webView.setBackgroundColor(0xFF0D111A);
        setContentView(webView);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);

        webView.addJavascriptInterface(new BahBridge(), "BahAndroid");
        // Страница живёт на защищённом внутреннем адресе: шифрование отметок в браузере работает только так
        final WebViewAssetLoader assets = new WebViewAssetLoader.Builder().addPathHandler("/", path -> {
            try {
                String p = path.isEmpty() ? "index.html" : path;
                String ext = MimeTypeMap.getFileExtensionFromUrl(p), type = p.endsWith(".js") ? "text/javascript" : p.endsWith(".svg") ? "image/svg+xml" : p.endsWith(".webp") ? "image/webp" : MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                return new WebResourceResponse(type != null ? type : "application/octet-stream", p.endsWith(".png") || p.endsWith(".ttf") || p.endsWith(".webp") ? null : "utf-8", getAssets().open("www/" + p));
            } catch (Exception e) { return null; }
        }).build();
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                try { filePicker.launch(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mimeOf(params))); return true; }
                catch (Exception e) { fileCb = null; return false; }
            }

            @Override
            public void onShowCustomView(View view, CustomViewCallback cb) {
                full = view; fullCb = cb;
                ((FrameLayout) getWindow().getDecorView()).addView(view, new FrameLayout.LayoutParams(-1, -1));
                bars(false);
            }

            @Override
            public void onHideCustomView() { leaveFull(); }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) { return HOST.equals(request.getUrl().getHost()) ? assets.shouldInterceptRequest(request.getUrl()) : null; }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme();
                if (!request.isForMainFrame() || HOST.equals(uri.getHost())) return false;
                if (!"https".equals(scheme) && !"http".equals(scheme) && !"tg".equals(scheme)) return true;
                openExternalUrl(uri.toString());
                return true;
            }
        });

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (full != null) { leaveFull(); return; }
                webView.evaluateJavascript("Boolean(window.__bahBack && window.__bahBack())", value -> {
                    if (!"true".equals(value)) {
                        finish();
                    }
                });
            }
        });

        webView.loadUrl("https://" + HOST + "/index.html" + (tvMode ? "?tv=1" : ""));
    }

    private void openExternalUrl(String url) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            startActivity(i);
        } catch (Exception ignored) {
        }
    }

    private void emitCb(String cbId, boolean ok, String payload) {
        String js = "window.__bahCb && window.__bahCb("
            + JSONObject.quote(cbId) + ","
            + (ok ? "true" : "false") + ","
            + JSONObject.quote(payload != null ? payload : "") + ")";
        runOnUiThread(() -> {
            if (webView != null) webView.evaluateJavascript(js, null);
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (ioPool != null) ioPool.shutdownNow();
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    public class BahBridge {
        @JavascriptInterface
        public boolean isTvMode() {
            return tvMode;
        }

        @JavascriptInterface
        public String getVersion() {
            return BuildConfig.VERSION_NAME;
        }

        @JavascriptInterface
        public void httpGetAsync(String cbId, String url) {
            ioPool.execute(() -> {
                try {
                    Request req = new Request.Builder()
                        .url(url)
                        .header("Accept", "application/json, text/plain, */*")
                        .header("User-Agent", "BAH.DGTL-STREAM/" + BuildConfig.VERSION_NAME + " (Android)")
                        .get()
                        .build();
                    try (Response res = httpClient.newCall(req).execute()) {
                        String body = res.body() != null ? res.body().string() : "";
                        emitCb(cbId, res.isSuccessful(), res.isSuccessful() ? body : ("HTTP " + res.code() + ": " + body));
                    }
                } catch (Exception e) {
                    emitCb(cbId, false, e.getMessage() != null ? e.getMessage() : "Network error");
                }
            });
        }

        @JavascriptInterface
        public void httpPostJsonAsync(String cbId, String url, String jsonBody) {
            ioPool.execute(() -> {
                try {
                    RequestBody rb = RequestBody.create(jsonBody != null ? jsonBody : "{}", JSON_MEDIA);
                    Request req = new Request.Builder()
                        .url(url)
                        .header("Accept", "application/json, text/plain, */*")
                        .header("User-Agent", "BAH.DGTL-STREAM/" + BuildConfig.VERSION_NAME + " (Android)")
                        .post(rb)
                        .build();
                    try (Response res = httpClient.newCall(req).execute()) {
                        String body = res.body() != null ? res.body().string() : "";
                        emitCb(cbId, res.isSuccessful(), res.isSuccessful() ? body : ("HTTP " + res.code() + ": " + body));
                    }
                } catch (Exception e) {
                    emitCb(cbId, false, e.getMessage() != null ? e.getMessage() : "Network error");
                }
            });
        }

        @JavascriptInterface
        public void openPlayer(String streamUrl, String title, String subtitle, double startSec, String itemId, String link, String releaseJson) {
            runOnUiThread(() -> {
                Intent intent = new Intent(MainActivity.this, PlayerActivity.class);
                intent.putExtra(PlayerActivity.EXTRA_STREAM_URL, streamUrl);
                intent.putExtra(PlayerActivity.EXTRA_TITLE, title);
                intent.putExtra(PlayerActivity.EXTRA_SUBTITLE, subtitle);
                intent.putExtra(PlayerActivity.EXTRA_START_MS, Math.max(0L, Math.round(startSec * 1000.0)));
                intent.putExtra(PlayerActivity.EXTRA_ITEM_ID, itemId);
                intent.putExtra(PlayerActivity.EXTRA_MAGNET, link);
                intent.putExtra(PlayerActivity.EXTRA_RELEASE_JSON, releaseJson);
                playerLauncher.launch(intent);
            });
        }

        @JavascriptInterface
        public void openExternal(String url) {
            runOnUiThread(() -> openExternalUrl(url));
        }

        /** Канал, чей эфир есть только на его странице: от страницы остаётся одно видео. */
        @JavascriptInterface
        public void openSolo(String url, String title, String back) {
            if (url == null || !url.startsWith("https://")) return;
            runOnUiThread(() -> startActivity(new Intent(MainActivity.this, PageActivity.class).putExtra("url", url).putExtra("title", title).putExtra("back", back)));
        }

        /** Канал из плейлиста пользователя. */
        @JavascriptInterface
        public void openLive(String url, String title) {
            if (url == null || !url.matches("(?i)^https?://.*")) return;
            runOnUiThread(() -> startActivity(new Intent(MainActivity.this, PlayerActivity.class).putExtra(PlayerActivity.EXTRA_STREAM_URL, url).putExtra(PlayerActivity.EXTRA_TITLE, title).putExtra("live", true)));
        }

        @JavascriptInterface
        public void saveText(String name, String text) {
            runOnUiThread(() -> { textToSave = text; fileSaver.launch(name); });
        }

        @JavascriptInterface
        public void setBarColor(String css) {
            runOnUiThread(() -> {
                try {
                    int c = Color.parseColor(css);
                    boolean light = Color.red(c) * 0.3 + Color.green(c) * 0.59 + Color.blue(c) * 0.11 > 140;
                    getWindow().getDecorView().setBackgroundColor(c);
                    webView.setBackgroundColor(c);
                    getWindow().setStatusBarColor(c);
                    getWindow().setNavigationBarColor(c);
                    WindowInsetsControllerCompat b = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
                    b.setAppearanceLightStatusBars(light);
                    b.setAppearanceLightNavigationBars(light);
                } catch (IllegalArgumentException ignored) {
                }
            });
        }

        @JavascriptInterface
        public String readStorage(String key) {
            return prefs.getString(key, "");
        }

        @JavascriptInterface
        public void writeStorage(String key, String value) {
            prefs.edit().putString(key, value != null ? value : "").apply();
        }
    }
}
