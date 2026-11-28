package ai.jarvis.app;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;

/**
 * JARVIS main activity — hosts the Capacitor WebView (the HUD) and brokers
 * the RECORD_AUDIO runtime permission required by the foreground service.
 */
public class MainActivity extends BridgeActivity {

    private static final int REQ_MIC = 7101;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WakeWordPlugin.class);
        super.onCreate(savedInstanceState);
        requestMicPermissionIfNeeded();
    }

    /** Invoked when the wake-word service detects "Hey JARVIS" in the background. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent != null && intent.getBooleanExtra("wake_detected", false)) {
            // Surface the HUD; the web layer hears "wake" via the plugin event.
            WakeWordPlugin.notifyWeb("wake");
        }
    }

    private void requestMicPermissionIfNeeded() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(
                    this, new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
        }
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(
                    this, new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_MIC + 1);
        }
    }
}
