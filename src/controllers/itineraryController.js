const Itinerary = require("../models/Itinerary");
const Document = require("../models/Document");
const { REJECTION_MESSAGE, generateItinerary } = require("../services/aiService");

exports.generate = async (req, res, next) => {
  try {
    const { documentIds, days = 3, destination, startDate } = req.body;

    if (!documentIds || !documentIds.length) {
      return res.status(400).json({ message: "At least one document ID is required" });
    }

    const documents = await Document.find({
      _id: { $in: documentIds },
      user: req.user._id,
    });

    if (documents.length === 0) {
      return res.status(404).json({ message: "No valid documents found" });
    }

    const unprocessed = documents.filter((d) => d.processingStatus !== "completed");
    if (unprocessed.length > 0) {
      return res.status(400).json({
        message: "Some documents are still processing. Please wait.",
        pendingDocs: unprocessed.map((d) => d._id),
      });
    }

    const nonTravelDocs = documents.filter((d) => d.documentType === "other" || d.extractedData?.status !== "SUCCESS");
    if (nonTravelDocs.length > 0) {
      return res.status(400).json({ message: REJECTION_MESSAGE });
    }

    const itinerary = await Itinerary.create({
      user: req.user._id,
      documents: documentIds,
      title: "Generating...",
      status: "generating",
    });

    res.status(201).json({
      message: "Itinerary generation started",
      itinerary,
    });

    generateItineraryAsync(itinerary._id, documents, days, destination, startDate).catch((err) => {
      console.error(`Itinerary generation failed: ${err.message}`);
      Itinerary.findByIdAndUpdate(itinerary._id, {
        status: "failed",
        title: "Generation failed",
      }).exec();
    });
  } catch (error) {
    next(error);
  }
};

const generateItineraryAsync = async (itineraryId, documents, days, destination, startDate) => {
  const extractedData = documents.map((d) => d.extractedData || {});
  const result = await generateItinerary(extractedData, days, destination, startDate);

  await Itinerary.findByIdAndUpdate(itineraryId, {
    title: result.title,
    destination: result.destination,
    startDate: result.startDate,
    endDate: result.endDate,
    days: result.days,
    summary: result.summary,
    rawExtractedData: extractedData,
    status: "completed",
  });
};

exports.getAll = async (req, res, next) => {
  try {
    const itineraries = await Itinerary.find({ user: req.user._id })
      .select("-rawExtractedData -days")
      .sort("-createdAt")
      .populate("documents", "originalName documentType");

    res.json({ itineraries });
  } catch (error) {
    next(error);
  }
};

exports.getById = async (req, res, next) => {
  try {
    const itinerary = await Itinerary.findOne({
      _id: req.params.id,
      user: req.user._id,
    }).populate("documents", "originalName documentType");

    if (!itinerary) {
      return res.status(404).json({ message: "Itinerary not found" });
    }

    res.json({ itinerary });
  } catch (error) {
    next(error);
  }
};

exports.share = async (req, res, next) => {
  try {
    const itinerary = await Itinerary.findOne({
      _id: req.params.id,
      user: req.user._id,
    });

    if (!itinerary) {
      return res.status(404).json({ message: "Itinerary not found" });
    }

    if (itinerary.status !== "completed") {
      return res.status(400).json({ message: "Itinerary is not yet completed" });
    }

    if (!itinerary.isShared) {
      itinerary.generateShareCode();
      await itinerary.save();
    }

    const shareLink = `${process.env.CLIENT_URL || "http://localhost:5173"}/shared/${itinerary.shareCode}`;

    res.json({
      message: "Itinerary shared successfully",
      shareCode: itinerary.shareCode,
      shareLink,
    });
  } catch (error) {
    next(error);
  }
};

exports.disableShare = async (req, res, next) => {
  try {
    const itinerary = await Itinerary.findOneAndUpdate(
      { _id: req.params.id, user: req.user._id },
      { isShared: false, $unset: { shareCode: "" } },
      { new: true }
    );

    if (!itinerary) {
      return res.status(404).json({ message: "Itinerary not found" });
    }

    res.json({ message: "Sharing disabled", itinerary });
  } catch (error) {
    next(error);
  }
};

exports.getShared = async (req, res, next) => {
  try {
    const itinerary = await Itinerary.findOne({
      shareCode: req.params.code,
      isShared: true,
      status: "completed",
    })
      .populate("documents", "originalName documentType")
      .populate("user", "name");

    if (!itinerary) {
      return res.status(404).json({ message: "Shared itinerary not found or no longer available" });
    }

    res.json({ itinerary });
  } catch (error) {
    next(error);
  }
};

exports.remove = async (req, res, next) => {
  try {
    const itinerary = await Itinerary.findOneAndDelete({
      _id: req.params.id,
      user: req.user._id,
    });

    if (!itinerary) {
      return res.status(404).json({ message: "Itinerary not found" });
    }

    res.json({ message: "Itinerary deleted" });
  } catch (error) {
    next(error);
  }
};
