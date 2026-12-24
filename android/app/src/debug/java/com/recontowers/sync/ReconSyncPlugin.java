// The part of Recon Sync that a web view cannot do on an Android phone: sockets on the home network,
// service discovery, the app's own files, and keeping the pairing keys. The protocol and every decision are in the
// JavaScript (phone.js). Copy into the app and register it: registerPlugin(ReconSyncPlugin.class).
package com.recontowers.sync;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.system.ErrnoException;
import android.system.Os;
import android.system.OsConstants;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.util.ArrayDeque;
import java.util.Iterator;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(
    name = "ReconSync",
    permissions = { @Permission(alias = "localNetwork", strings = { "android.permission.ACCESS_LOCAL_NETWORK" }) }
)
public class ReconSyncPlugin extends Plugin {

    private static final String TYPE = "_recon-sync._tcp";
    private static final String STORE = "recon-sync";
    private static final int ASKS_FROM = 37;   // Android 17 asks the person before an app reaches the home network

    private final ExecutorService work = Executors.newCachedThreadPool();
    private final ExecutorService keeping = Executors.newSingleThreadExecutor();
    private final Map<String, Socket> sockets = new ConcurrentHashMap<>();
    private final Map<String, NsdManager.RegistrationListener> announced = new ConcurrentHashMap<>();
    private ServerSocket server;
    private volatile String incoming;                    // the one connection that came to us

    // ---- Permission ----

    @PluginMethod
    public void allowNetwork(PluginCall call) {
        if (Build.VERSION.SDK_INT < ASKS_FROM
                || getContext().getApplicationInfo().targetSdkVersion < ASKS_FROM
                || getPermissionState("localNetwork") == PermissionState.GRANTED) {
            answerPermission(call, true);
        } else {
            requestPermissionForAlias("localNetwork", call, "localNetworkAnswered");
        }
    }

    @PermissionCallback
    private void localNetworkAnswered(PluginCall call) {
        answerPermission(call, getPermissionState("localNetwork") == PermissionState.GRANTED);
    }

    private void answerPermission(PluginCall call, boolean granted) {
        JSObject answer = new JSObject();
        answer.put("granted", granted);
        call.resolve(answer);
    }

    // ---- Sockets ----

    // Home-network addresses only, as in addresses.js. The web view checks too; this holds if it did not.
    private static boolean isLocal(InetAddress a) {
        byte[] b = a.getAddress();
        boolean uniqueLocal = b.length == 16 && (b[0] & 0xfe) == 0xfc;
        return a.isLoopbackAddress() || a.isSiteLocalAddress() || a.isLinkLocalAddress() || uniqueLocal;
    }

    private String keep(Socket socket) {
        String id = UUID.randomUUID().toString();
        sockets.put(id, socket);
        return id;
    }

    private static void quietly(AutoCloseable thing) {
        try {
            if (thing != null) thing.close();
        } catch (Exception ignored) {
            // already closed
        }
    }

    private void forget(String id) {
        Socket socket = id == null ? null : sockets.remove(id);
        quietly(socket);
    }

    // A connection that is finished with no longer counts as the one in use.
    private synchronized void release(String id) {
        if (id.equals(incoming)) incoming = null;
    }

    @PluginMethod
    public synchronized void listen(PluginCall call) {
        try {
            quietly(server);
            final ServerSocket listening = new ServerSocket(0);
            server = listening;
            work.execute(() -> acceptOn(listening));
            JSObject answer = new JSObject();
            answer.put("port", listening.getLocalPort());
            call.resolve(answer);
        } catch (IOException e) {
            call.reject("could not listen", e);
        }
    }

    private void acceptOn(ServerSocket listening) {
        while (!listening.isClosed()) {
            try {
                Socket socket = listening.accept();
                // One connection at a time, and only from the home network.
                if ((incoming != null && sockets.containsKey(incoming)) || !isLocal(socket.getInetAddress())) {
                    quietly(socket);
                    continue;
                }
                incoming = keep(socket);
                JSObject event = new JSObject();
                event.put("socket", incoming);
                notifyListeners("connection", event);
            } catch (IOException ignored) {
                // closing the server ends the loop
            }
        }
    }

    @PluginMethod
    public synchronized void stopListening(PluginCall call) {
        quietly(server);
        server = null;
        forget(incoming);
        call.resolve();
    }

