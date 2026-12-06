CREATE TABLE "activations" (
	"license_id" bigint NOT NULL,
	"device_hash" text NOT NULL,
	"device_name" text NOT NULL,
	"activated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activations_pkey" PRIMARY KEY("license_id","device_hash")
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"license_id" bigint,
	"action" text NOT NULL,
	"error_code" integer,
	"device_hash" text,
	"ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "license_shops" (
	"license_id" bigint NOT NULL,
	"shop_hash" text NOT NULL,
	"device_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "license_shops_pkey" PRIMARY KEY("license_id","shop_hash","device_hash")
);
--> statement-breakpoint
CREATE TABLE "licenses" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "licenses_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"key" text NOT NULL,
	"identity" text,
	"status" text DEFAULT 'active' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"note" text,
	"max_devices" integer DEFAULT 1 NOT NULL,
	"max_shops" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "licenses_key_key" UNIQUE("key"),
	CONSTRAINT "licenses_identity_key" UNIQUE("identity"),
	CONSTRAINT "licenses_status_check" CHECK ("licenses"."status" IN ('active', 'revoked')),
	CONSTRAINT "licenses_limits_check" CHECK ("licenses"."max_devices" >= 1 AND "licenses"."max_shops" >= 1)
);
--> statement-breakpoint
ALTER TABLE "activations" ADD CONSTRAINT "activations_license_id_fkey" FOREIGN KEY ("license_id") REFERENCES "public"."licenses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_license_id_fkey" FOREIGN KEY ("license_id") REFERENCES "public"."licenses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "license_shops" ADD CONSTRAINT "license_shops_activation_fkey" FOREIGN KEY ("license_id","device_hash") REFERENCES "public"."activations"("license_id","device_hash") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_log_license_id_created_at_idx" ON "audit_log" USING btree ("license_id","created_at" DESC NULLS LAST);