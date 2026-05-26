const fs = require("fs");
const path = require("path");
const pdfParse = require("pdf-parse");
const sharp = require("sharp");
const Tesseract = require("tesseract.js");

const extractTextFromPDF = async (filePath) => {
  const buffer = fs.readFileSync(filePath);
  const data = await pdfParse(buffer);
  return data.text;
};

const extractTextFromImage = async (filePath) => {
  const processed = await sharp(filePath).resize(2000).png().toBuffer();
  const { data } = await Tesseract.recognize(processed, "eng", {
    logger: () => {},
  });
  return data.text;
};

const extractText = async (filePath, mimeType) => {
  if (mimeType === "application/pdf") {
    return extractTextFromPDF(filePath);
  }
  if (mimeType.startsWith("image/")) {
    return extractTextFromImage(filePath);
  }
  throw new Error(`Unsupported file type: ${mimeType}`);
};

const getLocalFilePath = (storagePath) => {
  if (path.isAbsolute(storagePath)) return storagePath;
  return path.join(__dirname, "..", storagePath);
};

module.exports = { extractText, getLocalFilePath };
