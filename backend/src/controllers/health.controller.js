const getHealth = (req, res) => {
  res.json({
    status: "success",
    message: "InterHub API is running!",
  });
};

async function getReady(req, res) {
  res.set("Cache-Control", "no-store");
  try {
    const prisma = require("../config/prisma");
    await prisma.$queryRaw`SELECT 1`;
    return res.json({ status: "ready", commit: process.env.RENDER_GIT_COMMIT ?? null });
  } catch {
    return res.status(503).json({ status: "unavailable" });
  }
}

module.exports = { getHealth, getReady };
