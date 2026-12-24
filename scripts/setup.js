const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

console.log("🚀 Setting up StackIt Forum...\n");

// Function to run commands
function runCommand(command, cwd = process.cwd()) {
  try {
    console.log(`Running: ${command}`);
    execSync(command, { cwd, stdio: "inherit" });
    return true;
  } catch (error) {
    console.error(`Failed to run: ${command}`);
    return false;
  }
}

// Function to copy file if it doesn't exist
function copyFileIfNotExists(source, destination) {
  if (!fs.existsSync(destination)) {
    try {
      fs.copyFileSync(source, destination);
      console.log(`✅ Created ${destination}`);
    } catch (error) {
      console.error(`❌ Failed to create ${destination}:`, error.message);
    }
  } else {
    console.log(`ℹ️  ${destination} already exists`);
  }
}

// Step 1: Install root dependencies
console.log("📦 Installing root dependencies...");
if (!runCommand("npm install")) {
  console.error("❌ Failed to install root dependencies");
  process.exit(1);
}

// Step 2: Install backend dependencies
console.log("\n📦 Installing backend dependencies...");
if (!runCommand("npm install", path.join(process.cwd(), "backend"))) {
  console.error("❌ Failed to install backend dependencies");
  process.exit(1);
}

// Step 3: Install frontend dependencies
console.log("\n📦 Installing frontend dependencies...");
if (!runCommand("npm install", path.join(process.cwd(), "frontend"))) {
  console.error("❌ Failed to install frontend dependencies");
  process.exit(1);
}

// Step 4: Set up environment files
console.log("\n🔧 Setting up environment files...");

// Backend .env
const backendEnvPath = path.join(process.cwd(), "backend", ".env");
if (fs.existsSync(backendEnvPath)) {
  console.log("ℹ️  backend/.env already exists");
} else {
  const example = fs.readFileSync(backendEnvPath + ".example", "utf8");
  const secret = require("crypto").randomBytes(32).toString("hex");
  fs.writeFileSync(backendEnvPath, example.replace("JWT_SECRET=", `JWT_SECRET=${secret}`));
  console.log("✅ Created backend/.env");
}

console.log("\n✅ Setup completed successfully!");
console.log("\n📋 Next steps:");
console.log("1. Set MONGODB_URI in backend/.env to keep data; without it a throwaway database is used");
console.log(
  "2. Review and update the environment variables in backend/.env if needed"
);
console.log(
  '3. Run "npm run dev" from the root directory to start the development servers'
);
console.log("\n🌐 The application will be available at:");
console.log("   Frontend: http://localhost:3000");
console.log("   Backend:  http://localhost:5001");
