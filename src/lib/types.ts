export type Room = {
  id: string;
  slug: string;
  title: string;
  createdBy: string;
  createdAt: string;
};

export type Member = {
  id: string;
  email: string;
  name: string;
  role: "owner" | "member";
  joinedAt: string;
  removedAt: string | null;
};

export type Attachment = {
  id: string;
  name: string;
  mime: string;
  size: number;
  url: string;
  kind: "image" | "video" | "audio" | "pdf" | "file";
};

export type MessageWithAttachments = {
  id: string;
  seq: number;
  author: { email: string; name: string; kind: "user" | "muse" | "instinct" };
  body: string;
  replyTo: string | null;
  mentioned: string[];
  createdAt: string;
  attachments: Attachment[];
  instinctStatus: string | null;
  instinctError: string | null;
};
