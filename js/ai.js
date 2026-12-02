/**
 * 禪師人設與百則公案雙引擎
 * - 線上（Vercel /api/chat）：安全使用伺服器端 Gemini API 與訪客進行自然對話
 * - 本機或後端未配置金鑰：自動無縫降級為免金鑰百則公案本地語意對話引擎
 */
window.ZEN_MASTER = {
  name: "老禪師",
  subtitle: "一壺清茶・百則公案",
  greeting: "進來坐吧，外頭風塵大。茶剛溫好，不用客套，心裡有什麼擱不下的事，就直說吧。"
};

window.ZenEngine = (function () {
  const ALLOWED_MOODS = ["calm", "tea", "smile", "finger", "sharp", "strike"];

  // 貼近日常口語的情緒與處境同義詞庫（本地語意檢索用）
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

  let backendAiAvailable = null;

  function isHttpOrigin() {
    return (
      typeof window !== "undefined" &&
      (window.location.protocol === "http:" || window.location.protocol === "https:")
    );
  }

  function findKoanById(id) {
    return window.ZEN_KOANS.find((k) => k.id === id) || null;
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

  function retrieveRelevantKoansWithScores(text, seenKoanIds, topN = 6, excludeIds = []) {
    const clean = (text || "").trim();
    const expandedText = expandQueryTerms(clean);
    const seenSet = new Set(seenKoanIds || []);
    const excludeSet = new Set(excludeIds || []);

    const scored = window.ZEN_KOANS.filter((k) => !excludeSet.has(k.id)).map((koan) => {
      let score = 0;
      for (const kw of koan.keywords) {
        if (clean.includes(kw)) {
          score += kw.length >= 2 ? 5.5 : 2.6;
        } else if (expandedText.includes(kw)) {
          score += kw.length >= 2 ? 2.2 : 1.0;
        }
      }
      for (const att of koan.attachments) {
        if (clean.includes(att)) score += 4.0;
        for (const ch of att) {
          if (clean.includes(ch)) score += 0.35;
        }
      }
      if (clean.includes(koan.title)) score += 12;
      for (let i = 0; i < clean.length - 1; i++) {
        const bigram = clean.slice(i, i + 2);
        if (koan.essence.includes(bigram)) score += 1.0;
        if (koan.story.includes(bigram)) score += 0.4;
      }
      const matchScore = score;
      if (!seenSet.has(koan.id)) {
        score += 1.1;
      }
      score += Math.random() * 0.45;
      return { koan, score, matchScore };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, topN);
  }

  function retrieveRelevantKoans(text, seenKoanIds, topN = 6, excludeIds = []) {
    return retrieveRelevantKoansWithScores(text, seenKoanIds, topN, excludeIds).map((item) => item.koan);
  }

  function normalizeBackendResult(data, fallbackText, seenKoanIds) {
    const rawKoanId = data ? data.koan_id : null;
    const explicitlyNoKoan = rawKoanId === null || rawKoanId === "" || rawKoanId === "null";

    let koan = null;
    let relatedKoans = [];

    if (!explicitlyNoKoan) {
      koan = findKoanById(rawKoanId);
      if (koan) {
        relatedKoans = retrieveRelevantKoans(fallbackText, seenKoanIds, 2, [koan.id]);
      }
    }

    const mood = ALLOWED_MOODS.includes(data && data.mood)
      ? data.mood
      : koan
        ? koan.tone === "sharp"
          ? "sharp"
          : koan.tone === "gentle"
            ? "tea"
            : "calm"
        : "calm";

    const reply = data && typeof data.reply === "string" && data.reply.trim()
      ? data.reply.trim()
      : "嗯，老僧聽著呢。不妨再多說幾句你心裡真正掛念的事？";

    return {
      mode: "ai",
      reply,
      koan,
      relatedKoans,
      mood
    };
  }

  function extractSnippet(text) {
    const clean = (text || "").replace(/[？?！!。，,\s]+/g, " ").trim();
    if (!clean) return "這件事";
    return clean.length > 20 ? `${clean.slice(0, 20)}…` : clean;
  }

  function detectConversationalIntent(userText, lastKoan) {
    const t = (userText || "").trim();
    if (lastKoan && /(不懂|什麼意思|聽不明白|解釋|白話|為什麼這麼說|怎講)/.test(t)) {
      return "explain";
    }
    if (lastKoan && /(還有嗎|再說一則|換一則|換一個|其他公案|還有別的|再來一則)/.test(t)) {
      return "another";
    }
    if (lastKoan && /^(可是|但是|話雖如此|說得容易|還是很難|做不到|沒辦法)/.test(t)) {
      return "pushback";
    }
    return "normal";
  }

  function isCasualGreeting(text) {
    const clean = (text || "").replace(/[！!？?。，,\s~～]/g, "").trim();
    if (!clean) return true;
    const greetingRe = /^(你好|您好|早安|午安|晚安|嗨|哈囉|hello|hi|安安|師父好|禪師好|謝謝|感謝|多謝|受教了|嗯嗯|好喔|好的|明白|了解|哈哈|呵|掰掰|再見)$/i;
    return greetingRe.test(clean);
  }

  function buildNaturalDemoReply(userText, koan, gesture, intent) {
    if (gesture === "奉茶") {
      return `好，謝謝這碗熱茶。你看茶煙慢慢散開，剛才懸在心頭的事，不妨先放在茶盤旁邊歇一歇。\n\n《${koan.source}》裡記過〈${koan.title}〉：${koan.story}\n\n這會兒茶還溫著，喝完這口，心裡是不是靜了幾分？`;
    }
    if (gesture === "靜默") {
      return `能這樣安靜對坐片刻，往往勝過千言萬語。\n\n想起〈${koan.title}〉那則公案：${koan.story}\n\n有時候不用急著給自己找答案，安靜坐著的這一刻，心本來就是清明的。`;
    }

    if (intent === "explain") {
      return `好，那我講白一點給你聽。\n\n剛才提到的〈${koan.title}〉，講的是這件事：${koan.story}\n\n說穿了，古人其實是在提醒我們：${koan.essence}你回頭對照一下自己最近的煩惱，是不是也正卡在「${koan.attachments[0]}」這一關上？`;
    }

    if (intent === "another") {
      return `那就換一盞茶，再聽聽〈${koan.title}〉吧。\n\n${koan.story}\n\n${koan.master}留下那句「${koan.quote}」，其實正是在講：${koan.essence}聽完這一則，對你眼前的事有沒有多一分鬆動？`;
    }

    if (intent === "pushback") {
      return `我聽得出來，道理都擺在眼前，真要自己走過去卻沒那麼容易，心裡還是會拉扯、還是會痛。\n\n不過你可以聽聽〈${koan.title}〉：${koan.story}\n\n${koan.essence}不用逼自己一下子想通，今天能看見那份「${koan.attachments[0]}」正在拉住你，就已經鬆開一半了。`;
    }

    const snippet = extractSnippet(userText);
    const directMention = userText.includes(koan.title);

    if (directMention) {
      return `原來你想聊聊〈${koan.title}〉。\n\n${koan.story}\n\n這則公案最打動人的地方，就在「${koan.quote}」這句話裡——${koan.essence}你讀到這則公案時，心裡最先浮現的是哪一段？`;
    }

    if (koan.tone === "sharp") {
      return `聽你講著「${snippet}」，老僧倒覺得，此刻真正把你困住的，並不全是外頭發生的事，而是心裡那股「${koan.attachments[0]}」。\n\n〈${koan.title}〉裡，${koan.master}曾直截了當地留下一句：「${koan.quote}」\n\n${koan.story}——${koan.essence}若這會兒不准你繼續在腦中兜圈子，你打算先放下哪一頭？`;
    }

    if (koan.tone === "gentle") {
      return `聽你提到「${snippet}」，這份心情我懂。日子裡遇到「${koan.attachments[0]}」時，人很容易越想越沉。\n\n〈${koan.title}〉裡記載過這樣一段話：${koan.story}\n\n「${koan.quote}」——${koan.essence}先把這句放在心上，今晚別再為難自己了。`;
    }

    return `聽你說著「${snippet}」，心裡頭肯定繞了好幾圈了吧。\n\n以前〈${koan.title}〉也有過相似的一幕：${koan.story}\n\n古人點破的正是「${koan.attachments[0]}」：${koan.essence}坐下來喝口茶，你覺得眼前這件事，真有你想得那麼無路可走嗎？`;
  }

  function runDemoMode({ userText, gesture, seenKoanIds, lastKoan, history }) {
    let koan = null;
    let mood = "calm";
    const intent = gesture ? "gesture" : detectConversationalIntent(userText, lastKoan);

    if (gesture === "奉茶") {
      const pool = ["k100", "k07", "k64", "k50", "k74", "k92"];
      const picked = pool.find((id) => !(seenKoanIds || []).includes(id)) || pool[Math.floor(Math.random() * pool.length)];
      koan = findKoanById(picked);
      mood = "tea";
    } else if (gesture === "靜默") {
      const pool = ["k06", "k32", "k41", "k71", "k76", "k93"];
      const picked = pool.find((id) => !(seenKoanIds || []).includes(id)) || pool[Math.floor(Math.random() * pool.length)];
      koan = findKoanById(picked);
      mood = "smile";
    } else if (isCasualGreeting(userText)) {
      const clean = (userText || "").trim();
      const isThanks = /(謝|感謝|受教|明白|了解)/.test(clean);
      const reply = isThanks
        ? "不客氣，喝口茶慢慢走便是。心裡若還有什麼忽然想起的事，隨時坐下來再聊。"
        : "來了？坐吧，外頭天色正好。今天心裡有什麼擱著的事，還是單純想找個人說說話？";
      return {
        mode: "local",
        reply,
        koan: null,
        relatedKoans: [],
        mood: "smile"
      };
    } else if (intent === "explain" && lastKoan) {
      koan = lastKoan;
      mood = "calm";
    } else if (intent === "another" || intent === "pushback") {
      const prevUserTurn = [...(history || [])].reverse().find((h) => h.role === "user");
      const topicText = prevUserTurn ? `${prevUserTurn.text} ${userText}` : userText;
      const exclude = lastKoan ? [lastKoan.id] : [];
      koan = retrieveRelevantKoans(topicText, seenKoanIds, 1, exclude)[0];
      mood = koan.tone === "sharp" ? "sharp" : koan.tone === "gentle" ? "tea" : "calm";
    } else {
      const exclude = lastKoan ? [lastKoan.id] : [];
      const candidates = retrieveRelevantKoansWithScores(userText, seenKoanIds, 1, exclude);
      const top = candidates[0];

      if (!top || top.matchScore < 2.2) {
        return {
          mode: "local",
          reply: "老僧聽著呢。不過這幾句說得有些簡短，我還沒聽清真正壓在你心頭的是哪一塊——是工作上的去留、人與人之間的委屈，還是心裡莫名靜不下來？\n\n若方便，多跟我聊聊前因後果；或者也可以點下方幾個常見的心事起頭，我再幫你找找契機的古人公案。",
          koan: null,
          relatedKoans: [],
          isLowConfidence: true,
          suggestedTopics: [
            "最近在猶豫一個選擇，很怕做錯決定",
            "心裡很焦慮，腦袋一直胡思亂想靜不下來",
            "和身邊的人有些委屈和衝突，覺得不被理解"
          ],
          mood: "calm"
        };
      }

      koan = top.koan;
      const wantsSharp = /(到底|選哪個|怎麼辦|告訴我|對還是錯|後悔)/.test(userText);
      if (wantsSharp) {
        mood = "strike";
      } else if (koan.tone === "sharp") {
        mood = "sharp";
      } else if (koan.tone === "gentle") {
        mood = "tea";
      } else {
        mood = "calm";
      }
    }

    const relatedKoans = retrieveRelevantKoans(userText, seenKoanIds, 2, [koan.id]);

    return {
      mode: "local",
      reply: buildNaturalDemoReply(userText, koan, gesture, intent),
      koan,
      relatedKoans,
      mood
    };
  }

  async function checkBackend() {
    if (!isHttpOrigin()) {
      backendAiAvailable = false;
      return { aiReady: false };
    }
    try {
      const res = await fetch("/api/chat", { method: "GET" });
      if (!res.ok) {
        backendAiAvailable = false;
        return { aiReady: false };
      }
      const data = await res.json();
      backendAiAvailable = Boolean(data && data.aiReady);
      return { aiReady: backendAiAvailable };
    } catch (_) {
      backendAiAvailable = false;
      return { aiReady: false };
    }
  }

  async function ask(userText, options = {}) {
    const history = options.history || [];
    const gesture = options.gesture || null;
    const seenKoanIds = options.seenKoanIds || [];
    const lastKoan = options.lastKoan || null;

    if (isHttpOrigin() && backendAiAvailable !== false) {
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userText,
            history: history.slice(-12),
            gesture,
            seenKoanIds
          })
        });

        if (res.status === 429) {
          throw new Error("今晚來問道的人較多，請稍歇一盞茶的時間再發話。");
        }

        if (res.ok) {
          const data = await res.json();
          backendAiAvailable = true;
          return normalizeBackendResult(data, userText, seenKoanIds);
        }

        // 若後端未配置金鑰或靜態託管無 serverless function，無縫降級為本地引擎
        if (res.status === 503 || res.status === 404 || res.status === 405) {
          backendAiAvailable = false;
        }
      } catch (err) {
        if (err && err.message && err.message.includes("一盞茶")) {
          throw err;
        }
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 340));
    return runDemoMode({ userText, gesture, seenKoanIds, lastKoan, history });
  }

  return {
    ask,
    checkBackend
  };
})();
