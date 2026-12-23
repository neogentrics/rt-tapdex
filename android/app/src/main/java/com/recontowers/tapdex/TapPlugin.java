package com.recontowers.tapdex;

import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.nfc.NfcAdapter;
import android.nfc.cardemulation.CardEmulation;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Sending a card by tapping, and receiving one (from a tap or from a card link opened on this phone). */
@CapacitorPlugin(name = "Tap")
public class TapPlugin extends Plugin {
    private String waiting;                     // a card link that arrived before the window asked for it

    @Override public void load() { take(getActivity().getIntent()); }

    @Override protected void handleOnNewIntent(Intent intent) {
        if (take(intent)) notifyListeners("link", new JSObject());
    }

    @Override protected void handleOnPause() { stopSharing(); }

    private boolean take(Intent intent) {
        if (intent == null) return false;
        String action = intent.getAction();
        if (!NfcAdapter.ACTION_NDEF_DISCOVERED.equals(action) && !Intent.ACTION_VIEW.equals(action)) return false;
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return false;    // reopened from recents: not a new card
        Uri data = intent.getData();
        if (data == null || !"https".equals(data.getScheme()) || !"recontowers.com".equals(data.getHost())) return false;
        String link = data.toString();
        if (link.length() > 12200) return false;
        waiting = link;
        intent.setData(null);                                                                        // once only
        return true;
    }

    @PluginMethod public void takeLink(PluginCall call) {
        JSObject o = new JSObject();
        o.put("url", waiting == null ? "" : waiting);
        waiting = null;
        call.resolve(o);
    }

    @PluginMethod public void status(PluginCall call) { call.resolve(state()); }

    @PluginMethod public void start(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || !url.startsWith("https://")) { call.reject("That is not a card link."); return; }
        try { TapService.TAG.share(url); } catch (IllegalArgumentException e) { call.reject(e.getMessage()); return; }
        prefer(true);
        call.resolve(state());
    }

    @PluginMethod public void stop(PluginCall call) { stopSharing(); call.resolve(); }

    @PluginMethod public void openSettings(PluginCall call) {
        try {
            getActivity().startActivity(new Intent(Settings.ACTION_NFC_SETTINGS));
            call.resolve();
        } catch (android.content.ActivityNotFoundException e) {
            call.reject("Open the phone's Settings and search for NFC.");
        }
    }

    private void stopSharing() {
        if (!TapService.TAG.sharing()) return;
        TapService.TAG.share(null);
        prefer(false);
    }

    /** While sharing, this app answers even if another app offers the same kind of tag. */
    private void prefer(boolean on) {
        NfcAdapter adapter = NfcAdapter.getDefaultAdapter(getContext());
        if (adapter == null || !hce()) return;
        try {
            CardEmulation emulation = CardEmulation.getInstance(adapter);
            if (on) emulation.setPreferredService(getActivity(), new ComponentName(getContext(), TapService.class));
            else emulation.unsetPreferredService(getActivity());
        } catch (RuntimeException ignored) { /* the phone decides instead */ }
    }

    private boolean hce() { return getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_NFC_HOST_CARD_EMULATION); }

    private JSObject state() {
        NfcAdapter adapter = NfcAdapter.getDefaultAdapter(getContext());
        JSObject o = new JSObject();
        o.put("able", adapter != null && hce());
        o.put("on", adapter != null && adapter.isEnabled());
        o.put("delivered", TapService.TAG.takeDelivered());
        return o;
    }
}
