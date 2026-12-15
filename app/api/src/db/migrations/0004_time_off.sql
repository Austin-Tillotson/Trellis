-- Hand-written (Drizzle can't express it): btree_gist lets the exclusion constraint below compare
-- uuid with =. A standard, trusted extension, available locally and on Neon's free plan.
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint
CREATE TYPE "public"."leave_status" AS ENUM('PENDING', 'APPROVED', 'DENIED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."leave_type" AS ENUM('VACATION', 'SICK', 'PERSONAL');--> statement-breakpoint
CREATE TABLE "holidays" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"date" date NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "holidays_date_unique" UNIQUE("date")
);
--> statement-breakpoint
CREATE TABLE "leave_allowances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"leave_type" "leave_type" NOT NULL,
	"year" smallint NOT NULL,
	"allowance_half_days" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "leave_allowances_employee_type_year_key" UNIQUE("employee_id","leave_type","year"),
	CONSTRAINT "leave_allowances_allowance_check" CHECK ("leave_allowances"."allowance_half_days" >= 0)
);
--> statement-breakpoint
CREATE TABLE "leave_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"leave_type" "leave_type" NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"starts_midday" boolean DEFAULT false NOT NULL,
	"ends_midday" boolean DEFAULT false NOT NULL,
	"half_days" integer NOT NULL,
	"note" text,
	"status" "leave_status" DEFAULT 'PENDING' NOT NULL,
	"approver_id" uuid,
	"decided_by_id" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "leave_requests_half_days_check" CHECK ("leave_requests"."half_days" > 0),
	CONSTRAINT "leave_requests_dates_check" CHECK ("leave_requests"."end_date" >= "leave_requests"."start_date"),
	CONSTRAINT "leave_requests_midday_check" CHECK (NOT ("leave_requests"."start_date" = "leave_requests"."end_date" AND "leave_requests"."starts_midday" AND "leave_requests"."ends_midday")),
	CONSTRAINT "leave_requests_decider_check" CHECK (("leave_requests"."decided_at" IS NULL) = ("leave_requests"."decided_by_id" IS NULL)),
	CONSTRAINT "leave_requests_decision_check" CHECK (("leave_requests"."status" IN ('APPROVED', 'DENIED')) = ("leave_requests"."decided_at" IS NOT NULL AND "leave_requests"."decided_by_id" IS NOT NULL)),
	CONSTRAINT "leave_requests_cancelled_check" CHECK (("leave_requests"."status" = 'CANCELLED') = ("leave_requests"."cancelled_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "leave_allowances" ADD CONSTRAINT "leave_allowances_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_approver_id_employees_id_fk" FOREIGN KEY ("approver_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_decided_by_id_employees_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "leave_requests_employee_start_idx" ON "leave_requests" USING btree ("employee_id","start_date");--> statement-breakpoint
CREATE INDEX "leave_requests_approver_pending_idx" ON "leave_requests" USING btree ("approver_id") WHERE "leave_requests"."status" = 'PENDING';--> statement-breakpoint
-- Hand-written (Drizzle can't express these, and drizzle-kit leaves them alone in later
-- migrations because they aren't in the schema snapshot).
-- No employee may have two PENDING or APPROVED requests whose dates overlap. Holds even when two
-- submissions race; the API checks first so it can give a friendlier message. Overlap is by whole
-- day: a morning-only and an afternoon-only request on the same day overlap (book one full day).
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_no_overlap" EXCLUDE USING gist (
	"employee_id" WITH =,
	daterange("start_date", "end_date", '[]') WITH &&
) WHERE ("status" IN ('PENDING', 'APPROVED'));--> statement-breakpoint
-- "Who's out between X and Y": approved requests whose date range overlaps a range.
CREATE INDEX "leave_requests_dates_idx" ON "leave_requests" USING gist (daterange("start_date", "end_date", '[]')) WHERE "status" = 'APPROVED';
