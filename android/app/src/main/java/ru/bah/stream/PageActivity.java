package ru.bah.stream;

import android.annotation.SuppressLint;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;

import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

/** Эфир, который канал показывает только у себя: tv-solo.js оставляет от страницы одно видео. Моста к данным приложения у неё нет. */
public class PageActivity extends AppCompatActivity {
    private WebView web;
    private View full;
    private WebChromeClient.CustomViewCallback fullCb;
    private TextView cover;
    private String solo = "";
    private int looks = 0;
    private final Handler clock = new Handler(Looper.getMainLooper());

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        String url = getIntent().getStringExtra("url");
        if (url == null || !url.startsWith("https://")) { finish(); return; }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(0xFF000000);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                String s = r.getUrl().getScheme();
                return !"https".equals(s) && !"http".equals(s);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            /** Первый канал шифрует эфир: разрешаем системную защиту видео и больше ничего. */
            @Override
            public void onPermissionRequest(PermissionRequest r) {
                for (String s : r.getResources()) if (PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID.equals(s)) { r.grant(new String[]{s}); return; }
                r.deny();
            }

            @Override
            public void onShowCustomView(View v, CustomViewCallback cb) {
                full = v; fullCb = cb;
                ((FrameLayout) getWindow().getDecorView()).addView(v, new FrameLayout.LayoutParams(-1, -1));
                bars(false);
            }

            @Override
            public void onHideCustomView() { leaveFull(); }
        });
        String title = getIntent().getStringExtra("title"), back = getIntent().getStringExtra("back");
        int tone = 0xFF000000;
        try { tone = Color.parseColor(back); } catch (Exception ignored) { }
        cover = new TextView(this);
        cover.setText((title == null ? "Канал" : title) + "\n\nВключаю…");
        cover.setGravity(Gravity.CENTER);
        cover.setTextSize(26);
        cover.setTextColor(Color.luminance(tone) > 0.5f ? 0xFF111318 : 0xFFFFFFFF);
        cover.setBackgroundColor(tone);
        FrameLayout box = new FrameLayout(this);
        box.addView(web, new FrameLayout.LayoutParams(-1, -1));
        box.addView(cover, new FrameLayout.LayoutParams(-1, -1));
        setContentView(box);
        bars(false);
        try (InputStream in = getAssets().open("www/tv-solo.js"); ByteArrayOutputStream o = new ByteArrayOutputStream()) {
            byte[] b = new byte[4096];
            for (int n; (n = in.read(b)) > 0; ) o.write(b, 0, n);
            solo = o.toString("UTF-8") + ";!!document.querySelector('[data-solo]')";
        } catch (Exception e) { finish(); return; }
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (full != null) leaveFull(); else finish();
            }
        });
        web.loadUrl(Uri.parse(url).toString());
        clock.postDelayed(this::look, 700);
    }

    /** Страницу не показываем, пока на ней не останется один плеер. Не нашёлся за полминуты: говорим честно. */
    private void look() {
        if (web == null) return;
        web.evaluateJavascript(solo, v -> {
            if (web == null) return;
            if ("true".equals(v)) { cover.postDelayed(() -> cover.animate().alpha(0f).setDuration(260).withEndAction(() -> cover.setVisibility(View.GONE)), 900); return; }
            if (++looks > 60) { cover.setText("Канал молчит\n\nВернись назад и включи другой"); return; }
            clock.postDelayed(this::look, 500);
        });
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
        bars(false);
    }

    @Override
    protected void onPause() { if (web != null) web.onPause(); super.onPause(); }

    @Override
    protected void onResume() { super.onResume(); if (web != null) web.onResume(); }

    @Override
    protected void onDestroy() { clock.removeCallbacksAndMessages(null); if (web != null) { web.destroy(); web = null; } super.onDestroy(); }
}
