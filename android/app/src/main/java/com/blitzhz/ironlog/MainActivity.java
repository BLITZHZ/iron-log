package com.blitzhz.ironlog;

import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
    private JournalDatabase journal;
    private boolean waitingForFirstFrame;

    private void prepareSplash(WebView view) {
        view.setBackgroundColor(getColor(R.color.iron_splash_background));
        waitingForFirstFrame = true;
        // If the renderer stalls, fall back to the HTML cover, never an empty journal.
        view.postDelayed(() -> waitingForFirstFrame = false, 12000);
        view.addJavascriptInterface(new Object() {
            @JavascriptInterface
            public void ready() {
                view.post(() -> {
                    if (!waitingForFirstFrame || isDestroyed() || !"https://localhost/".equals(view.getUrl())) return;
                    view.postVisualStateCallback(0, new WebView.VisualStateCallback() {
                        @Override public void onComplete(long requestId) {
                            waitingForFirstFrame = false;
                            view.invalidate();
                        }
                    });
                });
            }
        }, "IronLogSplash");
    }

    @Override
    protected void load() {
        WebView view = findViewById(com.getcapacitor.android.R.id.webview);
        prepareSplash(view);
        journal = new JournalDatabase(this, "iron-log.db");
        // addJavascriptInterface is visible in every frame. Only the bundled
        // top-level page receives the per-WebView capability, inside a closure.
        view.addJavascriptInterface(journal, "IronLogDisk");
        bridgeBuilder.addWebViewListener(new WebViewListener() {
            @Override public void onPageLoaded(WebView page) {
                if (!"https://localhost/".equals(page.getUrl())) return;
                page.evaluateJavascript("""
                    (() => {
                      if (window !== top || location.href !== 'https://localhost/' || window.ironJournal) return;
                      const token = '%s';
                      const disk = window.IronLogDisk;
                      window.ironJournal = Object.freeze({
                        load: () => disk.load(token),
                        migrate: raw => disk.migrate(token, raw),
                        put: (revision, key, value) => disk.put(token, revision, key, value)
                      });
                      window.dispatchEvent(new Event('iron-journal-ready'));
                    })()
                    """.replace("%s", journal.token), null);
            }
        });
        super.load();
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                if (!"https://localhost/".equals(view.getUrl())) return;
                // Only a mounted journal at its idle root can authorize system Back.
                view.evaluateJavascript("window.ironLogBack?.() === true", allowExit -> {
                    if (!"true".equals(allowExit) || isFinishing() || isDestroyed()) return;
                    setEnabled(false);
                    try {
                        getOnBackPressedDispatcher().onBackPressed();
                    } finally {
                        setEnabled(true);
                    }
                });
            }
        });
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        if (journal != null) journal.close();
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);
        splash.setKeepOnScreenCondition(() -> waitingForFirstFrame);
        // Cross-fade over the first drawn frame instead of the platform's window reveal.
        splash.setOnExitAnimationListener(provider -> provider.getView().animate()
            .alpha(0f).setDuration(160).withEndAction(provider::remove).start());
        EdgeToEdge.enable(this);
    }
}
