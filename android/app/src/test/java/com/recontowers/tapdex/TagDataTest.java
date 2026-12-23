package com.recontowers.tapdex;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import org.junit.Test;

/** Plays the part of the other phone: the same steps a real reader takes. */
public class TagDataTest {
    private static byte[] select(int p1, byte... name) {
        byte[] c = new byte[5 + name.length];
        c[1] = (byte) 0xA4; c[2] = (byte) p1; c[4] = (byte) name.length;
        System.arraycopy(name, 0, c, 5, name.length);
        return c;
    }
    private static byte[] read(int offset, int n) { return new byte[]{0, (byte) 0xB0, (byte) (offset >> 8), (byte) offset, (byte) n}; }
    private static byte[] body(byte[] r) { assertEquals((byte) 0x90, r[r.length - 2]); return Arrays.copyOf(r, r.length - 2); }

    private static String readUrl(TagData tag) {
        assertArrayEquals(TagData.OK, tag.answer(select(0x04, TagData.AID)));
        assertArrayEquals(TagData.OK, tag.answer(select(0x00, (byte) 0xE1, (byte) 0x03)));
        byte[] cc = body(tag.answer(read(0, 15)));
        assertEquals(15, cc.length);
        assertArrayEquals(TagData.OK, tag.answer(select(0x00, (byte) 0xE1, (byte) 0x04)));
        byte[] len = body(tag.answer(read(0, 2)));
        int total = ((len[0] & 0xFF) << 8) | (len[1] & 0xFF);
        assertFalse(tag.takeDelivered());
        ByteArrayOutputStream m = new ByteArrayOutputStream();
        for (int at = 0; at < total; at += 0x3B) { byte[] part = body(tag.answer(read(2 + at, Math.min(0x3B, total - at)))); m.write(part, 0, part.length); }
        byte[] msg = m.toByteArray();
        boolean isShort = (msg[0] & 0x10) != 0;
        int payload = isShort ? msg[2] & 0xFF : ((msg[4] & 0xFF) << 8) | (msg[5] & 0xFF);
        int start = isShort ? 4 : 7;
        assertEquals('U', msg[start - 1]);
        assertEquals(msg.length, start + payload);
        return (msg[start] == 0x04 ? "https://" : "") + new String(msg, start + 1, payload - 1, StandardCharsets.UTF_8);
    }

    @Test public void aShortAndALongLinkArriveWhole() {
        TagData tag = new TagData();
        for (int length : new int[]{40, 254, 255, 900}) {
            StringBuilder url = new StringBuilder("https://recontowers.com/tapdex/card/#c=");
            while (url.length() < length + 8) url.append('a');
            tag.share(url.toString());
            assertEquals(url.toString(), readUrl(tag));
            assertTrue(tag.takeDelivered());
            assertFalse(tag.takeDelivered());
        }
    }

    @Test public void nothingIsAnsweredWhenNotSharing() {
        TagData tag = new TagData();
        assertArrayEquals(TagData.NOT_FOUND, tag.answer(select(0x04, TagData.AID)));
        tag.share("https://recontowers.com/x");
        readUrl(tag);
        tag.share(null);
        assertArrayEquals(TagData.NOT_FOUND, tag.answer(read(0, 2)));
    }

    @Test public void oddCommandsAreRefused() {
        TagData tag = new TagData();
        tag.share("https://recontowers.com/x");
        assertArrayEquals(TagData.NO_INS, tag.answer(new byte[]{0}));
        assertArrayEquals(TagData.NOT_FOUND, tag.answer(new byte[]{0, (byte) 0xA4, 4, 0, 7, 1}));
        assertArrayEquals(TagData.NOT_FOUND, tag.answer(read(0, 2)));
        tag.answer(select(0x04, TagData.AID)); tag.answer(select(0x00, (byte) 0xE1, (byte) 0x04));
        assertArrayEquals(TagData.BAD_OFFSET, tag.answer(read(5000, 2)));
    }
}
