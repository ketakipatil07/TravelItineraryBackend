const mongoose = require("mongoose");
const { v4: uuidv4 } = require("uuid");

const activitySchema = new mongoose.Schema(
  {
    time: String,
    title: String,
    description: String,
    location: String,
    category: {
      type: String,
      enum: ["transport", "accommodation", "food", "attraction", "free_time"],
      default: "attraction",
    },
  },
  { _id: false }
);

const daySchema = new mongoose.Schema(
  {
    date: String,
    dayNumber: Number,
    activities: [activitySchema],
    notes: String,
  },
  { _id: false }
);

const itinerarySchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    documents: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Document",
      },
    ],
    title: {
      type: String,
      required: true,
    },
    destination: String,
    startDate: Date,
    endDate: Date,
    days: [daySchema],
    summary: {
      totalDays: Number,
      totalActivities: Number,
      highlights: [String],
      tips: [String],
    },
    rawExtractedData: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    shareCode: {
      type: String,
      unique: true,
      sparse: true,
    },
    isShared: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ["generating", "completed", "failed"],
      default: "generating",
    },
  },
  { timestamps: true }
);

itinerarySchema.methods.generateShareCode = function () {
  this.shareCode = uuidv4().slice(0, 8);
  this.isShared = true;
  return this.shareCode;
};

itinerarySchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model("Itinerary", itinerarySchema);
