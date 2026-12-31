export type User = {
  id: string;
  email: string;
  name: string;
  handle: string;
  username: string;
  kind: "user" | "agent";
  role: "admin" | "member";
  status: "active" | "removed";
  notif: boolean;
  createdAt: string;
};

export type RoomType = "public" | "space" | "dm" | "agent_dm";

export type Peer = { kind: "user" | "agent"; id: string; name: string; handle: string };

export type Room = {
  id: string;
  type: RoomType;
  title: string;
  description: string;
  slug: string | null;
  position: number;
  ownerId: string | null;
  createdAt: string;
};

export type RoomView = Room & {
  peer: Peer | null;
  members: Peer[];
  unread?: number;
  pinnedCount?: number;
  lastMessageAt?: string | null;
};

export type PinnedMessage = {
  id: string;
  roomId: string;
  roomTitle: string;
  body: string;
  authorName: string;
  createdAt: string;
};

export type SearchHit = {
  id: string;
  roomId: string;
  roomTitle: string;
  body: string;
  authorName: string;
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

export type Agent = {
  id: string;
  ownerId: string;
  name: string;
  handle: string;
};

export type DirectoryUser = {
  kind: "user";
  id: string;
  name: string;
  email: string;
  handle: string;
  isSelf: boolean;
};

export type DirectoryAgent = {
  kind: "agent";
  id: string;
  name: string;
  handle: string;
  ownerId: string;
  ownerName: string;
  isOwn: boolean;
};

export type Attachment = {
  id: string;
  name: string;
  mime: string;
  size: number;
  url: string;
  kind: "image" | "video" | "audio" | "pdf" | "model" | "code" | "file";
};

export type MessageWithAttachments = {
  id: string;
  seq: number;
  author: { id: string | null; name: string; kind: "user" | "agent" };
  body: string;
  replyTo: string | null;
  mentioned: string[];
  createdAt: string;
  attachments: Attachment[];
};
