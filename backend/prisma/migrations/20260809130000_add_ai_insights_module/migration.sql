-- ==========================================================
-- RETAILQ - AI Insights Module Migration
-- Adds: customer_segments, product_recommendations, fraud_alerts,
-- ml_models.
--
-- These tables are populated by the Python `ai-service`
-- (FastAPI + scikit-learn/XGBoost/Prophet) via SQLAlchemy, and read
-- by the Node backend via Prisma. Sales Forecasting, Inventory
-- Prediction and Business Insights write into the EXISTING
-- `forecasts` / `business_insights` tables instead (no new tables
-- needed for those three).
--
-- NOTE: no existing table (users, customers, products, sales, ...)
-- is modified by this migration.
-- ==========================================================

-- CreateTable: customer_segments
CREATE TABLE `customer_segments` (
    `id` VARCHAR(191) NOT NULL,
    `customer_id` VARCHAR(191) NOT NULL,
    `segment` ENUM('CHAMPIONS', 'LOYAL_CUSTOMERS', 'POTENTIAL_LOYALIST', 'NEW_CUSTOMERS', 'AT_RISK', 'CANT_LOSE', 'HIBERNATING', 'LOST') NOT NULL,
    `recency` INTEGER NOT NULL,
    `frequency` INTEGER NOT NULL,
    `monetary` DECIMAL(14, 2) NOT NULL,
    `recency_score` INTEGER NOT NULL,
    `frequency_score` INTEGER NOT NULL,
    `monetary_score` INTEGER NOT NULL,
    `cluster_id` INTEGER NULL,
    `model_version` VARCHAR(191) NULL,
    `generated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `customer_segments_customer_id_key`(`customer_id`),
    INDEX `customer_segments_segment_idx`(`segment`),
    INDEX `customer_segments_cluster_id_idx`(`cluster_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable: product_recommendations
CREATE TABLE `product_recommendations` (
    `id` VARCHAR(191) NOT NULL,
    `product_id` VARCHAR(191) NOT NULL,
    `recommended_product_id` VARCHAR(191) NOT NULL,
    `score` DECIMAL(6, 4) NOT NULL,
    `rank` INTEGER NOT NULL DEFAULT 1,
    `algorithm` VARCHAR(191) NOT NULL DEFAULT 'item_based_cf',
    `model_version` VARCHAR(191) NULL,
    `generated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `product_recommendations_product_id_recommended_product_id_key`(`product_id`, `recommended_product_id`),
    INDEX `product_recommendations_product_id_rank_idx`(`product_id`, `rank`),
    INDEX `product_recommendations_recommended_product_id_idx`(`recommended_product_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable: fraud_alerts
CREATE TABLE `fraud_alerts` (
    `id` VARCHAR(191) NOT NULL,
    `sale_id` VARCHAR(191) NOT NULL,
    `risk_score` DECIMAL(5, 2) NOT NULL,
    `risk_level` ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL') NOT NULL,
    `reasons` JSON NULL,
    `is_reviewed` BOOLEAN NOT NULL DEFAULT false,
    `reviewed_by_id` VARCHAR(191) NULL,
    `reviewed_at` DATETIME(3) NULL,
    `model_version` VARCHAR(191) NULL,
    `detected_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `fraud_alerts_sale_id_key`(`sale_id`),
    INDEX `fraud_alerts_risk_level_idx`(`risk_level`),
    INDEX `fraud_alerts_is_reviewed_idx`(`is_reviewed`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- CreateTable: ml_models
CREATE TABLE `ml_models` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `version` VARCHAR(191) NOT NULL,
    `status` ENUM('TRAINING', 'READY', 'FAILED', 'STALE') NOT NULL DEFAULT 'TRAINING',
    `metrics` JSON NULL,
    `params_json` JSON NULL,
    `training_rows` INTEGER NULL,
    `error_message` TEXT NULL,
    `trained_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ml_models_name_version_key`(`name`, `version`),
    INDEX `ml_models_name_status_idx`(`name`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- AddForeignKey
ALTER TABLE `customer_segments` ADD CONSTRAINT `customer_segments_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_recommendations` ADD CONSTRAINT `product_recommendations_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_recommendations` ADD CONSTRAINT `product_recommendations_recommended_product_id_fkey` FOREIGN KEY (`recommended_product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `fraud_alerts` ADD CONSTRAINT `fraud_alerts_sale_id_fkey` FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `fraud_alerts` ADD CONSTRAINT `fraud_alerts_reviewed_by_id_fkey` FOREIGN KEY (`reviewed_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
