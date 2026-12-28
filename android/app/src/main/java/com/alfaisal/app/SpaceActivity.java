package com.alfaisal.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.LayoutInflater;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.drawerlayout.widget.DrawerLayout;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** The correspondence space: rooms, directory, thread, composer. */
public class SpaceActivity extends AppCompatActivity {

    private static final String CHANNEL_ID = "al-faisal-mentions";
    private static final long POLL_MS = 4000;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final MessageAdapter adapter = new MessageAdapter();
    private final List<Models.Room> rooms = new ArrayList<>();

    private DrawerLayout drawer;
    private RecyclerView list;
    private EditText input;
    private EditText search;
    private LinearLayout roomsBox;
    private LinearLayout peopleBox;
    private LinearLayout agentsBox;
    private TextView title;
    private TextView subtitle;

    private String activeRoomId = "";
    private long lastSeq = 0;
    private boolean polling = false;
    private String searchTerm = "";

    private final Runnable pollTask = new Runnable() {
        @Override
        public void run() {
            if (!polling) {
                return;
            }
            fetchMessages(true);
            handler.postDelayed(this, POLL_MS);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Api.init(this);
        if (!Api.signedIn()) {
            finish();
            return;
        }
        setContentView(R.layout.activity_space);

        drawer = findViewById(R.id.drawer);
        list = findViewById(R.id.messages);
        input = findViewById(R.id.input);
        search = findViewById(R.id.search);
        roomsBox = findViewById(R.id.roomsBox);
        peopleBox = findViewById(R.id.peopleBox);
        agentsBox = findViewById(R.id.agentsBox);
        title = findViewById(R.id.roomTitle);
        subtitle = findViewById(R.id.roomSub);

        list.setLayoutManager(new LinearLayoutManager(this));
        list.setAdapter(adapter);

        findViewById(R.id.menu).setOnClickListener(v -> drawer.openDrawer(Gravity.END));
        Button send = findViewById(R.id.send);
        send.setOnClickListener(v -> sendMessage());
        input.setOnEditorActionListener((v, actionId, event) -> {
            sendMessage();
            return true;
        });

        search.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {
            }

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {
                searchTerm = s.toString().trim();
                handler.removeCallbacks(searchRunnable);
                handler.postDelayed(searchRunnable, 220);
            }

            @Override
            public void afterTextChanged(Editable s) {
            }
        });

