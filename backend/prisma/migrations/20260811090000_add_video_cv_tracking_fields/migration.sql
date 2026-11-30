-- ==========================================================
-- RETAILQ - CV Service Video Upload/Processing Tracking
-- Adds nullable columns to `videos` so a video that arrives via
-- POST /videos/upload (proxied to the Python cv-service) can track
-- its cv-service job id, extracted metadata, and processing
-- status/error. Manually-registered videos (sourceUrl only, no
-- upload) are unaffected - every new column is nullable.
-- ==========================================================

ALTER TABLE `videos`
    ADD COLUMN `cv_job_id` VARCHAR(191) NULL,
    ADD COLUMN `original_file_name` VARCHAR(191) NULL,
    ADD COLUMN `file_size_mb` DOUBLE NULL,
    ADD COLUMN `fps` DOUBLE NULL,
    ADD COLUMN `frame_width` INTEGER NULL,
    ADD COLUMN `frame_height` INTEGER NULL,
    ADD COLUMN `frame_count` INTEGER NULL,
    ADD COLUMN `frames_extracted` INTEGER NULL,
    ADD COLUMN `processing_stage` VARCHAR(191) NULL,
    ADD COLUMN `processing_error` TEXT NULL;

CREATE INDEX `videos_cv_job_id_idx` ON `videos`(`cv_job_id`);
