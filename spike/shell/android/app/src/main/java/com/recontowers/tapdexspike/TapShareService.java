package com.recontowers.tapdexspike;

import android.nfc.cardemulation.HostApduService;
import android.os.Bundle;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * Step-zero spike: answers as an NFC Forum Type 4 tag holding an NDEF message (a URL, and optionally a vCard).
 * It answers only while the app has said "sharing now" (the Tap to share screen is open with a card chosen).
 */
public class TapShareService extends HostApduService {
    static volatile boolean active = false;
    static volatile byte[] ndefFile = new byte[0];        // 2-byte NLEN + message
    static volatile int selects = 0, reads = 0, refused = 0;
    static final List<String> log = new ArrayList<>();

    private static final byte[] AID = {(byte) 0xD2, 0x76, 0x00, 0x00, (byte) 0x85, 0x01, 0x01};
    private static final byte[] OK = {(byte) 0x90, 0x00}, NOT_FOUND = {0x6A, (byte) 0x82}, NO_INS = {0x6D, 0x00};
    private int selected = 0;                              // 0 none, 1 CC file, 2 NDEF file

    static synchronized void note(String s) { log.add(new java.text.SimpleDateFormat("HH:mm:ss").format(new java.util.Date()) + "  " + s); while (log.size() > 40) log.remove(0); }

    static byte[] buildNdef(String url, String vcard) {
        ByteArrayOutputStream m = new ByteArrayOutputStream();
        boolean hasV = vcard != null && !vcard.isEmpty();
        boolean https = url.startsWith("https://");
        byte[] rb = (https ? url.substring(8) : url).getBytes(StandardCharsets.UTF_8);
        byte[] u = new byte[rb.length + 1]; u[0] = https ? (byte) 0x04 : (byte) 0x00; System.arraycopy(rb, 0, u, 1, rb.length);
        record(m, (byte) (0x01 | 0x80 | (hasV ? 0 : 0x40)), new byte[]{'U'}, u);   // MB, ME if last, TNF well-known
        if (hasV) record(m, (byte) (0x02 | 0x40), "text/vcard".getBytes(StandardCharsets.US_ASCII), vcard.getBytes(StandardCharsets.UTF_8)); // ME, TNF MIME
        byte[] msg = m.toByteArray(); byte[] f = new byte[msg.length + 2];
        f[0] = (byte) (msg.length >> 8); f[1] = (byte) msg.length; System.arraycopy(msg, 0, f, 2, msg.length); return f;
    }
    private static void record(ByteArrayOutputStream o, byte flagsTnf, byte[] type, byte[] payload) {
        boolean sr = payload.length < 256; int flags = (flagsTnf & 0xFF) | (sr ? 0x10 : 0);
        o.write(flags); o.write(type.length);
        if (sr) o.write(payload.length); else { o.write(payload.length >> 24); o.write(payload.length >> 16); o.write(payload.length >> 8); o.write(payload.length); }
        o.write(type, 0, type.length); o.write(payload, 0, payload.length);
    }

    private static final byte[] CC = {0x00, 0x0F, 0x20, 0x00, 0x3B, 0x00, 0x34, 0x04, 0x06, (byte) 0xE1, 0x04, 0x7F, (byte) 0xFF, 0x00, (byte) 0xFF};

    @Override public byte[] processCommandApdu(byte[] c, Bundle extras) {
        if (c == null || c.length < 4) return NO_INS;
        int ins = c[1] & 0xFF;
        if (ins == 0xA4) {                                                         // SELECT
            int p1 = c[2] & 0xFF; int lc = c.length > 4 ? c[4] & 0xFF : 0;
            if (p1 == 0x04 && lc == AID.length) {
                boolean same = true; for (int i = 0; i < AID.length; i++) if (c[5 + i] != AID[i]) same = false;
                if (!same) return NOT_FOUND;
                selects++; if (!active) { refused++; note("Reader selected us but sharing is off: refused"); return NOT_FOUND; }
                note("Reader selected the tag"); return OK;
            }
            if (!active) return NOT_FOUND;
            if (p1 == 0x00 && lc == 2) { int id = ((c[5] & 0xFF) << 8) | (c[6] & 0xFF); if (id == 0xE103) { selected = 1; return OK; } if (id == 0xE104) { selected = 2; return OK; } }
            return NOT_FOUND;
        }
        if (ins == 0xB0 && active) {                                               // READ BINARY
            int off = ((c[2] & 0xFF) << 8) | (c[3] & 0xFF); int le = c.length > 4 ? (c[4] & 0xFF) : 0; if (le == 0) le = 256;
            byte[] src = selected == 1 ? CC : selected == 2 ? ndefFile : null; if (src == null) return NOT_FOUND;
            if (off > src.length) return new byte[]{0x6B, 0x00};
            int n = Math.min(le, src.length - off); byte[] r = new byte[n + 2]; System.arraycopy(src, off, r, 0, n); r[n] = (byte) 0x90; r[n + 1] = 0x00;
            if (selected == 2 && off + n >= src.length) { reads++; note("Reader read the whole card (" + src.length + " bytes)"); }
            return r;
        }
        return NO_INS;
    }
    @Override public void onDeactivated(int reason) { selected = 0; note("Link ended (" + (reason == DEACTIVATION_LINK_LOSS ? "link lost" : "reader moved on") + ")"); }
}
