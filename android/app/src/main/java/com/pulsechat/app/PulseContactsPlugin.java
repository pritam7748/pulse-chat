package com.pulsechat.app;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.ContactsContract;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "PulseContacts")
public class PulseContactsPlugin extends Plugin {

    @PluginMethod
    public void pickContact(PluginCall call) {
        try {
            Intent intent = new Intent(
                Intent.ACTION_PICK,
                ContactsContract.CommonDataKinds.Phone.CONTENT_URI
            );
            startActivityForResult(call, intent, "handleContactPick");
        } catch (Exception ex) {
            call.reject("Unable to open phone contacts: " + ex.getMessage());
        }
    }

    @ActivityCallback
    private void handleContactPick(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }

        Uri contactUri = result.getData().getData();
        if (contactUri == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }

        String[] projection = new String[] {
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
            ContactsContract.CommonDataKinds.Phone.NUMBER
        };

        try (Cursor cursor = getContext().getContentResolver().query(
            contactUri,
            projection,
            null,
            null,
            null
        )) {
            if (cursor != null && cursor.moveToFirst()) {
                int nameIdx = cursor.getColumnIndex(
                    ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME
                );
                int numIdx = cursor.getColumnIndex(
                    ContactsContract.CommonDataKinds.Phone.NUMBER
                );
                String name = nameIdx >= 0 ? cursor.getString(nameIdx) : "";
                String phone = numIdx >= 0 ? cursor.getString(numIdx) : "";

                JSObject res = new JSObject();
                res.put("cancelled", false);
                res.put("name", name != null ? name.trim() : "");
                res.put("phone", phone != null ? phone.trim() : "");
                call.resolve(res);
                return;
            }
            call.reject("Selected contact has no readable phone number.");
        } catch (SecurityException sec) {
            call.reject("Contacts permission denied by system.");
        } catch (Exception ex) {
            call.reject("Failed to read contact: " + ex.getMessage());
        }
    }
}
