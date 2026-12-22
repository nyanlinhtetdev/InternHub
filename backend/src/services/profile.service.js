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
      studentProfile: { omit: { cvStorageKey: true } },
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
    profileImage,
  } = data;

  const profileData = {
    phone,
    university,
    major,
    bio,
    skills,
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
      studentProfile: { omit: { cvStorageKey: true } },
    },
  });
};

// Change Password
const changePassword = async (
  userId,
  currentPassword,
  newPassword
) => {
  // Retrieve the current account
  const user = await prisma.user.findUnique({
    where: {
      id: userId,
    },
    select: {
      passwordHash: true,
      isActive: true,
    },
  });

  if (!user || !user.isActive) {
    return false;
  }

  // Verify the current password
  const isMatch = await bcrypt.compare(
    currentPassword,
    user.passwordHash
  );

  if (!isMatch) {
    return false;
  }

  // Hash the new password
  const passwordHash = await bcrypt.hash(
    newPassword,
    12
  );

  // Update password and revoke existing sessions
  return prisma.$transaction(async (tx) => {

    const result = await tx.user.updateMany({
      where: {
        id: userId,
        passwordHash: user.passwordHash,
        isActive: true,
      },
      data: {
        passwordHash,
      },
    });

    if (result.count !== 1) {
      return false;
    }

    await tx.passwordResetToken.deleteMany({
      where: { userId },
    });

    // Revoke all existing sessions for this account
    await tx.session.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    return true;
  });
};

module.exports = {
  getProfile,
  updateProfile,
  changePassword,
};