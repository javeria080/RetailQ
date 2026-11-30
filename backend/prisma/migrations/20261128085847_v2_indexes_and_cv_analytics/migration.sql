-- DropForeignKey
ALTER TABLE `customer_segments` DROP FOREIGN KEY `customer_segments_customer_id_fkey`;

-- DropForeignKey
ALTER TABLE `notifications` DROP FOREIGN KEY `notifications_user_id_fkey`;

-- DropForeignKey
ALTER TABLE `product_recommendations` DROP FOREIGN KEY `product_recommendations_product_id_fkey`;

-- DropForeignKey
ALTER TABLE `product_recommendations` DROP FOREIGN KEY `product_recommendations_recommended_product_id_fkey`;

-- DropForeignKey
ALTER TABLE `reports` DROP FOREIGN KEY `reports_generated_by_fkey`;

-- DropForeignKey
ALTER TABLE `sales` DROP FOREIGN KEY `sales_user_id_fkey`;

-- DropForeignKey
ALTER TABLE `sales_anomalies` DROP FOREIGN KEY `sales_anomalies_reviewed_by_id_fkey`;

-- DropForeignKey
ALTER TABLE `sales_anomalies` DROP FOREIGN KEY `sales_anomalies_sale_id_fkey`;

-- AlterTable
ALTER TABLE `tracking_analytics` ADD COLUMN `dwell_seconds` DOUBLE NULL,
    ADD COLUMN `zones_visited` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `videos` ADD COLUMN `heatmap_grid` JSON NULL,
    ADD COLUMN `most_active_zone` VARCHAR(191) NULL,
    ADD COLUMN `peak_traffic_window` VARCHAR(191) NULL,
    ADD COLUMN `progress` INTEGER NULL,
    ADD COLUMN `traffic_level` VARCHAR(191) NULL,
    ADD COLUMN `zones_config` JSON NULL;

-- CreateIndex
CREATE INDEX `business_insights_generated_at_idx` ON `business_insights`(`generated_at`);

-- CreateIndex
CREATE INDEX `business_insights_type_generated_at_idx` ON `business_insights`(`type`, `generated_at`);

-- CreateIndex
CREATE INDEX `categories_name_idx` ON `categories`(`name`);

-- CreateIndex
CREATE INDEX `forecasts_type_period_start_idx` ON `forecasts`(`type`, `period_start`);

-- CreateIndex
CREATE INDEX `password_reset_tokens_expires_at_idx` ON `password_reset_tokens`(`expires_at`);

-- CreateIndex
CREATE INDEX `refresh_tokens_expires_at_idx` ON `refresh_tokens`(`expires_at`);

-- CreateIndex
CREATE INDEX `sales_status_sale_date_idx` ON `sales`(`status`, `sale_date`);

-- CreateIndex
CREATE INDEX `sales_user_id_status_sale_date_idx` ON `sales`(`user_id`, `status`, `sale_date`);

-- CreateIndex
CREATE INDEX `suppliers_name_idx` ON `suppliers`(`name`);
