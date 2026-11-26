import fs from "node:fs/promises";
import path from "node:path";

export interface VoiceProfileSummary {
  sampleCount: number;
  avgSentenceWords: number;
  detectedPronouns: string;
  signaturePhrases: string[];
  markdown: string;
  filePath: string;
}

function goldSamplesDirFor(brandRoot: string): string {
  return path.join(brandRoot, "memory", "gold-samples");
}

function voiceProfilePathFor(brandRoot: string): string {
  return path.join(brandRoot, "memory", "voice-profile.md");
}

export async function addGoldVoiceSample(
  brandRoot: string,
  input: { title: string; content: string; channel?: string }
): Promise<VoiceProfileSummary> {
  const dir = goldSamplesDirFor(brandRoot);
  await fs.mkdir(dir, { recursive: true });
  const safeSlug =
    input.title
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "sample";
  const fileName = `${Date.now()}-${safeSlug}.md`;
  const header = `# Mẫu giọng văn thật (${input.channel ?? "FANPAGE_OR_INBOX"})\n\n`;
  await fs.writeFile(path.join(dir, fileName), header + input.content.trim() + "\n", "utf8");
  return syncVoiceProfileFromGoldSamples(brandRoot);
}

/**
 * Real Voice Profile Extractor (P2-9, modeled after Charlie's Video 07:32):
 * Reads actual owner posts/replies in memory/gold-samples/ and builds memory/voice-profile.md.
 */
export async function syncVoiceProfileFromGoldSamples(
  brandRoot: string
): Promise<VoiceProfileSummary> {
  const dir = goldSamplesDirFor(brandRoot);
  await fs.mkdir(dir, { recursive: true });
  const entries = await fs.readdir(dir).catch(() => []);
  const sampleTexts: string[] = [];

  for (const name of entries.sort()) {
    if (!/\.(md|txt|json)$/i.test(name)) continue;
    try {
      const raw = (await fs.readFile(path.join(dir, name), "utf8")).trim();
      if (!raw) continue;
      const bodyOnly = raw.replace(/^#.*$/gm, "").trim();
      if (bodyOnly.length >= 15) {
        sampleTexts.push(bodyOnly);
      }
    } catch {
      // Skip unreadable file
    }
  }

  const filePath = voiceProfilePathFor(brandRoot);

  if (sampleTexts.length === 0) {
    const fallbackMd = [
      "# Hồ Sơ Giọng Văn Thật (`voice-profile.md`)",
      "- Trạng thái: **Chưa nạp mẫu bài viết/tin nhắn cũ của chủ shop (`0` mẫu trong `memory/gold-samples/`).**",
      "- Quy tắc mặc định: Viết câu ngắn gọn, trực diện, xưng hô lịch sự `mình - bạn` hoặc `bên mình - anh/chị`, tuyệt đối tránh văn mẫu sáo rỗng.",
      "- Gợi ý nâng cấp: Thả 5–20 bài Fanpage hiệu quả nhất hoặc tin nhắn trả lời khách thật của chủ doanh nghiệp vào `memory/gold-samples/` để AI học đúng nhịp câu thật."
    ].join("\n");
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, fallbackMd + "\n", "utf8");
    return {
      sampleCount: 0,
      avgSentenceWords: 14,
      detectedPronouns: "bên mình / anh chị",
      signaturePhrases: [],
      markdown: fallbackMd,
      filePath
    };
  }

  const combined = sampleTexts.join("\n");
  const lower = combined.toLowerCase();
  const sentences = combined
    .split(/[.!?\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).length >= 3);
  const totalWords = sentences.reduce((acc, s) => acc + s.split(/\s+/).length, 0);
  const avgSentenceWords =
    sentences.length > 0 ? Math.max(5, Math.round(totalWords / sentences.length)) : 14;

  const pronounPairs: Array<{ label: string; regex: RegExp }> = [
    { label: "bên mình / anh chị", regex: /(bên mình|anh chị|anh\/chị)/gi },
    { label: "em / anh chị", regex: /(dạ em|em gửi|anh chị|anh\/chị)/gi },
    { label: "mình / bạn", regex: /(các bạn|giúp bạn|cho bạn)/gi },
    { label: "shop / khách", regex: /(shop gửi|nhà shop|quý khách)/gi }
  ];
  let bestPronoun = "bên mình / anh chị";
  let bestCount = 0;
  for (const cand of pronounPairs) {
    const matches = lower.match(cand.regex)?.length ?? 0;
    if (matches > bestCount) {
      bestCount = matches;
      bestPronoun = cand.label;
    }
  }

  // Extract 3 short representative lines (<= 110 chars) as authentic cadence anchors
  const signaturePhrases = sentences
    .filter((s) => s.length >= 20 && s.length <= 115)
    .slice(0, 3);

  const markdown = [
    "# Hồ Sơ Giọng Văn Thật (`voice-profile.md`)",
    `- Nguồn đúc kết: **${sampleTexts.length} mẫu bài đăng / tin nhắn thật** của chủ thương hiệu trong \`memory/gold-samples/\`.`,
    `- Cách xưng hô chủ đạo: **${bestPronoun}**`,
    `- Độ dài câu trung bình: **~${avgSentenceWords} từ/câu** (giữ nhịp câu tương đương, không viết lê thê).`,
    "- Nhịp câu mẫu trích từ dữ liệu thật của chủ:",
    ...signaturePhrases.map((p) => `  - "${p}"`)
  ].join("\n");

  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, markdown + "\n", "utf8");

  return {
    sampleCount: sampleTexts.length,
    avgSentenceWords,
    detectedPronouns: bestPronoun,
    signaturePhrases,
    markdown,
    filePath
  };
}

export async function loadVoiceProfilePromptBlock(brandRoot: string): Promise<string> {
  try {
    return await fs.readFile(voiceProfilePathFor(brandRoot), "utf8");
  } catch {
    const built = await syncVoiceProfileFromGoldSamples(brandRoot);
    return built.markdown;
  }
}
