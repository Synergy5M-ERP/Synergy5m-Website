// Helper CLI to hash an admin password with bcrypt (cost 12) and optionally save into dbo.AdminUsers
// Usage:
//   node scripts/create-admin-user.js --email admin1@synergy5m.com --username admin1@synergy5m.com --name "Primary Admin" --role super_admin --password "StrongPassword!1" --save
// Omit --save to print the parameterized SQL INSERT statement without touching the database.

const bcrypt = require("bcryptjs");
const { sql, poolPromise } = require("../db");

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
    } else {
      args[key] = next;
      i += 1;
    }
  }
  return args;
}

(async () => {
  const args = parseArgs(process.argv.slice(2));
  const email = String(args.email || "").trim().toLowerCase();
  const username = String(args.username || email).trim();
  const fullName = String(args.name || "").trim();
  const role = String(args.role || "admin").trim().toLowerCase();
  const password = String(args.password || "");
  const shouldSave = Boolean(args.save);

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error("Valid --email is required.");
    process.exit(1);
  }
  if (!password || password.length < 8) {
    console.error("A --password of at least 8 characters is required.");
    process.exit(1);
  }

  const hash = await bcrypt.hash(password, 12);

  if (!shouldSave) {
    const sq = (v) => String(v || "").replace(/'/g, "''");
    console.log("\nRun this SQL against dbo.AdminUsers:\n");
    console.log(
      `INSERT INTO dbo.AdminUsers (Username, Email, FullName, PasswordHash, Role, IsActive, TwoFactorEnabled)\n` +
        `VALUES (N'${sq(username)}', N'${sq(email)}', ${fullName ? `N'${sq(fullName)}'` : "NULL"}, N'${sq(hash)}', N'${sq(role)}', 1, 1);`
    );
    process.exit(0);
  }

  const pool = await poolPromise;
  if (!pool) {
    console.error("Database connection is unavailable.");
    process.exit(1);
  }

  await pool
    .request()
    .input("Username", sql.NVarChar(150), username)
    .input("Email", sql.NVarChar(200), email)
    .input("FullName", sql.NVarChar(150), fullName || null)
    .input("PasswordHash", sql.NVarChar(255), hash)
    .input("Role", sql.NVarChar(50), role)
    .query(`
      INSERT INTO dbo.AdminUsers (Username, Email, FullName, PasswordHash, Role, IsActive, TwoFactorEnabled)
      VALUES (@Username, @Email, @FullName, @PasswordHash, @Role, 1, 1)
    `);

  console.log(`Admin user '${username}' (${email}) saved securely with bcrypt hash.`);
  process.exit(0);
})();
