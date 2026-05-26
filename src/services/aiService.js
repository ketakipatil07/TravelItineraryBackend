const OpenAI = require("openai");

let openai = null;

const REJECTION_MESSAGE =
  "Uploaded document is not a travel booking. Please upload flight, hotel, or travel tickets.";

const getOpenAI = () => {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!openai && apiKey && apiKey !== "your-openai-api-key" && !apiKey.includes("your-super-secret")) {
    try {
      openai = new OpenAI({ apiKey });
    } catch (err) {
      console.warn("Failed to initialize OpenAI:", err.message);
    }
  }
  return openai;
};

const rejectedDocument = () => ({
  status: "REJECTED",
  message: REJECTION_MESSAGE,
});

const buildDocumentUnderstandingPrompt = (text) => `You are an AI system that processes travel booking documents and generates travel itineraries.

Your job has TWO steps:

STEP 1: DOCUMENT UNDERSTANDING
First carefully analyze the extracted text from the uploaded document.

Decide whether the document is related to TRAVEL or NOT TRAVEL.

TRAVEL includes:
- flight tickets
- hotel bookings
- train/bus tickets
- travel itineraries
- travel invoices or reservations

NOT TRAVEL includes:
- resume/CV
- job applications
- certificates
- invoices unrelated to travel
- any general document not related to travel planning

IMPORTANT RULES:
- Do NOT assume travel information if it is not clearly present
- If destination, dates, hotel, or travel booking details are missing -> treat as NOT TRAVEL
- CV/resume must always be classified as NOT TRAVEL

STEP 2: OUTPUT LOGIC

If document is NOT TRAVEL:
Return ONLY this JSON:
{
  "status": "REJECTED",
  "message": "Uploaded document is not a travel booking. Please upload flight, hotel, or travel tickets."
}

If document is TRAVEL:
Generate a structured travel itinerary based ONLY on extracted information.
Do NOT hallucinate missing details.

Return JSON in this format:
{
  "status": "SUCCESS",
  "trip_type": "Travel Itinerary",
  "itinerary": {
    "summary": {
      "destination": "",
      "start_date": "",
      "end_date": ""
    },
    "day_wise_plan": [
      {
        "day": 1,
        "plan": []
      }
    ],
    "bookings": {
      "flight": "",
      "hotel": ""
    }
  }
}

INPUT TEXT:
-------------------
${text.slice(0, 8000)}
-------------------`;

const parseJsonResponse = (content) => {
  try {
    return JSON.parse(content);
  } catch (err) {
    const match = content.match(/\{[\s\S]*\}/);
    if (!match) throw err;
    return JSON.parse(match[0]);
  }
};

const normalizeAnalysis = (analysis) => {
  if (!analysis || analysis.status !== "SUCCESS") {
    return rejectedDocument();
  }

  const itinerary = analysis.itinerary || {};
  const summary = itinerary.summary || {};
  const bookings = itinerary.bookings || {};
  const destination = String(summary.destination || "").trim();
  const startDate = String(summary.start_date || "").trim();
  const endDate = String(summary.end_date || "").trim();
  const flight = String(bookings.flight || "").trim();
  const hotel = String(bookings.hotel || "").trim();
  const dayWisePlan = Array.isArray(itinerary.day_wise_plan) ? itinerary.day_wise_plan : [];

  if (!destination || (!startDate && !endDate) || (!flight && !hotel && dayWisePlan.length === 0)) {
    return rejectedDocument();
  }

  return {
    status: "SUCCESS",
    trip_type: "Travel Itinerary",
    itinerary: {
      summary: {
        destination,
        start_date: startDate,
        end_date: endDate,
      },
      day_wise_plan: dayWisePlan.map((day, index) => ({
        day: Number(day.day) || index + 1,
        date: day.date || "",
        plan: Array.isArray(day.plan) ? day.plan : [],
      })),
      bookings: {
        flight,
        hotel,
      },
    },
  };
};

const fallbackClassify = (text) => {
  const lower = text.toLowerCase();
  if (lower.includes("resume") || lower.includes("curriculum vitae") || lower.includes("cv")) return "other";
  if (lower.includes("flight") || lower.includes("boarding") || lower.includes("seat") || lower.includes("gate")) return "flight";
  if (lower.includes("hotel") || lower.includes("check-in") || lower.includes("checkout") || lower.includes("reservation")) return "hotel";
  if (lower.includes("ticket") || lower.includes("train") || lower.includes("bus") || lower.includes("travel")) return "travel_ticket";
  return "other";
};

