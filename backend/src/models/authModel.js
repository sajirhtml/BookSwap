const pool = require("../db");

async function findUserAuthByEmail(email) {
  const [rows] = await pool.query(
    "SELECT user_id, name, email, role, password_hash FROM users WHERE email = ?",
    [email]
  );
  return rows[0] || null;
}

async function createUser({ name, email, passwordHash }) {
  const [result] = await pool.query(
    "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'student')",
    [name, email, passwordHash]
  );
  return { user_id: result.insertId, name, email, role: "student" };
}

async function findUserProfileById(userId) {
  const [rows] = await pool.query(
    "SELECT user_id, name, email, role, avg_rating FROM users WHERE user_id = ?",
    [userId]
  );
  return rows[0] || null;
}

module.exports = {
  findUserAuthByEmail,
  createUser,
  findUserProfileById,
};
