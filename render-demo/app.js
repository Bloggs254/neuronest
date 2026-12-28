const $ = (s) => document.querySelector(s);
const kes = (cents) =>
  "KES " +
  (cents / 100).toLocaleString("en-KE", {
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  });
let units = [],
  rent = 0,
  garbage = 0,
  selected,
  step = 0;
const water = $("#water"),
  pay = $("#payment"),
  amount = pay.elements.amount;
const signup = $("#signup"),
  f = signup.elements,
  stages = [...document.querySelectorAll(".stage")];
const prompts = [
  [
    "Create your landlord account",
    "Try registration with fictional details. This demo creates no permanent account and clears on reload.",
  ],
  ["Add your first property", "Start with the building you want to manage."],
  [
    "Set the monthly rent",
    "For A2 through A6, enter A, start at 2 and choose 5 units.",
  ],
  [
    "Set utility charges",
    "Leave unused charges blank. You can enter meter readings on the dashboard.",
  ],
  [
    "Who lives here?",
    "Use fictional names. Leave a unit blank to mark it vacant.",
  ],
  [
    "Choose a payment method",
    "You can record a sample payment later. No bank details or M-Pesa number are needed.",
  ],
  [
    "Review your property",
    "Check the monthly amounts before opening the demo dashboard. Water usage is calculated separately.",
  ],
];
const value = (k) => f.namedItem(k).value.trim();
const cents = (k) => Math.round(Number(value(k)) * 100);
const names = new Map();
function row(label, value) {
  const el = document.createElement("div"),
    n = document.createElement("strong");
  el.className = "row";
  el.append(label, n);
  n.textContent = value;
  return el;
}
function readOccupants() {
  for (const input of $("#residents").querySelectorAll("input"))
    names.set(input.dataset.code, input.value.trim());
}
function go(i) {
  if (step === 4) readOccupants();
  step = i;
  if (i === 4) {
    units = Array.from({ length: Number(value("count")) }, (_, j) => {
      const code = value("prefix").toUpperCase() + (Number(value("start")) + j);
      return {
        code,
        paid: 0,
        water: 0,
        previous: "",
        reading: "",
        rate: cents("rate"),
      };
    });
    $("#residents").replaceChildren(
      ...units.map((u) => {
        const label = document.createElement("label"),
          input = document.createElement("input");
        input.maxLength = 40;
        input.placeholder = "Vacant";
        input.dataset.code = u.code;
        input.value = names.get(u.code) || "";
        label.append(u.code + " · Tenant name", input);
        return label;
      }),
    );
  }
  if (i === 6) {
    rent = cents("rent");
    garbage = cents("garbage");
    units.forEach((u) => {
      u.name = names.get(u.code);
      u.occupied = Boolean(u.name);
    });
    const n = units.filter((u) => u.occupied).length;
    $("#review").replaceChildren(
      row("Organisation", value("org")),
      row(
        "Property",
        [value("building"), value("town")].filter(Boolean).join(", "),
      ),
      row("Occupied", n + " of " + units.length),
      row("Rent due", "Day " + value("day")),
      row("Payments", value("method")),
      row("Rent", kes(n * rent)),
      row("Garbage", kes(n * garbage)),
      row("Water per unit", kes(cents("rate"))),
      row("Monthly total before water", kes(n * (rent + garbage))),
    );
  }
  stages.forEach((el, k) => {
    el.hidden = i !== k;
    el.querySelectorAll("input,select").forEach(
      (input) => (input.disabled = el.hidden),
    );
  });
  $("#title").textContent = prompts[i][0];
  $("#hint").textContent = prompts[i][1];
  $("#step").textContent = i
    ? "Demo setup · Step " + (i + 1) + " of 7"
    : "Landlord registration · Demo";
  $("#track").hidden = !i;
  $("#track").value = i + 1;
  $("#reset").hidden = !i;
  $("#back").hidden = !i;
  $("#sample").hidden = !!i;
  $("#next").textContent =
    i === 0 ? "Create demo account" : i === 6 ? "Open dashboard" : "Continue";
  if (i || document.activeElement !== document.body) $("#title").focus();
  window.scrollTo(0, 0);
}
function dashboard(building, terms) {
  selected = units.find((u) => u.occupied && u.paid < rent) || units[0];
  $("#welcome").hidden = true;
  $("main").hidden = false;
  $("#reset").hidden = false;
  $("#building").textContent = building;
  $("#terms").textContent = terms;
  render();
  $("#building").focus();
  window.scrollTo(0, 0);
}
signup.onsubmit = (e) => {
  e.preventDefault();
  if (step < 6) go(step + 1);
  else
    dashboard(
      value("building"),
      [
        value("org"),
        value("town"),
        "Rent due on day " + value("day"),
        value("method"),
      ]
        .filter(Boolean)
        .join(" · "),
    );
};
$("#back").onclick = () => go(step - 1);
$("#sample").onclick = () => {
  rent = 1000000;
  garbage = 0;
  units = Array.from({ length: 6 }, (_, i) => ({
    code: "A" + (i + 1),
    occupied: true,
    paid: i === 5 ? 400000 : rent,
    water: 0,
    previous: 100 + i * 10,
    reading: 105 + i * 10,
    rate: 15000,
  }));
  dashboard("Sunrise Apartments", "Sample portfolio · Six units");
};
function render() {
  const occupied = units.filter((u) => u.occupied),
    billed = occupied.length * rent,
    total = occupied.reduce((n, u) => n + u.paid, 0);
  $("#collected").textContent = kes(total);
  $("#net").textContent = kes(
    occupied.reduce((n, u) => n + u.water + garbage, 0),
  );
  $("#balance").textContent = kes(billed - total);
  $("#due").textContent = !billed
    ? "All units vacant"
    : total === billed
      ? "All rent covered"
      : "Units with rent due · " + occupied.filter((u) => u.paid < rent).length;
  $("#billed").textContent = "of " + kes(billed) + " billed";
  $("#occupancy").textContent =
    occupied.length + " of " + units.length + " occupied";
  $(".hero progress").max = billed || 1;
  $(".hero progress").value = total;
  $("#percent").textContent = (billed ? total / billed : 0).toLocaleString(
    "en-KE",
    { style: "percent", maximumFractionDigits: 2 },
  );
  $("#units").replaceChildren(
    ...units.map((u) => {
      const b = document.createElement("button"),
        due = u.occupied ? rent - u.paid + u.water + garbage : 0;
      b.setAttribute("aria-pressed", String(selected === u));
      const status = document.createElement("span"),
        balance = document.createElement("strong");
      status.className = due ? "owing" : "";
      status.textContent = !u.occupied
        ? "Vacant"
        : !u.paid
          ? "Unpaid"
          : u.paid < rent
            ? "Partial"
            : due
              ? "Utilities due"
              : "Paid";
      balance.textContent = kes(due);
      b.append(u.code, status, balance);
      b.onclick = () => {
        selected = u;
        render();
        $("#unit").focus({ preventScroll: true });
        if (matchMedia("(max-width:900px)").matches)
          $("#unit").scrollIntoView({ block: "center" });
      };
      return b;
    }),
  );
  $("#unit").textContent =
    "Unit " + selected.code + (selected.name ? " · " + selected.name : "");
  $("#unit").tabIndex = -1;
  $("#status").textContent = "";
  $("#meter").hidden = !selected.occupied;
  $("#receipt").hidden = !selected.occupied || selected.paid === rent;
  if (!selected.occupied) {
    $("#lines").textContent = "Vacant · No charges this month.";
    return;
  }
  $("#lines").replaceChildren(
    row("Monthly rent", kes(rent)),
    row("Rent received", kes(selected.paid)),
    row("Water billed", kes(selected.water)),
    row("Garbage", kes(garbage)),
    row("Balance due", kes(rent - selected.paid + selected.water + garbage)),
  );
  $("#receipt").open = selected.paid < rent;
  amount.value = amount.max = String((rent - selected.paid) / 100);
  water.elements.previous.value = selected.previous;
  water.elements.reading.value = selected.reading;
  water.elements.rate.value = selected.rate ? selected.rate / 100 : "";
  estimate();
}
function estimate() {
  const f = water.elements,
    usage = f.reading.valueAsNumber - f.previous.valueAsNumber;
  f.reading.setCustomValidity(
    usage < 0
      ? "Enter a reading at least as high as the previous reading."
      : "",
  );
  const cents = Math.round(f.rate.valueAsNumber * 100) * usage;
  $("#estimate").textContent = water.matches(":valid")
    ? usage + " units · " + kes(cents)
    : "Check the readings and rate.";
  return cents;
}
water.oninput = estimate;
water.onsubmit = (e) => {
  e.preventDefault();
  const cents = estimate();
  if (
    !selected.occupied ||
    !water.reportValidity() ||
    !Number.isSafeInteger(cents)
  )
    return;
  Object.assign(selected, {
    water: cents,
    previous: water.elements.previous.valueAsNumber,
    reading: water.elements.reading.valueAsNumber,
    rate: Math.round(water.elements.rate.valueAsNumber * 100),
  });
  render();
  $("#status").textContent = "Water bill updated for " + selected.code + ".";
};
pay.onsubmit = (e) => {
  e.preventDefault();
  const cents = Math.round(amount.valueAsNumber * 100);
  if (
    !Number.isSafeInteger(cents) ||
    cents <= 0 ||
    !selected.occupied ||
    cents > rent - selected.paid
  )
    return;
  selected.paid += cents;
  render();
  $("#status").textContent =
    kes(cents) + " applied to " + selected.code + " in this demo.";
};
$("#reset").onclick = () => location.reload();
go(0);