    @PluginMethod
    public void connect(PluginCall call) {
        final String host = call.getString("host", "");
        final int port = call.getInt("port", 0);
        final int wait = call.getInt("wait", 10000);
        work.execute(() -> {
            Socket socket = new Socket();
            try {
                InetAddress address = InetAddress.getByName(host);
                if (!isLocal(address)) {
                    call.reject("that is not a home-network address");
                    return;
                }
                socket.connect(new InetSocketAddress(address, port), wait);
                JSObject answer = new JSObject();
                answer.put("socket", keep(socket));
                call.resolve(answer);
            } catch (Exception e) {
                quietly(socket);
                call.reject("no answer from that device", e);
            }
        });
    }

    @PluginMethod
    public void read(PluginCall call) {
        final String id = call.getString("socket", "");
        final Socket socket = sockets.get(id);
        if (socket == null) {
            call.reject("the connection closed");
            return;
        }
        work.execute(() -> {
            try {
                InputStream in = socket.getInputStream();
                byte[] buffer = new byte[64 * 1024];
                int n = in.read(buffer);
                JSObject answer = new JSObject();
                if (n < 0) {
                    release(id);
                    answer.put("eof", true);
                } else answer.put("data", Base64.encodeToString(buffer, 0, n, Base64.NO_WRAP));
                call.resolve(answer);
            } catch (IOException e) {
                call.reject("the connection closed", e);
            }
        });
    }

    @PluginMethod
    public void write(PluginCall call) {
        final Socket socket = sockets.get(call.getString("socket", ""));
        final String data = call.getString("data", "");
        if (socket == null) {
            call.reject("the connection closed");
            return;
        }
        work.execute(() -> {
            try {
                OutputStream out = socket.getOutputStream();
                synchronized (socket) {
                    out.write(Base64.decode(data, Base64.NO_WRAP));
                    out.flush();
                }
                call.resolve();
            } catch (IOException e) {
                call.reject("the connection closed", e);
            }
        });
    }

    // Finished politely: what was written still arrives, then the socket closes.
    @PluginMethod
    public void finish(PluginCall call) {
        final String id = call.getString("socket", "");
        final Socket socket = sockets.get(id);
        release(id);
        if (socket != null) {
            work.execute(() -> {
                try {
                    socket.shutdownOutput();
                    socket.setSoTimeout(3000);
                    byte[] buffer = new byte[4096];
                    long until = System.currentTimeMillis() + 5000;
                    while (System.currentTimeMillis() < until && socket.getInputStream().read(buffer) >= 0) {
                        // drain, so that closing does not reset the connection
                    }
                } catch (IOException ignored) {
                    // the other side has gone
                }
                forget(id);
            });
        }
        call.resolve();
    }

    @PluginMethod
    public void drop(PluginCall call) {
        forget(call.getString("socket", ""));
        call.resolve();
    }

    // ---- Finding (mDNS / DNS-SD) ----

    private NsdManager nsd() {
        return (NsdManager) getContext().getSystemService(Context.NSD_SERVICE);
    }

    @PluginMethod
    public void announce(PluginCall call) {
        NsdServiceInfo info = new NsdServiceInfo();
        info.setServiceName(call.getString("name", "recon-sync"));
        info.setServiceType(TYPE);
        info.setPort(call.getInt("port", 0));
        JSObject txt = call.getObject("txt", new JSObject());
        for (Iterator<String> keys = txt.keys(); keys.hasNext(); ) {
            String key = keys.next();
            info.setAttribute(key, txt.optString(key, ""));
        }
        final String id = UUID.randomUUID().toString();
        NsdManager.RegistrationListener listener = new NsdManager.RegistrationListener() {
            @Override public void onServiceRegistered(NsdServiceInfo registered) {
                JSObject answer = new JSObject();
                answer.put("id", id);
                call.resolve(answer);
            }
            @Override public void onRegistrationFailed(NsdServiceInfo failed, int code) {
                announced.remove(id);
                call.reject("could not announce (" + code + ")");
            }
            @Override public void onServiceUnregistered(NsdServiceInfo gone) { }
            @Override public void onUnregistrationFailed(NsdServiceInfo failed, int code) { }
        };
        announced.put(id, listener);
        try {
            nsd().registerService(info, NsdManager.PROTOCOL_DNS_SD, listener);
        } catch (RuntimeException e) {
            announced.remove(id);
            call.reject("could not announce", e);
        }
    }

    private void unregister(NsdManager.RegistrationListener listener) {
        try {
            if (listener != null) nsd().unregisterService(listener);
        } catch (IllegalArgumentException ignored) {
            // it was never registered
        }
    }

    @PluginMethod
    public void unannounce(PluginCall call) {
        unregister(announced.remove(call.getString("id", "")));
        call.resolve();
    }

    private NsdManager.DiscoveryListener browsing;
    private final ArrayDeque<NsdServiceInfo> waiting = new ArrayDeque<>();
    private boolean resolving;                           // older Androids resolve one service at a time

