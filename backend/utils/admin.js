const crypto = require("crypto");
const User = require("../models/User");

// Older versions auto-created admin@stackit.com / admin123. Lock that account if it is still around.
async function retireDefaultAdmin() {
  const user = await User.findOne({ email: "admin@stackit.com" });
  if (!user || !(await user.comparePassword("admin123"))) return;
  user.password = crypto.randomBytes(32).toString("hex");
  user.role = "user";
  user.passwordChangedAt = new Date();
  await user.save();
}

// Creates the admin named in the environment, or takes the account over and signs out its old sessions
async function ensureAdmin() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) return;
  const email = ADMIN_EMAIL.toLowerCase();
  const user = (await User.findOne({ email })) || new User({ username: "admin", email });
  if (!user.isNew && user.role === "admin" && (await user.comparePassword(ADMIN_PASSWORD))) return;
  user.password = ADMIN_PASSWORD;
  user.role = "admin";
  if (!user.isNew) user.passwordChangedAt = new Date();
  await user.save();
}

module.exports = async () => {
  await retireDefaultAdmin();
  await ensureAdmin();
};
