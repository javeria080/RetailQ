-- ==========================================================
-- RETAILQ - Add sale_date to sales (Sales Import Center)
-- Additive column only. Preserves the real transaction date for
-- sales imported from external retail software, distinct from
-- created_at (the row's DB insertion time). Existing rows are
-- backfilled from created_at so no data is lost.
-- ==========================================================

ALTER TABLE `sales` ADD COLUMN `sale_date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3);

UPDATE `sales` SET `sale_date` = `created_at`;

CREATE INDEX `sales_sale_date_idx` ON `sales`(`sale_date`);
