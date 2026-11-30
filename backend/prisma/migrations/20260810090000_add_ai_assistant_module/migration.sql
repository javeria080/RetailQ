-- ==========================================================
-- RETAILQ - AI Assistant Module Migration
-- Adds assistant_messages only. Extends the AI Insights migration
-- without altering any existing table. `user_id` is a plain column
-- (no FK constraint), matching the existing sales.user_id /
-- notifications.user_id convention so the users table is untouched.
-- ==========================================================

CREATE TABLE `assistant_messages` (
    `id` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `question` TEXT NOT NULL,
    `answer` TEXT NOT NULL,
    `intent` VARCHAR(191) NOT NULL,
    `confidence` DECIMAL(4, 3) NOT NULL DEFAULT 0,
    `data` JSON NULL,
    `llm_backed` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `assistant_messages_user_id_idx`(`user_id`),
    INDEX `assistant_messages_intent_idx`(`intent`),
    INDEX `assistant_messages_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4;