        createChannel();
        loadRooms();
        loadDirectory();
    }

    private final Runnable searchRunnable = () -> loadDirectory();

    @Override
    protected void onResume() {
        super.onResume();
        polling = true;
        handler.post(pollTask);
        askForNotifications();
    }

    @Override
    protected void onPause() {
        super.onPause();
        polling = false;
        handler.removeCallbacks(pollTask);
    }

    /* ------------------------------------------------------------- rooms --- */

    private void loadRooms() {
        Api.get("/api/rooms", (ok, status, body) -> {
            if (!ok || body == null) {
                toast(getString(R.string.no_connection));
                return;
            }
            rooms.clear();
            JSONArray array = body.optJSONArray("rooms");
            if (array != null) {
                for (int i = 0; i < array.length(); i++) {
                    JSONObject row = array.optJSONObject(i);
                    if (row != null) {
                        rooms.add(Models.Room.from(row));
                    }
                }
            }
            renderRooms();
            if (activeRoomId.isEmpty() && !rooms.isEmpty()) {
                openRoom(rooms.get(0));
            }
        });
    }

    private void renderRooms() {
        roomsBox.removeAllViews();
        for (Models.Room room : rooms) {
            View row = LayoutInflater.from(this).inflate(R.layout.item_row, roomsBox, false);
            TextView rowTitle = row.findViewById(R.id.rowTitle);
            TextView rowSub = row.findViewById(R.id.rowSub);
            TextView rowCount = row.findViewById(R.id.rowCount);
            rowTitle.setText(room.label());
            rowSub.setText(room.kindLabel());
            rowCount.setText(String.valueOf(room.messageCount));
            if (room.id.equals(activeRoomId)) {
                row.setBackgroundResource(R.drawable.bg_row);
            }
            row.setOnClickListener(v -> {
                openRoom(room);
                drawer.closeDrawer(Gravity.END);
            });
            roomsBox.addView(row);
        }
    }

    private void openRoom(Models.Room room) {
        activeRoomId = room.id;
        lastSeq = 0;
        adapter.submit(new ArrayList<>());
        title.setText(room.label());
        subtitle.setText(room.kindLabel() + " · " + Api.userName());
        renderRooms();
        fetchMessages(false);
    }

    private void fetchMessages(boolean incremental) {
        if (activeRoomId.isEmpty()) {
            return;
        }
        String path = "/api/messages?room=" + activeRoomId + "&limit=50"
                + (incremental && lastSeq > 0 ? "&after=" + lastSeq : "");
        Api.get(path, (ok, status, body) -> {
            if (!ok || body == null) {
                if (status == 401) {
                    Api.signOut();
                    finish();
                }
                return;
            }
            JSONArray array = body.optJSONArray("messages");
            List<Models.Msg> incoming = new ArrayList<>();
            if (array != null) {
                for (int i = 0; i < array.length(); i++) {
                    JSONObject row = array.optJSONObject(i);
                    if (row != null) {
                        incoming.add(Models.Msg.from(row));
                    }
                }
            }
            if (!incremental) {
                adapter.submit(incoming);
                lastSeq = adapter.lastSeq();
                scrollToEnd();
                return;
            }
            if (incoming.isEmpty()) {
                return;
            }
            lastSeq = Math.max(lastSeq, incoming.get(incoming.size() - 1).seq);
            adapter.append(incoming);
            scrollToEnd();
            notifyMentions(incoming);
        });
    }

    private void scrollToEnd() {
        if (adapter.getItemCount() > 0) {
            list.scrollToPosition(adapter.getItemCount() - 1);
        }
    }

    /* --------------------------------------------------------- directory --- */

    private void loadDirectory() {
        String path = "/api/directory" + (searchTerm.isEmpty() ? "" : "?q=" + android.net.Uri.encode(searchTerm));
        Api.get(path, (ok, status, body) -> {
            if (!ok || body == null) {
                return;
            }
            peopleBox.removeAllViews();
            agentsBox.removeAllViews();

            JSONArray people = body.optJSONArray("people");
            if (people != null) {
                for (int i = 0; i < people.length(); i++) {
                    Models.Person person = Models.Person.from(people.optJSONObject(i));
                    if (person.isSelf) {
                        continue;
                    }
                    addDirectoryRow(peopleBox, person, false);
                }
            }
            JSONArray agents = body.optJSONArray("agents");
            if (agents != null) {
                for (int i = 0; i < agents.length(); i++) {
                    Models.Person agent = Models.Person.from(agents.optJSONObject(i));
                    addDirectoryRow(agentsBox, agent, true);
                }
            }
        });
    }

    private void addDirectoryRow(LinearLayout box, Models.Person person, boolean agent) {
        View row = LayoutInflater.from(this).inflate(R.layout.item_row, box, false);
        TextView rowTitle = row.findViewById(R.id.rowTitle);
        TextView rowSub = row.findViewById(R.id.rowSub);
        row.findViewById(R.id.rowCount).setVisibility(View.GONE);
        rowTitle.setText(person.name);
        rowSub.setText(person.subtitle());
        row.setOnClickListener(v -> openWith(person, agent));
        box.addView(row);
    }

    private void openWith(Models.Person person, boolean agent) {
        JSONObject body = new JSONObject();
        try {
            if (agent) {
                body.put("type", "agent_dm");
                body.put("agentId", person.id);
            } else {
                body.put("type", "dm");
                body.put("userId", person.id);
            }
        } catch (Exception ignored) {
            // strings only
        }
        Api.post("/api/rooms", body, (ok, status, response) -> {
            if (!ok || response == null || response.optJSONObject("room") == null) {
                toast("تعذّر فتح المحادثة");
                return;
            }
            JSONObject roomJson = response.optJSONObject("room");
            Models.Room room = new Models.Room();
            room.id = roomJson.optString("id");
            room.type = roomJson.optString("type", "dm");
            room.title = roomJson.optString("title", "");
            room.peerName = person.name;
            room.peerHandle = person.handle;
            boolean known = false;
            for (Models.Room existing : rooms) {
                if (existing.id.equals(room.id)) {
                    known = true;
                    room = existing;
                    break;
                }
            }
            if (!known) {
                rooms.add(room);
            }
            renderRooms();
            openRoom(room);
            drawer.closeDrawer(Gravity.END);
        });
    }

    /* ---------------------------------------------------------- sending --- */

    private void sendMessage() {
        String text = input.getText().toString().trim();
        if (text.isEmpty() || activeRoomId.isEmpty()) {
            return;
        }
        input.setText("");
        JSONObject body = new JSONObject();
        try {
            body.put("roomId", activeRoomId);
            body.put("body", text);
        } catch (Exception ignored) {
            // strings only
        }
        Api.post("/api/messages", body, (ok, status, response) -> {
            if (!ok || response == null) {
                toast(getString(R.string.no_connection));
                input.setText(text);
                return;
            }
            fetchMessages(true);
            for (Models.Room room : rooms) {
                if (room.id.equals(activeRoomId)) {
                    room.messageCount += 1;
                }
            }
            renderRooms();
        });
    }

    /* ------------------------------------------------------ notifications --- */

    private void createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "منشن ورسائل", NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription("تنبيه لما حد يمنشنك أو وكيل يرد");
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null) {
            manager.createNotificationChannel(channel);
        }
    }

    private void askForNotifications() {
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 42);
        }
    }

    private void notifyMentions(List<Models.Msg> incoming) {
        Set<String> mine = new HashSet<>();
        mine.add("u:" + Api.userId());
        for (Models.Msg message : incoming) {
            boolean mentioned = false;
            for (String ref : message.mentioned) {
                if (mine.contains(ref)) {
                    mentioned = true;
                }
            }
            boolean fromAgent = "agent".equals(message.authorKind);
            if (!mentioned && !fromAgent) {
                continue;
            }
            if (message.authorId != null && message.authorId.equals(Api.userId())) {
                continue;
            }
            String label = mentioned ? "منشن من " : "رسالة من ";
            NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
                    .setSmallIcon(R.drawable.ic_launcher_foreground)
                    .setContentTitle(label + message.authorName)
                    .setContentText(message.body)
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(message.body))
                    .setAutoCancel(true);
            try {
                NotificationManagerCompat.from(this).notify((int) (message.seq % Integer.MAX_VALUE), builder.build());
            } catch (SecurityException ignored) {
                // the user turned notifications off
            }
        }
    }

    private void toast(String message) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show();
    }
}
