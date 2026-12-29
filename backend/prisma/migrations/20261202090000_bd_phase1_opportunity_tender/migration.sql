-- Business Development phase 1: follow-ups, opportunities, tenders, quotation versions.
-- Additive only: new tables, indexes, and company-admin permissions. Existing rows are not changed.

-- CreateTable
CREATE TABLE `document_sequences` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `kind` VARCHAR(32) NOT NULL,
    `sequence_year` INTEGER NOT NULL,
    `last_number` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `document_sequences_tenant_id_kind_sequence_year_key`(`tenant_id`, `kind`, `sequence_year`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lead_follow_ups` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `lead_id` CHAR(36) NOT NULL,
    `opportunity_id` CHAR(36) NULL,
    `follow_up_at` DATETIME(3) NOT NULL,
    `method` ENUM('CALL', 'MEETING', 'SITE_VISIT', 'EMAIL', 'WHATSAPP', 'VIDEO_CALL', 'OTHER') NOT NULL,
    `summary` TEXT NOT NULL,
    `next_action` VARCHAR(500) NULL,
    `next_follow_up_date` DATE NULL,
    `owner_user_id` CHAR(36) NOT NULL,
    `created_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `lead_follow_ups_lead_idx`(`tenant_id`, `lead_id`, `follow_up_at`),
    INDEX `lead_follow_ups_opportunity_idx`(`tenant_id`, `opportunity_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `opportunities` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `lead_id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `stage` ENUM('QUALIFICATION', 'NEEDS_ANALYSIS', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST') NOT NULL DEFAULT 'QUALIFICATION',
    `estimated_value` DECIMAL(14, 2) NULL,
    `probability` INTEGER NOT NULL DEFAULT 25,
    `expected_closure_date` DATE NULL,
    `competition` VARCHAR(1000) NULL,
    `notes` TEXT NULL,
    `loss_reason` VARCHAR(500) NULL,
    `closure_notes` TEXT NULL,
    `closed_at` DATETIME(3) NULL,
    `owner_user_id` CHAR(36) NOT NULL,
    `created_by_id` CHAR(36) NOT NULL,
    `updated_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `opportunities_tenant_stage_idx`(`tenant_id`, `stage`),
    INDEX `opportunities_tenant_lead_idx`(`tenant_id`, `lead_id`),
    INDEX `opportunities_tenant_owner_idx`(`tenant_id`, `owner_user_id`),
    UNIQUE INDEX `opportunities_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `opportunities_tenant_id_code_key`(`tenant_id`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `tenders` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `opportunity_id` CHAR(36) NOT NULL,
    `lead_id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `client_reference` VARCHAR(100) NULL,
    `received_date` DATE NOT NULL,
    `submission_due_date` DATE NULL,
    `has_interior` BOOLEAN NOT NULL DEFAULT false,
    `has_mep` BOOLEAN NOT NULL DEFAULT false,
    `has_hvac` BOOLEAN NOT NULL DEFAULT false,
    `status` ENUM('DRAFT', 'SUBMITTED', 'CLARIFICATION', 'NEGOTIATION', 'WON', 'LOST') NOT NULL DEFAULT 'DRAFT',
    `clarifications` TEXT NULL,
    `negotiation_notes` TEXT NULL,
    `exclusions` TEXT NULL,
    `validity_days` INTEGER NULL,
    `tax_notes` VARCHAR(1000) NULL,
    `loss_reason` VARCHAR(500) NULL,
    `closure_notes` TEXT NULL,
    `outcome_at` DATETIME(3) NULL,
    `outcome_by_id` CHAR(36) NULL,
    `owner_user_id` CHAR(36) NOT NULL,
    `created_by_id` CHAR(36) NOT NULL,
    `updated_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `tenders_tenant_status_idx`(`tenant_id`, `status`),
    INDEX `tenders_tenant_opportunity_idx`(`tenant_id`, `opportunity_id`),
    UNIQUE INDEX `tenders_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `tenders_tenant_id_code_key`(`tenant_id`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quotations` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `tender_id` CHAR(36) NOT NULL,
    `version_number` INTEGER NOT NULL,
    `is_final` BOOLEAN NOT NULL DEFAULT false,
    `status` ENUM('DRAFT', 'SUBMITTED') NOT NULL DEFAULT 'DRAFT',
    `quotation_date` DATE NOT NULL,
    `change_summary` TEXT NULL,
    `tax_percent` DECIMAL(5, 2) NOT NULL DEFAULT 18,
    `subtotal` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `tax_amount` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `total` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `submitted_at` DATETIME(3) NULL,
    `submitted_by_id` CHAR(36) NULL,
    `author_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `quotations_tenant_tender_idx`(`tenant_id`, `tender_id`),
    UNIQUE INDEX `quotations_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `quotations_tender_id_version_number_key`(`tender_id`, `version_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quotation_lines` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `quotation_id` CHAR(36) NOT NULL,
    `sort_order` INTEGER NOT NULL,
    `package` ENUM('INTERIOR', 'MEP', 'HVAC') NOT NULL,
    `description` VARCHAR(1000) NOT NULL,
    `uom` VARCHAR(20) NOT NULL,
    `quantity` DECIMAL(14, 3) NOT NULL,
    `rate` DECIMAL(14, 2) NOT NULL,
    `amount` DECIMAL(16, 2) NOT NULL,
    `assumptions` VARCHAR(1000) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `quotation_lines_quotation_idx`(`tenant_id`, `quotation_id`, `sort_order`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `document_sequences` ADD CONSTRAINT `document_sequences_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lead_follow_ups` ADD CONSTRAINT `lead_follow_ups_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lead_follow_ups` ADD CONSTRAINT `lead_follow_ups_lead_id_tenant_id_fkey` FOREIGN KEY (`lead_id`, `tenant_id`) REFERENCES `leads`(`id`, `tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lead_follow_ups` ADD CONSTRAINT `lead_follow_ups_opportunity_id_tenant_id_fkey` FOREIGN KEY (`opportunity_id`, `tenant_id`) REFERENCES `opportunities`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lead_follow_ups` ADD CONSTRAINT `lead_follow_ups_owner_user_id_fkey` FOREIGN KEY (`owner_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lead_follow_ups` ADD CONSTRAINT `lead_follow_ups_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `opportunities` ADD CONSTRAINT `opportunities_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `opportunities` ADD CONSTRAINT `opportunities_lead_id_tenant_id_fkey` FOREIGN KEY (`lead_id`, `tenant_id`) REFERENCES `leads`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `opportunities` ADD CONSTRAINT `opportunities_owner_user_id_fkey` FOREIGN KEY (`owner_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `opportunities` ADD CONSTRAINT `opportunities_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `opportunities` ADD CONSTRAINT `opportunities_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tenders` ADD CONSTRAINT `tenders_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tenders` ADD CONSTRAINT `tenders_opportunity_id_tenant_id_fkey` FOREIGN KEY (`opportunity_id`, `tenant_id`) REFERENCES `opportunities`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tenders` ADD CONSTRAINT `tenders_lead_id_tenant_id_fkey` FOREIGN KEY (`lead_id`, `tenant_id`) REFERENCES `leads`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tenders` ADD CONSTRAINT `tenders_owner_user_id_fkey` FOREIGN KEY (`owner_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tenders` ADD CONSTRAINT `tenders_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tenders` ADD CONSTRAINT `tenders_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tenders` ADD CONSTRAINT `tenders_outcome_by_id_fkey` FOREIGN KEY (`outcome_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quotations` ADD CONSTRAINT `quotations_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quotations` ADD CONSTRAINT `quotations_tender_id_tenant_id_fkey` FOREIGN KEY (`tender_id`, `tenant_id`) REFERENCES `tenders`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quotations` ADD CONSTRAINT `quotations_author_id_fkey` FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quotations` ADD CONSTRAINT `quotations_submitted_by_id_fkey` FOREIGN KEY (`submitted_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quotation_lines` ADD CONSTRAINT `quotation_lines_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quotation_lines` ADD CONSTRAINT `quotation_lines_quotation_id_tenant_id_fkey` FOREIGN KEY (`quotation_id`, `tenant_id`) REFERENCES `quotations`(`id`, `tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE;


-- Give every existing company admin the new permissions. Member stays unchanged.
INSERT INTO `permissions` (`id`, `tenant_id`, `code`, `name`, `description`, `status`, `is_system`, `created_at`, `updated_at`)
SELECT UUID(), t.`id`, seed.`code`, seed.`name`, NULL, 'ACTIVE', true, NOW(3), NOW(3)
FROM `tenants` t
JOIN (
    SELECT 'opportunities.read' AS `code`, 'View opportunities' AS `name`
    UNION ALL SELECT 'opportunities.manage', 'Create and update opportunities'
    UNION ALL SELECT 'tenders.read', 'View tenders and quotations'
    UNION ALL SELECT 'tenders.manage', 'Create and update tenders and quotations'
    UNION ALL SELECT 'tenders.outcome', 'Record tender WIN or LOSS'
) seed
WHERE NOT EXISTS (
    SELECT 1 FROM `permissions` existing
    WHERE existing.`tenant_id` = t.`id` AND existing.`code` = seed.`code`
);

INSERT INTO `role_permissions` (`id`, `tenant_id`, `role_id`, `permission_id`, `created_at`, `updated_at`)
SELECT UUID(), r.`tenant_id`, r.`id`, p.`id`, NOW(3), NOW(3)
FROM `roles` r
JOIN `permissions` p
    ON p.`tenant_id` = r.`tenant_id`
    AND p.`code` IN ('opportunities.read', 'opportunities.manage', 'tenders.read', 'tenders.manage', 'tenders.outcome')
WHERE r.`code` = 'company_admin'
AND NOT EXISTS (
    SELECT 1 FROM `role_permissions` existing
    WHERE existing.`role_id` = r.`id` AND existing.`permission_id` = p.`id`
);
