// ── STATE ──────────────────────────────────────────────────────
let currentStaff = "priya";
let leaveType = "casual";
let darkMode = false;
let aptStates = {};
let serviceCatalog = [];
let SERVICE_TYPES = { indoor: [], outdoor: [] };
let allClients = []; // Global client list from db.json
let currentFilter = ''; // Track active indoor/outdoor filter

// ── INIT ────────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", async () => {
  setDate();
  await loadServiceCatalog();
  await syncLiveAppointments();
  loadStaff("priya");
  buildCalendar();
  updateLiveClock();
  
  // Initial render of clients if on the records page
  if (document.getElementById("clientList")) {
    renderClients();
  }
  
  // Auto-refresh timeline and dashboard card every 30 seconds
  setInterval(() => {
    const s = STAFF_DATA[currentStaff];
    if (typeof buildDashboard === 'function') buildDashboard(s);
    if (typeof refreshTimeline === 'function') refreshTimeline();
  }, 30000);

  // Update clock every second
  setInterval(updateLiveClock, 1000);
  
  // Sync with db.json every 2 minutes
  setInterval(() => {
    syncLiveAppointments();
  }, 120000);
});

// ── NOTIFICATIONS ───────────────────────────────────────────────
function toggleNotifPanel() {
  const panel = document.getElementById("notifPanel");
  panel.classList.toggle("hidden");
}
window.addEventListener("click", (e) => {
  if (!e.target.closest(".notif-btn") && !e.target.closest(".notif-panel")) {
    document.getElementById("notifPanel")?.classList.add("hidden");
  }
  if (
    !e.target.closest(".custom-select-btn") &&
    !e.target.closest(".custom-select-menu")
  ) {
    document.getElementById("staffDropdown")?.classList.add("hidden");
  }
});

function setDate() {
  const d = new Date();
  document.getElementById("todayDate").textContent = d.toLocaleDateString(
    "en-IN",
    { weekday: "long", day: "numeric", month: "long", year: "numeric" },
  );
  const h = d.getHours();
}

function updateLiveClock() {
  const now = new Date();
  const timeStr = now.toLocaleTimeString("en-IN", { 
    hour: 'numeric', 
    minute: '2-digit', 
    second: '2-digit',
    hour12: true 
  });
  const el = document.getElementById("liveClock");
  if (el) el.textContent = timeStr;
}

function getGreeting() {
  const d = new Date();
  const h = d.getHours();
  const greet = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const el = document.getElementById("greeting");
  if (el) el.textContent = greet + ", " + "Priya ✨";
}

async function loadServiceCatalog() {
  try {
    const response = await fetch("db.json");
    const data = await response.json();
    serviceCatalog = (data.services || []).map(s => {
      if (data.serviceTypes?.indoor?.includes(s.id)) s.type = 'indoor';
      if (data.serviceTypes?.outdoor?.includes(s.id)) s.type = 'outdoor';
      return s;
    });
    
    // Sort alphabetically for better UX
    serviceCatalog.sort((a, b) => a.name.localeCompare(b.name));
    
    allClients = data.clients || []; 
    SERVICE_TYPES = data.serviceTypes || { indoor: [], outdoor: [] };
    
    renderServiceMenu();
    
    // Populate any existing service dropdowns
    const select = document.getElementById("addServiceSelect");
    if (select) {
      select.innerHTML = serviceCatalog.map(s => `<option value="${s.id}">${s.name} - ₹${s.price.toLocaleString("en-IN")}</option>`).join("");
    }
  } catch (error) {
    console.error("Unable to load services/clients from db.json", error);
  }
}

async function syncLiveAppointments() {
  try {
    const response = await fetch("db.json");
    const data = await response.json();
    const liveApts = data.appointments || [];
    
    Object.keys(STAFF_DATA).forEach(staffId => {
      const staffApts = STAFF_DATA[staffId].appointments;
      const remoteApts = liveApts.filter(la => la.staff === staffId);
      
      let changed = false;

      remoteApts.forEach(ra => {
        const localIdx = staffApts.findIndex(la => la.id === ra.id);
        if (localIdx === -1) {
          staffApts.push(ra);
          if (!aptStates[ra.id]) aptStates[ra.id] = ra.status;
          changed = true;
        } else {
          // Update existing if anything changed
          if (JSON.stringify(staffApts[localIdx]) !== JSON.stringify(ra)) {
             staffApts[localIdx] = ra;
             changed = true;
          }
        }
      });
      
      if (changed) {
        staffApts.sort((a, b) => a.time.localeCompare(b.time));
        if (staffId === currentStaff) {
           refreshTimeline();
        }
      }
    });
  } catch (error) {
    console.error("Unable to sync appointments", error);
  }
}

function renderServiceMenu() {
  const body = document.getElementById("cheatSheetBody");
  if (!body) return;
  if (!serviceCatalog.length) {
    body.innerHTML = `<tr><td colspan="3" style="padding: 16px; color: var(--muted);">No services available right now.</td></tr>`;
    return;
  }

  const maleServices = serviceCatalog.filter(s => s.gender === 'male' || s.gender === 'men');
  const femaleServices = serviceCatalog.filter(s => s.gender === 'female' || s.gender === 'women');
  const unisexServices = serviceCatalog.filter(s => !['male', 'men', 'female', 'women'].includes(s.gender?.toLowerCase()));

  let html = "";

  if (femaleServices.length) {
    html += `<tr class="cs-category-row"><td colspan="3" style="background: var(--muted-bg); padding: 8px 16px; font-weight: 700; color: #ec4899; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; cursor:pointer;" onclick="filterLiveAppointments('')">👩 Female Services</td></tr>`;
    html += renderRows(femaleServices);
  }
  if (maleServices.length) {
    html += `<tr class="cs-category-row"><td colspan="3" style="background: var(--muted-bg); padding: 8px 16px; font-weight: 700; color: #3b82f6; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em;">👨 Male Services</td></tr>`;
    html += renderRows(maleServices);
  }
  if (unisexServices.length) {
    html += `<tr class="cs-category-row"><td colspan="3" style="background: var(--muted-bg); padding: 8px 16px; font-weight: 700; color: var(--primary); font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em;">⚥ Unisex Services</td></tr>`;
    html += renderRows(unisexServices);
  }

  body.innerHTML = html;
}

function renderRows(services) {
  return services.map(s => `
    <tr class="cs-row" data-type="${s.type || ''}">
      <td style="padding: 12px 16px; border-bottom: 1px solid var(--border); font-weight:600;">${s.name}</td>
      <td style="padding: 12px 16px; border-bottom: 1px solid var(--border); color:var(--muted);">${s.duration} mins</td>
      <td style="padding: 12px 16px; border-bottom: 1px solid var(--border);">₹${s.price.toLocaleString("en-IN")}</td>
    </tr>
  `).join("");
}



