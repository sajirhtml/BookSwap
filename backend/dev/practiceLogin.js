// Runs Google's practice version of Firebase login on this computer, with its
// own empty database. Any email works, real or made up, and the links that
// would be emailed are printed here. Run it with: npm run practice-login
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");

require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const DATABASE = "bookswap_practice";
const FIREBASE_TOOLS = "firebase-tools@16.0.1";

// Practice logins are forgotten when this stops, so their accounts have to go
// too. Only ever touches the practice database.
async function createEmptyDatabase() {
  const schema = fs.readFileSync(path.join(__dirname, "..", "db", "bookswap_schema.sql"), "utf8");
  const sql = schema.replace(/(CREATE DATABASE IF NOT EXISTS|USE) bookswap\b/g, `$1 ${DATABASE}`);
  if (/\b(USE|EXISTS) bookswap\b/.test(sql)) throw new Error("Couldn't switch the schema to the practice database");

  const db = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    multipleStatements: true,
  });
  try {
    await db.query(`DROP DATABASE IF EXISTS ${DATABASE}`);
    await db.query(sql);
  } finally {
    await db.end();
  }
}

async function main() {
  await createEmptyDatabase();
  console.log(`Made an empty practice database (${DATABASE}). It starts empty every time.\n`);
  console.log("In backend/.env, then restart the backend:");
  console.log("  FIREBASE_PROJECT_ID=demo-bookswap");
  console.log("  FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099");
  console.log(`  DB_NAME=${DATABASE}`);
  console.log("In frontend/.env, then restart the website:");
  console.log("  VITE_FIREBASE_EMULATOR_URL=http://127.0.0.1:9099\n");
  console.log("Starting the login service. The first time, this downloads about 200 MB.");
  console.log("Verification and password links will appear below. Press Ctrl+C to stop.\n");

  const service = spawn(`npx --yes ${FIREBASE_TOOLS} emulators:start --only auth --project demo-bookswap`, {
    cwd: path.join(__dirname, "practice-login"),
    stdio: "inherit",
    shell: true,
  });
  service.on("exit", (code) => process.exit(code || 0));
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
