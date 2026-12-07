CREATE TABLE "reserve_assets" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"name" text NOT NULL,
	"ticker" text,
	"cnpj" text,
	"bank_investment_id" text,
	"quotas" numeric(18, 8),
	"manual_price" numeric,
	"manual_value" numeric,
	"manual_at" timestamp with time zone,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reserve_assets_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "reserve_places" (
	"user_id" uuid NOT NULL,
	"id" text NOT NULL,
	"name" text NOT NULL,
	"amount" numeric,
	"amount_at" timestamp with time zone,
	"bank_account_id" text,
	"bank_investment_id" text,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reserve_places_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
ALTER TABLE "investment_buckets" ADD COLUMN "asset_id" text;--> statement-breakpoint
ALTER TABLE "price_cache" ADD COLUMN "quote_date" date;--> statement-breakpoint
ALTER TABLE "reserve_assets" ADD CONSTRAINT "reserve_assets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reserve_places" ADD CONSTRAINT "reserve_places_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reserve_assets_bank_investment" ON "reserve_assets" USING btree ("user_id","bank_investment_id") WHERE "reserve_assets"."bank_investment_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "reserve_places_bank_account" ON "reserve_places" USING btree ("user_id","bank_account_id") WHERE "reserve_places"."bank_account_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "reserve_places_bank_investment" ON "reserve_places" USING btree ("user_id","bank_investment_id") WHERE "reserve_places"."bank_investment_id" is not null;