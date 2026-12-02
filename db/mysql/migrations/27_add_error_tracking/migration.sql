-- CreateTable
CREATE TABLE `error_issue` (
    `issue_id` VARCHAR(36) NOT NULL,
    `website_id` VARCHAR(36) NOT NULL,
    `fingerprint` VARCHAR(64) NOT NULL,
    `grouping_version` INTEGER NOT NULL DEFAULT 1,
    `title` VARCHAR(2200) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'unresolved',
    `resolved_at` DATETIME(6) NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `error_issue_website_id_status_idx`(`website_id`, `status`),
    UNIQUE INDEX `error_issue_website_id_grouping_version_fingerprint_key`(`website_id`, `grouping_version`, `fingerprint`),
    PRIMARY KEY (`issue_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `error_event` (
    `website_id` VARCHAR(36) NOT NULL,
    `event_id` VARCHAR(36) NOT NULL,
    `issue_id` VARCHAR(36) NOT NULL,
    `session_id` VARCHAR(36) NOT NULL,
    `visit_id` VARCHAR(36) NOT NULL,
    `created_at` DATETIME(6) NOT NULL,
    `received_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `name` VARCHAR(200) NOT NULL,
    `message` VARCHAR(2000) NOT NULL,
    `stack` TEXT NOT NULL,
    `frames` JSON NOT NULL,
    `tags` JSON NOT NULL,
    `handled` BOOLEAN NOT NULL,
    `url_path` VARCHAR(500) NOT NULL,
    `release` VARCHAR(100) NOT NULL,
    `environment` VARCHAR(50) NOT NULL,
    `browser` VARCHAR(50) NOT NULL,
    `os` VARCHAR(50) NOT NULL,
    `device` VARCHAR(50) NOT NULL,

    INDEX `error_event_website_id_created_at_idx`(`website_id`, `created_at`),
    INDEX `error_event_website_id_issue_id_created_at_idx`(`website_id`, `issue_id`, `created_at`),
    PRIMARY KEY (`website_id`, `event_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `error_rate_limit` (
    `website_id` VARCHAR(36) NOT NULL,
    `bucket` DATETIME(6) NOT NULL,
    `count` INTEGER NOT NULL,

    PRIMARY KEY (`website_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

