ALTER TABLE "deposit_invoices" ALTER COLUMN "content_base64" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_product_images" ALTER COLUMN "content_base64" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "deposit_invoices" ADD COLUMN "object_key" text;--> statement-breakpoint
ALTER TABLE "purchase_product_images" ADD COLUMN "object_key" text;