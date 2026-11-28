import {
  pgTable,
  text,
  boolean,
  timestamp,
  jsonb,
  integer,
} from "drizzle-orm/pg-core";

/** Server-side configuration vault. Secret values are AES-256-GCM encrypted. */
export const settings = pgTable("jarvis_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  encrypted: boolean("encrypted").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** Long-term memory. Never store passwords/OTPs/API secrets here. */
export const memories = pgTable("jarvis_memories", {
  id: text("id").primaryKey(),
  category: text("category").notNull().default("general"),
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const conversations = pgTable("jarvis_conversations", {
  id: text("id").primaryKey(),
  title: text("title").notNull().default("New conversation"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type ToolCallRecord = {
  name: string;
  args: Record<string, unknown>;
  ok: boolean;
  preview: string;
  durationMs: number;
};

export const messages = pgTable("jarvis_messages", {
  id: text("id").primaryKey(),
  conversationId: text("conversation_id").notNull(),
  role: text("role").notNull(), // user | assistant
  content: text("content").notNull(),
  toolCalls: jsonb("tool_calls").$type<ToolCallRecord[]>(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type TaskStep = {
  id: string;
  label: string;
  status: "pending" | "running" | "done" | "failed";
  detail?: string;
  startedAt?: string;
  finishedAt?: string;
};

export const tasks = pgTable("jarvis_tasks", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  prompt: text("prompt").notNull(),
  status: text("status").notNull().default("running"), // running | done | failed | cancelled
  steps: jsonb("steps").$type<TaskStep[]>().notNull().default([]),
  result: text("result"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const notes = pgTable("jarvis_notes", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const reminders = pgTable("jarvis_reminders", {
  id: text("id").primaryKey(),
  text: text("text").notNull(),
  remindAt: text("remind_at"),
  done: boolean("done").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** Files produced by the agent (txt/md/html/csv/pdf). Binary stored base64. */
export const documents = pgTable("jarvis_documents", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  mime: text("mime").notNull(),
  encoding: text("encoding").notNull().default("utf8"), // utf8 | base64
  content: text("content").notNull(),
  size: integer("size").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
