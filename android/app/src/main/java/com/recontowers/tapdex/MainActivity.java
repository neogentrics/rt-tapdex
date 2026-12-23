package com.recontowers.tapdex;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(TapPlugin.class);
        registerPlugin(SyncFilePlugin.class);
        registerPlugin(ContactsPlugin.class);   // the app's own plugins go in before the window starts
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
