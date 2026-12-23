package com.recontowers.tapdex;

import android.nfc.cardemulation.HostApduService;
import android.os.Bundle;

/** Answers a phone that touches this one, only while the "Tap to share" screen is open. */
public class TapService extends HostApduService {
    static final TagData TAG = new TagData();

    @Override public byte[] processCommandApdu(byte[] command, Bundle extras) { return TAG.answer(command); }
    @Override public void onDeactivated(int reason) { TAG.lost(); }
}
