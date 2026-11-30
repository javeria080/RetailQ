-- ==========================================================
-- RETAILQ - Sales Import Center Migration
-- Adds import_logs table only. Extends the Core Retail
-- Management migration without altering any existing table.
-- ==========================================================

CREATE TABLE `import_logs` (
    `id` VARCHAR(191) NOT NULL,
    `type` ENUM('PRODUCTS', 'CUSTOMERS', 'INVENTORY', 'SALES') NOT NULL,
    `format` ENUM('CSV', 'EXCEL') NOT NULL,
    `status` ENUM('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'ROLLED_BACK') NOT NULL DEFAULT 'PENDING',
    `file_name` VARCHAR(191) NOT NULL,
    `total_rows` INTEGER NOT NULL DEFAULT 0,
    `processed_rows` INTEGER NOT NULL DEFAULT 0,
    `imported_rows` INTEGER NOT NULL DEFAULT 0,
    `skipped_rows` INTEGER NOT NULL DEFAULT 0,
    `failed_rows` INTEGER NOT NULL DEFAULT 0,
    `error_log` JSON NULL,
    `created_record_ids` JSON NULL,
    `imported_by_id` VARCHAR(191) NOT NULL,
    `started_at` DATETIME(3) NULL,
    `completed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `import_logs_type_idx`(`type`),
    INDEX `import_logs_status_idx`(`status`),
    INDEX `import_logs_imported_by_id_idx`(`imported_by_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;

-- No foreign key to `users` here by design (see schema.prisma header
-- note) — mirrors the existing `sales.user_id` plain-FK convention so
-- the users table/migration history stays untouched.