const MONTHS = {
  jan: "01",
  january: "01",
  feb: "02",
  february: "02",
  mar: "03",
  march: "03",
  apr: "04",
  april: "04",
  may: "05",
  jun: "06",
  june: "06",
  jul: "07",
  july: "07",
  aug: "08",
  august: "08",
  sep: "09",
  sept: "09",
  september: "09",
  oct: "10",
  october: "10",
  nov: "11",
  november: "11",
  dec: "12",
  december: "12",
};

const normalizeFallbackDate = (value) => {
  const numeric = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (numeric) return value;

  const slash = value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (slash) {
    const year = slash[3].length === 2 ? `20${slash[3]}` : slash[3];
    return `${year}-${slash[2].padStart(2, "0")}-${slash[1].padStart(2, "0")}`;
  }

  const monthName = value.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (monthName) {
    const month = MONTHS[monthName[2].toLowerCase()];
    if (month) return `${monthName[3]}-${month}-${monthName[1].padStart(2, "0")}`;
  }

  return value;
};

const extractFallbackDates = (text) => {
  const matches = [];
  const patterns = [
    /\b\d{4}-\d{2}-\d{2}\b/g,
    /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g,
    /\b\d{1,2}\s+(?:JANUARY|JAN|FEBRUARY|FEB|MARCH|MAR|APRIL|APR|MAY|JUNE|JUN|JULY|JUL|AUGUST|AUG|SEPTEMBER|SEPT|SEP|OCTOBER|OCT|NOVEMBER|NOV|DECEMBER|DEC)\s+\d{4}\b/gi,
  ];

  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      matches.push(normalizeFallbackDate(match[0].toUpperCase()));
    }
  }

  return [...new Set(matches)];
};

