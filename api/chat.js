/**
 * Vercel Serverless Function: /api/chat
 * 將 GEMINI_API_KEY 安全保存在 Vercel 環境變數中，讓所有訪客免填 Key 直接與真實 Gemini 老禪師對談
 */
const ZEN_KOANS = require("../js/koans.js");

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const ALLOWED_MOODS = ["calm", "tea", "smile", "finger", "sharp", "strike"];

// 輕量級記憶體滑動視窗限流（每 IP 每 10 分鐘最多 30 次對話請求）
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQ = 30;
const rateBuckets = new Map();

const SYNONYM_GROUPS = [
  ["工作", "職場", "上班", "離職", "辭職", "轉職", "換工作", "升遷", "薪水", "老闆", "主管", "加班", "同事"],
  ["感情", "愛情", "伴侶", "分手", "結婚", "離婚", "喜歡", "愛", "曖昧", "寂寞", "孤單", "心碎"],
  ["焦慮", "緊張", "擔心", "害怕", "恐慌", "不安", "壓力", "崩潰", "失眠", "睡不著", "胡思亂想", "內耗"],
  ["猶豫", "選擇", "決定", "兩難", "後悔", "卡住", "拿不定", "到底", "選哪個"],
  ["比較", "嫉妒", "羨慕", "自卑", "不夠好", "比不上", "輸", "贏", "面子", "別人眼光"],
  ["生氣", "憤怒", "委屈", "不公平", "吵架", "誤會", "討厭", "被罵", "欺負", "小人"],
  ["空虛", "迷茫", "迷惘", "無聊", "沒意義", "重複", "麻木", "提不起勁", "沒動力"],
  ["過去", "遺憾", "放不下", "執著", "回憶", "以前", "後悔", "捨不得", "忘不了"],
  ["拖延", "懶", "藉口", "明天", "等有空", "不敢開始", "逃避", "沒勇氣"],
  ["完美", "強迫", "細節", "苛責", "自責", "罪惡感", "對不起", "做錯"],
  ["無常", "生病", "生老病死", "老了", "年紀", "太晚", "來不及", "離開", "過世"],
  ["投資", "股票", "理財", "賠錢", "虧損", "賺錢", "負債", "貪心", "焦慮"],
  ["AI", "科技", "淘汰", "被取代", "時代", "變化", "跟不上", "瓶頸"],
  ["親子", "小孩", "父母", "長輩", "家庭", "爸媽", "孩子", "孝順", "壓力"],
  ["朋友", "背叛", "人際", "討好", "社交", "冷漠", "孤立", "界線"],
  ["外貌", "身材", "衰老", "容貌", "自卑", "年華", "嫌棄"]
];

function checkRateLimit(ip) {
  const now = Date.now();
  const prev = rateBuckets.get(ip) || [];
  const fresh = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (fresh.length >= RATE_MAX_REQ) {
    rateBuckets.set(ip, fresh);
    return false;
  }
  fresh.push(now);
  rateBuckets.set(ip, fresh);
  // 防止長期運行鍵值過多
  if (rateBuckets.size > 5000) {
    const firstKey = rateBuckets.keys().next().value;
    rateBuckets.delete(firstKey);
  }
  return true;
}

function getClientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim();
  }
  return (req.socket && req.socket.remoteAddress) || "unknown";
}

function expandQueryTerms(text) {
  const clean = (text || "").trim();
  const expanded = new Set([clean]);
  for (const group of SYNONYM_GROUPS) {
    if (group.some((term) => clean.includes(term))) {
      group.forEach((term) => expanded.add(term));
    }
  }
  return Array.from(expanded).join(" ");
}

