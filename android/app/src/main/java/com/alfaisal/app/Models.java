package com.alfaisal.app;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** Small value types mapped from the API JSON. */
public final class Models {

    private Models() {
    }

    public static class Room {
        public String id = "";
        public String type = "public";
        public String title = "";
        public String peerName = "";
        public String peerHandle = "";
        public int messageCount = 0;

        public String label() {
            switch (type) {
                case "public":
                    return "العامة";
                case "space":
                    return "رومي";
                default:
                    return peerName.isEmpty() ? title : peerName;
            }
        }

        public String kindLabel() {
            switch (type) {
                case "public":
                    return "للجميع";
                case "space":
                    return "أنا ووكيلي";
                case "dm":
                    return "خاصة";
                default:
                    return "مع وكيل";
            }
        }

        public static Room from(JSONObject o) {
            Room room = new Room();
            room.id = o.optString("id");
            room.type = o.optString("type", "public");
            room.title = o.optString("title", "");
            room.messageCount = o.optInt("messageCount", 0);
            JSONObject peer = o.optJSONObject("peer");
            if (peer != null) {
                room.peerName = peer.optString("name", "");
                room.peerHandle = peer.optString("handle", "");
            }
            return room;
        }
    }

    public static class Attachment {
        public String name = "";
        public String url = "";
        public String kind = "file";
    }

    public static class Msg {
        public String id = "";
        public long seq = 0;
        public String authorName = "";
        public String authorId = "";
        public String authorKind = "user";
        public String body = "";
        public String createdAt = "";
        public List<String> mentioned = new ArrayList<>();
        public List<Attachment> attachments = new ArrayList<>();

        public static Msg from(JSONObject o) {
            Msg m = new Msg();
            m.id = o.optString("id");
            m.seq = o.optLong("seq", 0);
            m.body = o.optString("body", "");
            m.createdAt = o.optString("createdAt", "");
            JSONObject author = o.optJSONObject("author");
            if (author != null) {
                m.authorName = author.optString("name", "");
                m.authorId = author.optString("id", "");
                m.authorKind = author.optString("kind", "user");
            }
            JSONArray files = o.optJSONArray("attachments");
            if (files != null) {
                for (int i = 0; i < files.length(); i++) {
                    JSONObject file = files.optJSONObject(i);
                    if (file == null) {
                        continue;
                    }
                    Attachment attachment = new Attachment();
                    attachment.name = file.optString("name", "ملف");
                    attachment.url = file.optString("url", "");
                    attachment.kind = file.optString("kind", "file");
                    m.attachments.add(attachment);
                }
            }
            JSONArray mentioned = o.optJSONArray("mentioned");
            if (mentioned != null) {
                for (int i = 0; i < mentioned.length(); i++) {
                    m.mentioned.add(mentioned.optString(i));
                }
            }
            return m;
        }
    }

    public static class Person {
        public String kind = "user";
        public String id = "";
        public String name = "";
        public String handle = "";
        public String email = "";
        public String ownerName = "";
        public boolean isSelf = false;
        public boolean isOwn = false;

        public String subtitle() {
            if ("agent".equals(kind)) {
                return "@" + handle + " · وكيل " + ownerName;
            }
            return "@" + handle;
        }

        public static Person from(JSONObject o) {
            Person p = new Person();
            p.kind = o.optString("kind", "user");
            p.id = o.optString("id");
            p.name = o.optString("name", "");
            p.handle = o.optString("handle", "");
            p.email = o.optString("email", "");
            p.ownerName = o.optString("ownerName", "");
            p.isSelf = o.optBoolean("isSelf", false);
            p.isOwn = o.optBoolean("isOwn", false);
            return p;
        }
    }
}
