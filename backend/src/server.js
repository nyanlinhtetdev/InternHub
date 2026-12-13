const express = require("express");
const cors = require("cors");
require("dotenv").config();

const healthRoutes = require("./routes/health.routes");
const authRoutes = require("./routes/auth.routes");
const profileRoutes = require("./routes/profile.routes");

const discovery = require("./routes/discovery.routes");
const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// Routes
app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/profile", profileRoutes);

app.use("/api/internships", discovery.router);
app.use("/api/bookmarks", discovery.saved);
// Start Server
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
