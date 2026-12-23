const jwt = require("jsonwebtoken")
const User = require("../models/User")

// Throws on a bad token; returns null for a missing user or a token older than the last password reset
const userFromToken = async (token) => {
  const { userId, iat } = jwt.verify(token, process.env.JWT_SECRET)
  const user = await User.findById(userId).select("-password")
  if (!user || (user.passwordChangedAt && iat < Math.floor(user.passwordChangedAt / 1000))) return null
  return user
}

const auth = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(" ")[1]

    if (!token) {
      return res.status(401).json({ message: "No token provided" })
    }

    const user = await userFromToken(token)
    if (!user) {
      return res.status(401).json({ message: "Invalid token" })
    }

    if (user.isBanned) {
      return res.status(403).json({ message: "Your account is banned" })
    }

    req.user = user
    next()
  } catch (error) {
    res.status(401).json({ message: "Invalid token" })
  }
}

auth.userFromToken = userFromToken
module.exports = auth
