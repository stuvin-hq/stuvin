-- Add canonical 'staff.shift.clock' permission to all built-in studio role presets
-- so PostgreSQL role_permissions stays aligned with packages/auth/src/permission.ts.
INSERT INTO "role_permissions" ("id", "role", "permissionKey")
SELECT 'canonical_' || md5(role::text || ':' || permission), role, permission
FROM (VALUES
  ('ADMIN'::"Role", 'staff.shift.clock'),
  ('OPERATOR'::"Role", 'staff.shift.clock'),
  ('FRONT_DESK'::"Role", 'staff.shift.clock'),
  ('INSTRUCTOR'::"Role", 'staff.shift.clock')
) AS canonical(role, permission)
ON CONFLICT ("role", "permissionKey") DO NOTHING;
