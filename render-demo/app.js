const $ = (s) => document.querySelector(s);
const kes = (cents) =>
  "KES " +
  (cents / 100).toLocaleString("en-KE", {
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  });
const rent = 1000000;
const units = Array.from({ length: 6 }, (_, i) => ({
  code: "A" + (i + 1),
  paid: i === 5 ? 400000 : rent,
  water: 0,
  previous: 100 + i * 10,
  reading: 105 + i * 10,
  rate: 15000,
}));
let selected = units[5];
const water = $("#water"),
  pay = $("#payment"),
  amount = pay.elements.amount;
function row(label, n) {
  const el = document.createElement("div");
  el.className = "row";
  el.innerHTML = "<span>" + label + "</span><strong>" + kes(n) + "</strong>";
  return el;
}
function render() {
  const total = units.reduce((n, u) => n + u.paid, 0);
  $("#collected").textContent = kes(total);
  $("#net").textContent = kes(total - 240000);
  $("#balance").textContent = kes(6 * rent - total);
  $("#due").textContent =
    total === 6 * rent ? "All rent covered" : "A6 has a partial payment";
  $("progress").value = total;
  $("#percent").textContent = (total / (6 * rent)).toLocaleString("en-KE", {
    style: "percent",
    maximumFractionDigits: 2,
  });
  $("#units").replaceChildren(
    ...units.map((u) => {
      const b = document.createElement("button"),
        due = rent - u.paid + u.water;
      b.setAttribute("aria-pressed", String(selected === u));
      b.innerHTML =
        u.code +
        '<span class="' +
        (due ? "owing" : "") +
        '">' +
        (u.paid < rent ? "Partial" : due ? "Water due" : "Paid") +
        "</span><strong>" +
        kes(due) +
        "</strong>";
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
  $("#unit").textContent = "Unit " + selected.code;
  $("#unit").tabIndex = -1;
  $("#lines").replaceChildren(
    row("Monthly rent", rent),
    row("Rent received", selected.paid),
    row("Water billed", selected.water),
    row("Balance due", rent - selected.paid + selected.water),
  );
  $("#receipt").hidden = selected.paid === rent;
  $("#receipt").open = selected.paid < rent;
  amount.value = amount.max = String((rent - selected.paid) / 100);
  water.elements.previous.value = selected.previous;
  water.elements.reading.value = selected.reading;
  water.elements.rate.value = selected.rate / 100;
  $("#status").textContent = "";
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
  if (!water.reportValidity() || !Number.isSafeInteger(cents)) return;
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
    cents > rent - selected.paid
  )
    return;
  selected.paid += cents;
  render();
  $("#status").textContent =
    kes(cents) + " applied to " + selected.code + " in this demo.";
};
$("#reset").onclick = () => location.reload();
render();
