async function fetchConfig() {
  const res = await fetch('/api/config');
  return res.json();
}

function formToPayload(form) {
  const fd = new FormData(form);
  const addOns = fd.getAll('addOns');
  return {
    customerName: fd.get('customerName'),
    customerEmail: fd.get('customerEmail'),
    customerPhone: fd.get('customerPhone'),
    serviceType: fd.get('serviceType'),
    propertyType: fd.get('propertyType'),
    addressLine1: fd.get('addressLine1'),
    postcode: fd.get('postcode'),
    areaName: fd.get('areaName'),
    bookingDate: fd.get('bookingDate'),
    timeslot: fd.get('timeslot'),
    durationHours: Number(fd.get('durationHours')),
    bedrooms: Number(fd.get('bedrooms')),
    bathrooms: Number(fd.get('bathrooms')),
    addOns,
    notes: fd.get('notes')
  };
}

async function updateQuote() {
  const form = document.getElementById('bookingForm');
  if (!form) return;
  const payload = formToPayload(form);
  const res = await fetch('/api/bookings/quote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  document.getElementById('quoteTotal').textContent = `£${Number(data.quotedPrice || 0).toFixed(0)}`;
}

async function init() {
  const config = await fetchConfig();
  const serviceAreas = document.getElementById('serviceAreas');
  const areaSelect = document.getElementById('areaName');
  if (serviceAreas && Array.isArray(config.serviceAreas)) {
    serviceAreas.innerHTML = config.serviceAreas.map(area => `<span>${area}</span>`).join('');
    areaSelect.innerHTML = config.serviceAreas.map(area => `<option value="${area}">${area}</option>`).join('');
  }

  const dateInput = document.getElementById('bookingDate');
  if (dateInput) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    dateInput.min = tomorrow.toISOString().slice(0, 10);
    dateInput.value = dateInput.min;
  }

  const form = document.getElementById('bookingForm');
  if (!form) return;

  form.addEventListener('change', updateQuote);
  form.addEventListener('input', updateQuote);
  await updateQuote();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const message = document.getElementById('bookingMessage');
    message.textContent = 'Submitting booking...';
    const payload = formToPayload(form);

    const res = await fetch('/api/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) {
      message.textContent = data.error || 'Could not submit booking';
      return;
    }
    message.textContent = `Booked successfully. Ref #${data.bookingId} — estimated total £${Number(data.quotedPrice).toFixed(2)}.`;
    form.reset();
    await updateQuote();
  });
}

init().catch(console.error);
