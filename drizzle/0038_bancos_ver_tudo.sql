CREATE TABLE "bank_bills" (
	"user_id" uuid NOT NULL,
	"bill_id" text NOT NULL,
	"account_id" text NOT NULL,
	"due_date" date NOT NULL,
	"total_amount" numeric,
	"minimum_payment" numeric,
	"currency" text,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_bills_user_id_bill_id_pk" PRIMARY KEY("user_id","bill_id")
);
--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD COLUMN "details" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "bank_investments" ADD COLUMN "details" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "bank_bills" ADD CONSTRAINT "bank_bills_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_bills" ADD CONSTRAINT "bank_bills_user_id_account_id_bank_accounts_user_id_account_id_fk" FOREIGN KEY ("user_id","account_id") REFERENCES "public"."bank_accounts"("user_id","account_id") ON DELETE cascade ON UPDATE no action;