package com.alfaisal.app;

import static org.junit.Assert.assertNotNull;

import android.view.LayoutInflater;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import app.cash.paparazzi.Paparazzi;

import org.junit.Rule;
import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Paparazzi renders the real layouts off-device, so these snapshots are the
 * actual screens with sample data — not mock-ups.
 */
public class ScreensTest {

    @Rule
    public Paparazzi paparazzi = new Paparazzi();

    private Models.Attachment attachment(String name, String kind) {
        Models.Attachment file = new Models.Attachment();
        file.name = name;
        file.kind = kind;
        file.url = "https://al-faisal.vercel.app/api/files/demo";
        return file;
    }

    private Models.Msg message(String author, String kind, String body, long seq) {
        Models.Msg m = new Models.Msg();
        m.id = "m" + seq;
        m.seq = seq;
        m.authorName = author;
        m.authorKind = kind;
        m.authorId = "agent".equals(kind) ? "agent-1" : "user-1";
        m.body = body;
        m.createdAt = "2026-12-28T15:14:42.132Z";
        return m;
    }

    private View inflateRtl(int layout) {
        View view = paparazzi.inflate(layout);
        // The site is Arabic: render the snapshot right-to-left like the phone will.
        view.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        return view;
    }

    private void fillThread(View root, List<Models.Msg> messages) {
        RecyclerView list = root.findViewById(R.id.messages);
        MessageAdapter adapter = new MessageAdapter();
        list.setLayoutManager(new LinearLayoutManager(root.getContext()));
        list.setAdapter(adapter);
        adapter.submit(messages);
    }

    private void fillRooms(View root, String activeId) {
        LinearLayout box = root.findViewById(R.id.roomsBox);
        String[][] rooms = {
                {"r-public", "العامة", "للجميع", "12"},
                {"r-space", "رومي", "أنا ووكيلي", "3"},
                {"r-dm", "أحمد فيصل", "خاصة", "5"},
                {"r-agent", "وكيل أحمد فيصل", "مع وكيل", "2"},
        };
        for (String[] room : rooms) {
            View row = LayoutInflater.from(root.getContext()).inflate(R.layout.item_row, box, false);
            ((TextView) row.findViewById(R.id.rowTitle)).setText(room[1]);
            ((TextView) row.findViewById(R.id.rowSub)).setText(room[2]);
            ((TextView) row.findViewById(R.id.rowCount)).setText(room[3]);
            if (room[0].equals(activeId)) {
                row.setBackgroundResource(R.drawable.bg_row);
            }
            box.addView(row);
        }
    }

    private void fillDirectory(View root) {
        LinearLayout people = root.findViewById(R.id.peopleBox);
        LinearLayout agents = root.findViewById(R.id.agentsBox);
        String[][] folks = {
                {"أحمد فيصل", "@ahmed"},
                {"سارة عبد الله", "@sara"},
        };
        for (String[] person : folks) {
            View row = LayoutInflater.from(root.getContext()).inflate(R.layout.item_row, people, false);
            ((TextView) row.findViewById(R.id.rowTitle)).setText(person[0]);
            ((TextView) row.findViewById(R.id.rowSub)).setText(person[1]);
            row.findViewById(R.id.rowCount).setVisibility(View.GONE);
            people.addView(row);
        }
        String[][] bots = {
                {"وكيل محمد فيصل", "@owner-ai"},
                {"وكيل أحمد فيصل", "@ahmed-ai"},
        };
        for (String[] bot : bots) {
            View row = LayoutInflater.from(root.getContext()).inflate(R.layout.item_row, agents, false);
            ((TextView) row.findViewById(R.id.rowTitle)).setText(bot[0]);
            ((TextView) row.findViewById(R.id.rowSub)).setText(bot[1]);
            row.findViewById(R.id.rowCount).setVisibility(View.GONE);
            agents.addView(row);
        }
    }

    private List<Models.Msg> sampleThread() {
        List<Models.Msg> list = new ArrayList<>();
        list.add(message("محمد فيصل", "user", "صباح الخير — جلسة الغد الساعة ١٠ في المكتب.", 1));
        list.add(message("أحمد فيصل", "user", "@owner-ai راجع لي مسودة المذكرة قبل الجلسة.", 2));
        Models.Msg withFile = message("وكيل محمد فيصل", "agent", "راجعت المسودة، وفيها ملاحظتين على البند الثالث — المرفقات معاها.", 3);
        withFile.attachments.add(attachment("مذكرة-الجلسة.pdf", "pdf"));
        withFile.attachments.add(attachment("صورة-التوقيع.jpg", "image"));
        withFile.attachments.add(attachment("تسجيل-المكالمة.m4a", "audio"));
        list.add(withFile);
        list.add(message("محمد فيصل", "user", "تمام، أبعتها للعميل بعد التعديل.", 4));
        return list;
    }

    @Test
    public void loginScreen() {
        View view = inflateRtl(R.layout.activity_login);
        assertNotNull(view);
        paparazzi.snapshot(view);
    }

    @Test
    public void publicRoom() {
        View view = inflateRtl(R.layout.activity_space);
        ((TextView) view.findViewById(R.id.roomTitle)).setText("الروم العامة");
        ((TextView) view.findViewById(R.id.roomSub)).setText("روم عامة · محمد فيصل");
        fillThread(view, sampleThread());
        fillRooms(view, "r-public");
        fillDirectory(view);
        paparazzi.snapshot(view);
    }

    @Test
    public void directMessage() {
        View view = inflateRtl(R.layout.activity_space);
        ((TextView) view.findViewById(R.id.roomTitle)).setText("خاصة · أحمد فيصل");
        ((TextView) view.findViewById(R.id.roomSub)).setText("روم خاصة · محمد فيصل");
        fillThread(view, Arrays.asList(
                message("محمد فيصل", "user", "أهلاً أحمد — الملف وصل؟", 1),
                message("أحمد فيصل", "user", "وصل، هبعته للمراجعة النهاردة.", 2)));
        fillRooms(view, "r-dm");
        fillDirectory(view);
        paparazzi.snapshot(view);
    }

    @Test
    public void ownSpace() {
        View view = inflateRtl(R.layout.activity_space);
        ((TextView) view.findViewById(R.id.roomTitle)).setText("رومي");
        ((TextView) view.findViewById(R.id.roomSub)).setText("أنا ووكيلي · محمد فيصل");
        fillThread(view, Arrays.asList(
                message("محمد فيصل", "user", "@owner-ai جهّز لي ملخص الملف قبل الجلسة.", 1),
                message("وكيل محمد فيصل", "agent", "الملخص جاهز: ٣ بنود محتاجة توقيعك.", 2)));
        fillRooms(view, "r-space");
        fillDirectory(view);
        paparazzi.snapshot(view);
    }

    @Test
    public void directoryPanel() {
        View root = inflateRtl(R.layout.activity_space);
        fillRooms(root, "r-public");
        fillDirectory(root);
        // Open the drawer so the snapshot is the directory screen itself.
        androidx.drawerlayout.widget.DrawerLayout drawer = root.findViewById(R.id.drawer);
        drawer.openDrawer(android.view.Gravity.END, false);
        paparazzi.snapshot(root);
    }
}
