CREATE TABLE "change_goals" (
	"change_id" text NOT NULL,
	"goal_id" text NOT NULL,
	CONSTRAINT "change_goals_change_id_goal_id_pk" PRIMARY KEY("change_id","goal_id")
);
--> statement-breakpoint
CREATE TABLE "change_moments" (
	"change_id" text NOT NULL,
	"moment_id" text NOT NULL,
	CONSTRAINT "change_moments_change_id_moment_id_pk" PRIMARY KEY("change_id","moment_id")
);
--> statement-breakpoint
CREATE TABLE "changes" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text DEFAULT 'me' NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"month" text NOT NULL,
	"date" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "next_steps" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text DEFAULT 'me' NOT NULL,
	"goal_id" text NOT NULL,
	"title" text NOT NULL,
	"estimated_time" text,
	"month" text NOT NULL,
	"week_number" integer NOT NULL,
	"scheduled_date" text,
	"done" boolean DEFAULT false NOT NULL,
	"completed_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"ai_context" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "monthly_target" text;--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "kepon_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "moments" ADD COLUMN "next_step_id" text;--> statement-breakpoint
ALTER TABLE "change_goals" ADD CONSTRAINT "change_goals_change_id_changes_id_fk" FOREIGN KEY ("change_id") REFERENCES "public"."changes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "change_goals" ADD CONSTRAINT "change_goals_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "change_moments" ADD CONSTRAINT "change_moments_change_id_changes_id_fk" FOREIGN KEY ("change_id") REFERENCES "public"."changes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "change_moments" ADD CONSTRAINT "change_moments_moment_id_moments_id_fk" FOREIGN KEY ("moment_id") REFERENCES "public"."moments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "changes" ADD CONSTRAINT "changes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "next_steps" ADD CONSTRAINT "next_steps_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "next_steps" ADD CONSTRAINT "next_steps_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_change_goals_change" ON "change_goals" USING btree ("change_id");--> statement-breakpoint
CREATE INDEX "idx_change_goals_goal" ON "change_goals" USING btree ("goal_id");--> statement-breakpoint
CREATE INDEX "idx_change_moments_change" ON "change_moments" USING btree ("change_id");--> statement-breakpoint
CREATE INDEX "idx_change_moments_moment" ON "change_moments" USING btree ("moment_id");--> statement-breakpoint
CREATE INDEX "idx_changes_user_month" ON "changes" USING btree ("user_id","month");--> statement-breakpoint
CREATE INDEX "idx_changes_date" ON "changes" USING btree ("date");--> statement-breakpoint
CREATE INDEX "idx_next_steps_user_month" ON "next_steps" USING btree ("user_id","month");--> statement-breakpoint
CREATE INDEX "idx_next_steps_user_month_week" ON "next_steps" USING btree ("user_id","month","week_number");--> statement-breakpoint
CREATE INDEX "idx_next_steps_goal" ON "next_steps" USING btree ("goal_id");