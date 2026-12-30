package com.blitzhz.ironlog;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
    private JournalDatabase journal;

    @Override
    protected void load() {
        WebView view = findViewById(com.getcapacitor.android.R.id.webview);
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
        SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