    @PluginMethod
    public synchronized void browse(PluginCall call) {
        endBrowse();
        NsdManager.DiscoveryListener listener = new NsdManager.DiscoveryListener() {
            @Override public void onDiscoveryStarted(String type) { }
            @Override public void onDiscoveryStopped(String type) { }
            @Override public void onStartDiscoveryFailed(String type, int code) { }
            @Override public void onStopDiscoveryFailed(String type, int code) { }
            @Override public void onServiceFound(NsdServiceInfo found) {
                synchronized (ReconSyncPlugin.this) {
                    waiting.add(found);
                    resolveNext();
                }
            }
            @Override public void onServiceLost(NsdServiceInfo lost) {
                JSObject event = new JSObject();
                event.put("name", lost.getServiceName());
                notifyListeners("down", event);
            }
        };
        try {
            nsd().discoverServices(TYPE, NsdManager.PROTOCOL_DNS_SD, listener);
            browsing = listener;
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("could not look for devices", e);
        }
    }

    @SuppressWarnings("deprecation")
    private synchronized void resolveNext() {
        if (resolving || waiting.isEmpty()) return;
        resolving = true;
        nsd().resolveService(waiting.poll(), new NsdManager.ResolveListener() {
            @Override public void onResolveFailed(NsdServiceInfo failed, int code) { done(); }
            @Override public void onServiceResolved(NsdServiceInfo found) {
                tell(found);
                done();
            }
            private void done() {
                synchronized (ReconSyncPlugin.this) {
                    resolving = false;
                    resolveNext();
                }
            }
        });
    }

    @SuppressWarnings("deprecation")
    private void tell(NsdServiceInfo found) {
        JSArray addresses = new JSArray();
        if (Build.VERSION.SDK_INT >= 34) {
            for (InetAddress a : found.getHostAddresses()) addresses.put(a.getHostAddress());
        } else if (found.getHost() != null) {
            addresses.put(found.getHost().getHostAddress());
        }
        JSObject txt = new JSObject();
        for (Map.Entry<String, byte[]> entry : found.getAttributes().entrySet()) {
            byte[] value = entry.getValue();
            txt.put(entry.getKey(), value == null ? "" : new String(value, StandardCharsets.UTF_8));
        }
        JSObject event = new JSObject();
        event.put("name", found.getServiceName());
        event.put("addresses", addresses);
        event.put("port", found.getPort());
        event.put("txt", txt);
        notifyListeners("up", event);
    }

    private synchronized void endBrowse() {
        waiting.clear();
        if (browsing == null) return;
        try {
            nsd().stopServiceDiscovery(browsing);
        } catch (IllegalArgumentException ignored) {
            // it had not started
        }
        browsing = null;
    }

    @PluginMethod
    public void stopBrowse(PluginCall call) {
        endBrowse();
        call.resolve();
    }

    // ---- The app's own files, for apps that sync a folder ----
    // phone-folder.js decides what may be touched and when. Here: only ever inside the named folder.

    private interface FileWork {
        void run(JSObject answer) throws Exception;
    }

    private void files(PluginCall call, FileWork task) {
        keeping.execute(() -> {
            try {
                JSObject answer = new JSObject();
                task.run(answer);
                call.resolve(answer);
            } catch (Exception e) {
                call.reject("could not do that with the file", e);
            }
        });
    }

    private File inside(PluginCall call, String key) throws IOException {
        String folder = call.getString("folder", "");
        if (folder.isEmpty()) throw new IOException("no folder named");
        File own = getContext().getFilesDir().getCanonicalFile();
        File root = new File(own, folder).getCanonicalFile();
        if (!root.getPath().startsWith(own.getPath() + File.separator)) throw new IOException("outside the app's files");
        String path = call.getString(key, "");
        if (path.isEmpty()) return root;
        File file = new File(root, path).getCanonicalFile();
        if (!file.getPath().startsWith(root.getPath() + File.separator)) throw new IOException("outside the folder");
        return file;
    }

    private static void makeParents(File file) throws IOException {
        File parent = file.getParentFile();
        if (parent != null && !parent.isDirectory() && !parent.mkdirs()) throw new IOException("could not make the folder");
    }

    @PluginMethod
    public void list(PluginCall call) {
        files(call, answer -> {
            File folder = inside(call, "path");
            JSArray entries = new JSArray();
            File[] found = folder.listFiles();
            if (found != null) {
                for (File file : found) {
                    JSObject entry = new JSObject();
                    int mode;
                    try {
                        mode = Os.lstat(file.getPath()).st_mode;
                    } catch (ErrnoException gone) {
                        continue;
                    }
                    entry.put("name", file.getName());
                    entry.put("kind", OsConstants.S_ISLNK(mode) ? "link" : OsConstants.S_ISDIR(mode) ? "folder" : "file");
                    entry.put("size", file.length());
                    entries.put(entry);
                }
            }
            answer.put("entries", entries);
        });
    }

