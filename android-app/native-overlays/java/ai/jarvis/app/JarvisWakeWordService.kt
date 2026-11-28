package ai.jarvis.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import androidx.core.app.NotificationCompat;
import java.util.ArrayList;
import java.util.Locale;

/**
 * JARVIS foreground wake-word service.
 *
 * Runs a continuous on-device SpeechRecognizer keyword loop listening for
 * "Hey JARVIS" while the user is in other apps, subject to Android's rules:
 *
 *  - Declared with foregroundServiceType="microphone" (required on Android 14+).
 *  - Shows a persistent notification for the entire mic-active duration.
 *  - Android 12+ shows the system microphone indicator automatically.
 *  - If the OS kills the service (battery policy), detection stops — the
 *    notification disappears. JARVIS never claims otherwise.
 *
 * Detection is local: audio is processed by the device's speech recognizer
 * (on-device on Android 13+ when the offline speech pack is installed via
 * EXTRA_PREFER_OFFLINE) and no audio is uploaded by JARVIS itself.
 */
public class JarvisWakeWordService extends Service implements RecognitionListener {

    public static boolean running = false;

    private static final String CHANNEL_ID = "jarvis_wake";
    private static final int NOTIF_ID = 4201;

    private SpeechRecognizer recognizer;
    private final Handler handler = new Handler(Looper.getMainLooper());

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        startForegroundCompat(buildNotification("Monitoring for “Hey JARVIS”…"));
        running = true;
        WakeWordPlugin.notifyServiceState(true);
        startListening();
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        stopRecognizer();
        WakeWordPlugin.notifyServiceState(false);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    /* --------------------------- recognition loop --------------------------- */

    private void startListening() {
        stopRecognizer();
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            updateNotification("On-device speech recognition unavailable on this device");
            return;
        }
        recognizer = SpeechRecognizer.createSpeechRecognizer(this);
        recognizer.setRecognitionListener(this);
        Intent ri = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        ri.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        ri.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault());
        ri.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        ri.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
        // Prefer on-device recognition where the device supports it (Android 13+).
        ri.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        ri.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        try {
            recognizer.startListening(ri);
        } catch (SecurityException se) {
            updateNotification("Microphone permission missing — open JARVIS to grant it");
        }
    }

    private void stopRecognizer() {
        if (recognizer != null) {
            try {
                recognizer.stopListening();
                recognizer.destroy();
            } catch (Exception ignored) {}
            recognizer = null;
        }
    }

    private boolean heardWake(String text) {
        String t = text.toLowerCase(Locale.ROOT);
        return t.contains("hey jarvis") || t.contains("hey jarvus")
                || t.contains("a jarvis") || t.matches(".*\\bjarvis\\b.*");
    }

    private void onWakeDetected() {
        // Activation tone (local, instant).
        try {
            ToneGenerator tone = new ToneGenerator(AudioManager.STREAM_NOTIFICATION, 90);
            tone.startTone(ToneGenerator.TONE_PROP_ACK, 220);
        } catch (Exception ignored) {}

        // Bring the HUD to the foreground.
        Intent launch = new Intent(this, MainActivity.class);
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        launch.putExtra("wake_detected", true);
        try {
            startActivity(launch);
        } catch (Exception ignored) {}

        updateNotification("Wake phrase detected — listening for your command");
        handler.postDelayed(
                () -> updateNotification("Monitoring for “Hey JARVIS”…"), 4000);
    }

    /* ------------------------- RecognitionListener -------------------------- */

    private void scanResults(Bundle results, boolean isFinal) {
        if (results == null) return;
        ArrayList<String> matches = results.getStringArrayList(
                SpeechRecognizer.RESULTS_RECOGNITION);
        if (matches == null) return;
        for (String s : matches) {
            if (s != null && heardWake(s)) {
                onWakeDetected();
                return;
            }
        }
    }

    @Override public void onResults(Bundle results) {
        scanResults(results, true);
        restartSoon(400);
    }

    @Override public void onPartialResults(Bundle partialResults) {
        scanResults(partialResults, false);
    }

    @Override public void onError(int error) {
        // NO_MATCH / SPEECH_TIMEOUT are normal in continuous spotting.
        long delay = (error == SpeechRecognizer.ERROR_CLIENT
                || error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) ? 5000 : 600;
        restartSoon(delay);
    }

    private void restartSoon(long delayMs) {
        if (!running) return;
        handler.postDelayed(this::startListening, delayMs);
    }

    @Override public void onReadyForSpeech(Bundle params) {}
    @Override public void onBeginningOfSpeech() {}
    @Override public void onRmsChanged(float rmsdB) {}
    @Override public void onBufferReceived(byte[] buffer) {}
    @Override public void onEndOfSpeech() {}
    @Override public void onEvent(int eventType, Bundle params) {}

    /* ------------------------------ notification ---------------------------- */

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID, "JARVIS Wake Word", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Persistent indicator while JARVIS monitors the microphone");
            ch.setShowBadge(false);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    private Notification buildNotification(String text) {
        Intent open = new Intent(this, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(
                this, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Intent stop = new Intent(this, JarvisWakeWordService.class);
        PendingIntent stopPi = PendingIntent.getService(
                this, 1, stop,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        return new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle("JARVIS is listening")
                .setContentText(text)
                .setContentIntent(pi)
                .setOngoing(true)
                .setCategory(NotificationCompat.CATEGORY_SERVICE)
                .addAction(0, "Stop", stopPi)
                .build();
    }

    private void updateNotification(String text) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null) nm.notify(NOTIF_ID, buildNotification(text));
    }

    private void startForegroundCompat(Notification n) {
        if (Build.VERSION.SDK_INT >= 34) {
            // Android 14+: microphone type must be declared here AND in the manifest.
            startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        } else if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        } else {
            startForeground(NOTIF_ID, n);
        }
    }
}
