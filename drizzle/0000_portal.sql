CREATE TABLE shopping_lists (id TEXT PRIMARY KEY NOT NULL, customer_name TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE shopping_items (
 id TEXT PRIMARY KEY NOT NULL,
 list_id TEXT NOT NULL REFERENCES shopping_lists(id),
 name TEXT NOT NULL,
 quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 99),
 details TEXT NOT NULL DEFAULT '',
 product_url TEXT NOT NULL DEFAULT '',
 notes TEXT NOT NULL DEFAULT '',
 purchased INTEGER NOT NULL DEFAULT 0 CHECK(purchased IN (0,1)),
 removed INTEGER NOT NULL DEFAULT 0 CHECK(removed IN (0,1)),
 revision INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 purchased_at TEXT
);
--> statement-breakpoint
CREATE INDEX items_by_list ON shopping_items(list_id,removed,created_at);
--> statement-breakpoint
CREATE TABLE request_limits (key TEXT PRIMARY KEY NOT NULL,window_start INTEGER NOT NULL,hits INTEGER NOT NULL);
