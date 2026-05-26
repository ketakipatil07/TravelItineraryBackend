const path = require("path");
// Load environment variables from the parent backend folder .env
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });
// Fallback to root .env if needed
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });

const connectDB = require("./config/db");
const app = require("./app");

const PORT = process.env.PORT || 5000;

connectDB().then(() => {
    app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
}).catch((error) => {
    console.log("DB connection error:", error.message);
    console.log("Starting server without MongoDB connection...");
    app.listen(PORT, () => {
        console.log(`Server running on port ${PORT} (MongoDB connection failed)`);
    });
});
