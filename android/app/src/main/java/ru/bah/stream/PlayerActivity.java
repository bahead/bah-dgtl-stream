package ru.bah.stream;

import android.app.AlertDialog;
import android.app.PictureInPictureParams;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Rational;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.annotation.OptIn;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.TrackGroup;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.common.Tracks;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.okhttp.OkHttpDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector;
import androidx.media3.ui.PlayerView;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;

@OptIn(markerClass = UnstableApi.class)
public class PlayerActivity extends AppCompatActivity {
    public static final String EXTRA_STREAM_URL = "stream_url";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_SUBTITLE = "subtitle";
    public static final String EXTRA_START_MS = "start_ms";
    public static final String EXTRA_ITEM_ID = "item_id";
    public static final String EXTRA_MAGNET = "link";
    public static final String EXTRA_RELEASE_JSON = "release_json";
    public static final String EXTRA_RESULT_POS = "position_ms";
    public static final String EXTRA_RESULT_DUR = "duration_ms";

    private ExoPlayer player;
    private DefaultTrackSelector trackSelector;
    private PlayerView playerView;
    private LinearLayout topBar;
    private LinearLayout loadingWrap;
    private TextView tvLoading;

    private String streamUrl;
    private String title;
    private String subtitle;
    private String itemId;
    private String link;
    private String releaseJson;
    private long lastPosMs = 0L;
    private long lastDurMs = 0L;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setContentView(R.layout.activity_player);
        hideSystemBars();

        streamUrl = getIntent().getStringExtra(EXTRA_STREAM_URL);
        title = getIntent().getStringExtra(EXTRA_TITLE);
        subtitle = getIntent().getStringExtra(EXTRA_SUBTITLE);
        itemId = getIntent().getStringExtra(EXTRA_ITEM_ID);
        link = getIntent().getStringExtra(EXTRA_MAGNET);
        releaseJson = getIntent().getStringExtra(EXTRA_RELEASE_JSON);
        long startMs = getIntent().getLongExtra(EXTRA_START_MS, 0L);

        if (streamUrl == null || streamUrl.isEmpty()) {
            Toast.makeText(this, "Не задана ссылка на поток", Toast.LENGTH_SHORT).show();
            finish();
            return;
        }

        playerView = findViewById(R.id.player_view);
        topBar = findViewById(R.id.top_bar);
        loadingWrap = findViewById(R.id.loading_wrap);
        tvLoading = findViewById(R.id.tv_loading);
        TextView tvTitle = findViewById(R.id.tv_title);
        TextView tvSubtitle = findViewById(R.id.tv_subtitle);
        Button btnBack = findViewById(R.id.btn_back);
        Button btnTracks = findViewById(R.id.btn_tracks);
        Button btnPip = findViewById(R.id.btn_pip);
        Button btnExternal = findViewById(R.id.btn_external);

        tvTitle.setText(title != null ? title : "BAH.DGTL STREAM");
        if (subtitle != null && !subtitle.isEmpty()) {
            tvSubtitle.setText(subtitle);
            tvSubtitle.setVisibility(View.VISIBLE);
        } else {
            tvSubtitle.setVisibility(View.GONE);
        }

