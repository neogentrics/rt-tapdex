import com.recontowers.tapdexspike.TapShareService;
import java.lang.reflect.*;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;

/** Plays the part of an NFC reader against the tag logic, off-phone. */
public class TapShareTest {
    static TapShareService svc;
    static byte[] tx(int... b) throws Exception { byte[] c = new byte[b.length]; for (int i = 0; i < b.length; i++) c[i] = (byte) b[i]; return svc.processCommandApdu(c, null); }
    static void check(boolean ok, String what) { System.out.println((ok ? "PASS " : "FAIL ") + what); if (!ok) failed = true; }
    static boolean failed = false;
    static boolean sw(byte[] r, int a, int b) { return r != null && r.length >= 2 && (r[r.length - 2] & 0xFF) == a && (r[r.length - 1] & 0xFF) == b; }

    static byte[] readNdef() throws Exception {
        check(sw(tx(0x00, 0xA4, 0x04, 0x00, 0x07, 0xD2, 0x76, 0x00, 0x00, 0x85, 0x01, 0x01, 0x00), 0x90, 0x00), "select the tag by its name");
        check(sw(tx(0x00, 0xA4, 0x00, 0x0C, 0x02, 0xE1, 0x03), 0x90, 0x00), "select the capability file");
        byte[] cc = tx(0x00, 0xB0, 0x00, 0x00, 0x0F); check(cc.length == 17 && cc[2] == 0x20, "capability file is 15 bytes, version 2.0");
        check(sw(tx(0x00, 0xA4, 0x00, 0x0C, 0x02, 0xE1, 0x04), 0x90, 0x00), "select the NDEF file");
        byte[] len = tx(0x00, 0xB0, 0x00, 0x00, 0x02); int n = ((len[0] & 0xFF) << 8) | (len[1] & 0xFF);
        ByteArrayOutputStream o = new ByteArrayOutputStream(); int off = 2;
        while (off < n + 2) { int le = Math.min(0x3B, n + 2 - off); byte[] r = tx(0x00, 0xB0, off >> 8, off & 0xFF, le); o.write(r, 0, r.length - 2); off += le; }
        return o.toByteArray();
    }
    /** Minimal NDEF parser: returns records as type|payload strings. */
    static java.util.List<String> parse(byte[] m) {
        java.util.List<String> out = new java.util.ArrayList<>(); int i = 0;
        while (i < m.length) {
            int f = m[i++] & 0xFF; boolean sr = (f & 0x10) != 0; int tl = m[i++] & 0xFF; int pl;
            if (sr) pl = m[i++] & 0xFF; else { pl = ((m[i] & 0xFF) << 24) | ((m[i + 1] & 0xFF) << 16) | ((m[i + 2] & 0xFF) << 8) | (m[i + 3] & 0xFF); i += 4; }
            String t = new String(m, i, tl, StandardCharsets.US_ASCII); i += tl; byte[] p = java.util.Arrays.copyOfRange(m, i, i + pl); i += pl;
            String body = t.equals("U") ? (p[0] == 4 ? "https://" : "") + new String(p, 1, p.length - 1, StandardCharsets.UTF_8) : new String(p, StandardCharsets.UTF_8);
            out.add(((f & 0x80) != 0 ? "MB " : "") + ((f & 0x40) != 0 ? "ME " : "") + t + "|" + body);
        }
        return out;
    }
    public static void main(String[] a) throws Exception {
        Field uf = Class.forName("sun.misc.Unsafe").getDeclaredField("theUnsafe"); uf.setAccessible(true); Object us = uf.get(null);
        svc = (TapShareService) us.getClass().getMethod("allocateInstance", Class.class).invoke(us, TapShareService.class);
        Field act = TapShareService.class.getDeclaredField("active"); act.setAccessible(true);
        Field nf = TapShareService.class.getDeclaredField("ndefFile"); nf.setAccessible(true);
        Method build = TapShareService.class.getDeclaredMethod("buildNdef", String.class, String.class); build.setAccessible(true);
        String url = "https://example.org/tapdex-spike", vc = "BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Sample Person\r\nEND:VCARD\r\n";
        // sharing off: must refuse
        act.set(null, false); nf.set(null, build.invoke(null, url, ""));
        check(sw(tx(0x00, 0xA4, 0x04, 0x00, 0x07, 0xD2, 0x76, 0x00, 0x00, 0x85, 0x01, 0x01, 0x00), 0x6A, 0x82), "sharing off: the reader is refused");
        // link only
        act.set(null, true);
        java.util.List<String> r1 = parse(readNdef()); check(r1.size() == 1 && r1.get(0).equals("MB ME U|" + url), "link only reads back as one link record: " + r1);
        // link + vcard (and a vcard long enough to need several reads)
        StringBuilder big = new StringBuilder(vc.substring(0, vc.length() - "END:VCARD\r\n".length())); for (int i = 0; i < 12; i++) big.append("NOTE:line ").append(i).append(" of padding text\r\n"); big.append("END:VCARD\r\n");
        nf.set(null, build.invoke(null, url, big.toString()));
        java.util.List<String> r2 = parse(readNdef());
        check(r2.size() == 2 && r2.get(0).equals("MB U|" + url) && r2.get(1).equals("ME text/vcard|" + big), "link + contact card read back in several chunks (" + big.length() + " bytes of card)");
        // a payload over 255 bytes uses the long record form
        check(((byte[]) nf.get(null)).length > 300, "long payload form exercised");
        System.out.println(failed ? "SOME FAILED" : "ALL PASSED"); System.exit(failed ? 1 : 0);
    }
}
