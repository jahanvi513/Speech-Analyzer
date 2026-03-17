let mediaRecorder;
let recordedChunks = [];

// -----------------------------
// Clerk Auth Handling
// -----------------------------
window.addEventListener("load", async () => {

    await Clerk.load();

    const loginBtn = document.getElementById("loginBtn");
    const logoutBtn = document.getElementById("logoutBtn");
    const email = document.getElementById("userEmail");

    // 🚨 FORCE LOGIN IF NO SESSION
    if (!Clerk.session) {

        loginBtn.style.display = "block";
        logoutBtn.style.display = "none";
        email.innerText = "";

        // 🔥 AUTO OPEN LOGIN POPUP
        Clerk.openSignIn();

        loginBtn.onclick = () => {
            Clerk.openSignIn();
        };

    } else {

        loginBtn.style.display = "none";
        logoutBtn.style.display = "block";

        email.innerText = Clerk.user.primaryEmailAddress.emailAddress;

        logoutBtn.onclick = async () => {
            await Clerk.signOut();

            // 🔥 FULL RESET (prevents auto-login issue)
            window.location.href = "/";
        };

        loadHistory();
    }
});


// -----------------------------
// UI Controls
// -----------------------------
function showUpload() {
    document.getElementById("uploadSection").style.display = "block";
    document.getElementById("recordSection").style.display = "none";
}

function showRecord() {
    document.getElementById("recordSection").style.display = "block";
    document.getElementById("uploadSection").style.display = "none";

    recordedChunks = [];

    navigator.mediaDevices.getUserMedia({ audio: true })
        .then(stream => {
            mediaRecorder = new MediaRecorder(stream);

            mediaRecorder.ondataavailable = e => {
                if (e.data.size > 0) recordedChunks.push(e.data);
            };

            mediaRecorder.start();
        })
        .catch(err => {
            console.error("Mic error:", err);
            alert("Microphone access denied");
        });
}

function stopRecording() {
    if (mediaRecorder) {
        mediaRecorder.stop();
    }
}


// -----------------------------
// Submit Audio
// -----------------------------
function submitAudio() {

    const file = document.getElementById("audioUpload").files[0];

    if (!file) {
        alert("Please select a file first");
        return;
    }

    const formData = new FormData();
    formData.append("audio", file);

    analyze(formData);
}

function submitRecordedAudio() {

    if (recordedChunks.length === 0) {
        alert("No recording found");
        return;
    }

    const blob = new Blob(recordedChunks, { type: "audio/wav" });

    const formData = new FormData();
    formData.append("audio", blob, "recording.wav");

    analyze(formData);
}


// -----------------------------
// ANALYZE FUNCTION
// -----------------------------
async function analyze(formData) {

    if (!Clerk.session) {
        alert("Please login first");
        Clerk.openSignIn();
        return;
    }

    const token = await Clerk.session.getToken();

    // ✅ MODEL SELECTION
    const model =
        document.getElementById("modelSelectUpload")?.value ||
        document.getElementById("modelSelectRecord")?.value ||
        "anthropic/claude-3.5-sonnet";

    formData.append("model", model);

    try {
        const res = await fetch("/analyze", {
            method: "POST",
            headers: {
                Authorization: `Bearer ${token}`
            },
            body: formData
        });

        const data = await res.json();

        if (data.error) {
            alert("Error: " + data.error);
            return;
        }

        document.getElementById("transcription").innerText = data.transcription || "";
        document.getElementById("summary").innerText = data.summary || "";
        document.getElementById("sentiment").innerText =
            data.evaluation || data.sentiment || "";

        loadHistory();

    } catch (err) {
        console.error("Analyze error:", err);
        alert("Something went wrong. Check console.");
    }
}


// -----------------------------
// LOAD HISTORY
// -----------------------------
async function loadHistory() {

    if (!Clerk.session) return;

    const token = await Clerk.session.getToken();

    try {
        const res = await fetch("/api/history", {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        const history = await res.json();

        const table = document.getElementById("history");
        table.innerHTML = "";

        history.forEach(item => {

            const row = document.createElement("tr");

            row.innerHTML = `
                <td>${item.created_at}</td>
                <td>${item.audio_name}</td>
                <td>${item.summary}</td>
            `;

            table.appendChild(row);
        });

    } catch (err) {
        console.error("History error:", err);
    }
}