// ── TOAST NOTIFICATIONS ─────────────────────────────────────────
function showToast(message, type = "success", icon = "✅") {
  const container = document.getElementById("toastContainer");
  if (!container) return;
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.innerHTML = `<span style="font-size:18px">${icon}</span> <span>${message}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.classList.add("fade-out");
    toast.addEventListener("animationend", () => toast.remove());
  }, 3000);
}

// ── LOAD STAFF ───────────────────────────────────────────────────
function loadStaff(id) {
  currentStaff = id;
  const s = STAFF_DATA[id];
  aptStates = {};
  s.appointments.forEach((a) => {
    aptStates[a.id] = a.status;
  });

  // Update header and sidebar info
  const displayName = localStorage.getItem('loggedInUser') || s.name;
  const greetEl = document.getElementById("greeting");
  if (greetEl) {
    greetEl.textContent =
      (new Date().getHours() < 12
        ? "Good morning"
        : new Date().getHours() < 17
          ? "Good afternoon"
          : "Good evening") +
      ", " +
      displayName.split(" ")[0] +
      " ✨";
  }
  const shiftEl = document.getElementById("shiftLine");
  if (shiftEl) shiftEl.textContent = s.shift;

  // Header + sidebar
  const initials = displayName.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2);
  ["headerAvatar", "sidebarAvatar", "profileAvatar"].forEach((id) =>
    setEl(id, initials),
  );
  ["headerName", "sidebarName", "profileName"].forEach((id) =>
    setEl(id, displayName),
  );
  ["headerRole", "profileRole"].forEach((id) => setEl(id, s.role));
  const sidebarRoleEl = document.getElementById("sidebarRole");
  if (sidebarRoleEl) {
    sidebarRoleEl.textContent = s.role + " · " + s.shift.split("–")[0].trim();
  }

  // Status
  const statusLabel =
    s.status === "active"
      ? "● On Duty"
      : s.status === "on-break"
        ? "● On Break"
        : "● Off Duty";
  const statusClass =
    s.status === "active"
      ? "active"
      : s.status === "on-break"
        ? "break"
        : "off";
  const headerStatus = document.getElementById("headerStatus");
  if (headerStatus) {
    headerStatus.textContent = statusLabel;
    headerStatus.className = "status-badge " + statusClass;
  }
  const sidebarDot = document.getElementById("sidebarDot");
  if (sidebarDot) sidebarDot.className = "status-dot " + statusClass;
  const profileStatus = document.getElementById("profileStatus");
  if (profileStatus) profileStatus.textContent = statusLabel;

  // Profile
  setEl("pShift", s.shift);
  setEl("pPhone", s.phone);
  setEl("pEmail", s.email);
  if (s.currentClient) {
    show("pCurrentRow");
    setEl("pCurrent", s.currentClient);
  } else hide("pCurrentRow");
  if (s.nextClient) {
    show("pNextRow");
    setEl("pNext", s.nextClient + " at " + s.nextTime);
  } else hide("pNextRow");

  // Specialties
  const specialtiesEl = document.getElementById("specialties");
  if (specialtiesEl) {
    specialtiesEl.innerHTML = s.specialties
      .map((sp) => `<span class="specialty-tag">${sp}</span>`)
      .join("");
  }

  buildStats(s);
  buildDashboard(s);
  if (typeof buildTimeline === 'function') buildTimeline(s);
  if (typeof buildLeave === 'function') buildLeave(s);
  if (typeof buildClients === 'function') buildClients(s);
}

function toggleStaffDropdown() {
  document.getElementById("staffDropdown").classList.toggle("hidden");
}

function switchStaff(id) {
  toggleStaffDropdown();
  const content = document.querySelector(".content");
  content.style.opacity = "0";
  content.style.transition = "opacity 0.2s";
  setTimeout(() => {
    loadStaff(id);
    content.style.opacity = "1";
  }, 200);
}

// ── STATS ────────────────────────────────────────────────────────
function buildStats(s) {
  const comp = Math.round((s.completedToday / s.todayAppointments) * 100) || 0;
  const cards = [
    {
      icon: "✅",
      bg: "#e8f7f0",
      label: "Appointments",
      value: `${s.completedToday}/${s.todayAppointments}`,
      sub: `${comp}% done today`,
      bar: comp,
      barColor: "#2d9e6b",
    },
    {
      icon: "⏱",
      bg: "#fdf4e0",
      label: "Avg Service Time",
      value: `${s.avgServiceTime} min`,
      sub: "Per appointment",
      bar: null,
    },
    {
      icon: "📅",
      bg: "#e8f4fd",
      label: "Attendance",
      value: `${s.attendance}%`,
      sub: "Current month",
      bar: s.attendance,
      barColor: "#2980b9",
    }
  ];

  const grid = document.getElementById("statsGrid");
  if (!grid) return;
  grid.innerHTML = cards
    .map(
      (c, i) => `
    <div class="stat-card" style="animation-delay:${i * 0.05}s">
      <div class="stat-icon" style="background:${c.bg}">${c.icon}</div>
      <div class="stat-label">${c.label}</div>
      <div class="stat-value">${c.value}</div>
      <div class="stat-sub">${c.sub}</div>
      ${c.bar !== null ? `<div class="stat-bar-track"><div class="stat-bar-fill" data-width="${Math.min(100, c.bar)}%" style="background:${c.barColor}"></div></div>` : ""}
    </div>`,
    )
    .join("");

  // Trigger bar animations after render
  setTimeout(() => {
    document.querySelectorAll(".stat-bar-fill").forEach((bar) => {
      bar.style.width = bar.getAttribute("data-width");
    });
  }, 50);
}

// ── DASHBOARD ENHANCEMENTS ──────────────────────────────────────
function buildDashboard(s) {
  updateNextClientCard(s);
  buildDashboardTimeline(s);
}

function updateNextClientCard(s) {
  const card = document.getElementById("nextClientCard");
  if (!card) return;

  const nextApt = s.appointments.find(a => (aptStates[a.id] || a.status) === "in-progress") || 
                  s.appointments.find(a => (aptStates[a.id] || a.status) === "upcoming");
  
  if (!nextApt) {
    card.innerHTML = `
      <div class="card-head"><div class="card-title">Next Up</div></div>
      <div style="padding: 40px 20px; text-align: center; color: var(--muted);">
        <div style="font-size: 32px; margin-bottom: 12px;">🎉</div>
        <div style="font-weight: 600;">No more appointments!</div>
        <div style="font-size: 12px; margin-top: 4px;">Time to relax or help a colleague.</div>
      </div>`;
    return;
  }

  // Store active appointment globally for modals
  window.currentActiveApt = nextApt;

  const aptStatus = aptStates[nextApt.id] || nextApt.status;

  document.getElementById("ncName").textContent = nextApt.client;
  document.getElementById("ncService").textContent = nextApt.service;
  document.getElementById("ncTime").textContent = nextApt.time;
  document.getElementById("ncDuration").textContent = nextApt.duration + " min";
  document.getElementById("ncPrice").textContent = "₹" + nextApt.price.toLocaleString("en-IN");
  document.getElementById("ncAvatar").textContent = nextApt.client.split(' ').map(n => n[0]).join('');
  
  // Update badge based on time and status
  const badge = card.querySelector(".badge");
  if (aptStatus === "in-progress") {
    badge.textContent = "In Progress";
    badge.style.background = "var(--success-bg)";
    badge.style.color = "var(--success)";
  } else {
    const [h, m] = nextApt.time.split(':').map(Number);
    const aptMins = h * 60 + m;
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const diff = aptMins - nowMins;
    
    if (diff <= 0) {
      badge.textContent = "Overdue";
      badge.style.background = "var(--danger-bg)";
      badge.style.color = "var(--danger)";
    } else if (diff < 30) {
      badge.textContent = `Starts in ${diff} mins`;
      badge.style.background = "var(--warning-bg)";
      badge.style.color = "var(--warning)";
    } else {
      badge.textContent = "Upcoming Today";
      badge.style.background = "var(--primary-light)";
      badge.style.color = "var(--primary)";
    }
  }

  // Action Buttons
  const btnContainer = document.getElementById("ncActionButtons");
  if (btnContainer) {
    if (aptStatus === "in-progress") {
      btnContainer.innerHTML = `
        <button class="btn-secondary ripple" style="flex: 1; height: 44px; font-weight: 600;" onclick="openAddServiceModal()">➕ Add Service</button>
        <button class="btn-primary ripple" style="flex: 1; height: 44px; font-weight: 600;" onclick="openCheckoutModal()">💳 Checkout</button>
      `;
    } else {
      btnContainer.innerHTML = `
        <button class="btn-primary ripple" style="flex: 2; height: 44px; font-weight: 600;" onclick="startNextApt()">▶ Start Service</button>
        <button class="btn-secondary ripple" id="ncWhatsAppBtn" style="flex: 1; height: 44px; display: flex; align-items: center; justify-content: center; background: #25D366; color: white; border: none;" title="Send WhatsApp Reminder">
          <span style="font-size: 18px;">💬</span>
        </button>
      `;
      const waBtn = document.getElementById("ncWhatsAppBtn");
      if (waBtn && nextApt.phone) {
        waBtn.onclick = () => {
          let phoneNum = String(nextApt.phone).replace(/\D/g, '');
          if (phoneNum.length === 10) phoneNum = '91' + phoneNum;
          const msg = encodeURIComponent(`Hi ${nextApt.client}, this is a reminder from GlowSuite for your ${nextApt.service} appointment at ${nextApt.time}. We look forward to seeing you!`);
          window.open(`https://wa.me/${phoneNum}?text=${msg}`, '_blank');
        };
      }
    }
  }
}

