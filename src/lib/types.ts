export type User = {
  id: string;
  email: string;
  name: string;
  role: "owner" | "member";
  status: "active" | "removed";
  notif: boolean;
  createdAt: string;
};

export type Room = {
  id: string;
  kind: "public" | "private";
  ownerId: string | null;
  title: string;
  createdAt: string;
};

export type ApiKey = {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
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
  author: { name: string; kind: "user" | "agent" };
  body: string;
  replyTo: string | null;
  mentioned: string[];
  createdAt: string;
  attachments: Attachment[];
};
