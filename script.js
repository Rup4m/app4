let port, reader;
let dataHistory = Array(20).fill(0);
let lastAlertTime = 0;

// Initialize Chart
const trendCtx = document.getElementById('trendChart').getContext('2d');
const trendChart = new Chart(trendCtx, {
    type: 'line',
    data: {
        labels: Array(20).fill(''),
        datasets: [{
            data: dataHistory,
            borderColor: '#00f2ff',
            tension: 0.4,
            fill: true,
            backgroundColor: 'rgba(0, 242, 255, 0.05)',
            pointRadius: 0
        }]
    },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { display: false }, x: { display: false } } }
});

async function connect() {
    try {
        port = await navigator.serial.requestPort();
        await port.open({ baudRate: 9600 });
        document.getElementById("status").innerText = "CORE: ONLINE";
        document.getElementById("status").style.color = "#00f2ff";
        readLoop();
    } catch (e) { console.log("Serial Cancelled"); }
}

async function readLoop() {
    const decoder = new TextDecoderStream();
    port.readable.pipeTo(decoder.writable);
    reader = decoder.readable.getReader();
    while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        handleMessage(value);
    }
}

function handleMessage(msg) {
    msg = msg.toLowerCase();
    let threatFound = false;
    let type = "";
    let reasoning = "";

    // SENSOR LOGIC
    if (msg.includes("fire")) { updateUI("fire", "CRITICAL", 100); type = "FIRE"; reasoning = "Critical thermal runaway detected."; threatFound = true; }
    if (msg.includes("smoke")) { updateUI("smoke", "DANGER", 85); type = "SMOKE"; reasoning = "Particulate density spike detected."; threatFound = true; }
    if (msg.includes("object")) { updateUI("motion", "MOVEMENT", 70); type = "MOTION"; reasoning = "Proximity alarm triggered."; threatFound = true; }
    if (msg.includes("rain")) { updateUI("water", "DETECTED", 90); type = "RAIN"; reasoning = "Environmental moisture detected."; threatFound = true; }
    
    // LASER INTRUDER LOGIC
    if (msg.includes("intruder")) { 
        updateUI("laser", "BREACH", 100); 
        type = "INTRUDER"; 
        reasoning = "Perimeter breach detected! Laser beam interrupted."; 
        threatFound = true; 
    }

    if (threatFound) {
        document.getElementById("ai-thought").innerText = reasoning;
        speakAI(reasoning);
        if (Date.now() - lastAlertTime > 5000) {
            saveAutomaticRecord(type);
            lastAlertTime = Date.now();
        }
    }

    dataHistory.push(threatFound ? 100 : 0);
    dataHistory.shift();
    trendChart.update();
}

function updateUI(id, status, conf) {
    const card = document.getElementById(id);
    card.classList.add("alarm");
    document.getElementById(`val-${id}`).innerText = status;
    document.getElementById(`conf-${id}`).style.width = conf + "%";
    setTimeout(() => {
        card.classList.remove("alarm");
        document.getElementById(`val-${id}`).innerText = (id === "laser") ? "SECURE" : (id === "water") ? "DRY" : "STABLE";
        document.getElementById(`conf-${id}`).style.width = "0%";
    }, 6000);
}

// AI CHAT & SUMMARY LOGIC
function handleChatKey(e) { if (e.key === "Enter") sendChat(); }

function sendChat() {
    const input = document.getElementById("chatInput");
    const text = input.value.trim();
    if (!text) return;

    addChatMsg(text, "user-msg");
    input.value = "";

    setTimeout(() => {
        let response = "";
        const lowText = text.toLowerCase();

        if (lowText.includes("summary") || lowText.includes("report") || lowText.includes("today")) {
            response = getDailySummary();
        } else if (lowText.includes("status")) {
            const laser = document.getElementById("val-laser").innerText;
            response = `System status is nominal. Security perimeter is ${laser}.`;
        } else if (lowText.includes("clear")) {
            stopAlarm();
            response = "Neural state reset. Alarms cleared.";
        } else {
            response = "I am monitoring all neural nodes. Ask for a 'summary' to see today's logs.";
        }

        addChatMsg(response, "ai-msg");
        speakAI(response);
    }, 600);
}

function getDailySummary() {
    const archives = JSON.parse(localStorage.getItem("guardian_records") || "[]");
    const today = new Date().toLocaleDateString();
    const todaysEvents = archives.filter(rec => rec.date === today);

    if (todaysEvents.length === 0) {
        return "No threats have been detected today. The perimeter is secure.";
    }

    const counts = {};
    todaysEvents.forEach(e => counts[e.type] = (counts[e.type] || 0) + 1);
    
    let summaryText = `Today's Summary: I have recorded ${todaysEvents.length} events. `;
    for (const [type, count] of Object.entries(counts)) {
        summaryText += `${count} ${type} alerts, `;
    }
    return summaryText.slice(0, -2) + ". All events archived.";
}

function addChatMsg(text, className) {
    const body = document.getElementById("chat-body");
    const msg = document.createElement("div");
    msg.className = className;
    msg.innerText = text;
    body.appendChild(msg);
    body.scrollTop = body.scrollHeight;
}

// STORAGE & ARCHIVE
function saveAutomaticRecord(type) {
    const record = { id: Date.now(), type: type, date: new Date().toLocaleDateString(), time: new Date().toLocaleTimeString(), details: `Neural alert triggered by ${type} sensor.` };
    let archives = JSON.parse(localStorage.getItem("guardian_records") || "[]");
    archives.push(record);
    localStorage.setItem("guardian_records", JSON.stringify(archives));
    renderArchives();
}

function renderArchives(filter = "") {
    const grid = document.getElementById("archive-grid");
    grid.innerHTML = "";
    let archives = JSON.parse(localStorage.getItem("guardian_records") || "[]");
    archives.reverse().forEach(rec => {
        const searchStr = (rec.type + rec.date).toLowerCase();
        if (filter && !searchStr.includes(filter.toLowerCase())) return;
        const el = document.createElement("div");
        el.className = "record-card";
        el.innerHTML = `<div class="record-tag">${rec.type} ALERT</div><div class="record-time">${rec.date} | ${rec.time}</div><div class="record-data">${rec.details}</div>`;
        grid.appendChild(el);
    });
}

function filterArchives() { renderArchives(document.getElementById("searchInput").value); }

function stopAlarm() {
    window.speechSynthesis.cancel();
    ["fire", "smoke", "motion", "water", "laser"].forEach(id => {
        const card = document.getElementById(id);
        if(card) card.classList.remove("alarm");
    });
    document.getElementById("ai-thought").innerText = "Manual override: Neural voice silenced.";
}

function speakAI(text) {
    const speech = new SpeechSynthesisUtterance(text);
    speech.rate = 1.0;
    window.speechSynthesis.speak(speech);
}

window.onload = renderArchives;