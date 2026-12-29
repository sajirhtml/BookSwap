const pool = require("../db");

const FIELDS = "user_id, name, email, role, avg_rating";

async function findByUid(uid) {
  const [rows] = await pool.query(`SELECT ${FIELDS} FROM users WHERE firebase_uid = ?`, [uid]);
  return rows[0] || null;
}

// MySQL ignores capitals and accents here, so this can return a lookalike.
async function findByEmail(email) {
  const [rows] = await pool.query(`SELECT ${FIELDS}, firebase_uid FROM users WHERE email = ?`, [email]);
  return rows[0] || null;
}

async function connectAccount(userId, uid) {
  await pool.query("UPDATE users SET firebase_uid = ? WHERE user_id = ? AND firebase_uid IS NULL", [uid, userId]);
}

async function createAccount({ uid, name, email }) {
  await pool.query("INSERT INTO users (firebase_uid, name, email, role) VALUES (?, ?, ?, 'student')", [
    uid,
    name,
    email,
  ]);
}

module.exports = { findByUid, findByEmail, connectAccount, createAccount };
