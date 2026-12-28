package com.alfaisal.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

import java.io.IOException;
import java.util.concurrent.TimeUnit;

import okhttp3.Call;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

/**
 * Thin client over the AL-Faisal web API. It speaks the same endpoints the site
 * uses (cookie session, JSON), so one account works on the web and here.
 */
public final class Api {

    public static final MediaType JSON_TYPE = MediaType.get("application/json; charset=utf-8");
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    private static OkHttpClient client;
    private static SharedPreferences prefs;

    public interface Cb {
        void onResult(boolean ok, int status, JSONObject body);
    }

    private Api() {
    }

    public static void init(Context context) {
        if (client != null) {
            return;
        }
        prefs = context.getApplicationContext().getSharedPreferences("al-faisal", Context.MODE_PRIVATE);
        client = new OkHttpClient.Builder()
                .connectTimeout(20, TimeUnit.SECONDS)
                .readTimeout(30, TimeUnit.SECONDS)
                .writeTimeout(30, TimeUnit.SECONDS)
                .build();
    }

    public static String base() {
        return BuildConfig.API_BASE;
    }

    public static boolean signedIn() {
        return session() != null;
    }

    public static String session() {
        return prefs == null ? null : prefs.getString("session", null);
    }

    public static String userId() {
        return prefs == null ? "" : prefs.getString("uid", "");
    }

    public static String userName() {
        return prefs == null ? "" : prefs.getString("name", "");
    }

    public static String userHandle() {
        return prefs == null ? "" : prefs.getString("handle", "");
    }

    public static void saveUser(JSONObject user) {
        if (user == null) {
            return;
        }
        prefs.edit()
                .putString("uid", user.optString("id", ""))
                .putString("name", user.optString("name", ""))
                .putString("handle", user.optString("handle", ""))
                .apply();
    }

    public static void signOut() {
        prefs.edit().remove("session").remove("uid").remove("name").remove("handle").apply();
    }

    public static void get(String path, Cb cb) {
        send("GET", path, null, cb);
    }

    public static void post(String path, JSONObject body, Cb cb) {
        send("POST", path, body, cb);
    }

    private static void send(String method, String path, JSONObject body, final Cb cb) {
        Request.Builder builder = new Request.Builder().url(base() + path);
        String cookie = session();
        if (cookie != null) {
            builder.header("Cookie", "af_session=" + cookie);
        }
        if ("POST".equals(method)) {
            String payload = body == null ? "{}" : body.toString();
            builder.post(RequestBody.create(payload, JSON_TYPE));
        } else {
            builder.get();
        }
        client.newCall(builder.build()).enqueue(new okhttp3.Callback() {
            @Override
            public void onFailure(Call call, IOException e) {
                MAIN.post(() -> cb.onResult(false, 0, null));
            }

            @Override
            public void onResponse(Call call, Response response) {
                String setCookie = response.header("Set-Cookie");
                if (setCookie != null && setCookie.contains("af_session=")) {
                    String value = setCookie.split("af_session=")[1].split(";")[0];
                    prefs.edit().putString("session", value).apply();
                }
                final boolean ok = response.isSuccessful();
                final int status = response.code();
                String text = "";
                try {
                    if (response.body() != null) {
                        text = response.body().string();
                    }
                } catch (IOException ignored) {
                    // an empty body is fine
                }
                JSONObject parsed = null;
                try {
                    parsed = new JSONObject(text);
                } catch (Exception ignored) {
                    // not JSON
                }
                final JSONObject result = parsed;
                MAIN.post(() -> cb.onResult(ok, status, result));
            }
        });
    }
}
