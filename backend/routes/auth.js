const crypto = require("crypto")
const express = require("express")
const jwt = require("jsonwebtoken")
const User = require("../models/User")
const store = require("../utils/store")
const auth = require("../middleware/auth")
const router = express.Router()

// Register
router.post("/register", async (req, res) => {
  try {
    const username = String(req.body.username || "").trim()
    const email = String(req.body.email || "").trim().toLowerCase()
    const password = String(req.body.password || "")

    if (/^admin/i.test(username)) {
      return res.status(400).json({ message: "That username is reserved" })
    }

    // Check if user already exists
    const existingUser = await User.findOne({ $or: [{ email }, { username }] })
    if (existingUser) {
      return res.status(400).json({ message: "User already exists" })
    }

    // Create new user
    const user = new User({
      username,
      email,
      password,
    })

    await user.save()

    // Generate JWT token
    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, {
      expiresIn: "7d",
    })

    res.status(201).json({
      message: "User created successfully",
      token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
      },
    })
  } catch (error) {
    if (error.name === "ValidationError") {
      return res.status(400).json({ message: Object.values(error.errors)[0].message })
    }
    res.status(500).json({ message: "Server error", error: error.message })
  }
})

// Login
router.post("/login", async (req, res) => {
  try {
    // String() stops query-operator objects such as { "$ne": null }
    const email = String(req.body.email || "").toLowerCase()
    const username = String(req.body.username || "")
    const password = String(req.body.password || "")

    // Find user by email or username
    let user = email ? await User.findOne({ email }) : await User.findOne({ username })

    // Mock mode lets everyone in: an unknown email signs up on the spot
    if (!user && (store.enabled || !process.env.MONGODB_URI) && /^[^\s@]+@[^\s@]+$/.test(email)) {
      const name = email.split("@")[0].replace(/^admin.*/, "user").slice(0, 12)
      user = await User.create({ username: `${name}-${crypto.randomBytes(3).toString("hex")}`, email, password })
    }

    if (!user) {
      return res.status(400).json({ message: "Invalid credentials" })
    }

    // Check password
    const isMatch = await user.comparePassword(password)
    if (!isMatch) {
      return res.status(400).json({ message: "Invalid credentials" })
    }

    if (user.isBanned) {
      return res.status(403).json({ message: "Your account is banned" })
    }

    // Generate JWT token
    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, {
      expiresIn: "7d",
    })

    res.json({
      message: "Login successful",
      token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
      },
    })
  } catch (error) {
    if (error.name === "ValidationError") {
      return res.status(400).json({ message: Object.values(error.errors)[0].message })
    }
    res.status(500).json({ message: "Server error", error: error.message })
  }
})

// Get user profile
router.get("/profile", auth, (req, res) => res.json({ user: req.user }))

module.exports = router 