// ── SERVICE ACTIONS ───────────────────────────────────────────────
function startNextApt() {
  const s = STAFF_DATA[currentStaff];
  // Priority 1: Use the appointment currently being focused in the card
  let targetApt = window.currentActiveApt;
  
  // Priority 2: Fallback to the first upcoming appointment if window state is lost
  if (!targetApt || (aptStates[targetApt.id] || targetApt.status) !== 'upcoming') {
    targetApt = s.appointments.find(a => (aptStates[a.id] || a.status) === "upcoming");
  }

  if (targetApt) {
    console.log("Starting service for:", targetApt.client, targetApt.id);
    aptStates[targetApt.id] = "in-progress";
    showToast(`Service started for ${targetApt.client}!`, "success", "▶");
    buildDashboard(s);
    if (typeof refreshTimeline === 'function') refreshTimeline();
  } else {
    showToast("No upcoming appointments to start.", "info", "📅");
  }
}

// Bind to window to ensure HTML onclick works
window.startNextApt = startNextApt;
window.startApt = startApt;
window.doneApt = doneApt;

function openAddServiceModal() {
  const overlay = document.getElementById("addServiceModalOverlay");
  const select = document.getElementById("addServiceSelect");
  if (!overlay || !select) return;
  
  // Add a placeholder and populate
  let options = `<option value="" disabled selected>Select a service to add...</option>`;
  options += serviceCatalog.map(s => `<option value="${s.id}">${s.name} - ₹${s.price.toLocaleString("en-IN")}</option>`).join("");
  
  select.innerHTML = options;
  overlay.classList.remove("hidden");
}

function closeAddServiceModal() {
  const overlay = document.getElementById("addServiceModalOverlay");
  if (overlay) overlay.classList.add("hidden");
}

function confirmAddService() {
  const select = document.getElementById("addServiceSelect");
  if (!select || !window.currentActiveApt) return;
  const svcId = select.value;
  const svc = serviceCatalog.find(s => s.id === svcId);
  if (svc) {
    window.currentActiveApt.service += " + " + svc.name;
    window.currentActiveApt.price += svc.price;
    window.currentActiveApt.duration += parseInt(svc.duration);
    showToast(`Added ${svc.name} to appointment`);
    if (typeof buildDashboard === 'function') buildDashboard(STAFF_DATA[currentStaff]);
  }
  closeAddServiceModal();
}

function openCheckoutModal() {
  const overlay = document.getElementById("checkoutModalOverlay");
  if (!overlay || !window.currentActiveApt) return;
  
  document.getElementById("coClientName").textContent = window.currentActiveApt.client;
  document.getElementById("coServices").textContent = window.currentActiveApt.service;
  document.getElementById("coTotalAmount").textContent = "₹" + window.currentActiveApt.price.toLocaleString("en-IN");
  
  overlay.classList.remove("hidden");
}

function closeCheckoutModal() {
  const overlay = document.getElementById("checkoutModalOverlay");
  if (overlay) overlay.classList.add("hidden");
}

function confirmCheckout() {
  if (window.currentActiveApt) {
    aptStates[window.currentActiveApt.id] = "done";
    STAFF_DATA[currentStaff].completedToday = (STAFF_DATA[currentStaff].completedToday || 0) + 1;
    STAFF_DATA[currentStaff].earnedRevenue = (STAFF_DATA[currentStaff].earnedRevenue || 0) + window.currentActiveApt.price;
    showToast(`Checkout completed! ₹${window.currentActiveApt.price.toLocaleString("en-IN")} collected.`, "success", "💳");
    if (typeof buildDashboard === 'function') buildDashboard(STAFF_DATA[currentStaff]);
  }
  closeCheckoutModal();
}


function buildDashboardTimeline(s) {
  const timelineEl = document.getElementById("dashboardTimeline");
  if (!timelineEl) return;
  
  // Show only first 3 non-completed appointments
  const upcoming = s.appointments.filter(a => (aptStates[a.id] || a.status) !== "done").slice(0, 3);
  
  if (upcoming.length === 0) {
    timelineEl.innerHTML = '<div style="padding: 20px; text-align: center; color: var(--muted); font-size: 13px;">All clear for today!</div>';
    return;
  }

  timelineEl.innerHTML = upcoming.map(a => `
    <div class="apt-item ${aptStates[a.id] || a.status}" onclick="window.location.href='schedule.html'">
      <div class="apt-main" style="padding: 8px 12px;">
        <div class="apt-time-col" style="width: 40px;">
          <div class="apt-time-txt" style="font-size: 9px;">${a.time}</div>
        </div>
        <div class="apt-info">
          <div class="apt-client" style="font-size: 12px;">${a.client}</div>
          <div class="apt-service" style="font-size: 11px;">${a.service}</div>
        </div>
        <div class="apt-badge ${aptStates[a.id] || a.status}" style="font-size: 9px; padding: 2px 6px;">
          ${(aptStates[a.id] || a.status) === 'in-progress' ? 'Active' : 'Next'}
        </div>
      </div>
    </div>
  `).join("");
}