    // Answers without a hash when there is no such file.
    @PluginMethod
    public void digest(PluginCall call) {
        files(call, answer -> {
            File file = inside(call, "path");
            if (!file.exists()) return;
            MessageDigest hash = MessageDigest.getInstance("SHA-256");
            try (InputStream in = new FileInputStream(file)) {
                byte[] buffer = new byte[64 * 1024];
                for (int n = in.read(buffer); n >= 0; n = in.read(buffer)) hash.update(buffer, 0, n);
            }
            StringBuilder hex = new StringBuilder();
            for (byte b : hash.digest()) hex.append(String.format("%02x", b & 0xff));
            answer.put("hash", hex.toString());
            answer.put("mtime", file.lastModified());
        });
    }

    @PluginMethod
    public void readAt(PluginCall call) {
        files(call, answer -> {
            try (RandomAccessFile in = new RandomAccessFile(inside(call, "path"), "r")) {
                in.seek(call.getInt("offset", 0));
                byte[] buffer = new byte[256 * 1024];
                int n = in.read(buffer);
                answer.put("data", n <= 0 ? "" : Base64.encodeToString(buffer, 0, n, Base64.NO_WRAP));
            }
        });
    }

    // Adds to the end of a file, making it if needed.
    @PluginMethod
    public void append(PluginCall call) {
        files(call, answer -> {
            File file = inside(call, "path");
            makeParents(file);
            try (FileOutputStream out = new FileOutputStream(file, true)) {
                out.write(Base64.decode(call.getString("data", ""), Base64.NO_WRAP));
                out.getFD().sync();
            }
        });
    }

    // Copy never replaces; move does, in one step.
    @PluginMethod
    public void copy(PluginCall call) {
        files(call, answer -> {
            File from = inside(call, "path");
            File to = inside(call, "to");
            makeParents(to);
            if (!to.createNewFile()) throw new IOException("a copy is already there");
            try (InputStream in = new FileInputStream(from); FileOutputStream out = new FileOutputStream(to)) {
                byte[] buffer = new byte[64 * 1024];
                for (int n = in.read(buffer); n >= 0; n = in.read(buffer)) out.write(buffer, 0, n);
                out.getFD().sync();
            }
        });
    }

    @PluginMethod
    public void move(PluginCall call) {
        files(call, answer -> {
            File to = inside(call, "to");
            makeParents(to);
            Os.rename(inside(call, "path").getPath(), to.getPath());
        });
    }

    @PluginMethod
    public void erase(PluginCall call) {
        files(call, answer -> {
            File file = inside(call, "path");
            if (file.exists() && !file.delete()) throw new IOException("could not remove it");
        });
    }

    // ---- The pairing keys, locked with a key that never leaves the phone ----

    private SecretKey lock() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(STORE)) return (SecretKey) store.getKey(STORE, null);
        KeyGenerator maker = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        maker.init(new KeyGenParameterSpec.Builder(STORE, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .build());
        return maker.generateKey();
    }

    private SharedPreferences preferences() {
        return getContext().getSharedPreferences(STORE, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void readSaved(PluginCall call) {
        keeping.execute(() -> {
            JSObject answer = new JSObject();
            String stored = preferences().getString("saved", null);
            try {
                if (stored != null) {
                    String[] parts = stored.split(":");
                    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                    cipher.init(Cipher.DECRYPT_MODE, lock(), new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
                    answer.put("data", new String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8));
                }
                call.resolve(answer);
            } catch (javax.crypto.AEADBadTagException otherPhone) {
                call.resolve(answer);                    // restored from another phone: start again, pair again
            } catch (Exception e) {
                call.reject("could not read the saved devices", e);
            }
        });
    }

    @PluginMethod
    public void writeSaved(PluginCall call) {
        final String data = call.getString("data", "");
        keeping.execute(() -> {
            try {
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE, lock());
                byte[] locked = cipher.doFinal(data.getBytes(StandardCharsets.UTF_8));
                String stored = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(locked, Base64.NO_WRAP);
                if (preferences().edit().putString("saved", stored).commit()) call.resolve();
                else call.reject("could not save");
            } catch (Exception e) {
                call.reject("could not save", e);
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        endBrowse();
        for (String id : announced.keySet()) unregister(announced.remove(id));
        quietly(server);
        for (String id : sockets.keySet()) forget(id);
        work.shutdownNow();
        keeping.shutdown();
    }
}
