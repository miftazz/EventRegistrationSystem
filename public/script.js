const message = document.getElementById("message");

let currentUser = null;

function showMessage(text) {
  message.textContent = text;
}

function showPage(id) {
  const pages = document.querySelectorAll(".page");
  for (const page of pages) {
    page.classList.add("hidden");
  }
  document.getElementById(id).classList.remove("hidden");
  showMessage("");
}
async function api(url, method, data) {
  const options = {
    method: method || "GET",
    headers: { "Content-Type": "application/json" },
  };
  if (data) {
    options.body = JSON.stringify(data);
  }

  try {
    const response = await fetch(url, options);
    const result = await response.json();

    if (!response.ok) {
      showMessage(result.message);
      return null;
    }
    return result;
  } catch (error) {
    showMessage("Could not reach the server.");
    return null;
  }
}

function addText(parent, tag, text) {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.appendChild(element);
  return element;
}

function addButton(parent, text, onClick, className) {
  const button = document.createElement("button");
  button.textContent = text;
  if (className) {
    button.className = className;
  }
  button.addEventListener("click", onClick);
  parent.appendChild(button);
  return button;
}

function makeEventCard(event) {
  const card = document.createElement("div");
  card.className = "event-card";

  addText(card, "h3", event.title);
  addText(card, "p", "Date: " + event.date.replace("T", " "));
  addText(card, "p", "Venue: " + event.venue);
  addText(
    card,
    "p",
    "Seats left: " + event.availableSeats + " / " + event.seatLimit,
  );
  addText(card, "p", event.description || "No description.");

  return card;
}

function updateButtons() {
  const loggedIn = currentUser !== null;
  const isAdmin = loggedIn && currentUser.role === "admin";

  document.getElementById("loginButton").classList.toggle("hidden", loggedIn);
  document.getElementById("signupButton").classList.toggle("hidden", loggedIn);
  document.getElementById("logoutButton").classList.toggle("hidden", !loggedIn);
  document
    .getElementById("myButton")
    .classList.toggle("hidden", !loggedIn || isAdmin);
  document.getElementById("adminButton").classList.toggle("hidden", !isAdmin);
}

async function loadEvents() {
  const events = await api("/api/events");
  const list = document.getElementById("eventsList");
  list.innerHTML = "";

  if (!events) {
    return;
  }

  for (const event of events) {
    const card = makeEventCard(event);

    if (currentUser === null) {
      addText(card, "p", "Log in to register for this event.");
    } else if (currentUser.role === "user") {
      const button = addButton(card, "Register", () =>
        registerForEvent(event._id),
      );
      button.disabled = event.availableSeats < 1;
    }

    list.appendChild(card);
  }
}

async function loadMyRegistrations() {
  const registrations = await api("/api/my-registrations");
  const list = document.getElementById("myList");
  list.innerHTML = "";

  if (!registrations) {
    return;
  }
  if (registrations.length === 0) {
    list.textContent = "You have not registered for any events yet.";
    return;
  }

  for (const registration of registrations) {
    const card = makeEventCard(registration.event);
    addButton(
      card,
      "Cancel Registration",
      () => cancelRegistration(registration._id),
      "delete-button",
    );
    list.appendChild(card);
  }
}

async function loadAdminEvents() {
  const events = await api("/api/events");
  const list = document.getElementById("adminList");
  list.innerHTML = "";

  if (!events) {
    return;
  }

  for (const event of events) {
    const card = makeEventCard(event);
    addButton(card, "Edit", () => editEvent(event));
    addButton(card, "Delete", () => deleteEvent(event._id), "delete-button");
    list.appendChild(card);
  }
}

async function registerForEvent(id) {
  const result = await api("/api/events/" + id + "/register", "POST");
  if (result) {
    showMessage(result.message);
    loadEvents();
  }
}

async function cancelRegistration(id) {
  const result = await api("/api/registrations/" + id, "DELETE");
  if (result) {
    showMessage(result.message);
    loadMyRegistrations();
  }
}

function editEvent(event) {
  document.getElementById("eventId").value = event._id;
  document.getElementById("eventTitle").value = event.title;
  document.getElementById("eventDate").value = event.date;
  document.getElementById("eventVenue").value = event.venue;
  document.getElementById("eventSeats").value = event.seatLimit;
  document.getElementById("eventDescription").value = event.description || "";
  document.getElementById("eventFormTitle").textContent = "Edit Event";
  document.getElementById("saveButton").textContent = "Update Event";
  window.scrollTo(0, 0);
}

function clearEventForm() {
  document.getElementById("eventForm").reset();
  document.getElementById("eventId").value = "";
  document.getElementById("eventFormTitle").textContent = "Add New Event";
  document.getElementById("saveButton").textContent = "Add Event";
}

async function deleteEvent(id) {
  if (!confirm("Delete this event?")) {
    return;
  }

  const result = await api("/api/admin/events/" + id, "DELETE");
  if (result) {
    showMessage(result.message);
    loadAdminEvents();
  }
}
-document.getElementById("eventsButton").addEventListener("click", () => {
  showPage("eventsPage");
  loadEvents();
});

document.getElementById("loginButton").addEventListener("click", () => {
  showPage("loginPage");
});

document.getElementById("signupButton").addEventListener("click", () => {
  showPage("signupPage");
});

document.getElementById("myButton").addEventListener("click", () => {
  showPage("myPage");
  loadMyRegistrations();
});

document.getElementById("adminButton").addEventListener("click", () => {
  showPage("adminPage");
  loadAdminEvents();
});

document.getElementById("logoutButton").addEventListener("click", async () => {
  const result = await api("/api/logout", "POST");
  if (result) {
    currentUser = null;
    updateButtons();
    showPage("eventsPage");
    loadEvents();
    showMessage(result.message);
  }
});

document
  .getElementById("loginForm")
  .addEventListener("submit", async (event) => {
    event.preventDefault();

    const result = await api("/api/login", "POST", {
      email: document.getElementById("loginEmail").value,
      password: document.getElementById("loginPassword").value,
    });

    if (result) {
      document.getElementById("loginForm").reset();
      currentUser = await api("/api/me");
      updateButtons();
      showPage("eventsPage");
      loadEvents();
      showMessage(result.message);
    }
  });

document
  .getElementById("signupForm")
  .addEventListener("submit", async (event) => {
    event.preventDefault();

    const result = await api("/api/register", "POST", {
      name: document.getElementById("signupName").value,
      email: document.getElementById("signupEmail").value,
      password: document.getElementById("signupPassword").value,
    });

    if (result) {
      document.getElementById("signupForm").reset();
      showPage("loginPage");
      showMessage(result.message);
    }
  });

document
  .getElementById("eventForm")
  .addEventListener("submit", async (event) => {
    event.preventDefault();

    const id = document.getElementById("eventId").value;
    const data = {
      title: document.getElementById("eventTitle").value,
      date: document.getElementById("eventDate").value,
      venue: document.getElementById("eventVenue").value,
      seatLimit: document.getElementById("eventSeats").value,
      description: document.getElementById("eventDescription").value,
    };

    let result;
    if (id) {
      result = await api("/api/admin/events/" + id, "PUT", data);
    } else {
      result = await api("/api/admin/events", "POST", data);
    }

    if (result) {
      showMessage(result.message);
      clearEventForm();
      loadAdminEvents();
    }
  });

document
  .getElementById("clearButton")
  .addEventListener("click", clearEventForm);

async function startPage() {
  currentUser = await api("/api/me");
  updateButtons();
  loadEvents();
}

startPage();
