package com.recontowers.tapdex;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(TapPlugin.class);
        registerPlugin(SyncFilePlugin.class);
        registerPlugin(ContactsPlugin.class);   // the app's own plugins go in before the window starts
        // Nearby sync (recon-sync) is switched off: its plugin exists in debug builds only, so a released app has none.
        try { registerPlugin(Class.forName("com.recontowers.sync.ReconSyncPlugin").asSubclass(Plugin.class)); }
        catch (ClassNotFoundException notInThisBuild) { /* as intended */ }
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
