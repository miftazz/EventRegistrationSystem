require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const session = require("express-session");
const MongoStore = require("connect-mongo");
const bcrypt = require("bcryptjs");

const app = express();
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  throw new Error("SESSION_SECRET must contain at least 32 characters.");
}

app.use(express.json());
app.use(express.static(__dirname + "/public"));

if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

app.use(
  session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
      mongoUrl: process.env.MONGODB_URI,
    }),
    cookie: {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 1000,
    },
  }),
);

const User = mongoose.model(
  "User",
  new mongoose.Schema({
    name: String,
    email: { type: String, unique: true },
    password: String,
    role: String,
  }),
);

const Event = mongoose.model("Event", {
  title: String,
  date: String,
  venue: String,
  description: String,
  seatLimit: Number,
  availableSeats: Number,
});

const registrationSchema = new mongoose.Schema({
  user: String,
  event: String,
});

registrationSchema.index({ user: 1, event: 1 }, { unique: true });

const Registration = mongoose.model("Registration", registrationSchema);

function isText(value, maxLength) {
  return (
    typeof value === "string" &&
    value.trim() !== "" &&
    value.length <= maxLength
  );
}

function isValidId(id) {
  return mongoose.isValidObjectId(id);
}

function eventError(body) {
  if (!isText(body.title, 100)) {
    return "Please enter an event title.";
  }

  if (!isText(body.date, 30) || isNaN(new Date(body.date).getTime())) {
    return "Please enter a valid date.";
  }

  if (!isText(body.venue, 100)) {
    return "Please enter a venue.";
  }

  const seats = Number(body.seatLimit);

  if (!Number.isInteger(seats) || seats < 1 || seats > 10000) {
    return "Seat limit must be a whole number from 1 to 10000.";
  }

  return null;
}

function checkLogin(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({ message: "Please log in first." });
  }
  next();
}

function checkAdmin(req, res, next) {
  if (!req.session.user || req.session.user.role !== "admin") {
    return res.status(403).json({ message: "Admin only." });
  }
  next();
}

async function makeAdmin() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !password) {
    console.log("No admin created. Add ADMIN_EMAIL and ADMIN_PASSWORD to .env");
    return;
  }

  const cleanEmail = email.toLowerCase();
  const oldAdmin = await User.findOne({ email: cleanEmail });

  if (!oldAdmin) {
    const hashed = await bcrypt.hash(password, 10);

    await User.create({
      name: "Admin",
      email: cleanEmail,
      password: hashed,
      role: "admin",
    });

    console.log("Admin account created.");
  }
}

app.get("/api/me", (req, res) => {
  res.json(req.session.user || null);
});

// Sign up
app.post("/api/register", async (req, res) => {
  const { name, email, password } = req.body;

  if (!isText(name, 60) || !isText(email, 100) || !isText(password, 100)) {
    return res.status(400).json({ message: "Please fill in all the fields." });
  }

  const cleanEmail = email.trim().toLowerCase();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ message: "Please enter a valid email." });
  }

  if (password.length < 8) {
    return res.status(400).json({
      message: "Password must be at least 8 characters.",
    });
  }

  const oldUser = await User.findOne({ email: cleanEmail });

  if (oldUser) {
    return res
      .status(400)
      .json({ message: "This email is already registered." });
  }

  const hashed = await bcrypt.hash(password, 10);

  try {
    await User.create({
      name: name.trim(),
      email: cleanEmail,
      password: hashed,
      role: "user",
    });
  } catch (error) {
    if (error.code === 11000) {
      return res
        .status(400)
        .json({ message: "This email is already registered." });
    }
    throw error;
  }

  res.json({ message: "Account created. You can log in now." });
});

// Log in
app.post("/api/login", async (req, res) => {
  const { email, password } = req.body;

  if (!isText(email, 100) || !isText(password, 100)) {
    return res
      .status(400)
      .json({ message: "Please enter your email and password." });
  }

  const user = await User.findOne({ email: email.trim().toLowerCase() });

  if (!user) {
    return res.status(401).json({ message: "Wrong email or password." });
  }

  const correct = await bcrypt.compare(password, user.password);

  if (!correct) {
    return res.status(401).json({ message: "Wrong email or password." });
  }

  req.session.regenerate((error) => {
    if (error) {
      return res.status(500).json({ message: "Could not start your session." });
    }

    req.session.user = {
      id: user._id.toString(),
      name: user.name,
      role: user.role,
    };

    res.json({ message: "Login successful." });
  });
});

