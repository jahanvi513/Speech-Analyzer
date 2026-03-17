import os
import uuid

import assemblyai as aai

from flask import Flask, request, jsonify, render_template

from auth import clerk_required
from db import db
from models import SpeechSession
from config import ASSEMBLYAI_API_KEY, DATABASE_URL


# -----------------------------------
# AssemblyAI Setup
# -----------------------------------
aai.settings.api_key = ASSEMBLYAI_API_KEY


# -----------------------------------
# Flask App Setup
# -----------------------------------
app = Flask(
    __name__,
    template_folder='../frontend/templates',
    static_folder='../frontend/static'
)


# -----------------------------------
# Neon PostgreSQL Setup
# -----------------------------------

# Ensure sslmode=require exists (Neon requires SSL)
if "sslmode" not in DATABASE_URL:
    if "?" in DATABASE_URL:
        DATABASE_URL += "&sslmode=require"
    else:
        DATABASE_URL += "?sslmode=require"

app.config["SQLALCHEMY_DATABASE_URI"] = DATABASE_URL
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

# Recommended for Neon (prevents stale connections)
app.config["SQLALCHEMY_ENGINE_OPTIONS"] = {
    "pool_pre_ping": True,
}

db.init_app(app)


# -----------------------------------
# Upload Folder Setup
# -----------------------------------
UPLOAD_FOLDER = "uploads"
os.makedirs(UPLOAD_FOLDER, exist_ok=True)


# -----------------------------------
# Routes
# -----------------------------------

@app.route("/")
def index():
    return render_template("index.html")


@app.route("/analyze", methods=["POST"])
@clerk_required
def analyze():

    if "audio" not in request.files:
        return jsonify({"error": "No audio uploaded"}), 400

    audio = request.files["audio"]

    filepath = os.path.join(
        UPLOAD_FOLDER,
        f"{uuid.uuid4()}_{audio.filename}"
    )

    audio.save(filepath)

    try:

        transcriber = aai.Transcriber()

        config = aai.TranscriptionConfig(
            speech_models=[aai.SpeechModel.universal],
            summarization=True,
            summary_model=aai.SummarizationModel.informative,
            summary_type=aai.Summarization.paragraph,
            sentiment_analysis=True
        )

        transcript = transcriber.transcribe(
            filepath,
            config=config
        )

        if transcript.status == aai.TranscriptStatus.error:
            return jsonify({
                "error": transcript.error
            }), 500

        transcription = transcript.text or ""
        summary = transcript.summary or ""
        sentiment = str(transcript.sentiment_analysis or "")

        # Save to Neon DB
        session = SpeechSession(
            clerk_user_id=request.user,
            audio_name=audio.filename,
            transcription=transcription,
            summary=summary,
            sentiment=sentiment
        )

        db.session.add(session)
        db.session.commit()

        return jsonify({
            "transcription": transcription,
            "summary": summary,
            "sentiment": sentiment
        })

    except Exception as e:
        print("Error during analysis:", e)
        return jsonify({"error": str(e)}), 500

    finally:
        if os.path.exists(filepath):
            os.remove(filepath)


@app.route("/api/history")
@clerk_required
def history():

    sessions = SpeechSession.query.filter_by(
        clerk_user_id=request.user
    ).order_by(
        SpeechSession.created_at.desc()
    ).all()

    return jsonify([
        {
            "audio_name": s.audio_name,
            "summary": s.summary,
            "created_at": s.created_at.strftime("%Y-%m-%d %H:%M")
        }
        for s in sessions
    ])


# -----------------------------------
# Run App
# -----------------------------------
if __name__ == "__main__":

    with app.app_context():
        db.create_all()   # creates tables in Neon

    app.run(debug=True)