CREATE TABLE "admin_login_attempts" (
	"ip" text PRIMARY KEY NOT NULL,
	"attempts" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "admins" DROP COLUMN "failed_attempts";--> statement-breakpoint
ALTER TABLE "admins" DROP COLUMN "locked_until";