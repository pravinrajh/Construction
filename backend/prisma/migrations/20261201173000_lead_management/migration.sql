-- Lead Management. Additive only: new tables, indexes, and company-admin permissions.
-- Existing rows are not updated or deleted.

CREATE TABLE `lead_sequences` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `sequence_year` INTEGER NOT NULL,
    `last_number` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `lead_sequences_tenant_id_sequence_year_key`(`tenant_id`, `sequence_year`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `leads` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `source` ENUM('WEBSITE', 'REFERRAL', 'COLD_CALL', 'EMAIL', 'EXHIBITION', 'EXISTING_CLIENT', 'TENDER', 'OTHER') NOT NULL,
    `lead_date` DATE NOT NULL,
    `owner_user_id` CHAR(36) NOT NULL,
    `status` ENUM('NEW', 'ASSIGNED', 'CONTACTED', 'QUALIFIED', 'UNQUALIFIED', 'ON_HOLD', 'CONVERTED', 'WON', 'LOST') NOT NULL DEFAULT 'NEW',
    `company_name` VARCHAR(200) NOT NULL,
    `company_name_key` VARCHAR(200) NOT NULL,
    `contact_person` VARCHAR(150) NOT NULL,
    `designation` VARCHAR(150) NULL,
    `email` VARCHAR(255) NULL,
    `email_key` VARCHAR(255) NULL,
    `mobile` VARCHAR(30) NULL,
    `mobile_key` VARCHAR(20) NULL,
    `alternate_number` VARCHAR(30) NULL,
    `project_name` VARCHAR(200) NOT NULL,
    `project_name_key` VARCHAR(200) NOT NULL,
    `project_location` VARCHAR(200) NULL,
    `city` VARCHAR(100) NULL,
    `state` VARCHAR(100) NULL,
    `project_type` ENUM('COMMERCIAL', 'RESIDENTIAL', 'INDUSTRIAL', 'HEALTHCARE', 'HOSPITALITY', 'INSTITUTIONAL', 'OTHER') NOT NULL,
    `interior_scope` VARCHAR(500) NULL,
    `mep_scope` VARCHAR(500) NULL,
    `hvac_scope` VARCHAR(500) NULL,
    `expected_value` DECIMAL(14, 2) NULL,
    `scope_description` TEXT NULL,
    `expected_closure_date` DATE NULL,
    `next_follow_up_date` DATE NULL,
    `remarks` TEXT NULL,
    `archived_at` DATETIME(3) NULL,
    `archived_by_id` CHAR(36) NULL,
    `created_by_id` CHAR(36) NOT NULL,
    `updated_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `leads_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `leads_tenant_id_code_key`(`tenant_id`, `code`),
    INDEX `leads_tenant_status_archived_idx`(`tenant_id`, `status`, `archived_at`),
    INDEX `leads_tenant_owner_idx`(`tenant_id`, `owner_user_id`),
    INDEX `leads_tenant_lead_date_idx`(`tenant_id`, `lead_date`),
    INDEX `leads_tenant_follow_up_idx`(`tenant_id`, `next_follow_up_date`),
    INDEX `leads_tenant_company_key_idx`(`tenant_id`, `company_name_key`),
    INDEX `leads_tenant_email_key_idx`(`tenant_id`, `email_key`),
    INDEX `leads_tenant_mobile_key_idx`(`tenant_id`, `mobile_key`),
    INDEX `leads_tenant_project_key_idx`(`tenant_id`, `project_name_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `lead_status_histories` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `lead_id` CHAR(36) NOT NULL,
    `from_status` ENUM('NEW', 'ASSIGNED', 'CONTACTED', 'QUALIFIED', 'UNQUALIFIED', 'ON_HOLD', 'CONVERTED', 'WON', 'LOST') NULL,
    `to_status` ENUM('NEW', 'ASSIGNED', 'CONTACTED', 'QUALIFIED', 'UNQUALIFIED', 'ON_HOLD', 'CONVERTED', 'WON', 'LOST') NOT NULL,
    `remarks` VARCHAR(500) NULL,
    `changed_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `lead_status_histories_lead_idx`(`tenant_id`, `lead_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `lead_documents` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `lead_id` CHAR(36) NOT NULL,
    `file_name` VARCHAR(255) NOT NULL,
    `stored_name` VARCHAR(80) NOT NULL,
    `mime_type` VARCHAR(150) NOT NULL,
    `size_bytes` INTEGER NOT NULL,
    `storage_path` VARCHAR(500) NOT NULL,
    `uploaded_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `lead_documents_lead_idx`(`tenant_id`, `lead_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `lead_sequences` ADD CONSTRAINT `lead_sequences_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `leads` ADD CONSTRAINT `leads_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `leads` ADD CONSTRAINT `leads_owner_user_id_fkey` FOREIGN KEY (`owner_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `leads` ADD CONSTRAINT `leads_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `leads` ADD CONSTRAINT `leads_updated_by_id_fkey` FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `leads` ADD CONSTRAINT `leads_archived_by_id_fkey` FOREIGN KEY (`archived_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `lead_status_histories` ADD CONSTRAINT `lead_status_histories_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `lead_status_histories` ADD CONSTRAINT `lead_status_histories_lead_id_tenant_id_fkey` FOREIGN KEY (`lead_id`, `tenant_id`) REFERENCES `leads`(`id`, `tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `lead_status_histories` ADD CONSTRAINT `lead_status_histories_changed_by_id_fkey` FOREIGN KEY (`changed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `lead_documents` ADD CONSTRAINT `lead_documents_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `lead_documents` ADD CONSTRAINT `lead_documents_lead_id_tenant_id_fkey` FOREIGN KEY (`lead_id`, `tenant_id`) REFERENCES `leads`(`id`, `tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `lead_documents` ADD CONSTRAINT `lead_documents_uploaded_by_id_fkey` FOREIGN KEY (`uploaded_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Give every existing company admin the lead permissions. Member stays unchanged.
INSERT INTO `permissions` (`id`, `tenant_id`, `code`, `name`, `description`, `status`, `is_system`, `created_at`, `updated_at`)
SELECT UUID(), t.`id`, seed.`code`, seed.`name`, NULL, 'ACTIVE', true, NOW(3), NOW(3)
FROM `tenants` t
JOIN (
    SELECT 'leads.read' AS `code`, 'View leads' AS `name`
    UNION ALL SELECT 'leads.create', 'Create leads'
    UNION ALL SELECT 'leads.update', 'Update leads'
    UNION ALL SELECT 'leads.status', 'Change lead status'
    UNION ALL SELECT 'leads.archive', 'Archive leads'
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
    AND p.`code` IN ('leads.read', 'leads.create', 'leads.update', 'leads.status', 'leads.archive')
WHERE r.`code` = 'company_admin'
AND NOT EXISTS (
    SELECT 1 FROM `role_permissions` existing
    WHERE existing.`role_id` = r.`id` AND existing.`permission_id` = p.`id`
);