app.post("/api/logout", checkLogin, (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("connect.sid");
    res.json({ message: "You have logged out." });
  });
});

app.get("/api/events", async (req, res) => {
  const events = await Event.find().sort({ date: 1 });
  res.json(events);
});

app.get("/api/my-registrations", checkLogin, async (req, res) => {
  const registrations = await Registration.find({ user: req.session.user.id });

  const result = [];

  for (const registration of registrations) {
    const event = await Event.findById(registration.event);

    if (event) {
      result.push({ _id: registration._id, event: event });
    }
  }

  res.json(result);
});

app.post("/api/events/:id/register", checkLogin, async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ message: "Invalid event." });
  }

  const userId = req.session.user.id;
  const eventId = req.params.id;

  const already = await Registration.findOne({
    user: userId,
    event: eventId,
  });

  if (already) {
    return res
      .status(400)
      .json({ message: "You are already registered for this event." });
  }

  const event = await Event.findOneAndUpdate(
    { _id: eventId, availableSeats: { $gt: 0 } },
    { $inc: { availableSeats: -1 } },
    { new: true },
  );

  if (!event) {
    return res
      .status(400)
      .json({ message: "This event is full or does not exist." });
  }

  try {
    await Registration.create({ user: userId, event: eventId });
  } catch (error) {
    await Event.findByIdAndUpdate(eventId, { $inc: { availableSeats: 1 } });

    if (error.code === 11000) {
      return res
        .status(400)
        .json({ message: "You are already registered for this event." });
    }

    throw error;
  }

  res.json({ message: "You are registered for this event." });
});

app.delete("/api/registrations/:id", checkLogin, async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ message: "Invalid registration." });
  }

  const registration = await Registration.findOneAndDelete({
    _id: req.params.id,
    user: req.session.user.id,
  });

  if (!registration) {
    return res.status(404).json({ message: "Registration not found." });
  }

  await Event.findByIdAndUpdate(registration.event, {
    $inc: { availableSeats: 1 },
  });

  res.json({ message: "Registration cancelled." });
});

app.post("/api/admin/events", checkAdmin, async (req, res) => {
  const problem = eventError(req.body);

  if (problem) {
    return res.status(400).json({ message: problem });
  }

  const seats = Number(req.body.seatLimit);

  await Event.create({
    title: req.body.title.trim(),
    date: req.body.date,
    venue: req.body.venue.trim(),
    description:
      typeof req.body.description === "string"
        ? req.body.description.slice(0, 500)
        : "",
    seatLimit: seats,
    availableSeats: seats,
  });

  res.json({ message: "Event added." });
});

app.put("/api/admin/events/:id", checkAdmin, async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ message: "Invalid event." });
  }

  const problem = eventError(req.body);

  if (problem) {
    return res.status(400).json({ message: problem });
  }

  const event = await Event.findById(req.params.id);

  if (!event) {
    return res.status(404).json({ message: "Event not found." });
  }

  const seats = Number(req.body.seatLimit);
  const taken = event.seatLimit - event.availableSeats;

  if (seats < taken) {
    return res.status(400).json({
      message:
        "Seat limit cannot be less than the " + taken + " seats already taken.",
    });
  }

  event.title = req.body.title.trim();
  event.date = req.body.date;
  event.venue = req.body.venue.trim();
  event.description =
    typeof req.body.description === "string"
      ? req.body.description.slice(0, 500)
      : "";
  event.seatLimit = seats;
  event.availableSeats = seats - taken;

  await event.save();

  res.json({ message: "Event updated." });
});

app.delete("/api/admin/events/:id", checkAdmin, async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ message: "Invalid event." });
  }

  const event = await Event.findByIdAndDelete(req.params.id);

  if (!event) {
    return res.status(404).json({ message: "Event not found." });
  }

  await Registration.deleteMany({ event: req.params.id });

  res.json({ message: "Event deleted." });
});

app.use((error, req, res, next) => {
  console.log(error);
  res.status(500).json({ message: "Something went wrong. Please try again." });
});

async function start() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);

    await User.init();
    await Registration.init();

    console.log("Connected to MongoDB.");

    await makeAdmin();

    const port = process.env.PORT || 3000;

    app.listen(port, () => {
      console.log("Server running on port " + port);
    });
  } catch (error) {
    console.log("Could not start the server:", error.message);
  }
}

start();
