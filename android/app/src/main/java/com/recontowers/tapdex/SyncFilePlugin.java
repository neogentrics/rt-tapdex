package com.recontowers.tapdex;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.FileNotFoundException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * The one sync file, chosen by the person in Android's own file screen (Drive, Dropbox or a folder). The app is given access to
 * that file only, so it needs no storage permission and no cloud sign-in of its own.
 */
@CapacitorPlugin(name = "SyncFile")
public class SyncFilePlugin extends Plugin {
    private static final String NO_SCREEN = "This phone has no file screen, so sync cannot be set up on it.";
    private static final int LIMIT = 200 * 1024 * 1024;
    private static final int BOTH = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;

    @PluginMethod public void pick(PluginCall call) {
        boolean create = Boolean.TRUE.equals(call.getBoolean("create", false));
        Intent intent = fileScreen(create);
        if (create) intent.putExtra(Intent.EXTRA_TITLE, "TapDex.tapdexsync");
        intent.addFlags(BOTH | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        // A phone with no file screen must get a message, not a closed app.
        try { startActivityForResult(call, intent, "picked"); }
        catch (ActivityNotFoundException e) { call.reject(NO_SCREEN); }
    }

    private static Intent fileScreen(boolean create) {
        Intent intent = new Intent(create ? Intent.ACTION_CREATE_DOCUMENT : Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(create ? "application/octet-stream" : "*/*");
        return intent;
    }

    @ActivityCallback private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            // A phone with no file screen sometimes answers "cancelled" instead of refusing to start it. Say so rather than
            // doing nothing. (The manifest's <queries> lets the app see the file screen on Android 11 and later.)
            boolean create = Boolean.TRUE.equals(call.getBoolean("create", false));
            if (getContext().getPackageManager().queryIntentActivities(fileScreen(create), 0).isEmpty()) call.reject(NO_SCREEN);
            else call.resolve(new JSObject());
            return;
        }
        Uri uri = data.getData();
        try {
            getContext().getContentResolver().takePersistableUriPermission(uri, BOTH);
        } catch (SecurityException e) {
            call.reject("That place does not let the app open the file again later. Try another, such as Google Drive or Dropbox.");
            return;
        }
        JSObject out = new JSObject();
        out.put("uri", uri.toString());
        out.put("name", nameOf(uri));
        call.resolve(out);
    }

    private String nameOf(Uri uri) {
        try (Cursor c = getContext().getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (RuntimeException ignored) { /* the name is only for show */ }
        return "TapDex.tapdexsync";
    }

    @PluginMethod public void read(PluginCall call) {
        final Uri uri = Uri.parse(call.getString("uri", ""));
        execute(() -> {
            try (InputStream in = getContext().getContentResolver().openInputStream(uri)) {
                if (in == null) { call.reject("The sync file could not be read."); return; }
                ByteArrayOutputStream all = new ByteArrayOutputStream();
                byte[] part = new byte[65536];
                for (int n; (n = in.read(part)) > 0; ) {
                    if (all.size() + n > LIMIT) { call.reject("That file is too big to be a sync file."); return; }
                    all.write(part, 0, n);
                }
                JSObject out = new JSObject();
                out.put("data", Base64.encodeToString(all.toByteArray(), Base64.NO_WRAP));
                call.resolve(out);
            } catch (FileNotFoundException e) {
                JSObject out = new JSObject();
                out.put("missing", true);
                call.resolve(out);
            } catch (Exception e) {
                call.reject("The sync file could not be read. Is the phone online?");
            }
        });
    }

    @PluginMethod public void write(PluginCall call) {
        final Uri uri = Uri.parse(call.getString("uri", ""));
        final String data = call.getString("data", "");
        execute(() -> {
            try (OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
                if (out == null) { call.reject("The sync file could not be written."); return; }
                out.write(Base64.decode(data, Base64.DEFAULT));
                call.resolve();
            } catch (Exception e) {
                call.reject("The sync file could not be written. Is the phone online?");
            }
        });
    }

    @PluginMethod public void release(PluginCall call) {
        try { getContext().getContentResolver().releasePersistableUriPermission(Uri.parse(call.getString("uri", "")), BOTH); }
        catch (RuntimeException ignored) { /* already gone */ }
        call.resolve();
    }
}
