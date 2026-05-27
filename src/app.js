const path = require("path");
const express = require("express");
const cors = require("cors");
const errorHandler = require("./middlewares/errorHandler");

const authRoutes = require("./routes/auth");
const documentRoutes = require("./routes/documents");
const itineraryRoutes = require("./routes/itineraries");
const sharedRoutes = require("./routes/shared");

const app = express();

app.use(cors({
    origin: process.env.CLIENT_URL || "http://localhost:5173" || "https://travel-itine-rary.netlify.app/",
    credentials: true,
}));
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

app.use("/api/auth", authRoutes);
app.use("/api/documents", documentRoutes);
app.use("/api/itineraries", itineraryRoutes);
app.use("/api/shared", sharedRoutes);

// Static uploads folder
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

app.get("/api/health", (req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.use(errorHandler);

module.exports = app;
