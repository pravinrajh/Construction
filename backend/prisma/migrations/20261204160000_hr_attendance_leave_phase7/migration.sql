-- CreateTable
CREATE TABLE `hr_masters` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `kind` ENUM('DEPARTMENT', 'DESIGNATION') NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `name_key` VARCHAR(120) NOT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `hr_masters_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `hr_masters_name_key`(`tenant_id`, `kind`, `name_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `work_sites` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `project_id` CHAR(36) NULL,
    `address` VARCHAR(500) NULL,
    `latitude` DOUBLE NULL,
    `longitude` DOUBLE NULL,
    `radius_m` INTEGER NOT NULL DEFAULT 200,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `work_sites_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `work_sites_tenant_id_code_key`(`tenant_id`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `employees` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `user_id` CHAR(36) NULL,
    `first_name` VARCHAR(100) NOT NULL,
    `last_name` VARCHAR(100) NULL,
    `email` VARCHAR(255) NULL,
    `mobile` VARCHAR(30) NULL,
    `date_of_birth` DATE NULL,
    `gender` VARCHAR(20) NULL,
    `address` VARCHAR(500) NULL,
    `emergency_contact` VARCHAR(200) NULL,
    `joining_date` DATE NOT NULL,
    `employment_type` ENUM('PERMANENT', 'CONTRACT', 'TRAINEE', 'CONSULTANT') NOT NULL DEFAULT 'PERMANENT',
    `department_id` CHAR(36) NULL,
    `designation_id` CHAR(36) NULL,
    `manager_id` CHAR(36) NULL,
    `status` ENUM('ACTIVE', 'ON_NOTICE', 'SEPARATED') NOT NULL DEFAULT 'ACTIVE',
    `separation_date` DATE NULL,
    `separation_reason` VARCHAR(500) NULL,
    `created_by_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `employees_status_idx`(`tenant_id`, `status`),
    UNIQUE INDEX `employees_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `employees_tenant_id_code_key`(`tenant_id`, `code`),
    UNIQUE INDEX `employees_user_key`(`tenant_id`, `user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `employee_events` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `type` ENUM('ONBOARDED', 'UPDATED', 'TRANSFERRED', 'ROLE_CHANGED', 'SEPARATED', 'REJOINED') NOT NULL,
    `effective_date` DATE NOT NULL,
    `details` VARCHAR(2000) NOT NULL,
    `actor_user_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `employee_events_employee_idx`(`tenant_id`, `employee_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `site_assignments` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `valid_from` DATE NOT NULL,
    `valid_to` DATE NULL,
    `status` ENUM('REQUESTED', 'ACTIVE', 'REJECTED', 'ENDED') NOT NULL,
    `reason` VARCHAR(1000) NULL,
    `requested_by_id` CHAR(36) NOT NULL,
    `decided_by_id` CHAR(36) NULL,
    `decided_at` DATETIME(3) NULL,
    `remarks` VARCHAR(1000) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `site_assignments_employee_idx`(`tenant_id`, `employee_id`),
    INDEX `site_assignments_status_idx`(`tenant_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `attendance_punches` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `type` ENUM('IN', 'OUT') NOT NULL,
    `punched_at` DATETIME(3) NOT NULL,
    `work_date` DATE NOT NULL,
    `latitude` DOUBLE NULL,
    `longitude` DOUBLE NULL,
    `accuracy_m` DOUBLE NULL,
    `distance_m` INTEGER NULL,
    `within_geofence` BOOLEAN NOT NULL,
    `device_ref` VARCHAR(255) NULL,
    `ip_address` VARCHAR(64) NULL,
    `status` ENUM('VALID', 'EXCEPTION', 'APPROVED', 'REJECTED') NOT NULL,
    `exception_reason` VARCHAR(500) NULL,
    `employee_note` VARCHAR(500) NULL,
    `decided_by_id` CHAR(36) NULL,
    `decided_at` DATETIME(3) NULL,
    `remarks` VARCHAR(1000) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `attendance_punches_employee_day_idx`(`tenant_id`, `employee_id`, `work_date`),
    INDEX `attendance_punches_day_idx`(`tenant_id`, `work_date`),
    INDEX `attendance_punches_status_idx`(`tenant_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `attendance_regularisations` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `work_date` DATE NOT NULL,
    `site_id` CHAR(36) NULL,
    `in_time` VARCHAR(5) NOT NULL,
    `out_time` VARCHAR(5) NOT NULL,
    `reason` VARCHAR(1000) NOT NULL,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `decided_by_id` CHAR(36) NULL,
    `decided_at` DATETIME(3) NULL,
    `remarks` VARCHAR(1000) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `attendance_regularisations_employee_idx`(`tenant_id`, `employee_id`, `work_date`),
    INDEX `attendance_regularisations_status_idx`(`tenant_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `holidays` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `date` DATE NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `holidays_date_key`(`tenant_id`, `date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `leave_types` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `code` VARCHAR(16) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `annual_days` DOUBLE NOT NULL,
    `paid` BOOLEAN NOT NULL DEFAULT true,
    `allow_half_day` BOOLEAN NOT NULL DEFAULT true,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `leave_types_id_tenant_id_key`(`id`, `tenant_id`),
    UNIQUE INDEX `leave_types_tenant_id_code_key`(`tenant_id`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `leave_allocations` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `leave_type_id` CHAR(36) NOT NULL,
    `year` INTEGER NOT NULL,
    `days` DOUBLE NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `leave_allocations_key`(`tenant_id`, `employee_id`, `leave_type_id`, `year`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `leave_requests` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `leave_type_id` CHAR(36) NOT NULL,
    `from_date` DATE NOT NULL,
    `to_date` DATE NOT NULL,
    `half_day` BOOLEAN NOT NULL DEFAULT false,
    `days` DOUBLE NOT NULL,
    `reason` VARCHAR(1000) NOT NULL,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `requested_by_id` CHAR(36) NOT NULL,
    `decided_by_id` CHAR(36) NULL,
    `decided_at` DATETIME(3) NULL,
    `remarks` VARCHAR(1000) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `leave_requests_employee_idx`(`tenant_id`, `employee_id`),
    INDEX `leave_requests_status_idx`(`tenant_id`, `status`),
    UNIQUE INDEX `leave_requests_tenant_id_code_key`(`tenant_id`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `hr_masters` ADD CONSTRAINT `hr_masters_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `work_sites` ADD CONSTRAINT `work_sites_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `work_sites` ADD CONSTRAINT `work_sites_project_id_tenant_id_fkey` FOREIGN KEY (`project_id`, `tenant_id`) REFERENCES `projects`(`id`, `tenant_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employees` ADD CONSTRAINT `employees_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employees` ADD CONSTRAINT `employees_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employee_events` ADD CONSTRAINT `employee_events_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `site_assignments` ADD CONSTRAINT `site_assignments_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_punches` ADD CONSTRAINT `attendance_punches_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_regularisations` ADD CONSTRAINT `attendance_regularisations_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `holidays` ADD CONSTRAINT `holidays_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `leave_types` ADD CONSTRAINT `leave_types_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `leave_allocations` ADD CONSTRAINT `leave_allocations_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `leave_requests` ADD CONSTRAINT `leave_requests_tenant_id_fkey` FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Give every existing company admin the Phase 7 permissions. Member stays unchanged.
INSERT INTO `permissions` (`id`, `tenant_id`, `code`, `name`, `description`, `status`, `is_system`, `created_at`, `updated_at`)
SELECT UUID(), t.`id`, seed.`code`, seed.`name`, NULL, 'ACTIVE', true, NOW(3), NOW(3)
FROM `tenants` t
JOIN (
    SELECT 'hr.read' AS `code`, 'View employees and HR dashboard' AS `name`
    UNION ALL SELECT 'hr.manage', 'Manage employees, sites, assignments and HR masters'
    UNION ALL SELECT 'hr.attendance', 'Review attendance exceptions and regularisations'
    UNION ALL SELECT 'leave.approve', 'Approve leave for any employee'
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
    AND p.`code` IN ('hr.read', 'hr.manage', 'hr.attendance', 'leave.approve')
WHERE r.`code` = 'company_admin'
AND NOT EXISTS (
    SELECT 1 FROM `role_permissions` existing
    WHERE existing.`role_id` = r.`id` AND existing.`permission_id` = p.`id`
);