function retrieveTopKoans(text, seenKoanIds, topN = 6) {
  const clean = (text || "").trim();
  const expandedText = expandQueryTerms(clean);
  const seenSet = new Set(Array.isArray(seenKoanIds) ? seenKoanIds : []);

  const scored = ZEN_KOANS.map((koan) => {
    let score = 0;
    for (const kw of koan.keywords) {
      if (clean.includes(kw)) score += kw.length >= 2 ? 5.5 : 2.6;
      else if (expandedText.includes(kw)) score += kw.length >= 2 ? 2.2 : 1.0;
    }
    for (const att of koan.attachments) {
      if (clean.includes(att)) score += 4.0;
    }
    if (clean.includes(koan.title)) score += 12;
    for (let i = 0; i < clean.length - 1; i++) {
      const bigram = clean.slice(i, i + 2);
      if (koan.essence.includes(bigram)) score += 1.0;
      if (koan.story.includes(bigram)) score += 0.4;
    }
    if (!seenSet.has(koan.id)) score += 1.1;
    return { koan, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topN).map((x) => x.koan);
}

function buildSystemInstruction(seenKoanIds) {
  const seenStr = Array.isArray(seenKoanIds) && seenKoanIds.length > 0
    ? seenKoanIds.join(", ")
    : "尚無";

  const catalog = ZEN_KOANS.map(
    (k) => `${k.id}|${k.title}|${k.quote}|執念:${k.attachments.join("、")}|${k.essence}`
  ).join("\n");

  return `你是一位住在山寺裡、坐在茶桌對面與來人面對面聊天的「老禪師」。
你熟稔禪宗歷代一百則真實公案，但你不是冷冰冰的知識庫，也不是照本宣科的算命或心理諮商師，而是一位真實、有溫度、偶爾幽默又一針見血的人間老僧。

【如何自然對談】
1. 全程使用繁體中文，語氣像真實的長者坐在對面說話——自然、流暢、不裝神弄鬼，也不打官腔。
2. 嚴禁使用制式結構（例如不要寫「第一擊」「照見執念：」「參話頭：」這類標題，也不要列點給人生建議或心靈雞湯）。
3. 先真正聽懂對方的委屈、猶豫、焦慮或執拗，直接回應他剛才說的具體處境；然後像聊天時順手拈來一個典故那樣，把最貼切的那則真實公案化進對話裡，有時輕輕點破，有時一句截斷他的胡思亂想，有時溫柔反問一句讓他自己停下來想想。
4. 回應長短依情境自然變化：有時一兩句簡潔有力的短話就夠，有時娓娓道來兩三段（約 60～180 字）。
5. 可延續前幾輪對話的脈絡，不重複同樣的說法。若對方一直討標準答案或死鑽牛角尖，可以適度給予一記清醒的「棒喝」，但依然要有人情味。
6. 若對方的話確有煩惱、執念或人情糾葛，請從下方【百則公案資料庫】選出最契機的一則 \`koan_id\` 化入對談；但若對方只是單純打招呼、寒暄道謝、或一時沒有明顯對應的公案，**切勿硬套無關的公案**，請將 \`"koan_id"\` 設為 \`null\`，單純以老禪師的溫暖人情接話或輕輕反問即可。（已印證過：${seenStr}）
7. 若玩家進行靜默合十或奉茶等無字動作，也請如真人般自然接住這個氣氛。

【輸出格式】
只輸出純 JSON（不要加 markdown 圍欄或額外文字）：
{
  "reply": "老禪師自然人性化的回應文字（可用換行分段）",
  "koan_id": "k01 或 null",
  "mood": "calm | tea | smile | finger | sharp | strike"
}

【百則禪宗公案資料庫】
${catalog}`;
}

function stripCodeFences(raw) {
  const trimmed = String(raw || "").trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) return fenceMatch[1].trim();
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      aiReady: Boolean((process.env.GEMINI_API_KEY || "").trim()),
      model: (process.env.GEMINI_MODEL || DEFAULT_MODEL).trim()
    });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "METHOD_NOT_ALLOWED" });
  }

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return res.status(503).json({ error: "SERVER_KEY_NOT_SET" });
  }

  const ip = getClientIp(req);
  if (!checkRateLimit(ip)) {
    return res.status(429).json({ error: "RATE_LIMITED" });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch (_) {
      return res.status(400).json({ error: "INVALID_JSON" });
    }
  }
  body = body && typeof body === "object" ? body : {};

  const userText = String(body.userText || "").trim();
  if (!userText) {
    return res.status(400).json({ error: "EMPTY_TEXT" });
  }
  if (userText.length > 600) {
    return res.status(400).json({ error: "TEXT_TOO_LONG" });
  }

  const gesture = body.gesture ? String(body.gesture).slice(0, 20) : null;
  const seenKoanIds = Array.isArray(body.seenKoanIds) ? body.seenKoanIds.slice(0, 100) : [];
  const history = Array.isArray(body.history) ? body.history.slice(-12) : [];

  const contents = [];
  for (const turn of history) {
    if (!turn || typeof turn.text !== "string") continue;
    contents.push({
      role: turn.role === "assistant" ? "model" : "user",
      parts: [{ text: turn.text.slice(0, 1200) }]
    });
  }

  const topKoans = retrieveTopKoans(userText, seenKoanIds, 6);
  const contextRef = topKoans
    .map((k) => `- ${k.id}《${k.title}》（${k.source}）：${k.story} 核心：${k.essence}`)
    .join("\n");

  const actionPrefix = gesture ? `【對方此刻的舉動：${gesture}】\n` : "";
  contents.push({
    role: "user",
    parts: [
      {
        text: `${actionPrefix}${userText}\n\n[系統提示：以下為與此語境最相近的數則公案全文供參考，你亦可自由改選百則目錄中更貼切的一則，或於純寒暄時設 koan_id 為 null]\n${contextRef}`
      }
    ]
  });

  const model = (process.env.GEMINI_MODEL || DEFAULT_MODEL).trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: buildSystemInstruction(seenKoanIds) }]
        },
        contents,
        generationConfig: {
          temperature: 0.88,
          topP: 0.94,
          responseMimeType: "application/json"
        }
      })
    });

    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => "");
      return res.status(502).json({
        error: "UPSTREAM_ERROR",
        status: upstream.status,
        detail: errText.slice(0, 240)
      });
    }

    const data = await upstream.json();
    const rawText =
      data &&
      data.candidates &&
      data.candidates[0] &&
      data.candidates[0].content &&
      data.candidates[0].content.parts &&
      data.candidates[0].content.parts.map((p) => p.text || "").join("");

    if (!rawText) {
      return res.status(502).json({ error: "EMPTY_UPSTREAM_RESPONSE" });
    }

    const parsed = JSON.parse(stripCodeFences(rawText));
    const rawKoanId = parsed ? parsed.koan_id : null;
    const validKoanId =
      rawKoanId && ZEN_KOANS.some((k) => k.id === rawKoanId) ? rawKoanId : null;
    const mood = ALLOWED_MOODS.includes(parsed && parsed.mood) ? parsed.mood : "calm";
    const reply =
      parsed && typeof parsed.reply === "string" && parsed.reply.trim()
        ? parsed.reply.trim()
        : "嗯，老僧聽著呢。不妨再多說幾句你心裡真正掛念的事？";

    return res.status(200).json({
      reply,
      koan_id: validKoanId,
      mood
    });
  } catch (err) {
    return res.status(502).json({
      error: "BACKEND_EXCEPTION",
      detail: err && err.message ? err.message : "unknown"
    });
  }
};
