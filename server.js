import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const model = process.env.TEXT_MODEL || "gemini-3.5-flash-lite";
app.use(cors());
app.use(express.json({ limit: "15mb" }));
app.use(express.static(path.join(__dirname, "public")));

if (!process.env.GEMINI_API_KEY) {
  console.warn("XƏBƏRDARLIQ: GEMINI_API_KEY təyin edilməyib!");
}

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// 1. MƏTN GENERASİYASI
app.post("/api/chat", async (req, res) => {
  try {
    const { message, history = [] } = req.body;
    if (!message) return res.status(400).json({ error: "Mesaj boşdur." });

    const model = process.env.TEXT_MODEL || "gemini-2.5-flash";
    const contents = history.slice(-10).map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: String(m.text || "") }]
    }));

    const response = await ai.models.generateContent({
      model,
      contents: contents.length ? contents : message
    });
app.get("/api/models", async (req, res) => {
  try {
    const pager = await ai.models.list();
    const names = [];
    for await (const m of pager) {
      names.push(m.name);
    }
    res.json({ models: names });
  } catch (err) {
    console.error("MODELS ERROR:", err);
    res.status(500).json({ error: err.message || "Model siyahısı alınmadı" });
  }
});
    res.json({
      type: "text",
      reply: response.text || "Boş cavab",
      model
    });
  } catch (err) {
    res.status(500).json({ error: err.message || "Mətn xətası" });
  }
});

// 2. ŞƏKİL GENERASİYASI
app.post("/api/image", async (req, res) => {
  try {
    const { prompt } = req.body;
    if (!prompt) return res.status(400).json({ error: "Təsvir (prompt) boşdur." });

    const model = process.env.IMAGE_MODEL || "imagen-3.0-generate-002";
    const response = await ai.models.generateImages({
      model,
      prompt,
      config: {
        numberOfImages: 1,
        aspectRatio: "1:1"
      }
    });

    const base64 = response.generatedImages?.[0]?.image?.imageBytes;
    if (!base64) {
      return res.status(500).json({ error: "Şəkil yaradıla bilmədi." });
    }

    res.json({
      type: "image",
      imageUrl: `data:image/png;base64,${base64}`,
      model
    });
  } catch (err) {
    res.status(500).json({ error: err.message || "Şəkil xətası" });
  }
});

// 3. SƏS GENERASİYASI (Mətndən səsə - TTS)
app.post("/api/audio", async (req, res) => {
  try {
    const { text } = req.body;
    if (!text) return res.status(400).json({ error: "Səs üçün mətn boşdur." });

    const model = process.env.AUDIO_MODEL || "gemini-2.5-flash-preview-tts";
    const response = await ai.models.generateContent({
      model,
      contents: [{ parts: [{ text }] }],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: "Kore" }
          }
        }
      }
    });

    const part = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    if (!part?.data) {
      return res.status(500).json({ error: "Səs yaradıla bilmədi." });
    }

    const mimeType = part.mimeType || "audio/wav";
    res.json({
      type: "audio",
      audioUrl: `data:${mimeType};base64,${part.data}`,
      model
    });
  } catch (err) {
    res.status(500).json({ error: err.message || "Səs xətası" });
  }
});

// 4. VİDEO GENERASİYASI (Veo)
app.post("/api/video", async (req, res) => {
  try {
    const { prompt } = req.body;
    if (!prompt) return res.status(400).json({ error: "Video üçün təsvir boşdur." });

    const model = process.env.VIDEO_MODEL || "veo-2.0-generate-001";
    let operation = await ai.models.generateVideos({
      model,
      prompt,
      config: {
        aspectRatio: "16:9",
        numberOfVideos: 1
      }
    });

    // Video generasiyası vaxt aparır (max ~120 saniyə gözləmə)
    const maxAttempts = 24;
    let attempts = 0;
    while (!operation.done && attempts < maxAttempts) {
      await new Promise((r) => setTimeout(r, 5000));
      operation = await ai.operations.getVideosOperation({ operation });
      attempts++;
    }

    if (!operation.done) {
      return res.status(504).json({ error: "Video hazırlanması vaxt limitini keçdi." });
    }

    const videoUri = operation.response?.generatedVideos?.[0]?.video?.uri;
    if (!videoUri) {
      return res.status(500).json({ error: "Video faylı tapılmadı." });
    }

    // Video faylını API açarı ilə serverdən çəkib müştəriyə ötürürük
    const sep = videoUri.includes("?") ? "&" : "?";
    const videoRes = await fetch(`${videoUri}${sep}key=${process.env.GEMINI_API_KEY}`);
    if (!videoRes.ok) {
      return res.status(500).json({ error: "Video endirilə bilmədi." });
    }

    const arrayBuffer = await videoRes.arrayBuffer();
    const base64Video = Buffer.from(arrayBuffer).toString("base64");

    res.json({
      type: "video",
      videoUrl: `data:video/mp4;base64,${base64Video}`,
      model
    });
  } catch (err) {
    res.status(500).json({ error: err.message || "Video xətası" });
  }
});

// SPA fallback
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`Server işləyir: http://localhost:${PORT}`);
});
