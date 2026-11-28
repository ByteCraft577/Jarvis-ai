package ai.jarvis.app;

import android.content.Intent;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Capacitor bridge between the JARVIS web HUD and the native foreground
 * wake-word service.
 *
 * Web usage:
 *   const { JarvisWake } = Capacitor.Plugins;
 *   await JarvisWake.start();            // arms the foreground mic service
 *   await JarvisWake.stop();
 *   await JarvisWake.isRunning();        // { running: boolean }
 *   JarvisWake.addListener('wake', ...)  // fired on "Hey JARVIS"
 */
@CapacitorPlugin(name = "JarvisWake")
public class WakeWordPlugin extends Plugin {

    private static WakeWordPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    @PluginMethod
    public void start(PluginCall call) {
        Intent intent = new Intent(getContext(), JarvisWakeWordService.class);
        ContextCompat.startForegroundService(getContext(), intent);
        JSObject ret = new JSObject();
        ret.put("running", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Intent intent = new Intent(getContext(), JarvisWakeWordService.class);
        getContext().stopService(intent);
        JSObject ret = new JSObject();
        ret.put("running", false);
        call.resolve(ret);
    }

    @PluginMethod
    public void isRunning(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("running", JarvisWakeWordService.running);
        call.resolve(ret);
    }

    /** Emit an event into the WebView ("wake", "serviceState"). */
    public static void notifyWeb(String event) {
        if (instance != null) {
            instance.notifyListeners(event, new JSObject());
        }
    }

    public static void notifyServiceState(boolean running) {
        if (instance != null) {
            JSObject payload = new JSObject();
            payload.put("running", running);
            instance.notifyListeners("serviceState", payload);
        }
    }
}
