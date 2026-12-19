CREATE TABLE "announcement_reads" (
	"announcement_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "announcement_reads_announcement_id_employee_id_pk" PRIMARY KEY("announcement_id","employee_id")
);
--> statement-breakpoint
CREATE TABLE "announcements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"author_id" uuid NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"published_at" timestamp with time zone,
	"edited_at" timestamp with time zone,
	"pinned_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "announcements_title_length_check" CHECK (char_length("announcements"."title") BETWEEN 1 AND 120),
	CONSTRAINT "announcements_body_length_check" CHECK (char_length("announcements"."body") BETWEEN 1 AND 10000),
	CONSTRAINT "announcements_pinned_published_check" CHECK ("announcements"."pinned_at" IS NULL OR "announcements"."published_at" IS NOT NULL),
	CONSTRAINT "announcements_edited_published_check" CHECK ("announcements"."edited_at" IS NULL OR "announcements"."published_at" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "announcement_reads" ADD CONSTRAINT "announcement_reads_announcement_id_announcements_id_fk" FOREIGN KEY ("announcement_id") REFERENCES "public"."announcements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcement_reads" ADD CONSTRAINT "announcement_reads_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_author_id_employees_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "announcement_reads_employee_idx" ON "announcement_reads" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "announcements_feed_idx" ON "announcements" USING btree ("published_at" DESC NULLS FIRST,"id" DESC NULLS FIRST) WHERE "announcements"."published_at" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "announcements_pinned_idx" ON "announcements" USING btree ("pinned_at" DESC NULLS FIRST) WHERE "announcements"."pinned_at" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "announcements_drafts_idx" ON "announcements" USING btree ("author_id","updated_at" DESC NULLS FIRST) WHERE "announcements"."published_at" IS NULL;