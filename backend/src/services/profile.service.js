const bcrypt = require("bcryptjs");
const prisma = require("../config/prisma");

// Get Student Profile
const getProfile = async (userId) => {
  return await prisma.user.findUnique({
    where: {
      id: userId,
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      createdAt: true,
      studentProfile: true,
    },
  });
};

// Update Student Profile
const updateProfile = async (userId, data) => {
  const {
    name,
    phone,
    university,
    major,
    bio,
    skills,
    resumeUrl,
    profileImage,
  } = data;

  const profileData = {
    phone,
    university,
    major,
    bio,
    skills,
    resumeUrl,
    profileImage,
  };

  return await prisma.user.update({
    where: {
      id: userId,
    },
    data: {
      name,
      studentProfile: {
        upsert: {
          create: profileData,
          update: profileData,
        },
      },
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      studentProfile: true,
    },
  });
};

// Change Password
const changePassword = async (
  userId,
  currentPassword,
  newPassword
) => {
  const user = await prisma.user.findUnique({
    where: {
      id: userId,
    },
    select: {
      passwordHash: true,
    },
  });

  if (!user) {
    return false;
  }

  const isMatch = await bcrypt.compare(
    currentPassword,
    user.passwordHash
  );

  if (!isMatch) {
    return false;
  }

  const passwordHash = await bcrypt.hash(newPassword, 12);

  const result = await prisma.user.updateMany({
    where: {
      id: userId,
      passwordHash: user.passwordHash,
      isActive: true,
    },
    data: {
      passwordHash,
    },
  });

  return result.count === 1;
};


module.exports = {
  getProfile,
  updateProfile,
  changePassword,
};