function buildMiniChart(s) {
  const canvas = document.getElementById("miniPerfChart");
  if (!canvas) return;
  
  const ctx = canvas.getContext("2d");
  const data = s.weeklyRevenue;
  const max = Math.max(...data, 1);
  const W = canvas.width = canvas.offsetWidth;
  const H = canvas.height = canvas.offsetHeight;
  
  ctx.clearRect(0, 0, W, H);
  
  // Simple area chart
  const pad = 10;
  const gW = W - (pad * 2);
  const gH = H - (pad * 2);
  const stepX = gW / (data.length - 1);
  
  const grad = ctx.createLinearGradient(0, pad, 0, H - pad);
  grad.addColorStop(0, "rgba(26, 107, 138, 0.2)");
  grad.addColorStop(1, "rgba(26, 107, 138, 0)");
  
  ctx.beginPath();
  data.forEach((v, i) => {
    const x = pad + i * stepX;
    const y = pad + gH - (v / max) * gH;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.lineTo(pad + (data.length - 1) * stepX, H - pad);
  ctx.lineTo(pad, H - pad);
  ctx.fillStyle = grad;
  ctx.fill();
  
  ctx.beginPath();
  ctx.strokeStyle = "var(--primary)";
  ctx.lineWidth = 2;
  data.forEach((v, i) => {
    const x = pad + i * stepX;
    const y = pad + gH - (v / max) * gH;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.stroke();
}



// ── TIMELINE ─────────────────────────────────────────────────────
function buildTimeline(s, typeFilter = '') {
  const done = Object.values(aptStates).filter((v) => v === "done").length;
  const upcoming = Object.values(aptStates).filter(
    (v) => v === "upcoming",
  ).length;
  
  const subEl = document.getElementById("aptSub");
  const upcEl = document.getElementById("aptUpcoming");
  
  if (subEl) subEl.textContent = `${done} of ${s.appointments.length} completed`;
  if (upcEl) upcEl.textContent = `${upcoming} upcoming`;
  
  const timeline = document.getElementById("timeline");
  if (!timeline) return;

  let appointments = s.appointments;
  if (typeFilter) {
    appointments = appointments.filter(a => {
      const svc = serviceCatalog.find(sc => sc.name === a.service);
      return svc && svc.type === typeFilter;
    });
    // Add a clear filter button if filtering
    if (subEl) subEl.innerHTML = `<span style="color:var(--primary);cursor:pointer;font-weight:700;" onclick="refreshTimeline()">✕ Clear ${typeFilter} filter</span>`;
  }

  timeline.innerHTML = appointments.length > 0 
    ? appointments.map((a) => renderApt(a)).join("")
    : `<div style="padding:40px;text-align:center;color:var(--muted);font-size:13px;">No ${typeFilter} appointments for today.</div>`;

  // Setup drag and drop
  const items = timeline.querySelectorAll(".apt-item");
  items.forEach((item) => {
    item.addEventListener("dragstart", handleDragStart);
    item.addEventListener("dragover", handleDragOver);
    item.addEventListener("drop", handleDrop);
    item.addEventListener("dragenter", handleDragEnter);
    item.addEventListener("dragleave", handleDragLeave);
    item.addEventListener("dragend", handleDragEnd);
  });
}

function filterLiveAppointments(type) {
  const s = STAFF_DATA[currentStaff];
  currentFilter = type; // Save filter globally
  buildTimeline(s, type);
  showToast(type ? `Showing ${type} appointments` : "Showing all appointments", "info", "🔍");
}

window.filterLiveAppointments = filterLiveAppointments;

let draggedApt = null;
function handleDragStart(e) {
  draggedApt = this;
  this.classList.add("dragging");
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/html", this.innerHTML);
}
function handleDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = "move";
  return false;
}
function handleDragEnter(e) {
  if (this !== draggedApt) this.classList.add("drag-over");
}
function handleDragLeave(e) {
  this.classList.remove("drag-over");
}
function handleDrop(e) {
  e.stopPropagation();
  this.classList.remove("drag-over");
  if (draggedApt !== this) {
    const s = STAFF_DATA[currentStaff];
    const draggedId = draggedApt.id.replace("apt-", "");
    const targetId = this.id.replace("apt-", "");
    const draggedIdx = s.appointments.findIndex((a) => a.id === draggedId);
    const targetIdx = s.appointments.findIndex((a) => a.id === targetId);

    // Swap
    const temp = s.appointments[draggedIdx];
    s.appointments[draggedIdx] = s.appointments[targetIdx];
    s.appointments[targetIdx] = temp;

    showToast("Schedule updated!", "success", "🔄");
    buildTimeline(s);
  }
  return false;
}
function handleDragEnd(e) {
  this.classList.remove("dragging");
}

function renderApt(a) {
  const [h, m] = String(a.time).split(":").map(Number);
  const startMins = h * 60 + m;
  const duration = a.duration || 60;
  const endMins = startMins + duration;
  
  const now = new Date();
  const currentMins = now.getHours() * 60 + now.getMinutes();

  // Determine auto-status based on current time
  let autoStatus = "upcoming";
  if (currentMins > endMins) {
    autoStatus = "done";
  } else if (currentMins >= startMins) {
    autoStatus = "in-progress";
  }

  // Use manual state if exists, otherwise use auto-status
  const st = aptStates[a.id] || autoStatus;
  
  const dotCls =
    st === "done"
      ? "done-dot"
      : st === "in-progress"
        ? "progress-dot"
        : "upcoming-dot";
  
  const badgeTxt =
    st === "done" ? "Done" : st === "in-progress" ? "In Progress" : "Upcoming";

  // WhatsApp logic
  let waBtn = "";
  if (st === "upcoming" && a.phone) {
    const waMsg = encodeURIComponent(
      `Hi ${a.client}, this is a friendly reminder from Medhika Arts for your ${a.service} appointment today at ${a.time}. We look forward to seeing you! ✨`,
    );
    let phoneNum = String(a.phone).replace(/\D/g, '');
    if (phoneNum.length === 10) phoneNum = '91' + phoneNum;
    const waLink = `https://wa.me/${phoneNum}?text=${waMsg}`.replace(/'/g, "%27");
    waBtn = `<button class="btn-outline ripple" style="padding:4px 8px;font-size:11px;border-color:#25D366;color:#25D366;background:rgba(37,211,102,0.1);margin-right:4px;" onclick="window.open('${waLink}', '_blank'); event.stopPropagation();" title="Send WhatsApp Reminder">💬 Remind</button>`;
  }

  const actionBtn =
    st === "upcoming"
      ? `${waBtn} <button class="btn-start ripple" onclick="startApt('${a.id}',event)">▶ Start</button>`
      : st === "in-progress"
        ? `<button class="btn-done ripple" onclick="doneApt('${a.id}',event)">✔ Done</button>`
        : '<span style="color:#2d9e6b;font-size:17px">✓</span>';
  
  let liveIndicator = "";
  let itemStyle = "";
  let timeLabel = a.time;
  let dynamicBadge = "";

  if (currentMins >= startMins && currentMins <= endMins) {
    const pct = Math.max(
      0,
      Math.min(100, ((currentMins - startMins) / duration) * 100),
    );
    liveIndicator = `
      <div style="padding: 0 14px 12px;">
        <div style="display:flex;justify-content:space-between;font-size:10px;color:var(--primary);margin-bottom:4px;font-weight:600;">
          <span style="animation:pulse 2s infinite">● Happening Now</span>
          <span>${Math.round(duration - (currentMins - startMins))} min left</span>
        </div>
        <div style="height:5px;background:var(--primary-light);border-radius:3px;overflow:hidden;">
          <div style="height:100%;background:var(--primary);width:${pct}%;transition:width 1s linear;"></div>
        </div>
      </div>
    `;
    itemStyle = `border-color:var(--primary);box-shadow:0 4px 16px rgba(120,40,100,.15);`;
  } else if (currentMins > endMins && st !== "done") {
    itemStyle = `border-left: 4px solid var(--danger);`;
    dynamicBadge = `<span style="font-size:10px;color:var(--danger);font-weight:600;margin-left:8px;">⚠️ Overdue</span>`;
  }

  const detail = `
    <div class="apt-detail" id="detail-${a.id}">
      <div class="apt-detail-row">
        <span>📞 ${a.phone || "—"}</span>
        <span>⏱ ${a.duration} min</span>
        <span>₹${a.price.toLocaleString("en-IN")}</span>
        ${a.notes ? `<span>📝 ${a.notes}</span>` : ""}
      </div>
    </div>`;
  return `
    <div class="apt-item ${st}" id="apt-${a.id}" draggable="true" onclick="toggleApt('${a.id}')" style="animation:fadeUp 0.3s backwards;animation-delay:0.1s; ${itemStyle}">
      <div class="apt-main">
        <div class="apt-time-col">
          <div class="apt-dot ${dotCls}"></div>
          <div class="apt-time-txt">${timeLabel}</div>
        </div>
        <div class="apt-info">
          <div class="apt-client" style="display: flex; align-items: center; gap: 8px;">
            ${a.client} ${dynamicBadge}
            <span style="font-size: 11px; color: var(--muted); font-weight: normal;">📞 ${a.phone || "No phone"}</span>
          </div>
          <div class="apt-service">✂ ${a.service}</div>
        </div>
        <div class="apt-actions">
          <span class="apt-badge ${st}">${badgeTxt}</span>
          ${actionBtn}
          <span class="apt-expand" id="exp-${a.id}">›</span>
        </div>
      </div>
      ${liveIndicator}
      ${detail}
    </div>`;
}

function toggleApt(id) {
  const det = document.getElementById("detail-" + id);
  const exp = document.getElementById("exp-" + id);
  det.classList.toggle("show");
  exp.classList.toggle("open");
}

function openAddAptModal() {
  document.getElementById("addAptModalOverlay").classList.remove("hidden");
}

function closeAddAptModal() {
  document.getElementById("addAptModalOverlay").classList.add("hidden");
}

function submitNewAppointment() {
  const client = document.getElementById("newAptClient").value;
  const phone = document.getElementById("newAptPhone").value;
  const service = document.getElementById("newAptService").value;
  const time = document.getElementById("newAptTime").value;
  const duration =
    parseInt(document.getElementById("newAptDuration").value) || 60;

  if (!client || !service || !time) {
    showToast("Please fill all required fields", "warning", "⚠️");
    return;
  }

  const s = STAFF_DATA[currentStaff];
  const newId = "a" + Date.now();

  s.appointments.push({
    id: newId,
    time: time,
    client: client,
    service: service,
    duration: duration,
    price: 0,
    status: "upcoming",
    phone: phone,
  });

  // Sort by time
  s.appointments.sort((a, b) => {
    const tA = a.time.replace(":", "");
    const tB = b.time.replace(":", "");
    return tA - tB;
  });

  aptStates[newId] = "upcoming";
  closeAddAptModal();
  buildTimeline(s);
  showToast("Appointment added!", "success", "🗓️");

  // Clear form
  document.getElementById("newAptClient").value = "";
  document.getElementById("newAptPhone").value = "";
  document.getElementById("newAptService").value = "";
  document.getElementById("newAptTime").value = "";
}

function startApt(id, e) {
  if (e) e.stopPropagation();
  aptStates[id] = "in-progress";
  showToast("Appointment started!", "success", "▶");
  const s = STAFF_DATA[currentStaff];
  buildDashboard(s);
  refreshTimeline();
}

function doneApt(id, e) {
  if (e) e.stopPropagation();
  aptStates[id] = "done";
  showToast("Service completed successfully!", "success", "🎉");
  if (typeof confetti === "function") {
    confetti({
      particleCount: 100,
      spread: 70,
      origin: { y: 0.6 },
      colors: ["#a04090", "#e0904a", "#2d9e6b", "#f0a500"],
    });
  }
  const s = STAFF_DATA[currentStaff];
  buildDashboard(s);
  refreshTimeline();
}

function refreshTimeline() {
  const s = STAFF_DATA[currentStaff];
  if (!s) return;
  const done = Object.values(aptStates).filter((v) => v === "done").length;
  const upcoming = Object.values(aptStates).filter(
    (v) => v === "upcoming",
  ).length;
  const subEl = document.getElementById("aptSub");
  const upcEl = document.getElementById("aptUpcoming");
  if (subEl) subEl.textContent = `${done} of ${s.appointments.length} completed`;
  if (upcEl) upcEl.textContent = `${upcoming} upcoming`;
  
  // Use the current filter
  buildTimeline(s, currentFilter);
  if (typeof buildDashboard === 'function') buildDashboard(s);
}



// ── ATTENDANCE CALENDAR ───────────────────────────────────────────
function buildCalendar() {
  renderFullCalendar();
}

function renderFullCalendar() {
  const calGridEl = document.getElementById("calGrid");
  const monthEl = document.getElementById("calMonth");
  const yearEl = document.getElementById("calYear");
  if (!calGridEl || !monthEl || !yearEl) return;

  const month = parseInt(monthEl.value);
  const year = parseInt(yearEl.value);

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  
  const today = new Date();
  const isCurrentMonth = today.getMonth() === month && today.getFullYear() === year;
  const isFutureMonth = (year > today.getFullYear()) || (year === today.getFullYear() && month > today.getMonth());
  const currentDay = today.getDate();

  let html = "";
  let counts = { present: 0, absent: 0, late: 0, holiday: 0 };

  for (let i = 0; i < firstDay; i++) html += '<div class="cal-cell empty"></div>';

  for (let d = 1; d <= daysInMonth; d++) {
    const dow = new Date(year, month, d).getDay();
    let cls = "present";
    
    if (isFutureMonth || (isCurrentMonth && d > currentDay)) {
      cls = "future";
    } else if (dow === 0) {
      cls = "holiday";
    } else {
      const seed = (d * 7 + month * 13 + year * 3) % 100;
      if (seed < 4) cls = "absent";
      else if (seed < 12) cls = "late";
      else cls = "present";
    }

    if (cls !== "future") counts[cls]++;
    html += `<div class="cal-cell ${cls}" title="${d} ${monthEl.options[month].text} ${year} — ${cls}">${d}</div>`;
  }
  
  calGridEl.innerHTML = html;

  setEl("summaryPresent", counts.present);
  setEl("summaryAbsent", counts.absent);
  setEl("summaryLate", counts.late);
  setEl("summaryHoliday", counts.holiday);
  
  const totalDays = counts.present + counts.absent + counts.late;
  const rate = totalDays > 0 ? Math.round(((counts.present + counts.late) / totalDays) * 100) : 0;
  
  const rateEl = document.getElementById("attRate");
  if (rateEl) rateEl.textContent = `${rate}%`;
  
  const presentPct = totalDays > 0 ? (counts.present / totalDays) * 100 : 0;
  const latePct = totalDays > 0 ? (counts.late / totalDays) * 100 : 0;
  const absentPct = totalDays > 0 ? (counts.absent / totalDays) * 100 : 0;
  
  const barPres = document.getElementById("attPresent");
  const barLate = document.getElementById("attLate");
  const barAbs = document.getElementById("attAbsent");
  
  if (barPres) barPres.style.width = `${presentPct}%`;
  if (barLate) barLate.style.width = `${latePct}%`;
  if (barAbs) barAbs.style.width = `${absentPct}%`;
}

function showCalModal(day, status) {
  const overlay = document.getElementById("calModalOverlay");
  const content = document.getElementById("calModalContent");
  if (!overlay || !content) return;
  document.getElementById("calModalTitle").textContent = `May ${day}, 2026`;

  if (status === "present") {
    content.innerHTML = `<p style="color:var(--success);font-weight:600;margin-bottom:8px">Present</p><p>Clock In: 08:52 AM</p><p>Clock Out: 06:15 PM</p><p>Total Hours: 9h 23m</p>`;
  } else if (status === "late") {
    content.innerHTML = `<p style="color:var(--warning);font-weight:600;margin-bottom:8px">Late Arrival</p><p>Clock In: 09:45 AM</p><p>Clock Out: 06:30 PM</p><p>Penalty: 45 mins late</p>`;
  } else if (status === "absent") {
    content.innerHTML = `<p style="color:var(--danger);font-weight:600;margin-bottom:8px">Absent / No Show</p><p>No clock-in recorded for this day.</p>`;
  } else if (status === "holiday") {
    content.innerHTML = `<p style="color:var(--muted);font-weight:600;margin-bottom:8px">Weekly Off</p><p>Salon closed.</p>`;
  } else {
    content.innerHTML = `<p>Future Date</p>`;
  }

  overlay.classList.remove("hidden");
}

function closeCalModal() {
  document.getElementById("calModalOverlay").classList.add("hidden");
}

// ── LEAVE ────────────────────────────────────────────────────────
function buildLeave(s) {
  const leaveListEl = document.getElementById("leaveList");
  if (!leaveListEl) return;
  leaveListEl.innerHTML = s.leaves.length
    ? s.leaves
      .map(
        (l) => `
      <div class="leave-item">
        <div class="leave-icon" style="background:${l.type === "sick" ? "#fdecea" : l.type === "casual" ? "#f5eaf3" : "#fdf4e0"}">
          ${l.type === "sick" ? "🤒" : l.type === "casual" ? "🌴" : "🚨"}
        </div>
        <div class="leave-info">
          <div class="leave-meta">
            <span class="leave-type-badge ${l.type}">${l.type.charAt(0).toUpperCase() + l.type.slice(1)}</span>
            <span class="leave-date">${l.from === l.to ? l.from : l.from + " → " + l.to}</span>
          </div>
          <div class="leave-reason">${l.reason}</div>
        </div>
        <div class="leave-status ${l.status}">${l.status.charAt(0).toUpperCase() + l.status.slice(1)}</div>
      </div>`,
      )
      .join("")
    : '<div style="text-align:center;padding:20px;font-size:13px;color:var(--muted)">No leave requests yet.</div>';
}

function toggleLeaveForm() {
  document.getElementById("leaveForm").classList.toggle("hidden");
}

function setLeaveType(type, btn) {
  leaveType = type;
  document
    .querySelectorAll(".leave-type")
    .forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
}

function submitLeave() {
  const from = document.getElementById("leaveFrom").value;
  const to = document.getElementById("leaveTo").value || from;
  const reason = document.getElementById("leaveReason").value;
  if (!from || !reason) {
    showToast("Please fill in date and reason.", "danger", "🚨");
    return;
  }
  const s = STAFF_DATA[currentStaff];
  s.leaves.unshift({ type: leaveType, from, to, reason, status: "pending" });
  buildLeave(s);
  toggleLeaveForm();
  document.getElementById("leaveFrom").value = "";
  document.getElementById("leaveTo").value = "";
  document.getElementById("leaveReason").value = "";
  showToast("Leave request submitted.", "success", "📋");
}



// ── SIDEBAR ───────────────────────────────────────────────────────

// ── SIDEBAR ───────────────────────────────────────────────────────
function openSidebar() {
  document.getElementById("sidebar").classList.add("open");
  document.getElementById("overlay").classList.add("show");
}
function closeSidebar() {
  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("overlay").classList.remove("show");
}
function setSection(sec, btn) {
  // Update sidebar active state
  document.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  closeSidebar();

  // Hide all sections
  document.querySelectorAll(".content-section").forEach((s) => s.classList.add("hidden"));

  // Show target section
  const sectionId = sec + "Section";
  const target = document.getElementById(sectionId);
  if (target) {
    target.classList.remove("hidden");
  }

  const label = btn.textContent.trim().replace(/[^a-zA-Z\s]/g, "").trim() || sec;
  showToast(`Navigated to ${label}`, "success", "🧭");
}

function loginStaff() {
  // This is now handled in login.html
  window.location.href = 'index.html';
}

function logout() {
  showToast("Logging out...", "success", "🚪");
  setTimeout(() => {
    window.location.href = 'login.html';
  }, 1000);
}

function showRegisterFromLogin() {
  window.location.href = 'register.html';
}

function submitRegistration() {
  const name = document.getElementById("regName").value;
  const role = document.getElementById("regRole").value;

  if (!name) {
    showToast("Please enter your name", "warning", "⚠️");
    return;
  }

  // Simulate saving data
  showToast("Profile registered successfully!", "success", "🎊");

  // Trigger confetti for the wow effect
  if (window.confetti) {
    confetti({
      particleCount: 150,
      spread: 70,
      origin: { y: 0.6 },
      colors: ["#1a6b8a", "#4a90e2", "#ffffff"]
    });
  }

  // Update header info with new name/role
  document.getElementById("headerName").textContent = name;
  document.getElementById("headerRole").textContent = role;
  document.getElementById("greeting").textContent = `Welcome, ${name.split(" ")[0]} ✨`;

  // Switch back to dashboard after a delay
  setTimeout(() => {
    const dashboardBtn = document.querySelector('.nav-item[onclick*="dashboard"]');
    setSection("dashboard", dashboardBtn);
  }, 2000);
}

// ── DARK MODE ─────────────────────────────────────────────────────


// ── CLIENTS ───────────────────────────────────────────────────────
function buildClients(s) {
  const clientListEl = document.getElementById("clientList");
  if (!clientListEl) return;
  
  // Merge staff-specific enriched clients with global db.json clients
  // We prioritize staff-specific data (notes, formulas, lastVisit)
  const staffClients = s.clients || [];
  
  // Combine: use staff client data if available, else use global client
  const merged = allClients.map(gc => {
    const sc = staffClients.find(c => c.phone === gc.phone || c.id === gc.id);
    if (sc) {
      return { ...gc, ...sc, isEnriched: true };
    }
    return { ...gc, lastVisit: "No recent visit", totalVisits: 0, isEnriched: false };
  });

  // Sort: Enriched (this staff's clients) first, then others alphabetically
  merged.sort((a, b) => {
    if (a.isEnriched && !b.isEnriched) return -1;
    if (!a.isEnriched && b.isEnriched) return 1;
    return a.name.localeCompare(b.name);
  });

  window.currentStaffClients = merged;
  renderClientList(merged);
}

function renderClientList(clients) {
  const clientListEl = document.getElementById("clientList");
  if (!clientListEl) return;

  clientListEl.innerHTML = clients.map(c => `
    <div class="client-item ripple" onclick="showClientDetails('${c.id}')" style="padding: 16px; border-bottom: 1px solid var(--border); cursor: pointer; display: flex; align-items: center; gap: 12px;">
      <div class="staff-avatar-xs" style="width: 40px; height: 40px; font-size: 14px; background: ${c.isEnriched ? 'var(--primary)' : 'var(--muted-bg)'}; color: ${c.isEnriched ? '#fff' : 'var(--muted)'};">${c.name.split(' ').map(n => n[0]).join('')}</div>
      <div style="flex: 1;">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div style="font-weight: 600; color: var(--fg);">${c.name}</div>
          ${c.isEnriched ? '<span style="font-size: 9px; background: rgba(26, 107, 138, 0.1); color: var(--primary); padding: 2px 6px; border-radius: 10px; font-weight: 700; text-transform: uppercase;">My Client</span>' : ''}
        </div>
        <div style="font-size: 12px; color: var(--muted);">${c.lastVisit === "No recent visit" ? 'No history with you' : 'Last Visit: ' + c.lastVisit}</div>
      </div>
    </div>
  `).join("");
}

function filterClients() {
  const query = document.getElementById("clientSearch").value.toLowerCase();
  if (!window.currentStaffClients) return;
  const filtered = window.currentStaffClients.filter(c => c.name.toLowerCase().includes(query) || c.phone.includes(query));
  renderClientList(filtered);
}

function showClientDetails(clientId) {
  const client = window.currentStaffClients.find(c => c.id === clientId);
  const detailEl = document.getElementById("clientDetailCard");
  if (!detailEl || !client) return;

  detailEl.style.display = "block";
  detailEl.style.height = "auto";
  detailEl.style.textAlign = "left";

  const formulasHtml = client.formulas ? client.formulas.map(f => `
    <div class="formula-block" style="background: var(--muted-bg); padding: 12px; border-radius: 6px; margin-bottom: 8px; border: 1px solid var(--border);">
      <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
        <span style="font-weight: 600; font-size: 13px;">✂ ${f.service}</span>
        <span style="color: var(--muted); font-size: 12px;">${f.date}</span>
      </div>
      <div style="font-family: monospace; font-size: 13px; color: var(--primary); background: rgba(26, 107, 138, 0.1); padding: 8px; border-radius: 4px;">
        ${f.formula}
      </div>
    </div>
  `).join("") : '<div style="color: var(--muted); font-size: 13px; padding: 10px; background: var(--muted-bg); border-radius: 4px; border: 1px dashed var(--border);">No specific formulas or notes recorded for this staff member yet.</div>';

  detailEl.innerHTML = `
    <div class="card-head" style="margin-bottom: 20px;">
      <div style="display: flex; align-items: center; gap: 16px;">
        <div class="staff-avatar-sm" style="width: 56px; height: 56px; font-size: 20px;">${client.name.split(' ').map(n => n[0]).join('')}</div>
        <div>
          <h2 style="margin: 0; font-size: 20px;">${client.name}</h2>
          <div style="color: var(--muted); font-size: 13px;">📞 ${client.phone} ${client.totalVisits ? '· Total Visits: ' + client.totalVisits : ''}</div>
        </div>
      </div>
      <button class="btn-primary btn-sm ripple" onclick="showToast('Edit feature coming soon!', 'info', 'ℹ')">✎ Edit</button>
    </div>
    
    <div style="margin-bottom: 24px;">
      <div style="font-size: 12px; text-transform: uppercase; letter-spacing: 1px; color: var(--muted); font-weight: 600; margin-bottom: 8px;">Client Notes</div>
      <div style="background: var(--muted-bg); padding: 12px; border-radius: 6px; border: 1px solid var(--border); font-size: 14px; line-height: 1.5;">
        ${client.notes || 'No specific notes recorded with you.'}
      </div>
    </div>

    <div>
      <div style="font-size: 12px; text-transform: uppercase; letter-spacing: 1px; color: var(--muted); font-weight: 600; margin-bottom: 8px;">Treatment History & Formulas</div>
      ${formulasHtml}
    </div>
  `;
}

// ── UTILS ─────────────────────────────────────────────────────────
function setEl(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}
function show(id) {
  const el = document.getElementById(id);
  if (el) el.style.display = "";
}
function hide(id) {
  const el = document.getElementById(id);
  if (el) el.style.display = "none";
}

// No chart resize needed

// ── INTERNAL STAFF CHAT ─────────────────────────────────────────
function toggleStaffChat() {
  document.getElementById("staffChatWindow").classList.toggle("hidden");
}

function sendChatMessage(msg) {
  if (!msg || !msg.trim()) return;
  const body = document.getElementById("chatBody");
  const input = document.getElementById("chatInput");

  // Add user message
  body.innerHTML += `<div class="chat-msg sent" style="animation:fadeUp 0.2s backwards;">${msg}</div>`;
  body.scrollTop = body.scrollHeight;
  if (input) input.value = "";

  // Smarter contextual auto-reply simulation
  setTimeout(() => {
    let reply = "Noted! Let us know if you need anything else.";
    const lowMsg = msg.toLowerCase();
    
    if (lowMsg.includes("late")) {
      reply = "No problem! I'll inform the client and offer them a coffee while they wait.";
    } else if (lowMsg.includes("arrived")) {
      const s = STAFF_DATA[currentStaff];
      const nextApt = s.appointments.find(a => (aptStates[a.id] || a.status) === "upcoming");
      reply = nextApt 
        ? `Let me check... Yes! ${nextApt.client} just walked in. They'll be at your station in a moment.`
        : "Checking the front desk... No one has arrived for you just yet.";
    } else if (lowMsg.includes("help") || lowMsg.includes("station")) {
      reply = "Sure thing! I'm sending an assistant over to your station right now.";
    }

    body.innerHTML += `<div class="chat-msg received" style="animation:fadeUp 0.2s backwards;">${reply}</div>`;
    body.scrollTop = body.scrollHeight;
  }, 1000);
}

// ── LIVE BREAK TIMER ─────────────────────────────────────────────
let breakInterval = null;
let breakEndTime = null;

function toggleBreak() {
  if (breakInterval) {
    endBreak();
  } else {
    document.getElementById("breakModalOverlay").classList.remove("hidden");
  }
}

function closeBreakModal() {
  document.getElementById("breakModalOverlay").classList.add("hidden");
}

function startBreak() {
  const mins =
    parseInt(document.getElementById("breakDurationInput").value) || 15;
  closeBreakModal();

  // Set UI state
  document.getElementById("headerStatus").classList.remove("active");
  document.getElementById("headerStatus").classList.add("break");
  document.getElementById("sidebarDot").classList.remove("active");
  document.getElementById("sidebarDot").classList.add("break");

  const ps = document.getElementById("profileStatus");
  if (ps) {
    ps.classList.remove("active");
    ps.classList.add("break");
  }

  breakEndTime = new Date(Date.now() + mins * 60000);

  updateBreakUI();
  breakInterval = setInterval(updateBreakUI, 1000);
  showToast(`Started ${mins} min break`, "warning", "☕");
}

function updateBreakUI() {
  const now = Date.now();
  const diff = breakEndTime - now;

  if (diff <= 0) {
    endBreak();
    showToast("Break time is over!", "warning", "⏰");
    return;
  }

  const m = Math.floor(diff / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  const timeStr = `${m}:${s.toString().padStart(2, "0")}`;

  document.getElementById("headerStatus").innerHTML = `● On Break [${timeStr}]`;
  const ps = document.getElementById("profileStatus");
  if (ps) ps.innerHTML = `● On Break [${timeStr}]`;
}

function endBreak() {
  clearInterval(breakInterval);
  breakInterval = null;
  breakEndTime = null;

  document.getElementById("headerStatus").classList.remove("break");
  document.getElementById("headerStatus").classList.add("active");
  document.getElementById("headerStatus").innerHTML = `● On Duty`;

  document.getElementById("sidebarDot").classList.remove("break");
  document.getElementById("sidebarDot").classList.add("active");

  const ps = document.getElementById("profileStatus");
  if (ps) {
    ps.classList.remove("break");
    ps.classList.add("active");
    ps.innerHTML = `● On Duty`;
  }

  showToast("Clocked back in!", "success", "💼");
}

// ── INVENTORY REQUEST SYSTEM ────────────────────────────────────
function openInventoryModal() {
  document.getElementById("inventoryModalOverlay").classList.remove("hidden");
  if (window.innerWidth <= 768) closeSidebar();
}

function closeInventoryModal() {
  document.getElementById("inventoryModalOverlay").classList.add("hidden");
}

function submitInventoryRequest() {
  const item = document.getElementById("invItem").value;
  const qty = document.getElementById("invQty").value;
  const station = document.getElementById("invStation").value;

  if (!station) {
    showToast("Please specify your station or room", "warning", "⚠️");
    return;
  }

  closeInventoryModal();
  showToast(`Requested ${qty}x ${item} for ${station}`, "success", "📦");

  // Simulate reception chat message
  setTimeout(() => {
    const staffChat = document.getElementById("staffChatWindow");
    if (staffChat) {
      staffChat.classList.remove("hidden");
      const body = document.getElementById("chatBody");
      body.innerHTML += `<div class="chat-msg received" style="animation:fadeUp 0.2s backwards;">We're bringing ${qty}x ${item} to ${station} right now!</div>`;
      body.scrollTop = body.scrollHeight;
    }
  }, 2500);
}

// ── SERVICE MENU CHEAT SHEET ────────────────────────────────────
function openCheatSheetModal(filterType = '') {
  document.getElementById('cheatSheetModalOverlay').classList.remove('hidden');
  document.getElementById('cheatSheetSearch').value = '';
  filterCheatSheet(filterType); 
  if (window.innerWidth <= 768) closeSidebar();
}

function closeCheatSheetModal() {
  document.getElementById('cheatSheetModalOverlay').classList.add('hidden');
}

function filterCheatSheet(typeFilter = '') {
  const query = document.getElementById('cheatSheetSearch').value.toLowerCase();
  const rows = document.querySelectorAll('#cheatSheetBody .cs-row');
  const catRows = document.querySelectorAll('#cheatSheetBody .cs-category-row');

  // Hide category headers when searching or using a specific type filter
  catRows.forEach(row => row.style.display = (query || typeFilter) ? 'none' : '');

  rows.forEach(row => {
    const text = row.textContent.toLowerCase();
    const rowType = row.getAttribute('data-type');
    
    const matchesSearch = text.includes(query);
    const matchesType = !typeFilter || rowType === typeFilter;
    
    if (matchesSearch && matchesType) {
      row.style.display = '';
    } else {
      row.style.display = 'none';
    }
  });
}

// --- CLIENT RECORDS LOGIC ---

function renderClients(clientsToRender = allClients) {
  const list = document.getElementById("clientList");
  if (!list) return;

  if (clientsToRender.length === 0) {
    list.innerHTML = `<div style="padding: 20px; text-align: center; color: var(--muted);">No clients found.</div>`;
    return;
  }

  list.innerHTML = clientsToRender.map(c => `
    <div class="client-item ripple" onclick="showClientDetail('${c.id}')" style="display: flex; align-items: center; gap: 12px; padding: 12px; border-bottom: 1px solid var(--border); cursor: pointer;">
      <div class="staff-avatar-sm" style="background: var(--primary-light); color: var(--primary); width: 36px; height: 36px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 600; font-size: 12px; flex-shrink: 0;">
        ${c.name.split(' ').map(n=>n[0]).join('')}
      </div>
      <div style="flex: 1; min-width: 0;">
        <div style="font-weight: 600; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--fg);">${c.name}</div>
        <div style="font-size: 11px; color: var(--muted);">${c.phone}</div>
      </div>
    </div>
  `).join("");
}

function filterClients() {
  const searchInput = document.getElementById("clientSearch");
  if (!searchInput) return;
  const query = searchInput.value.toLowerCase();
  const filtered = allClients.filter(c => 
    c.name.toLowerCase().includes(query) || 
    c.phone.includes(query) ||
    (c.email && c.email.toLowerCase().includes(query))
  );
  renderClients(filtered);
}

function showClientDetail(clientId) {
  const client = allClients.find(c => c.id === clientId);
  const detail = document.getElementById("clientDetailCard");
  if (!client || !detail) return;

  detail.classList.remove("hidden");
  detail.style.display = "block";
  detail.style.textAlign = "left";
  detail.style.padding = "24px";
  detail.style.color = "var(--fg)";
  detail.style.overflowY = "auto";

  // Mock some extra data if missing
  const visits = client.totalVisits || Math.floor(Math.random() * 10) + 1;
  const lastVisit = client.lastVisit || "2026-05-10";
  const formulas = client.formulas || [
    { date: "2026-05-10", service: "Global Colour", formula: "Majirel 5.3 + 20vol" },
    { date: "2026-04-12", service: "Hair Spa", formula: "Hydra Source Pack" }
  ];

  detail.innerHTML = `
    <div style="display: flex; align-items: center; gap: 20px; margin-bottom: 30px;">
      <div class="staff-avatar" style="width: 80px; height: 80px; font-size: 24px; background: var(--primary); color: white; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 700;">
        ${client.name.split(' ').map(n=>n[0]).join('')}
      </div>
      <div>
        <h2 style="font-family: 'Playfair Display', serif; font-size: 28px; margin-bottom: 4px; color: var(--fg);">${client.name}</h2>
        <div style="display: flex; flex-wrap: wrap; gap: 15px; font-size: 13px; color: var(--muted);">
          <span>📞 ${client.phone}</span>
          ${client.email ? `<span>📧 ${client.email}</span>` : ''}
        </div>
      </div>
    </div>

    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 30px;">
      <div class="card" style="background: var(--primary-light); border: none; padding: 15px; border-radius: 12px;">
        <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: var(--primary); margin-bottom: 5px; font-weight: 700;">Total Visits</div>
        <div style="font-size: 24px; font-weight: 700;">${visits}</div>
      </div>
      <div class="card" style="background: var(--muted-bg); border: none; padding: 15px; border-radius: 12px;">
        <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: var(--muted); margin-bottom: 5px; font-weight: 700;">Last Visit</div>
        <div style="font-size: 24px; font-weight: 700;">${lastVisit}</div>
      </div>
    </div>

    <h3 style="font-family: 'Playfair Display', serif; margin-bottom: 15px; font-size: 20px;">Formulas & History</h3>
    <div style="display: flex; flex-direction: column; gap: 12px;">
      ${formulas.map(f => `
        <div style="padding: 15px; border: 1px solid var(--border); border-radius: 12px; background: var(--card);">
          <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
            <span style="font-weight: 700; color: var(--primary);">${f.service}</span>
            <span style="font-size: 12px; color: var(--muted);">${f.date}</span>
          </div>
          <div style="font-size: 14px; color: var(--fg); background: var(--bg); padding: 10px; border-radius: 8px; border-left: 3px solid var(--primary);">
            ${f.formula}
          </div>
        </div>
      `).join('')}
    </div>

    <div style="margin-top: 30px; display: flex; gap: 10px;">
      <button class="btn-primary ripple" style="flex: 1; padding: 12px; font-weight: 600; border-radius: 8px;">Add New Formula</button>
      <button class="btn-secondary ripple" style="flex: 1; padding: 12px; font-weight: 600; border-radius: 8px;">Edit Notes</button>
    </div>
  `;
}
