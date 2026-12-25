const express = require("express");
const cors = require("cors");
require("dotenv").config();

const healthRoutes = require("./routes/health.routes");
const authRoutes = require("./routes/auth.routes");
const profileRoutes = require("./routes/profile.routes");
const adminRoutes = require("./routes/admin.routes");
const reportRoutes = require("./routes/report.routes");
const employerRoutes = require("./routes/employer.routes");
const applicationRoutes = require("./routes/application.routes");

const discovery = require("./routes/discovery.routes");
const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
// Cookie parser
const cookieParser = require("cookie-parser");

// Allow trusted frontend origins
const allowedOrigins = (
  process.env.FRONTEND_URL ||
  (process.env.NODE_ENV === "production"
    ? ""
    : "http://localhost:5173")
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

if (allowedOrigins.length === 0) {
  throw new Error("FRONTEND_URL is required in production.");
}

// CORS configuration
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,

    methods: [
      "GET",
      "POST",
      "PUT",
      "PATCH",
      "DELETE",
      "OPTIONS",
    ],

    allowedHeaders: [
      "Content-Type",
      "Authorization",
    ],
  })
);

// Reject untrusted browser origins for authentication requests
app.use("/api/auth", (req, res, next) => {
  const origin = req.get("Origin");

  if (origin && !allowedOrigins.includes(origin)) {
    return res.status(403).json({
      success: false,
      message: "Access denied.",
    });
  }

  next();
});

// Parse authentication cookies
app.use(cookieParser());
app.use(express.json());

// Routes
app.use("/api/health", healthRoutes);
app.get("/api/ready", require("./controllers/health.controller").getReady);
app.use("/api/auth", authRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/employer", employerRoutes);
app.use("/api/companies", require("./routes/companies.routes"));

app.use("/api/internships", discovery.router);
app.use("/api/bookmarks", discovery.saved);
app.use("/api/applications", applicationRoutes);
// Supertest imports the same Express app without starting the production listener.
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
  });
}

module.exports = app;
