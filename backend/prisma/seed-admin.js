require("dotenv").config();

const bcrypt = require("bcryptjs");
const prisma = require("../src/config/prisma");

// Create an administrator account
async function seedAdmin() {
  const name = process.env.ADMIN_NAME?.trim();

  const email = process.env.ADMIN_EMAIL
    ?.trim()
    .toLowerCase();

  const password = process.env.ADMIN_PASSWORD;

  // Validate required credentials
  if (!name || !email || !password) {
    throw new Error(
      "Administrator credentials are required."
    );
  }

  // Validate email address
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!emailRegex.test(email)) {
    throw new Error(
      "Enter a valid administrator email address."
    );
  }

  // Validate password length
  if (password.trim().length < 16) {
    throw new Error(
      "Password must contain at least 16 characters."
    );
  }

  if (Buffer.byteLength(password, "utf8") > 72) {
    throw new Error(
      "Password must not exceed 72 bytes."
    );
  }

  // Prevent duplicate accounts
  const existingUser = await prisma.user.findUnique({
    where: {
      email,
    },
    select: {
      id: true,
      role: true,
    },
  });

  if (existingUser) {
    if (existingUser.role === "ADMIN") {
      console.log(
        "Administrator account already exists."
      );
      return;
    }

    throw new Error(
      "This email is already registered to another account."
    );
  }

  // Hash the administrator password
  const passwordHash = await bcrypt.hash(
    password,
    12
  );

  // Create administrator account
  const admin = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash,
      role: "ADMIN",
      isActive: true,
    },

    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
    },
  });

  console.log(
    "Administrator account created successfully."
  );

  console.table([admin]);
}

seedAdmin()
  .catch((error) => {
    console.error(
      "Administrator setup failed:",
      error.code || error.message
    );

    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
