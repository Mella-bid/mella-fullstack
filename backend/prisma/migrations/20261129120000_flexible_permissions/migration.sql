-- Flexible permissions: individual denials, tasks that are not tied to one department,
-- and payment approval/rejection split out of payment verification.
-- Existing users, roles, departments, grants and tasks are preserved.

-- 1. Individual permission overrides: a grant row can now ALLOW (default, as before) or DENY.
CREATE TYPE "PermissionEffect" AS ENUM ('ALLOW', 'DENY');
ALTER TABLE "UserPermission" ADD COLUMN "effect" "PermissionEffect" NOT NULL DEFAULT 'ALLOW';

-- 2. Tasks may be assigned to a person without a department; deleting a department keeps its closed tasks.
ALTER TABLE "Task" DROP CONSTRAINT "Task_departmentId_fkey";
ALTER TABLE "Task" ADD COLUMN "requiredPermission" TEXT,
ALTER COLUMN "departmentId" DROP NOT NULL;
ALTER TABLE "Task" ADD CONSTRAINT "Task_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 3. New granular permissions (descriptions are refreshed by the RBAC seed on start).
INSERT INTO "Permission" ("id", "key", "description", "domain", "sensitive", "createdAt") VALUES
  (gen_random_uuid(), 'payments.approve', 'Approve a Telebirr payment you are verifying', 'finance', true, now()),
  (gen_random_uuid(), 'payments.reject', 'Reject a Telebirr payment you are verifying', 'finance', true, now()),
  (gen_random_uuid(), 'tasks.read', 'View every task, its assignment and its full history', 'operations', false, now())
ON CONFLICT ("key") DO NOTHING;

-- 4. Whoever could verify payments before could also approve and reject them: keep that, from every source.
INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT rp."roleId", np."id"
FROM "RolePermission" rp
JOIN "Permission" v ON v."id" = rp."permissionId" AND v."key" = 'payments.verify'
CROSS JOIN "Permission" np
WHERE np."key" IN ('payments.approve', 'payments.reject')
ON CONFLICT DO NOTHING;

INSERT INTO "DepartmentPermission" ("departmentId", "permissionId", "grantedById", "createdAt")
SELECT dp."departmentId", np."id", dp."grantedById", now()
FROM "DepartmentPermission" dp
JOIN "Permission" v ON v."id" = dp."permissionId" AND v."key" = 'payments.verify'
CROSS JOIN "Permission" np
WHERE np."key" IN ('payments.approve', 'payments.reject')
ON CONFLICT DO NOTHING;

INSERT INTO "UserPermission" ("id", "userId", "permissionId", "effect", "grantedById", "reason", "expiresAt", "createdAt")
SELECT gen_random_uuid(), up."userId", np."id", 'ALLOW', up."grantedById", 'Carried over from payments.verify', up."expiresAt", now()
FROM "UserPermission" up
JOIN "Permission" v ON v."id" = up."permissionId" AND v."key" = 'payments.verify'
CROSS JOIN "Permission" np
WHERE np."key" IN ('payments.approve', 'payments.reject')
ON CONFLICT DO NOTHING;

-- 5. Databases that already have departments were seeded: deleted starting departments must not come back.
INSERT INTO "SystemSetting" ("key", "value", "updatedAt")
SELECT 'rbac.defaultDepartmentsSeeded', 'true'::jsonb, now()
WHERE EXISTS (SELECT 1 FROM "Department")
ON CONFLICT ("key") DO NOTHING;