        btnBack.setOnClickListener(v -> finishWithResult());
        btnTracks.setOnClickListener(v -> showTracksDialog());
        btnExternal.setOnClickListener(v -> openExternalPlayer());
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            btnPip.setOnClickListener(v -> enterPip());
        } else {
            btnPip.setVisibility(View.GONE);
        }

        playerView.setControllerVisibilityListener((PlayerView.ControllerVisibilityListener) visibility -> {
            if (!isInPipMode()) {
                topBar.setVisibility(visibility);
            }
        });

        initPlayer(startMs);
    }

    private void initPlayer(long startMs) {
        OkHttpClient client = new OkHttpClient.Builder()
            .connectTimeout(30, TimeUnit.SECONDS)
            .readTimeout(45, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .retryOnConnectionFailure(true)
            .build();

        OkHttpDataSource.Factory dataSourceFactory = new OkHttpDataSource.Factory(client)
            .setUserAgent("BAH.DGTL-STREAM/" + BuildConfig.VERSION_NAME + " (Android)");

        trackSelector = new DefaultTrackSelector(this);
        trackSelector.setParameters(
            trackSelector.buildUponParameters()
                .setPreferredAudioLanguages("ru", "rus")
                .setPreferredTextLanguages("ru", "rus")
                .build()
        );

        player = new ExoPlayer.Builder(this)
            .setTrackSelector(trackSelector)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(dataSourceFactory))
            .setSeekBackIncrementMs(10_000)
            .setSeekForwardIncrementMs(10_000)
            .build();

        playerView.setPlayer(player);

        MediaItem item = MediaItem.fromUri(Uri.parse(streamUrl));
        player.setMediaItem(item);
        if (startMs > 5000L) {
            player.seekTo(startMs);
        }
        player.setPlayWhenReady(true);
        player.addListener(new Player.Listener() {
            @Override
            public void onPlaybackStateChanged(int state) {
                if (state == Player.STATE_BUFFERING) {
                    loadingWrap.setVisibility(View.VISIBLE);
                    tvLoading.setText("Буферизация…");
                } else {
                    loadingWrap.setVisibility(View.GONE);
                }
                if (state == Player.STATE_READY) {
                    savePosition();
                }
            }

            @Override
            public void onPlayerError(@NonNull PlaybackException error) {
                loadingWrap.setVisibility(View.GONE);
                String msg = "Кодек или поток не поддерживается встроенным плеером. Попробуйте внешний плеер (VLC / MX).";
                new AlertDialog.Builder(PlayerActivity.this)
                    .setTitle("Ошибка воспроизведения")
                    .setMessage(msg + "\n\n" + error.getErrorCodeName())
                    .setPositiveButton("Внешний плеер", (d, w) -> openExternalPlayer())
                    .setNegativeButton("Закрыть", (d, w) -> finishWithResult())
                    .show();
            }
        });

        loadingWrap.setVisibility(View.VISIBLE);
        player.prepare();
    }

    private void showTracksDialog() {
        if (player == null) return;
        Tracks tracks = player.getCurrentTracks();
        List<String> labels = new ArrayList<>();
        List<Runnable> actions = new ArrayList<>();

        int audioIdx = 0;
        for (Tracks.Group group : tracks.getGroups()) {
            if (group.getType() != C.TRACK_TYPE_AUDIO) continue;
            TrackGroup tg = group.getMediaTrackGroup();
            for (int i = 0; i < tg.length; i++) {
                audioIdx++;
                var fmt = tg.getFormat(i);
                String lang = fmt.language != null ? fmt.language.toUpperCase() : "UNK";
                String label = fmt.label != null ? fmt.label : ("Дорожка " + audioIdx);
                boolean selected = group.isTrackSelected(i);
                final int trackIndex = i;
                final TrackGroup targetGroup = tg;
                labels.add((selected ? "● " : "○ ") + "Аудио: " + label + " [" + lang + "]");
                actions.add(() -> player.setTrackSelectionParameters(
                    player.getTrackSelectionParameters()
                        .buildUpon()
                        .setOverrideForType(new TrackSelectionOverride(targetGroup, trackIndex))
                        .build()
                ));
            }
        }

        // Subtitles off + list
        labels.add("○ Субтитры: выключить");
        actions.add(() -> player.setTrackSelectionParameters(
            player.getTrackSelectionParameters()
                .buildUpon()
                .clearOverridesOfType(C.TRACK_TYPE_TEXT)
                .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                .build()
        ));

        int subIdx = 0;
        for (Tracks.Group group : tracks.getGroups()) {
            if (group.getType() != C.TRACK_TYPE_TEXT) continue;
            TrackGroup tg = group.getMediaTrackGroup();
            for (int i = 0; i < tg.length; i++) {
                subIdx++;
                var fmt = tg.getFormat(i);
                String lang = fmt.language != null ? fmt.language.toUpperCase() : "UNK";
                String label = fmt.label != null ? fmt.label : ("Субтитры " + subIdx);
                boolean selected = group.isTrackSelected(i);
                final int trackIndex = i;
                final TrackGroup targetGroup = tg;
                labels.add((selected ? "● " : "○ ") + "Субтитры: " + label + " [" + lang + "]");
                actions.add(() -> player.setTrackSelectionParameters(
                    player.getTrackSelectionParameters()
                        .buildUpon()
                        .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
                        .setOverrideForType(new TrackSelectionOverride(targetGroup, trackIndex))
                        .build()
                ));
            }
        }

        if (labels.size() <= 1) {
            Toast.makeText(this, "В этом файле одна дорожка", Toast.LENGTH_SHORT).show();
            return;
        }

        new AlertDialog.Builder(this)
            .setTitle("Озвучка и субтитры")
            .setItems(labels.toArray(new String[0]), (dialog, which) -> actions.get(which).run())
            .show();
    }

    private void openExternalPlayer() {
        savePosition();
        try {
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(Uri.parse(streamUrl), "video/*");
            i.putExtra("title", title != null ? title : "BAH.DGTL STREAM");
            startActivity(Intent.createChooser(i, "Открыть в видеоплеере"));
        } catch (Exception e) {
            Toast.makeText(this, "Не найден внешний видеоплеер", Toast.LENGTH_SHORT).show();
        }
    }

    private void enterPip() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                topBar.setVisibility(View.GONE);
                playerView.hideController();
                PictureInPictureParams params = new PictureInPictureParams.Builder()
                    .setAspectRatio(new Rational(16, 9))
                    .build();
                enterPictureInPictureMode(params);
            } catch (Exception e) {
                Toast.makeText(this, "Мини-окно недоступно на этом устройстве", Toast.LENGTH_SHORT).show();
            }
        }
    }

    private boolean isInPipMode() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInPictureInPictureMode();
    }

    @Override
    public void onPictureInPictureModeChanged(boolean isInPictureInPictureMode, @NonNull Configuration newConfig) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig);
        if (isInPictureInPictureMode) {
            topBar.setVisibility(View.GONE);
            playerView.setUseController(false);
        } else {
            playerView.setUseController(true);
            topBar.setVisibility(View.VISIBLE);
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getAction() == KeyEvent.ACTION_DOWN && player != null) {
            int code = event.getKeyCode();
            if (code == KeyEvent.KEYCODE_DPAD_LEFT && !playerView.isControllerFullyVisible()) {
                player.seekBack();
                playerView.showController();
                return true;
            }
            if (code == KeyEvent.KEYCODE_DPAD_RIGHT && !playerView.isControllerFullyVisible()) {
                player.seekForward();
                playerView.showController();
                return true;
            }
            if ((code == KeyEvent.KEYCODE_DPAD_CENTER || code == KeyEvent.KEYCODE_ENTER || code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE)
                && !playerView.isControllerFullyVisible()) {
                if (player.isPlaying()) player.pause();
                else player.play();
                playerView.showController();
                return true;
            }
            if (code == KeyEvent.KEYCODE_MENU || code == KeyEvent.KEYCODE_INFO) {
                showTracksDialog();
                return true;
            }
            if (code == KeyEvent.KEYCODE_BACK) {
                finishWithResult();
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }

    private void savePosition() {
        if (player != null) {
            long pos = player.getCurrentPosition();
            long dur = player.getDuration();
            if (pos >= 0) lastPosMs = pos;
            if (dur > 0) lastDurMs = dur;
        }
    }

    private void finishWithResult() {
        savePosition();
        Intent res = new Intent();
        res.putExtra(EXTRA_RESULT_POS, lastPosMs);
        res.putExtra(EXTRA_RESULT_DUR, lastDurMs);
        res.putExtra(EXTRA_ITEM_ID, itemId);
        res.putExtra(EXTRA_MAGNET, link);
        res.putExtra(EXTRA_RELEASE_JSON, releaseJson);
        setResult(RESULT_OK, res);
        finish();
    }

    private void hideSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }
    }

    @Override
    protected void onPause() {
        savePosition();
        super.onPause();
        if (player != null && !isInPipMode()) {
            player.pause();
        }
    }

    @Override
    protected void onDestroy() {
        savePosition();
        if (player != null) {
            player.release();
            player = null;
        }
        super.onDestroy();
    }
}
