package ru.bah.stream;

import android.annotation.SuppressLint;
import android.app.UiModeManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;

import org.json.JSONObject;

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
                obj.put("magnet", data.getStringExtra(PlayerActivity.EXTRA_MAGNET));
                obj.put("releaseJson", data.getStringExtra(PlayerActivity.EXTRA_RELEASE_JSON));
                obj.put("positionSec", data.getLongExtra(PlayerActivity.EXTRA_RESULT_POS, 0L) / 1000.0);
                obj.put("durationSec", data.getLongExtra(PlayerActivity.EXTRA_RESULT_DUR, 0L) / 1000.0);
                String js = "window.__bahOnPlayerReturn && window.__bahOnPlayerReturn(" + JSONObject.quote(obj.toString()) + ")";
                runOnUiThread(() -> webView.evaluateJavascript(js, null));
            } catch (Exception ignored) {
            }
        });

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

        TorrServerService.ensureRunning(this);

        webView = new WebView(this);
        webView.setBackgroundColor(0xFF0D111A);
        setContentView(webView);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);

        webView.addJavascriptInterface(new BahBridge(), "BahAndroid");
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme();
                if ("file".equals(scheme)) return false;
                openExternalUrl(uri.toString());
                return true;
            }
        });

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                webView.evaluateJavascript("Boolean(window.__bahBack && window.__bahBack())", value -> {
                    if (!"true".equals(value)) {
                        finish();
                    }
                });
            }
        });

        webView.loadUrl("file:///android_asset/www/index.html" + (tvMode ? "?tv=1" : ""));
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
        TorrServerService.ensureRunning(this);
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
            return "1.1.3";
        }

        @JavascriptInterface
        public void httpGetAsync(String cbId, String url) {
            ioPool.execute(() -> {
                try {
                    Request req = new Request.Builder()
                        .url(url)
                        .header("Accept", "application/json, text/plain, */*")
                        .header("User-Agent", "BAH.DGTL-STREAM/1.1.3 (Android)")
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
                        .header("User-Agent", "BAH.DGTL-STREAM/1.1.3 (Android)")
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
        public boolean torrStatus() {
            boolean ready = TorrServerService.isReady();
            if (!ready) TorrServerService.ensureRunning(MainActivity.this);
            return ready;
        }

        @JavascriptInterface
        public void openPlayer(String streamUrl, String title, String subtitle, double startSec, String itemId, String magnet, String releaseJson) {
            runOnUiThread(() -> {
                Intent intent = new Intent(MainActivity.this, PlayerActivity.class);
                intent.putExtra(PlayerActivity.EXTRA_STREAM_URL, streamUrl);
                intent.putExtra(PlayerActivity.EXTRA_TITLE, title);
                intent.putExtra(PlayerActivity.EXTRA_SUBTITLE, subtitle);
                intent.putExtra(PlayerActivity.EXTRA_START_MS, Math.max(0L, Math.round(startSec * 1000.0)));
                intent.putExtra(PlayerActivity.EXTRA_ITEM_ID, itemId);
                intent.putExtra(PlayerActivity.EXTRA_MAGNET, magnet);
                intent.putExtra(PlayerActivity.EXTRA_RELEASE_JSON, releaseJson);
                playerLauncher.launch(intent);
            });
        }

        @JavascriptInterface
        public void openExternal(String url) {
            runOnUiThread(() -> openExternalUrl(url));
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
