package com.recontowers.tapdexspike;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.nfc.NfcAdapter;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "TapShare")
public class TapSharePlugin extends Plugin {
    @PluginMethod public void start(PluginCall call) {
        String url = call.getString("url", "https://example.org/tapdex-spike"); String v = call.getString("vcard", "");
        TapShareService.ndefFile = TapShareService.buildNdef(url, v); TapShareService.active = true;
        TapShareService.note("Sharing ON: " + (v.isEmpty() ? "link only" : "link + contact card") + ", " + TapShareService.ndefFile.length + " bytes");
        call.resolve(status());
    }
    @PluginMethod public void stop(PluginCall call) { TapShareService.active = false; TapShareService.note("Sharing OFF"); call.resolve(status()); }
    @PluginMethod public void getStatus(PluginCall call) { call.resolve(status()); }
    @PluginMethod public void openNfcSettings(PluginCall call) { Intent i = new Intent(Settings.ACTION_NFC_SETTINGS); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); getContext().startActivity(i); call.resolve(); }
    @Override protected void handleOnPause() { if (TapShareService.active) { TapShareService.active = false; TapShareService.note("App left the screen: sharing OFF automatically"); } }
    private JSObject status() {
        NfcAdapter a = NfcAdapter.getDefaultAdapter(getContext()); JSObject o = new JSObject();
        o.put("nfcPresent", a != null); o.put("nfcEnabled", a != null && a.isEnabled());
        o.put("hce", getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_NFC_HOST_CARD_EMULATION));
        o.put("active", TapShareService.active); o.put("selects", TapShareService.selects); o.put("reads", TapShareService.reads); o.put("refused", TapShareService.refused);
        o.put("manufacturer", android.os.Build.MANUFACTURER); o.put("model", android.os.Build.MODEL); o.put("android", android.os.Build.VERSION.RELEASE);
        JSArray l = new JSArray(); synchronized (TapShareService.class) { for (String s : TapShareService.log) l.put(s); } o.put("log", l); return o;
    }
}
