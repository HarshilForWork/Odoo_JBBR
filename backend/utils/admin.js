const crypto = require("crypto");
const User = require("../models/User");

// Older versions auto-created admin@stackit.com / admin123. Lock that account if it is still around.
async function retireDefaultAdmin() {
  // The old login accepted either the email or the username
  for (const user of await User.find({ $or: [{ email: "admin@stackit.com" }, { username: "admin" }] })) {
    if (!(await user.comparePassword("admin123"))) continue;
    user.password = crypto.randomBytes(32).toString("hex");
    user.role = "user";
    user.passwordChangedAt = new Date();
    await user.save();
  }
}

// Creates the admin named in the environment, or takes the account over and signs out its old sessions
async function ensureAdmin() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) return;
  const email = ADMIN_EMAIL.toLowerCase();
  let user = await User.findOne({ email });
  if (!user) {
    const taken = await User.exists({ username: "admin" });
    user = new User({ username: taken ? `admin-${crypto.randomBytes(4).toString("hex")}` : "admin", email });
  }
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
