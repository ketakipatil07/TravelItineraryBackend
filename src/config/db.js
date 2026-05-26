const mongoose = require("mongoose");

const connectDB = async () => {
  try {
    // Check if we're in test/demo mode
    if (process.env.NODE_ENV === "development" && !process.env.MONGODB_URI) {
      console.log("Using default development MongoDB URI");
      process.env.MONGODB_URI = "mongodb+srv://testuser:testpass@cluster0.mongodb.net/travel-booking";
    }

    const conn = await mongoose.connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log(`MongoDB connected: ${conn.connection.host}`);
    return conn;
  } catch (error) {
    console.error(`MongoDB connection error: ${error.message}`);
    console.log("⚠️  MongoDB connection failed. To use this app:");
    console.log("   1. Create a free cluster at: https://www.mongodb.com/cloud/atlas");
    console.log("   2. Get your connection string");
    console.log("   3. Update MONGODB_URI in server/.env");
    console.log("");
    console.log("Or install MongoDB locally and use:");
    console.log("   MONGODB_URI=mongodb://localhost:27017/travel-booking");
    
    // Continue anyway for development
    console.log("\nContinuing in demo mode...");
    return null;
  }
};

module.exports = connectDB;
