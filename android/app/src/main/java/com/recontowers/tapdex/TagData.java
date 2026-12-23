package com.recontowers.tapdex;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * What a reader sees when it touches the phone: an NFC Forum "Type 4" tag holding one web address.
 * Plain Java with nothing from Android, so it can be tested on any computer.
 */
final class TagData {
    static final byte[] AID = {(byte) 0xD2, 0x76, 0x00, 0x00, (byte) 0x85, 0x01, 0x01};
    static final byte[] OK = {(byte) 0x90, 0x00}, NOT_FOUND = {0x6A, (byte) 0x82}, NO_INS = {0x6D, 0x00}, BAD_OFFSET = {0x6B, 0x00};
    private static final byte[] CC = {0x00, 0x0F, 0x20, 0x00, 0x3B, 0x00, 0x34, 0x04, 0x06, (byte) 0xE1, 0x04, 0x7F, (byte) 0xFF, 0x00, (byte) 0xFF};
    static final int MAX_FILE = 4096;

    private byte[] ndef;                 // 2-byte length + message; null means "not sharing": answer nothing
    private int selected = 0;            // 0 none, 1 description file, 2 message file
    private boolean whole = false;       // set once the reader has had the last byte of the message

    synchronized void share(String url) { ndef = url == null ? null : buildNdef(url); selected = 0; whole = false; }
    synchronized boolean sharing() { return ndef != null; }
    synchronized void lost() { selected = 0; }
    /** True once, after a reader has read the whole card. */
    synchronized boolean takeDelivered() { boolean was = whole; whole = false; return was; }

    static byte[] buildNdef(String url) {
        boolean https = url.startsWith("https://");
        byte[] rest = (https ? url.substring(8) : url).getBytes(StandardCharsets.UTF_8);
        int length = rest.length + 1;
        if (length + 9 > MAX_FILE) throw new IllegalArgumentException("That link is too long for a tap.");
        ByteArrayOutputStream m = new ByteArrayOutputStream();
        boolean isShort = length < 256;
        m.write(0x80 | 0x40 | 0x01 | (isShort ? 0x10 : 0));       // first and last record, a "well known" type
        m.write(1);
        if (isShort) m.write(length); else { m.write(0); m.write(0); m.write(length >> 8); m.write(length); }
        m.write('U');
        m.write(https ? 0x04 : 0x00);                             // 0x04 stands for "https://"
        m.write(rest, 0, rest.length);
        byte[] message = m.toByteArray();
        byte[] file = new byte[message.length + 2];
        file[0] = (byte) (message.length >> 8);
        file[1] = (byte) message.length;
        System.arraycopy(message, 0, file, 2, message.length);
        return file;
    }

    /** One command from the reader, one answer. */
    synchronized byte[] answer(byte[] c) {
        if (c == null || c.length < 4) return NO_INS;
        int ins = c[1] & 0xFF, p1 = c[2] & 0xFF;
        if (ins == 0xA4) {                                        // SELECT
            int lc = c.length > 4 ? c[4] & 0xFF : 0;
            if (ndef == null || c.length < 5 + lc) return NOT_FOUND;
            byte[] name = Arrays.copyOfRange(c, 5, 5 + lc);
            if (p1 == 0x04) { selected = 0; return Arrays.equals(name, AID) ? OK : NOT_FOUND; }
            if (p1 == 0x00 && lc == 2) {
                int id = ((name[0] & 0xFF) << 8) | (name[1] & 0xFF);
                if (id == 0xE103) { selected = 1; return OK; }
                if (id == 0xE104) { selected = 2; return OK; }
            }
            return NOT_FOUND;
        }
        if (ins == 0xB0) {                                        // READ BINARY
            byte[] src = ndef == null ? null : selected == 1 ? CC : selected == 2 ? ndef : null;
            if (src == null) return NOT_FOUND;
            int offset = (p1 << 8) | (c[3] & 0xFF);
            int wanted = c.length > 4 ? c[4] & 0xFF : 0;
            if (wanted == 0) wanted = 256;
            if (offset > src.length) return BAD_OFFSET;
            int n = Math.min(wanted, src.length - offset);
            byte[] r = Arrays.copyOfRange(src, offset, offset + n + 2);
            r[n] = (byte) 0x90;
            r[n + 1] = 0x00;
            if (selected == 2 && n > 0 && offset + n >= src.length) whole = true;
            return r;
        }
        return NO_INS;
    }
}
