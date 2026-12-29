package com.alfaisal.app;

import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.text.Spannable;
import android.text.SpannableString;
import android.text.style.ForegroundColorSpan;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** One message per row, with @handles tinted the way the site tints them. */
public class MessageAdapter extends RecyclerView.Adapter<MessageAdapter.Holder> {

    private static final Pattern MENTION = Pattern.compile("@[a-zA-Z0-9._-]{2,40}");
    private final List<Models.Msg> items = new ArrayList<>();

    public void submit(List<Models.Msg> messages) {
        items.clear();
        if (messages != null) {
            items.addAll(messages);
        }
        notifyDataSetChanged();
    }

    public void append(List<Models.Msg> more) {
        if (more == null || more.isEmpty()) {
            return;
        }
        int start = items.size();
        items.addAll(more);
        notifyItemRangeInserted(start, more.size());
    }

    public int size() {
        return items.size();
    }

    public long lastSeq() {
        return items.isEmpty() ? 0 : items.get(items.size() - 1).seq;
    }

    @NonNull
    @Override
    public Holder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View view = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_message, parent, false);
        return new Holder(view);
    }

    @Override
    public void onBindViewHolder(@NonNull Holder holder, int position) {
        Models.Msg message = items.get(position);
        holder.author.setText(message.authorName);
        holder.time.setText(shortTime(message.createdAt));
        holder.badge.setText("agent".equals(message.authorKind) ? "وكيل" : "");
        holder.body.setText(withMentions(message.body));

        // Attachments arrive as short-lived signed links; opening one hands the
        // URL to the browser, which is where the signature is checked.
        if (message.attachments.isEmpty()) {
            holder.attachments.setVisibility(View.GONE);
            holder.attachments.setOnClickListener(null);
        } else {
            StringBuilder names = new StringBuilder();
            for (Models.Attachment attachment : message.attachments) {
                if (names.length() > 0) {
                    names.append("\n");
                }
                // Isolate the file name so the Latin extension stays attached to it
                // instead of jumping to the other end of the line.
                names.append("مرفق: \u2066").append(attachment.name).append("\u2069");
            }
            holder.attachments.setText(names.toString());
            holder.attachments.setVisibility(View.VISIBLE);
            final String url = message.attachments.get(0).url;
            holder.attachments.setOnClickListener(v -> {
                if (url == null || url.isEmpty()) {
                    return;
                }
                try {
                    v.getContext().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (Exception ignored) {
                    // no browser installed
                }
            });
        }
    }

    @Override
    public int getItemCount() {
        return items.size();
    }

    private static Spannable withMentions(String body) {
        SpannableString span = new SpannableString(body == null ? "" : body);
        Matcher matcher = MENTION.matcher(span);
        while (matcher.find()) {
            span.setSpan(new ForegroundColorSpan(Color.parseColor("#D8BF94")),
                    matcher.start(), matcher.end(), Spannable.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        return span;
    }

    private static String shortTime(String iso) {
        if (iso == null || iso.length() < 16) {
            return "";
        }
        // 2026-12-28T15:14:42.132Z -> 15:14
        String time = iso.substring(11, 16);
        return time;
    }

    static class Holder extends RecyclerView.ViewHolder {
        final TextView author;
        final TextView time;
        final TextView badge;
        final TextView body;
        final TextView attachments;

        Holder(@NonNull View itemView) {
            super(itemView);
            author = itemView.findViewById(R.id.author);
            time = itemView.findViewById(R.id.time);
            badge = itemView.findViewById(R.id.badge);
            body = itemView.findViewById(R.id.body);
            attachments = itemView.findViewById(R.id.attachments);
        }
    }
}
