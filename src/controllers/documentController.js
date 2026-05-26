const Document = require("../models/Document");
const { extractText, getLocalFilePath } = require("../services/textExtractor");
const { REJECTION_MESSAGE, analyzeTravelDocument } = require("../services/aiService");
const path = require("path");

exports.upload = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "No file uploaded" });
    }

    const file = req.file;
    const storagePath = file.key || file.path || file.filename;
    const storageType = file.key ? "s3" : "local";

    const document = await Document.create({
      user: req.user._id,
      originalName: file.originalname,
      mimeType: file.mimetype,
      size: file.size,
      storagePath,
      storageType,
      processingStatus: "pending",
    });

    res.status(201).json({
      message: "Document uploaded successfully",
      document,
    });

    processDocument(document).catch((err) => {
      console.error(`Document processing failed: ${err.message}`);
      Document.findByIdAndUpdate(document._id, {
        processingStatus: "failed",
        processingError: err.message,
      }).exec();
    });
  } catch (error) {
    next(error);
  }
};

const processDocument = async (document) => {
  await Document.findByIdAndUpdate(document._id, {
    processingStatus: "processing",
  });

  let filePath;
  if (document.storageType === "local") {
    filePath = getLocalFilePath(document.storagePath);
  } else {
    const { GetObjectCommand } = require("@aws-sdk/client-s3");
    const s3Client = require("../config/s3");
    const fs = require("fs");
    const os = require("os");

    filePath = path.join(os.tmpdir(), path.basename(document.storagePath));
    const { Body } = await s3Client.send(
      new GetObjectCommand({
        Bucket: process.env.AWS_S3_BUCKET,
        Key: document.storagePath,
      })
    );

    const writeStream = fs.createWriteStream(filePath);
    await new Promise((resolve, reject) => {
      Body.pipe(writeStream);
      Body.on("end", resolve);
      Body.on("error", reject);
    });
  }

  const text = await extractText(filePath, document.mimeType);
  const analysis = await analyzeTravelDocument(text);
  const bookings = analysis.itinerary?.bookings || {};
  const docType = analysis.status === "SUCCESS"
    ? bookings.flight
      ? "flight"
      : bookings.hotel
        ? "hotel"
        : "travel_ticket"
    : "other";

  if (analysis.status !== "SUCCESS") {
    await Document.findByIdAndUpdate(document._id, {
      documentType: "other",
      extractedData: analysis,
      processingStatus: "failed",
      processingError: REJECTION_MESSAGE,
    });

    if (document.storageType === "local") {
      try {
        require("fs").unlinkSync(filePath);
      } catch { }
    }

    return;
  }

  await Document.findByIdAndUpdate(document._id, {
    documentType: docType,
    extractedData: analysis,
    processingStatus: "completed",
    processingError: null,
  });

  if (document.storageType === "local") {
    try {
      require("fs").unlinkSync(filePath);
    } catch { }
  }
};

exports.getAll = async (req, res, next) => {
  try {
    const documents = await Document.find({ user: req.user._id })
      .sort("-createdAt")
      .select("-extractedData");

    res.json({ documents });
  } catch (error) {
    next(error);
  }
};

exports.getById = async (req, res, next) => {
  try {
    const document = await Document.findOne({
      _id: req.params.id,
      user: req.user._id,
    });

    if (!document) {
      return res.status(404).json({ message: "Document not found" });
    }

    res.json({ document });
  } catch (error) {
    next(error);
  }
};

exports.remove = async (req, res, next) => {
  try {
    const document = await Document.findOneAndDelete({
      _id: req.params.id,
      user: req.user._id,
    });

    if (!document) {
      return res.status(404).json({ message: "Document not found" });
    }

    // Optionally delete from local storage if needed
    if (document.storageType === "local") {
      try {
        const filePath = getLocalFilePath(document.storagePath);
        require("fs").unlinkSync(filePath);
      } catch (err) { }
    }

    res.json({ message: "Document removed successfully" });
  } catch (error) {
    next(error);
  }
};