const extractFallbackDestination = (text) => {
  const destinationPatterns = [
    /\bTRIP\s+TO\s+([A-Z][A-Z .,'-]{2,})(?:\r?\n|$)/i,
    /\bDESTINATION\s*:?\s*([A-Z][A-Za-z .,'-]{2,})(?:\r?\n|$)/i,
    /\bARRIVING\s+AT\s*:?\s*[\s\S]{0,120}?\b([A-Z]{3})\s*\r?\n([A-Z][A-Za-z .,'-]{2,})(?:\r?\n|$)/i,
    /\bTO\s*:?\s*([A-Z][A-Za-z .,'-]{2,})(?:\r?\n|$)/i,
  ];

  for (const pattern of destinationPatterns) {
    const match = text.match(pattern);
    if (match) {
      return (match[2] || match[1]).replace(/\s+/g, " ").trim();
    }
  }

  return "";
};

const extractFallbackFlightBooking = (text) => {
  const reservation = text.match(/\b(?:RESERVATION CODE|BOOKING REFERENCE|PNR)\s*:?\s*([A-Z0-9-]+)/i);
  const airlines = [...new Set((text.match(/\b[A-Z][A-Z ]{2,}\b/g) || [])
    .map((line) => line.trim())
    .filter((line) => !/RESERVATION|BOOKING|PASSENGER|DEPARTURE|ARRIVING|DEPARTING/.test(line))
    .filter((line) => /AIR|PACIFIC|AIRLINES|AIRWAYS|EXPRESS|INDIGO|EMIRATES|QATAR|DELTA|UNITED|CATHAY/.test(line)))];
  const flightNumbers = [...new Set(text.match(/\b[A-Z]{2}\s*\d{2,4}\b/g) || [])];

  const details = [];
  if (reservation) details.push(`Reservation code: ${reservation[1]}`);
  if (airlines.length > 0) details.push(`Airline: ${airlines[0]}`);
  if (flightNumbers.length > 0) details.push(`Flights: ${flightNumbers.join(", ")}`);

  return details.join("; ");
};

const normalizePlace = (value) => value.replace(/\s+/g, " ").replace(/\s+,/g, ",").trim();

const extractFallbackFlightSegments = (text, fallbackDates) => {
  const firstYear = (fallbackDates[0] || "").slice(0, 4) || new Date().getFullYear().toString();
  const blocks = text.split(/\bDEPARTURE\s*:/i).slice(1);

  return blocks.map((block, index) => {
    const headerDate = block.match(/\b(?:MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUNDAY)?\s*(\d{1,2}\s+[A-Z]{3,9})\b/i);
    const date = headerDate
      ? normalizeFallbackDate(`${headerDate[1]} ${firstYear}`.toUpperCase())
      : fallbackDates[index] || fallbackDates[0] || "";
    const airline = (block.match(/\b(CATHAY PACIFIC|[A-Z][A-Z ]+\s(?:AIRLINES|AIRWAYS|AIR|EXPRESS))\b/) || [])[1] || "";
    const flightNumber = (block.match(/\b[A-Z]{2}\s*\d{2,4}\b/) || [])[0] || "";
    const route = block.match(/\bStatus:\s*Confirmed\s*\r?\n([A-Z]{3})\s*\r?\n([\s\S]*?)\r?\n([A-Z]{3})\s*\r?\n([\s\S]*?)\r?\nArriving At:/i);
    const originCode = route?.[1] || "";
    const origin = route?.[2] ? normalizePlace(route[2]) : "";
    const destinationCode = route?.[3] || "";
    const destination = route?.[4] ? normalizePlace(route[4]) : "";
    const departureTime = (block.match(/\bDeparting At:\s*\r?\n\s*(\d{1,2}:\d{2})/i) || [])[1] || "";
    const arrivalTime = (block.match(/\bArriving At:\s*\r?\n\s*(\d{1,2}:\d{2})/i) || [])[1] || "";
    const duration = (block.match(/\bDuration:\s*([^\r\n]+)/i) || [])[1] || "";

    if (!flightNumber && !origin && !destination) return null;

    const routeText = [origin || originCode, destination || destinationCode].filter(Boolean).join(" to ");
    const timeText = [departureTime && `depart ${departureTime}`, arrivalTime && `arrive ${arrivalTime}`]
      .filter(Boolean)
      .join(", ");
    const descriptionParts = [
      airline,
      routeText,
      timeText,
      duration && `duration ${duration}`,
    ].filter(Boolean);

    return {
      date,
      time: departureTime,
      title: flightNumber ? `Flight ${flightNumber}` : "Flight booking",
      description: descriptionParts.join("; "),
      location: destination || destinationCode,
      category: "transport",
    };
  }).filter(Boolean);
};

const buildFallbackDayWisePlan = (text, dateMatches) => {
  const flightSegments = extractFallbackFlightSegments(text, dateMatches);
  const planDates = dateMatches.length ? dateMatches : [...new Set(flightSegments.map((segment) => segment.date))];

  return planDates.map((date, index) => ({
    day: index + 1,
    date,
    plan: flightSegments
      .filter((segment) => segment.date === date)
      .map(({ date: _date, ...segment }) => segment),
  }));
};

const fallbackAnalyzeTravelDocument = (text) => {
  const type = fallbackClassify(text);
  if (type === "other") return rejectedDocument();

  const dateMatches = extractFallbackDates(text);
  const destination = extractFallbackDestination(text);

  if (!destination || dateMatches.length === 0) {
    return rejectedDocument();
  }

  const dayWisePlan = buildFallbackDayWisePlan(text, dateMatches);

  return normalizeAnalysis({
    status: "SUCCESS",
    trip_type: "Travel Itinerary",
    itinerary: {
      summary: {
        destination,
        start_date: dateMatches[0],
        end_date: dateMatches[1] || "",
      },
      day_wise_plan: dayWisePlan.length ? dayWisePlan : [{ day: 1, date: dateMatches[0], plan: [] }],
      bookings: {
        flight: type === "flight" ? extractFallbackFlightBooking(text) || "Flight booking details found in uploaded document." : "",
        hotel: type === "hotel" ? "Hotel booking details found in uploaded document." : "",
      },
    },
  });
};

const analyzeTravelDocument = async (text) => {
  const client = getOpenAI();
  if (!client) return fallbackAnalyzeTravelDocument(text);

  const response = await client.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [{ role: "user", content: buildDocumentUnderstandingPrompt(text) }],
    temperature: 0,
    response_format: { type: "json_object" },
  });

  return normalizeAnalysis(parseJsonResponse(response.choices[0].message.content));
};

const classifyDocument = async (text) => {
  const analysis = await analyzeTravelDocument(text);
  if (analysis.status !== "SUCCESS") return "other";

  const bookings = analysis.itinerary?.bookings || {};
  if (bookings.flight) return "flight";
  if (bookings.hotel) return "hotel";
  return "travel_ticket";
};

const extractBookingData = async (text) => analyzeTravelDocument(text);

const normalizeCategory = (value) => {
  const category = String(value || "").toLowerCase();
  return ["transport", "accommodation", "food", "attraction", "free_time"].includes(category)
    ? category
    : "transport";
};

const toActivity = (item, destination) => {
  if (typeof item === "string") {
    return {
      time: "",
      title: item,
      description: "",
      location: destination,
      category: "transport",
    };
  }

  if (item && typeof item === "object") {
    return {
      time: item.time || "",
      title: item.title || item.activity || item.description || "Travel booking detail",
      description: item.description || item.details || "",
      location: item.location || destination,
      category: normalizeCategory(item.category),
    };
  }

  return null;
};

const addBookingActivities = (activities, bookings, destination) => {
  if (bookings.flight) {
    activities.push({
      time: "",
      title: "Flight booking",
      description: bookings.flight,
      location: destination,
      category: "transport",
    });
  }

  if (bookings.hotel) {
    activities.push({
      time: "",
      title: "Hotel booking",
      description: bookings.hotel,
      location: destination,
      category: "accommodation",
    });
  }
};

const hasPlannedActivities = (dayPlans) =>
  dayPlans.some((dayPlan) => Array.isArray(dayPlan.plan) && dayPlan.plan.length > 0);

const buildPlanFromBookingSummary = (bookings, dateRange) => {
  const flightNumbers = [...new Set(String(bookings.flight || "").match(/\b[A-Z]{2}\s*\d{2,4}\b/g) || [])];
  if (flightNumbers.length === 0) return [];

  const planCount = Math.max(dateRange.length, flightNumbers.length);
  return Array.from({ length: planCount }, (_, index) => ({
    day: index + 1,
    date: dateRange[index] || "",
    plan: flightNumbers[index]
      ? [
          {
            time: "",
            title: `Flight ${flightNumbers[index]}`,
            description: bookings.flight,
            location: "",
            category: "transport",
          },
        ]
      : [],
  }));
};

const getDateRange = (startDate, endDate) => {
  if (!startDate) return [];

  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${(endDate || startDate)}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return [startDate];
  }

  const dates = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
};

const buildAppItinerary = (extractedDataArray, requestedDays = 3) => {
  const accepted = extractedDataArray.filter((data) => data?.status === "SUCCESS" && data?.itinerary);
  if (accepted.length === 0) {
    throw new Error(REJECTION_MESSAGE);
  }

  const first = accepted[0].itinerary;
  const destination = first.summary?.destination || "";
  const startDate = first.summary?.start_date || "";
  const endDate = first.summary?.end_date || startDate;
  const dateRange = getDateRange(startDate, endDate);
  let dayPlans = first.day_wise_plan?.length ? first.day_wise_plan : [{ day: 1, plan: [] }];
  if (!hasPlannedActivities(dayPlans)) {
    const bookingPlans = buildPlanFromBookingSummary(first.bookings || {}, dateRange);
    if (bookingPlans.length > 0) dayPlans = bookingPlans;
  }
  const extractedDayCount = Math.max(dayPlans.length, dateRange.length, 1);
  const requestedLimit = Number(requestedDays) || extractedDayCount;
  const limit = Math.min(requestedLimit, extractedDayCount);

  const days = Array.from({ length: limit }, (_, index) => {
    const dayPlan = dayPlans[index] || { day: index + 1, plan: [] };
    const activities = (dayPlan.plan || [])
      .map((item) => toActivity(item, destination))
      .filter(Boolean);

    if (activities.length === 0 && index === 0) {
      addBookingActivities(activities, first.bookings || {}, destination);
    }

    return {
      date: dayPlan.date || dateRange[index] || "",
      dayNumber: Number(dayPlan.day) || index + 1,
      activities,
      notes: "",
    };
  });

  const totalActivities = days.reduce((sum, day) => sum + day.activities.length, 0);

  return {
    title: "Travel Itinerary",
    destination,
    startDate,
    endDate,
    days,
    summary: {
      totalDays: days.length,
      totalActivities,
      highlights: [],
      tips: [],
    },
  };
};

const generateItinerary = async (extractedDataArray, days = 3) => buildAppItinerary(extractedDataArray, days);

module.exports = {
  REJECTION_MESSAGE,
  analyzeTravelDocument,
  classifyDocument,
  extractBookingData,
  generateItinerary,
};
