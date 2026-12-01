-- Additive migration: Report file metadata + CameraSource configs + Video source metadata
-- Safe for existing data: all altered columns are nullable or have safe defaults.

ALTER TABLE `reports`
  ADD COLUMN `file_source` VARCHAR(191) NULL,
  ADD COLUMN `original_file_name` VARCHAR(191) NULL,
  ADD COLUMN `file_mime_type` VARCHAR(191) NULL,
  ADD COLUMN `file_size_bytes` INTEGER NULL;

ALTER TABLE `videos`
  ADD COLUMN `source_type` VARCHAR(191) NOT NULL DEFAULT 'UPLOAD',
  ADD COLUMN `camera_id` VARCHAR(191) NULL;

CREATE INDEX `videos_camera_id_idx` ON `videos`(`camera_id`);

CREATE TABLE `cameras` (
  `id` VARCHAR(191) NOT NULL,
  `name` VARCHAR(191) NOT NULL,
  `source_type` VARCHAR(191) NOT NULL DEFAULT 'RTSP',
  `stream_url` VARCHAR(512) NOT NULL,
  `camera_location` VARCHAR(191) NULL,
  `username` VARCHAR(191) NULL,
  `password_encrypted` TEXT NULL,
  `frame_skip` INTEGER NOT NULL DEFAULT 5,
  `store_raw_video` BOOLEAN NOT NULL DEFAULT false,
  `zones_config` JSON NULL,
  `line_config` JSON NULL,
  `is_active` BOOLEAN NOT NULL DEFAULT true,
  `last_tested_at` DATETIME(3) NULL,
  `last_test_status` VARCHAR(191) NULL,
  `last_test_message` TEXT NULL,
  `created_by_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,

  INDEX `cameras_is_active_idx`(`is_active`),
  INDEX `cameras_source_type_idx`(`source_type`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
