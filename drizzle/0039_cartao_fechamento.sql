ALTER TABLE "cards" ADD COLUMN "closing_day" integer;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "bill_month" text;--> statement-breakpoint
ALTER TABLE "installments" ADD COLUMN "bill_offset" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_closing_day" CHECK ("cards"."closing_day" is null or "cards"."closing_day" between 1 and 31);--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_bill_month_format" CHECK ("expenses"."bill_month" is null or "expenses"."bill_month" ~ '^[0-9]{4}-[0-9]{2}$');