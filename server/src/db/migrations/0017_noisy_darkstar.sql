DROP INDEX "ci_installations_repo_uq";--> statement-breakpoint
ALTER TABLE "ci_installations" ADD COLUMN "slug" text NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "ci_installations_agent_repo_uq" ON "ci_installations" USING btree ("agent_id","repo_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ci_installations_repo_slug_uq" ON "ci_installations" USING btree ("repo_id","slug");