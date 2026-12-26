package com.recontowers.tapdex;

import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.provider.ContactsContract;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import org.json.JSONObject;

/**
 * Opens the phone's own "new contact" screen with the details filled in. The person saves it (or not) there,
 * so the app never needs permission to read or write anyone's contacts.
 */
@CapacitorPlugin(name = "Contacts")
public class ContactsPlugin extends Plugin {
    @PluginMethod
    public void add(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_INSERT);
        intent.setType(ContactsContract.Contacts.CONTENT_TYPE);
        put(intent, ContactsContract.Intents.Insert.NAME, call.getString("name"));
        put(intent, ContactsContract.Intents.Insert.COMPANY, call.getString("company"));
        put(intent, ContactsContract.Intents.Insert.JOB_TITLE, call.getString("title"));
        put(intent, ContactsContract.Intents.Insert.PHONE, call.getString("phone"));
        put(intent, ContactsContract.Intents.Insert.EMAIL, call.getString("email"));
        put(intent, ContactsContract.Intents.Insert.POSTAL, call.getString("location"));
        put(intent, ContactsContract.Intents.Insert.NOTES, call.getString("note"));

        ArrayList<ContentValues> rows = new ArrayList<>();
        String website = call.getString("website");
        if (website != null && !website.isEmpty()) {
            ContentValues row = new ContentValues();
            row.put(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.Website.CONTENT_ITEM_TYPE);
            row.put(ContactsContract.CommonDataKinds.Website.URL, website);
            rows.add(row);
        }
        // Social links are websites to the phone's contacts.
        JSArray links = call.getArray("links");
        for (int i = 0; links != null && i < links.length() && i < 12; i++) {
            JSONObject link = links.optJSONObject(i);
            String url = link == null ? "" : link.optString("url");
            if (url.isEmpty()) continue;
            ContentValues row = new ContentValues();
            row.put(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.Website.CONTENT_ITEM_TYPE);
            row.put(ContactsContract.CommonDataKinds.Website.URL, url);
            rows.add(row);
        }
        String photo = call.getString("photo", "");
        if (photo != null && !photo.isEmpty() && photo.length() < 300000) {
            try {
                ContentValues row = new ContentValues();
                row.put(ContactsContract.Data.MIMETYPE, ContactsContract.CommonDataKinds.Photo.CONTENT_ITEM_TYPE);
                row.put(ContactsContract.CommonDataKinds.Photo.PHOTO, Base64.decode(photo, Base64.DEFAULT));
                rows.add(row);
            } catch (IllegalArgumentException ignored) { /* not a picture: leave it out */ }
        }
        if (!rows.isEmpty()) intent.putParcelableArrayListExtra(ContactsContract.Intents.Insert.DATA, rows);
        try {
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No contacts app on this phone.");
        }
    }

    private static void put(Intent intent, String key, String value) {
        if (value != null && !value.isEmpty()) intent.putExtra(key, value);
    }
}
