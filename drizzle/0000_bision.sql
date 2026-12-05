CREATE TABLE workspaces (
 id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, owner_id TEXT NOT NULL,
 currency TEXT NOT NULL DEFAULT 'BDT', demo INTEGER NOT NULL DEFAULT 0,
 budget REAL, created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE memberships (
 workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 email TEXT NOT NULL, user_id TEXT, role TEXT NOT NULL,
 created_at TEXT NOT NULL, PRIMARY KEY(workspace_id,email)
);
--> statement-breakpoint
CREATE INDEX membership_user_idx ON memberships(user_id);
--> statement-breakpoint
CREATE TABLE records (
 id TEXT PRIMARY KEY NOT NULL, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 kind TEXT NOT NULL, data TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX records_workspace_kind_idx ON records(workspace_id,kind);
--> statement-breakpoint
CREATE TABLE audit (
 id TEXT PRIMARY KEY NOT NULL, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 actor TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL, created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX audit_workspace_time_idx ON audit(workspace_id,created_at);
