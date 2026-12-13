const prisma = require("../config/prisma");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

// Register User or Employer
const registerUser = async ({
  name,
  email,
  password,
  role = "USER",
  companyName,
  companyAddress,
  companyWebsite,
  registrationNumber,
}) => {
  if (!["USER", "EMPLOYER"].includes(role)) {
    throw new Error("Invalid registration role");
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const data = {
    name,
    email,
    passwordHash,
    role,
  };

  // Create User Profile
  if (role === "USER") {
    data.studentProfile = {
      create: {},
    };
  }

  // Create Employer Profile
  if (role === "EMPLOYER") {
    data.employerProfile = {
      create: {
        companyName,
        companyAddress,
        companyWebsite,
        registrationNumber,
        verificationStatus: "PENDING",
      },
    };
  }

  const user = await prisma.user.create({
    data,

    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      createdAt: true,
      studentProfile: true,
      employerProfile: true,
    },
  });

  return user;
};

// Login User or Employer
const loginUser = async ({ email, password }) => {
  const user = await prisma.user.findUnique({
    where: { email },

    include: {
      employerProfile: {
        select: {
          companyName: true,
          verificationStatus: true,
        },
      },
    },
  });

  if (!user || !user.isActive) {
    return null;
  }

  const isPasswordValid = await bcrypt.compare(
    password,
    user.passwordHash
  );

  if (!isPasswordValid) {
    return null;
  }

  const token = jwt.sign(
    {
      userId: user.id,
      role: user.role,
    },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: process.env.JWT_EXPIRES_IN || "1h",
    }
  );

  return {
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      employerProfile: user.employerProfile,
    },
  };
};

module.exports = {
  registerUser,
  loginUser,
};