-- Phase 4: indents against the BOQ and the reusable approval-step engine.
-- Additive only: new tables, indexes, and company-admin permissions. Existing rows are not changed.

-- CreateTable
CREATE TABLE `indents` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `project_id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `status` ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `required_by` DATE NOT NULL,
    `delivery_location` VARCHAR(300) NOT NULL,
    `purpose` VARCHAR(1000) NOT NULL,
    `estimated_value` DECIMAL(16, 2) NOT NULL DEFAULT 0,
    `variance_flag` ENUM('NONE', 'ABOVE_THRESHOLD', 'MAJOR') NOT NULL DEFAULT 'NONE',
    `has_non_boq` BOOLEAN NOT NULL DEFAULT false,
    `project_variance_pct` DECIMAL(8, 2) NULL,
    `max_line_variance_pct` DECIMAL(8, 2) NULL,
    `rules_snapshot` VARCHAR(500) NULL,
    `round` INTEGER NOT NULL DEFAULT 0,
    `submitted_at` DATETIME(3) NULL,
    `decided_at` DATETIME(3) NULL,
    `closing_remarks` VARCHAR(2000) NULL,
    `raised_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `indents_project_status_idx`(`tenant_id`, `project_id`, `status`),
    INDEX `indents_tenant_status_idx`(`tenant_id`, `status`),
    UNIQUE INDEX `indents_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `indents_tenant_id_code_key`(`tenant_id`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `indent_lines` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `indent_id` CHAR(36) NOT NULL,
    `sort_order` INTEGER NOT NULL,
    `boq_item_id` CHAR(36) NULL,
    `material_id` CHAR(36) NOT NULL,
    `description` VARCHAR(500) NOT NULL,
    `uom` VARCHAR(20) NOT NULL,
    `quantity` DECIMAL(14, 3) NOT NULL,
    `rate` DECIMAL(14, 2) NOT NULL,
    `amount` DECIMAL(16, 2) NOT NULL,
    `remarks` VARCHAR(500) NULL,
    `classification` ENUM('WITHIN_BOQ', 'EXCESS_QUANTITY', 'NON_BOQ') NOT NULL DEFAULT 'WITHIN_BOQ',
    `boq_quantity` DECIMAL(14, 3) NULL,
    `prior_quantity` DECIMAL(14, 3) NOT NULL DEFAULT 0,
    `open_quantity` DECIMAL(14, 3) NOT NULL DEFAULT 0,
    `excess_quantity` DECIMAL(14, 3) NOT NULL DEFAULT 0,
    `excess_percent` DECIMAL(8, 2) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `indent_lines_boq_item_idx`(`tenant_id`, `boq_item_id`),
    INDEX `indent_lines_indent_idx`(`tenant_id`, `indent_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `approval_steps` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `entity_type` VARCHAR(32) NOT NULL,
    `entity_id` CHAR(36) NOT NULL,
    `round` INTEGER NOT NULL,
    `sequence` INTEGER NOT NULL,
    `stage` ENUM('PROJECT_MANAGER', 'PROJECT_HEAD', 'DIRECTOR', 'MD') NOT NULL,
    `status` ENUM('WAITING', 'PENDING', 'APPROVED', 'SENT_BACK', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'WAITING',
    `reason` VARCHAR(300) NOT NULL,
    `decided_by_id` CHAR(36) NULL,
    `decided_at` DATETIME(3) NULL,
    `remarks` VARCHAR(2000) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `approval_steps_entity_idx`(`tenant_id`, `entity_type`, `entity_id`),
    INDEX `approval_steps_queue_idx`(`tenant_id`, `status`, `stage`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `indents` ADD CONSTRAINT `indents_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `indents` ADD CONSTRAINT `indents_project_id_tenant_id_fkey` FOREIGN KEY (`project_id`, `tenant_id`) REFERENCES `projects`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `indents` ADD CONSTRAINT `indents_raised_by_id_fkey` FOREIGN KEY (`raised_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `indent_lines` ADD CONSTRAINT `indent_lines_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `indent_lines` ADD CONSTRAINT `indent_lines_indent_id_tenant_id_fkey` FOREIGN KEY (`indent_id`, `tenant_id`) REFERENCES `indents`(`id`, `tenant_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `indent_lines` ADD CONSTRAINT `indent_lines_boq_item_id_tenant_id_fkey` FOREIGN KEY (`boq_item_id`, `tenant_id`) REFERENCES `boq_items`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `indent_lines` ADD CONSTRAINT `indent_lines_material_id_tenant_id_fkey` FOREIGN KEY (`material_id`, `tenant_id`) REFERENCES `materials`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `approval_steps` ADD CONSTRAINT `approval_steps_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `approval_steps` ADD CONSTRAINT `approval_steps_decided_by_id_fkey` FOREIGN KEY (`decided_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Give every existing company admin the new permissions. Member stays unchanged.
INSERT INTO `permissions` (`id`, `tenant_id`, `code`, `name`, `description`, `status`, `is_system`, `created_at`, `updated_at`)
SELECT UUID(), t.`id`, seed.`code`, seed.`name`, NULL, 'ACTIVE', true, NOW(3), NOW(3)
FROM `tenants` t
JOIN (
    SELECT 'indents.read_all' AS `code`, 'View all indents' AS `name`
    UNION ALL SELECT 'indents.approve_director', 'Approve indents as Director'
    UNION ALL SELECT 'indents.approve_md', 'Approve indents as MD'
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
    AND p.`code` IN ('indents.read_all', 'indents.approve_director', 'indents.approve_md')
WHERE r.`code` = 'company_admin'
AND NOT EXISTS (
    SELECT 1 FROM `role_permissions` existing
    WHERE existing.`role_id` = r.`id` AND existing.`permission_id` = p.`id`
);
