require('dotenv').config();
const express = require('express');
const path = require('path');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');

const app = express();
const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = 'gemini-3.5-flash-lite';

app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: '6mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const analyzeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { error: 'Çok fazla istek gönderdiniz. Lütfen birkaç dakika bekleyin.' }
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', apiConfigured: Boolean(GEMINI_API_KEY) });
});

app.post('/api/analyze', analyzeLimiter, async (req, res) => {
  try {
    if (!GEMINI_API_KEY) {
      return res.status(500).json({ error: 'Sunucuda GEMINI_API_KEY tanımlı değil.' });
    }
    const { imageBase64, mode = 'identify' } = req.body;
    if (!imageBase64) return res.status(400).json({ error: 'Görsel verisi eksik.' });

    const prompt = mode === 'diagnose'
      ? `Sen uzman bir bitki patoloğusun. Görseldeki bitkinin yaprak, gövde veya toprağındaki hastalık, zararlı veya bakım hatalarını teşhis et.
Eğer görselde bitki yoksa "is_plant": false döndür.
Yanıtını SADECE aşağıdaki JSON formatında ve Türkçe ver:
{
  "is_plant": true,
  "plant_name": "Tahmini bitki adı",
  "health_score": 75,
  "status": "Sağlıklı / Hafif Stresli / Hasta / Kritik",
  "diagnosis": "Tespit edilen ana sorun veya Belirgin bir hastalık yok",
  "severity": "Düşük / Orta / Yüksek",
  "causes": ["Olası neden 1", "Olası neden 2"],
  "treatment_steps": ["Adım 1 tedavi", "Adım 2 tedavi", "Adım 3 tedavi"],
  "prevention": "Tekrarlamaması için kısa koruma tavsiyesi"
}`
      : `Sen uzman bir botanikçisin. Görseldeki bitkiyi tanımla.
Eğer görselde bitki yoksa "is_plant": false döndür.
Yanıtını SADECE aşağıdaki JSON formatında ve Türkçe ver:
{
  "is_plant": true,
  "common_name": "Bitkinin Türkçe yaygın adı",
  "scientific_name": "Latince bilimsel adı",
  "family": "Bitki familyası",
  "confidence": "%95",
  "summary": "Bitki hakkında 2 cümlelik özet bilgi",
  "watering": "Sulama sıklığı ve yöntemi",
  "watering_interval_days": 5,
  "light": "Işık ihtiyacı",
  "soil": "Uygun toprak ve nem ihtiyacı",
  "toxicity": "Kedi, köpek ve insanlar için zehirli mi?",
  "health_status": "Görseldeki bitkinin genel sağlık durumu"
}`;

    const apiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: prompt },
              { inline_data: { mime_type: 'image/jpeg', data: imageBase64 } }
            ]
          }],
          generationConfig: { responseMimeType: 'application/json' }
        })
      }
    );

    const data = await apiRes.json();
    if (!apiRes.ok) {
      return res.status(apiRes.status).json({ error: data.error?.message || 'Yapay zeka servisi yanıt vermedi.' });
    }
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const cleanJson = rawText.replace(/```json|```/g, '').trim();
    return res.json(JSON.parse(cleanJson));
  } catch (err) {
    console.error('Analiz hatası:', err);
    return res.status(500).json({ error: 'Analiz sırasında sunucu hatası oluştu.' });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`BitkiTani sunucusu http://localhost:${PORT} adresinde calisiyor`);
});